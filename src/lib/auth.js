import { HttpError } from './http.js';
import { randomToken, sha256Hex } from './crypto.js';

const SESSION_DAYS = 14;

// __Host- prefix pins the cookie to this exact host over HTTPS; plain name only for http://localhost.
const cookieName = (request) => (new URL(request.url).protocol === 'https:' ? '__Host-lawdb_session' : 'lawdb_session');

const readCookie = (request, name) => {
  for (const part of (request.headers.get('cookie') || '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return null;
};

// Where links and sign-in redirects point: the real site, but on a workers.dev preview (before the domain is live) the preview itself, so a sign-in link
// emailed from the preview opens the preview, not a site that is not there yet. Hosts are never taken from anything a visitor typed: this is the host
// Cloudflare routed the request to.
export const siteOrigin = (env, url) => (env.DEV_ECHO_LINK === '1' || /\.workers\.dev$/i.test(url.hostname) ? url.origin : env.SITE_ORIGIN || url.origin).replace(/\/+$/, '');

export const adminEmails = (env) =>
  new Set((env.ADMIN_EMAILS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean));

// Who gets the "something happened" alerts (sign-ups, claims, listings, reports, payments): the admins plus anyone in NOTIFY_EMAILS.
// Being on NOTIFY_EMAILS only receives mail; it grants no access. Admin rights still come from ADMIN_EMAILS alone.
export const alertEmails = (env) =>
  new Set([...adminEmails(env), ...(env.NOTIFY_EMAILS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)]);

// The addresses the owner types into the admin's Alerts tab (site_settings.notify_emails, a JSON list). Kept in the database, not in the code, so it can be changed
// from the website without a deploy or a Cloudflare secret.
export async function savedAlertEmails(env) {
  try {
    const r = await env.DB.prepare("SELECT value FROM site_settings WHERE key = 'notify_emails'").first();
    const list = JSON.parse(r?.value || '[]');
    return Array.isArray(list) ? list.map((e) => String(e).trim().toLowerCase()).filter(Boolean) : [];
  } catch { return []; }
}

// Everyone who gets an alert: the admins, NOTIFY_EMAILS, and the addresses saved in the admin. A failed lookup never stops the alert going to the rest.
export async function alertRecipients(env) {
  return new Set([...alertEmails(env), ...(await savedAlertEmails(env))]);
}

function cookieHeader(request, value, maxAgeSeconds) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${cookieName(request)}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure}`;
}

export async function createSession(env, request, userId) {
  const token = randomToken();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM sessions WHERE expires_at < datetime('now')"),
    env.DB.prepare("DELETE FROM login_tokens WHERE expires_at < datetime('now', '-1 day')"),
    env.DB.prepare(`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, datetime('now', '+${SESSION_DAYS} days'))`).bind(
      await sha256Hex(token),
      userId
    ),
  ]);
  return cookieHeader(request, token, SESSION_DAYS * 86400);
}

export async function destroySession(env, request) {
  const token = readCookie(request, cookieName(request));
  if (token) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256Hex(token)).run();
  return cookieHeader(request, '', 0);
}

// Returns { id, email, role } or null.
export async function getUser(env, request) {
  const token = readCookie(request, cookieName(request));
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
  const user = await env.DB.prepare(
    `SELECT u.id, u.email, u.role FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > datetime('now') AND u.disabled = 0`
  )
    .bind(await sha256Hex(token))
    .first();
  // ADMIN_EMAILS is the single source of truth: an address taken off the list stops being an admin at once.
  if (user && user.role === 'admin' && !adminEmails(env).has(user.email.toLowerCase())) user.role = 'member';
  return user;
}

export async function requireAdmin(env, request) {
  const user = await getUser(env, request);
  if (!user) throw new HttpError(401, 'Sign in required');
  if (user.role !== 'admin') throw new HttpError(403, 'Admins only');
  return user;
}

export async function requireUser(env, request) {
  const user = await getUser(env, request);
  if (!user) throw new HttpError(401, 'Sign in required');
  return user;
}
