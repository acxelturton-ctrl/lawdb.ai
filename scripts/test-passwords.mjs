// Sign in with a password: the rules for a password, Create account (nothing exists until the emailed link is opened), sign-in, the lock-out, Forgot password,
// changing a password, and that an existing account can never be taken over by someone who only knows its email address. Real in-memory SQLite with the real migrations.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { hashPassword, checkPassword, passwordProblem } from '../src/lib/password.js';
import * as auth from '../src/routes/auth.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };

// ---- the password rules and the hash
ok(passwordProblem('short1') !== null, 'too short');
ok(passwordProblem('password123') !== null, 'a common password');
ok(passwordProblem('aaaaaaaaaaaa') !== null, 'one repeated character');
ok(passwordProblem('janedoe-2026!', 'janedoe@firm.com') !== null, 'contains the part before the @');
ok(passwordProblem('x'.repeat(129)) !== null, 'too long');
eq(passwordProblem('violet-anchor-724', 'janedoe@firm.com'), null, 'a good one');
const h1 = await hashPassword('violet-anchor-724'), h2 = await hashPassword('violet-anchor-724');
ok(h1 !== h2, 'a fresh salt each time');
ok(/^pbkdf2-sha256\$100000\$/.test(h1) && !h1.includes('violet'), 'the stored text never contains the password');
ok(await checkPassword('violet-anchor-724', h1) && !(await checkPassword('violet-anchor-725', h1)), 'right and wrong');
ok(!(await checkPassword('x', 'garbage')) && !(await checkPassword('x', '')) && !(await checkPassword('x', 'pbkdf2-sha256$99999999$a$b')), 'a malformed or absurd stored value is a plain no');

// ---- a D1-shaped wrapper over SQLite
const raw = new DatabaseSync(':memory:');
for (const f of ['0001_schema.sql', '0002_network.sql', '0006_passwords.sql']) raw.exec(readFileSync(new URL(`../migrations/${f}`, import.meta.url), 'utf8'));
const plainRow = (r) => (r ? { ...r } : r);
class Stmt {
  constructor(sql) { this.sql = sql; this.args = []; }
  bind(...a) { this.args = a.map((x) => (typeof x === 'boolean' ? Number(x) : x === undefined ? null : x)); return this; }
  all() { return { results: raw.prepare(this.sql).all(...this.args).map(plainRow) }; }
  first() { return plainRow(raw.prepare(this.sql).get(...this.args)) ?? null; }
  run() { const r = raw.prepare(this.sql).run(...this.args); return { meta: { last_row_id: Number(r.lastInsertRowid), changes: r.changes } }; }
}
const db = { prepare: (sql) => new Stmt(sql), batch: async (list) => list.map((s) => (/^\s*(SELECT|WITH)/i.test(s.sql) || /RETURNING/i.test(s.sql) ? s.all() : s.run())) };
const env = { DB: db, SITE_ORIGIN: 'https://lawdb.ai', DEV_ECHO_LINK: '1', ADMIN_EMAILS: 'boss@lawdb.ai' };
const exec = (p) => { p.catch(() => {}); };
let ipN = 0;
const post = (path, body, { ip, cookie } = {}) => new Request(`https://lawdb.ai/api/auth/${path}`, { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip || `10.0.0.${++ipN}`, ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) });
const call = async (fn, request) => { try { const res = await fn({ request, env, url: new URL(request.url), exec }); return { status: res.status, body: await res.json(), cookie: (res.headers.get('set-cookie') || '').split(';')[0] }; } catch (e) { return { status: e.status || 500, body: { error: e.message } }; } };
const tokenOf = (link) => new URLSearchParams(link.split('#')[1]).get('token');
const count = (sql, ...a) => raw.prepare(sql).get(...a).n;

