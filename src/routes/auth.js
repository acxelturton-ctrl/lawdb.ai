import { json, readJson, isEmail, NO_STORE, HttpError } from '../lib/http.js';
import { randomToken, sha256Hex } from '../lib/crypto.js';
import { adminEmails, createSession, destroySession, getUser, requireUser, siteOrigin } from '../lib/auth.js';
import { sendMail, loginEmail, confirmEmail, resetEmail, emailConfigured } from '../lib/email.js';
import { hashPassword, checkPassword, spendTime, passwordProblem } from '../lib/password.js';
import { providersConfigured, startOAuth, finishOAuth, welcomeOnce } from '../lib/oauth.js';
import { audit } from '../lib/audit.js';

const MAX_LINKS_PER_15_MIN = 3;
const MAX_SIGNUPS_PER_IP_HOUR = 6;
const MAX_FAILS_PER_EMAIL = 8; // wrong passwords for one address in 15 minutes
const MAX_FAILS_PER_IP = 40; // from one visitor address (an office shares one)
const MAX_SIGNUPS_PER_DAY = 150; // Brevo's free plan sends 300 emails a day; keep room for sign-ins and notices

// Always answers { ok: true } so the response never reveals which emails are registered.
export async function requestLink({ request, env, url, exec }) {
  const body = await readJson(request, 2000);
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!isEmail(email)) throw new HttpError(422, 'A valid email is required');

  // Known users (and configured admins) get a link.
  const known = adminEmails(env).has(email) || (await env.DB.prepare('SELECT 1 FROM users WHERE email = ? AND disabled = 0').bind(email).first());
  // "Forgot password": only people who have an account get this link, and it leads to the set-a-new-password screen.
  const reset = body.reset === true;
  // A password chosen on the Create account form. It is checked now (so a weak one is refused on the spot), hashed below, and kept with the link: the
  // account, and the password, exist only once the emailed link is opened. For an address that already has an account the password is ignored.
  const wantsPassword = body.signup === true && typeof body.password === 'string' && body.password !== '';
  if (wantsPassword) {
    const problem = passwordProblem(body.password, email);
    if (problem) throw new HttpError(422, problem);
  }
  // Firm owners may create an account from the same form (signup: true). Strangers can then
  // trigger emails from our domain, so brand-new addresses are limited per requester and per day.
  const signup = body.signup === true;
  if (!known && (!signup || reset)) return json({ ok: true }, 200, NO_STORE);
  const ipHash = await sha256Hex('ip:' + (request.headers.get('cf-connecting-ip') || 'local'));
  if (!known) {
    const [byIp, today] = await Promise.all([
      env.DB.prepare("SELECT COUNT(*) AS n FROM login_tokens WHERE signup = 1 AND ip_hash = ? AND created_at > datetime('now','-1 hour')").bind(ipHash).first(),
      env.DB.prepare("SELECT COUNT(*) AS n FROM login_tokens WHERE signup = 1 AND created_at > datetime('now','-1 day')").first(),
    ]);
    if (byIp.n >= MAX_SIGNUPS_PER_IP_HOUR || today.n >= MAX_SIGNUPS_PER_DAY) {
      await audit(env, null, 'signup.throttled', 'email', email, { fromThisAddressLastHour: byIp.n, allLastDay: today.n });
      return json({ ok: true }, 200, NO_STORE);
    }
  }
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM login_tokens WHERE email = ? AND created_at > datetime('now','-15 minutes')").bind(email).first();
  if (recent.n >= MAX_LINKS_PER_15_MIN) {
    // Same response as success (no leak), but leave a trace so a silent limit is never a mystery.
    await audit(env, null, 'login.throttled', 'email', email, { linksInLast15Min: recent.n });
    return json({ ok: true }, 200, NO_STORE);
  }

  const token = randomToken();
  const pwHash = wantsPassword && !known ? await hashPassword(body.password) : null;
  await env.DB.prepare("INSERT INTO login_tokens (token_hash, email, expires_at, signup, ip_hash, pw_hash, purpose) VALUES (?, ?, datetime('now','+15 minutes'), ?, ?, ?, ?)")
    .bind(await sha256Hex(token), email, signup ? 1 : 0, ipHash, pwHash, reset ? 'reset' : null)
    .run();

  // The token rides in the URL fragment: it is never sent to servers, logs or referrers.
  const origin = siteOrigin(env, url);
  const link = `${origin}/admin/verify.html#token=${token}`;

  // Local development only: hand the link back instead of emailing it.
  if (env.DEV_ECHO_LINK === '1') return json({ ok: true, dev_link: link }, 200, NO_STORE);

  // Send in the background so response timing does not reveal whether the email exists.
  // A failure is written to the audit log (shown on the Activity tab) so it is never silent.
  exec(
    sendMail(env, { to: email, ...(reset ? resetEmail(link) : pwHash ? confirmEmail(link) : loginEmail(link)) }).catch((err) => {
      console.error('login email failed', err);
      return audit(env, null, 'login.email_failed', 'email', email, { error: String(err.message || err).slice(0, 300) });
    })
  );
  return json({ ok: true }, 200, NO_STORE);
}

