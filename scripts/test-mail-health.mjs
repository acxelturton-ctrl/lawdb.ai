// The hourly email-key check (src/lib/mail-health.js): missing key, rejected key, unverified sender, recovery, and what the admin Overview shows.
//   node --no-warnings scripts/test-mail-health.mjs
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { checkMail, mailHealth, mailBroken } from '../src/lib/mail-health.js';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };

const db = new DatabaseSync(':memory:');
db.exec("CREATE TABLE audit_log (id INTEGER PRIMARY KEY, at TEXT DEFAULT (datetime('now')), actor_user_id INTEGER, actor_email TEXT, action TEXT, entity TEXT, entity_id TEXT, detail TEXT)");
const d1 = { prepare(sql) { const st = db.prepare(sql); let a = []; const o = { bind(...x) { a = x; return o; }, async first() { return st.get(...a) ?? null; }, async run() { st.run(...a); return {}; } }; return o; } };
const res = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
// a pretend Brevo: `plan` says how each address answers
const brevo = (plan) => async (url, init) => {
  assert.ok(init.headers['api-key'], 'the key is sent as a header');
  assert.ok(!String(url).includes('key'), 'the key is never in the address');
  const path = String(url).replace('https://api.brevo.com/v3', '');
  const r = plan[path];
  if (r instanceof Error) throw r;
  return r || res(404, {});
};
const env = (extra = {}) => ({ DB: d1, BREVO_API_KEY: 'xkeysib-test', MAIL_FROM_EMAIL: 'info@lawdb.ai', ...extra });
const good = { '/account': res(200, {}), '/senders': res(200, { senders: [{ email: 'info@lawdb.ai', active: true }] }) };

eq(await checkMail(env({ BREVO_API_KEY: '' }), brevo(good)), { ok: false, error: 'BREVO_API_KEY secret is missing or empty' }, 'missing key');
eq(await checkMail(env({ BREVO_API_KEY: '  ' }), brevo(good)), { ok: false, error: 'BREVO_API_KEY secret is missing or empty' }, 'blank key');
eq((await checkMail(env(), brevo(good))).ok, true, 'good key and sender');
eq((await checkMail(env({ DEV_ECHO_LINK: '1', BREVO_API_KEY: '' }), brevo({}))).ok, true, 'local development is never a failure');
ok(/rejected the API key/.test((await checkMail(env(), brevo({ '/account': res(401, {}) }))).error), 'rejected key');
ok(/HTTP 500/.test((await checkMail(env(), brevo({ '/account': res(500, {}) }))).error), 'Brevo down');
ok(/Could not reach Brevo/.test((await checkMail(env(), brevo({ '/account': new Error('boom') }))).error), 'network error');
ok(/not active/.test((await checkMail(env(), brevo({ ...good, '/senders': res(200, { senders: [{ email: 'info@lawdb.ai', active: false }] }) }))).error), 'inactive sender');
const noSender = { '/account': res(200, {}), '/senders': res(200, { senders: [] }) };
ok(/not a verified sender/.test((await checkMail(env(), brevo({ ...noSender, '/senders/domains': res(200, { domains: [] }) }))).error), 'unknown sender, no domain');
eq((await checkMail(env(), brevo({ ...noSender, '/senders/domains': res(200, { domains: [{ domain_name: 'lawdb.ai', authenticated: true }] }) }))).ok, true, 'sender allowed through an authenticated domain');
ok(/not a verified sender/.test((await checkMail(env(), brevo({ ...noSender, '/senders/domains': res(200, { domains: [{ domain_name: 'lawdb.ai', authenticated: false }] }) }))).error), 'unauthenticated domain');
eq((await checkMail(env(), brevo({ '/account': res(200, {}), '/senders': res(403, {}) }))).ok, true, 'a key that cannot list senders is not a failure');

// the hourly job and the banner
eq(await mailBroken(env()), null, 'nothing checked yet: no banner');
await mailHealth(env({ BREVO_API_KEY: '' }), brevo(good));
eq((await mailBroken(env())).error, 'BREVO_API_KEY secret is missing or empty', 'a failed check shows the banner');
await mailHealth(env({ BREVO_API_KEY: '' }), brevo(good));
eq(db.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'mail.health_failed'").get().n, 2, 'every failing hour is logged');
await mailHealth(env(), brevo(good));
eq(await mailBroken(env()), null, 'a good check clears the banner');
eq(db.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'mail.health_ok'").get().n, 1, 'the recovery is logged once');
await mailHealth(env(), brevo(good));
eq(db.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'mail.health_ok'").get().n, 1, 'good checks are not logged again');
ok(!JSON.stringify(db.prepare('SELECT detail FROM audit_log').all()).includes('xkeysib'), 'the key is never written to the log');

console.log(`mail health: ${n} checks passed`);