// ---- Create account: nothing exists until the link is opened
let r = await call(auth.requestLink, post('request-link', { email: 'jane@example.com', signup: true, password: 'short' }));
eq(r.status, 422, 'a weak password is refused at once'); ok(/at least 10/.test(r.body.error), 'and says why');
eq(count('SELECT COUNT(*) AS n FROM users'), 0, 'no account from a refused password');
r = await call(auth.requestLink, post('request-link', { email: 'jane@example.com', signup: true, password: 'violet-anchor-724' }));
eq(r.status, 200, 'a good password is accepted'); ok(r.body.dev_link, 'a link is sent');
eq(count('SELECT COUNT(*) AS n FROM users'), 0, 'still no account until the link is opened');
eq((await call(auth.login, post('login', { email: 'jane@example.com', password: 'violet-anchor-724' }))).status, 401, 'cannot sign in before confirming the email');
const hashed = raw.prepare('SELECT pw_hash FROM login_tokens').get().pw_hash;
ok(hashed && !hashed.includes('violet'), 'the password is held only as a hash');
r = await call(auth.verify, post('verify', { token: tokenOf(r.body.dev_link) }));
eq(r.status, 200, 'the link creates the account'); ok(r.cookie.includes('lawdb_session'), 'and signs the person in');
ok(raw.prepare("SELECT password_hash FROM users WHERE email = 'jane@example.com'").get().password_hash.startsWith('pbkdf2-sha256$'), 'with their password saved');

// ---- signing in
r = await call(auth.login, post('login', { email: 'Jane@Example.com ', password: 'violet-anchor-724' }));
eq(r.status, 200, 'the right password signs in (the email is not case sensitive)'); ok(r.cookie.includes('lawdb_session'), 'a session cookie');
const wrong = await call(auth.login, post('login', { email: 'jane@example.com', password: 'violet-anchor-000' }));
const unknown = await call(auth.login, post('login', { email: 'nobody@example.com', password: 'violet-anchor-724' }));
eq(wrong.status, 401, 'a wrong password'); eq(unknown.status, 401, 'an unknown email');
eq(wrong.body, unknown.body, 'the same words for both, so addresses are not given away');
eq((await call(auth.login, post('login', { email: 'jane@example.com', password: '' }))).status, 401, 'no password');

// ---- an account made with the email link has no password, and says nothing different
raw.prepare("INSERT INTO users (email) VALUES ('linkonly@example.com')").run();
eq((await call(auth.login, post('login', { email: 'linkonly@example.com', password: 'violet-anchor-724' }))).body, wrong.body, 'no password set: the same answer');
raw.prepare("UPDATE users SET disabled = 1 WHERE email = 'jane@example.com'").run();
eq((await call(auth.login, post('login', { email: 'jane@example.com', password: 'violet-anchor-724' }))).status, 403, 'a disabled account cannot sign in');
raw.prepare("UPDATE users SET disabled = 0 WHERE email = 'jane@example.com'").run();

// ---- the lock-out
raw.exec('DELETE FROM login_attempts');
const ip = '203.0.113.9';
for (let i = 0; i < 8; i++) eq((await call(auth.login, post('login', { email: 'jane@example.com', password: 'wrong-guess-' + i }, { ip }))).status, 401, 'try ' + i);
r = await call(auth.login, post('login', { email: 'jane@example.com', password: 'violet-anchor-724' }, { ip: '203.0.113.77' }));
eq(r.status, 429, 'after 8 wrong tries even the right password is held back, from any address');
ok(count("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'login.locked'") >= 1, 'and the lock-out is in the activity log');
eq((await call(auth.login, post('login', { email: 'other@example.com', password: 'x1234567890' }, { ip: '203.0.113.78' }))).status, 401, 'other addresses are not affected');
raw.exec("DELETE FROM login_attempts");

// ---- nobody can take over an existing account by knowing its email address
r = await call(auth.requestLink, post('request-link', { email: 'jane@example.com', signup: true, password: 'attacker-pass-9999' }));
eq(r.status, 200, 'looks the same from outside'); eq(raw.prepare('SELECT pw_hash FROM login_tokens ORDER BY rowid DESC LIMIT 1').get().pw_hash, null, 'the attacker\'s password is not even kept');
await call(auth.verify, post('verify', { token: tokenOf(r.body.dev_link) }));
eq((await call(auth.login, post('login', { email: 'jane@example.com', password: 'attacker-pass-9999' }))).status, 401, 'the attacker\'s password does not work');
eq((await call(auth.login, post('login', { email: 'jane@example.com', password: 'violet-anchor-724' }))).status, 200, 'the real password still does');