// Called by the verify page after the visitor clicks the link (POST, so mail scanners that
// pre-fetch links cannot burn the one-time token).
export async function verify({ request, env, url, exec }) {
  const body = await readJson(request, 2000);
  const token = typeof body.token === 'string' ? body.token : '';
  if (!/^[0-9a-f]{64}$/.test(token)) throw new HttpError(400, 'This sign-in link is invalid or has expired.');

  // Atomic single use: only one request can flip used_at from NULL.
  const row = await env.DB.prepare(
    "UPDATE login_tokens SET used_at = datetime('now') WHERE token_hash = ? AND used_at IS NULL AND expires_at > datetime('now') RETURNING email, signup, pw_hash, purpose"
  )
    .bind(await sha256Hex(token))
    .first();
  if (!row) throw new HttpError(400, 'This sign-in link is invalid or has expired.');

  const email = row.email.toLowerCase();
  const isAdmin = adminEmails(env).has(email);
  let user = await env.DB.prepare('SELECT id, email, role, disabled FROM users WHERE email = ?').bind(email).first();
  if (!user && !isAdmin && !row.signup) throw new HttpError(400, 'This sign-in link is invalid or has expired.');
  if (user?.disabled) throw new HttpError(403, 'This account is disabled.');

  if (!user) {
    // A password chosen when signing up is saved only now, for an account the link has just proved is theirs. Never for an account that already existed.
    user = await env.DB.prepare("INSERT INTO users (email, role, password_hash, password_changed_at) VALUES (?, ?, ?, CASE WHEN ? IS NULL THEN NULL ELSE datetime('now') END) RETURNING id, email, role")
      .bind(email, isAdmin ? 'admin' : 'member', row.pw_hash || null, row.pw_hash || null).first();
  } else if (isAdmin && user.role !== 'admin') {
    await env.DB.prepare("UPDATE users SET role = 'admin' WHERE id = ?").bind(user.id).run();
    user.role = 'admin';
  } else if (!isAdmin && user.role === 'admin') {
    await env.DB.prepare("UPDATE users SET role = 'member' WHERE id = ?").bind(user.id).run(); // taken off ADMIN_EMAILS
    user.role = 'member';
  }
  await env.DB.prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ?").bind(user.id).run();
  await welcomeOnce(env, exec, siteOrigin(env, url), user, '');

  const cookie = await createSession(env, request, user.id);
  await audit(env, user, 'login', 'user', user.id);
  return json({ ok: true, reset: row.purpose === 'reset', user: { email: user.email, role: user.role } }, 200, { ...NO_STORE, 'set-cookie': cookie });
}