// ---- admins: the same list decides, and only after the email is confirmed
r = await call(auth.requestLink, post('request-link', { email: 'boss@lawdb.ai', signup: true, password: 'violet-anchor-724' }));
eq(count("SELECT COUNT(*) AS n FROM users WHERE email = 'boss@lawdb.ai'"), 0, 'no account, so no admin, from a password alone');
r = await call(auth.verify, post('verify', { token: tokenOf(r.body.dev_link) }));
eq(r.body.user.role, 'admin', 'an address on ADMIN_EMAILS is an admin once the link is opened');
raw.prepare("INSERT INTO users (email, role, password_hash) VALUES ('ex@lawdb.ai', 'admin', ?)").run(await hashPassword('violet-anchor-724'));
eq((await call(auth.login, post('login', { email: 'ex@lawdb.ai', password: 'violet-anchor-724' }))).body.user.role, 'member', 'taken off ADMIN_EMAILS: signing in with a password does not keep admin');

// ---- Forgot password
const before = count('SELECT COUNT(*) AS n FROM login_tokens');
r = await call(auth.requestLink, post('request-link', { email: 'ghost@example.com', signup: true, reset: true }));
eq(r.status, 200, 'an unknown address looks the same'); eq(count('SELECT COUNT(*) AS n FROM login_tokens'), before, 'but no link is made');
r = await call(auth.requestLink, post('request-link', { email: 'jane@example.com', reset: true }));
ok(r.body.dev_link, 'a known address gets a link');
r = await call(auth.verify, post('verify', { token: tokenOf(r.body.dev_link) }));
eq(r.body.reset, true, 'which leads to the new-password screen');

// ---- change a password (signed in)
const cookie = r.cookie;
eq((await call(auth.setPassword, post('password', { password: 'brand-new-secret-55' }))).status, 401, 'you must be signed in');
eq((await call(auth.setPassword, post('password', { current: 'nope-nope-nope', password: 'brand-new-secret-55' }, { cookie }))).status, 403, 'the current password must be right');
eq((await call(auth.setPassword, post('password', { current: 'violet-anchor-724', password: 'short' }, { cookie }))).status, 422, 'the new one must be strong');
r = await call(auth.setPassword, post('password', { current: 'violet-anchor-724', password: 'brand-new-secret-55' }, { cookie }));
eq(r.status, 200, 'changed'); ok(r.cookie.includes('lawdb_session') && r.cookie !== cookie, 'a new session replaces the old ones');
eq((await call(auth.login, post('login', { email: 'jane@example.com', password: 'violet-anchor-724' }))).status, 401, 'the old password stops working');
eq((await call(auth.login, post('login', { email: 'jane@example.com', password: 'brand-new-secret-55' }))).status, 200, 'the new one works');
eq((await call(auth.me, new Request('https://lawdb.ai/api/auth/me', { headers: { cookie } }))).body.user, null, 'the old session is gone');
// a person who signed up with the email link can set a first password without a current one
raw.prepare("INSERT INTO users (email) VALUES ('first@example.com')").run();
const uid = raw.prepare("SELECT id FROM users WHERE email = 'first@example.com'").get().id;
raw.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, datetime('now','+1 day'))").run(await (async () => { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('a'.repeat(64))); return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join(''); })(), uid);
eq((await call(auth.setPassword, post('password', { password: 'violet-anchor-881' }, { cookie: '__Host-lawdb_session=' + 'a'.repeat(64) }))).status, 200, 'a first password needs no current one');

// ---- nothing in the database or the log holds a plain password
const dump = JSON.stringify(raw.prepare('SELECT * FROM audit_log').all()) + JSON.stringify(raw.prepare('SELECT * FROM users').all());
ok(!/violet-anchor|brand-new-secret|violet-anchor-881|attacker-pass/.test(dump), 'no password in the users table or the activity log');
console.log(`passwords: ${n} checks ok`);