// Sign in with an email address and a password. Every failure gets the same answer, so it never says which addresses have accounts; the address and the
// visitor are both locked out for a while after too many wrong tries.
const WRONG = 'Incorrect email or password. You can also use "Email me a sign-in link".';
export async function login({ request, env, url, exec }) {
  const body = await readJson(request, 2000);
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (!isEmail(email) || !password || password.length > 1000) throw new HttpError(401, WRONG);
  const emailKey = await sha256Hex('login-email:' + email);
  const ipKey = await sha256Hex('login-ip:' + (request.headers.get('cf-connecting-ip') || 'local'));
  const [byEmail, byIp] = await Promise.all([
    env.DB.prepare("SELECT COUNT(*) AS n FROM login_attempts WHERE kind = 'email' AND key_hash = ? AND created_at > datetime('now','-15 minutes')").bind(emailKey).first(),
    env.DB.prepare("SELECT COUNT(*) AS n FROM login_attempts WHERE kind = 'ip' AND key_hash = ? AND created_at > datetime('now','-15 minutes')").bind(ipKey).first(),
  ]);
  if (byEmail.n >= MAX_FAILS_PER_EMAIL || byIp.n >= MAX_FAILS_PER_IP) {
    await audit(env, null, 'login.locked', 'email', email, { forThisAddress: byEmail.n, fromThisVisitor: byIp.n });
    throw new HttpError(429, 'Too many tries. Wait a few minutes and try again, or use "Email me a sign-in link".');
  }
  const user = await env.DB.prepare('SELECT id, email, role, disabled, password_hash FROM users WHERE email = ?').bind(email).first();
  let good = false;
  if (user && user.password_hash) good = await checkPassword(password, user.password_hash);
  else await spendTime(password); // an unknown address takes as long as a wrong password
  if (!good || user.disabled) {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO login_attempts (kind, key_hash) VALUES ('email', ?)").bind(emailKey),
      env.DB.prepare("INSERT INTO login_attempts (kind, key_hash) VALUES ('ip', ?)").bind(ipKey),
      // Tidy up now and then rather than on every failure, so an attacker cannot make each guess scan the table.
      ...(Math.random() < 0.05 ? [env.DB.prepare("DELETE FROM login_attempts WHERE created_at < datetime('now','-1 day')")] : []),
    ]);
    if (good && user.disabled) throw new HttpError(403, 'This account is disabled.');
    throw new HttpError(401, WRONG);
  }
  await env.DB.prepare("DELETE FROM login_attempts WHERE kind = 'email' AND key_hash = ?").bind(emailKey).run();
  // ADMIN_EMAILS stays the single source of truth for who is an admin, whichever way someone signs in.
  const isAdmin = adminEmails(env).has(email);
  if (isAdmin !== (user.role === 'admin')) {
    user.role = isAdmin ? 'admin' : 'member';
    await env.DB.prepare('UPDATE users SET role = ? WHERE id = ?').bind(user.role, user.id).run();
  }
  await env.DB.prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ?").bind(user.id).run();
  await welcomeOnce(env, exec, siteOrigin(env, url), user, '');
  const cookie = await createSession(env, request, user.id);
  await audit(env, user, 'login', 'user', user.id, { how: 'password' });
  return json({ ok: true, user: { email: user.email, role: user.role } }, 200, { ...NO_STORE, 'set-cookie': cookie });
}

// Set or change your own password (you must be signed in). Changing an existing one needs the current one. Every other device is signed out.
export async function setPassword({ request, env }) {
  const who = await requireUser(env, request);
  const body = await readJson(request, 2000);
  const next = typeof body.password === 'string' ? body.password : '';
  const row = await env.DB.prepare('SELECT password_hash FROM users WHERE id = ?').bind(who.id).first();
  if (row && row.password_hash) {
    if (!(await checkPassword(typeof body.current === 'string' ? body.current : '', row.password_hash))) throw new HttpError(403, 'Your current password is not right.');
  }
  const problem = passwordProblem(next, who.email);
  if (problem) throw new HttpError(422, problem);
  await env.DB.batch([
    env.DB.prepare("UPDATE users SET password_hash = ?, password_changed_at = datetime('now') WHERE id = ?").bind(await hashPassword(next), who.id),
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(who.id),
  ]);
  const cookie = await createSession(env, request, who.id);
  await audit(env, who, row && row.password_hash ? 'password.changed' : 'password.set', 'user', who.id);
  return json({ ok: true }, 200, { ...NO_STORE, 'set-cookie': cookie });
}

// What the sign-in page can offer: the Google and LinkedIn buttons that are set up, and whether the email link can be sent.
export const providers = ({ env }) => json({ ...providersConfigured(env), email: emailConfigured(env), password: true }, 200, NO_STORE);
export const oauthStart = (key) => ({ request, env, url }) => startOAuth(env, request, url, key);
export const oauthCallback = (key) => ({ request, env, url, exec }) => finishOAuth(env, request, url, exec, key);

export async function logout({ request, env }) {
  const user = await getUser(env, request);
  const cookie = await destroySession(env, request);
  if (user) await audit(env, user, 'logout', 'user', user.id);
  return json({ ok: true }, 200, { ...NO_STORE, 'set-cookie': cookie });
}

// "Sign out everywhere": ends every session this person has, on every device.
export async function logoutAll({ request, env }) {
  const user = await getUser(env, request);
  if (user) {
    await env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id).run();
    await audit(env, user, 'logout.all', 'user', user.id);
  }
  return json({ ok: true }, 200, { ...NO_STORE, 'set-cookie': await destroySession(env, request) });
}

export async function me({ request, env }) {
  const user = await getUser(env, request);
  const pw = user ? await env.DB.prepare('SELECT password_hash IS NOT NULL AS has FROM users WHERE id = ?').bind(user.id).first() : null;
  return json({ user: user ? { email: user.email, role: user.role, hasPassword: !!(pw && pw.has) } : null }, 200, NO_STORE);
}
