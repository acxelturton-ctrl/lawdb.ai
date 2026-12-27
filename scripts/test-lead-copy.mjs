// Tests that every form submission is saved, goes to the right firm owners, and also reaches the site's admin(s) (src/routes/public.js createLead), on a real in-memory SQLite database.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import * as pub from '../src/routes/public.js';
import { listLeads } from '../src/routes/admin.js';
import { leadAdminCopyEmail } from '../src/lib/email.js';
import { LEAD_SCRIPT } from '../src/render/firm-chunks.generated.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const raw = new DatabaseSync(':memory:');
for (const f of readdirSync(new URL('../migrations/', import.meta.url)).filter((x) => x.endsWith('.sql')).sort()) raw.exec(readFileSync(new URL(`../migrations/${f}`, import.meta.url), 'utf8'));
const plain = (r) => (r ? { ...r } : r);
class Stmt {
  constructor(sql) { this.sql = sql; this.args = []; }
  bind(...a) { this.args = a.map((x) => (typeof x === 'boolean' ? Number(x) : x === undefined ? null : x)); return this; }
  all() { return { results: raw.prepare(this.sql).all(...this.args).map(plain) }; }
  first() { return plain(raw.prepare(this.sql).get(...this.args)) ?? null; }
  run() { const r = raw.prepare(this.sql).run(...this.args); return { meta: { last_row_id: Number(r.lastInsertRowid), changes: r.changes } }; }
}
const db = { prepare: (sql) => new Stmt(sql), batch: async (l) => l.map((s) => s.run()) };
const pending = [];
const exec = (p) => pending.push(p);
const send = async (env, body) => {
  const res = await pub.createLead({ request: new Request('http://localhost/api/leads', { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': '1.2.3.' + Math.floor(Math.random() * 250) }, body: JSON.stringify(body) }), env, url: new URL('http://localhost/api/leads'), exec });
  await Promise.all(pending.splice(0));
  last = await res.json();
  return res.status;
};
let last;
const mails = () => raw.prepare("SELECT entity_id AS to_, detail FROM audit_log WHERE action = 'mail.dev' ORDER BY id").all().map((r) => ({ to: r.to_, subject: JSON.parse(r.detail).subject }));
const clear = () => raw.exec("DELETE FROM audit_log WHERE action = 'mail.dev'");

raw.prepare('INSERT INTO users (id, email) VALUES (1, ?)').run('owner@claimed.test');
for (const [slug, name] of [['claimed-law', 'Claimed Law'], ['unclaimed-law', 'Unclaimed Law']]) raw.prepare('INSERT INTO firms (slug, name, city, state, data, about, status) VALUES (?,?,?,?,?,?,?)').run(slug, name, 'Miami', 'FL', '{}', 'x', 'live');
raw.prepare("INSERT INTO firm_members (user_id, firm_slug, status, contact_name) VALUES (1, 'claimed-law', 'approved', 'Pat')").run();
const env = { DB: db, DEV_ECHO_LINK: '1', ADMIN_EMAILS: 'info@lawdb.test, boss@lawdb.test', SITE_ORIGIN: 'https://lawdb.ai' };

// a general contact form: saved, copied to the admins
eq(await send(env, { form: 'contact', name: 'Casey', email: 'casey@example.com', message: 'Hello there' }), 201, 'a contact form is accepted');
eq(raw.prepare('SELECT COUNT(*) AS n FROM leads').get().n, 1, 'and saved');
let m = mails();
eq(m.length, 1, 'one email goes out');
ok(m[0].to.includes('info@lawdb.test') && m[0].to.includes('boss@lawdb.test'), 'to every admin address');
eq(m[0].subject, 'New contact form', 'with a plain subject');

// a consultation form on a firm nobody manages: saved, copied to the admins, nobody else emailed
clear();
await send(env, { form: 'firm-profile', firm: 'unclaimed-law', name: 'Lee', email: 'lee@example.com', phone: '3055550100', message: 'I need a lawyer' });
m = mails();
eq(m.length, 1, 'an unclaimed firm: only the admin copy');
eq(m[0].subject, 'Please pass on: a message for Unclaimed Law', 'which asks for the message to be passed on');
eq(last.notified, false, 'and the page is told that the firm was not');
eq(raw.prepare("SELECT firm_slug FROM leads WHERE email = 'lee@example.com'").get().firm_slug, 'unclaimed-law', 'and the lead is attached to the firm');

// a consultation form on a claimed firm: the owner is emailed and the admins get a copy that says so
clear();
await send(env, { form: 'firm-profile', firm: 'claimed-law', name: 'Sam', email: 'sam@example.com', message: 'Please call me' });
m = mails();
eq(m.length, 2, 'a claimed firm: the owner and the admins');
ok(m.some((x) => x.to === 'owner@claimed.test' && /New inquiry for Claimed Law/.test(x.subject)), 'the owner is told');
ok(m.some((x) => x.to.includes('info@lawdb.test') && x.subject === 'New inquiry for Claimed Law'), 'the admins get an ordinary copy');
eq(last.notified, true, 'and the page is told that the firm was');

// no admin configured: nothing extra
clear();
await send({ ...env, ADMIN_EMAILS: '' }, { form: 'contact', name: 'Kim', email: 'kim@example.com', message: 'Hi again' });
eq(mails().length, 0, 'no admin address, no copy');

// a robot is still ignored, and spam reports and waiting-list entries keep their own emails
clear();
await send(env, { form: 'contact', name: 'Bot', email: 'bot@example.com', botcheck: '1' });
eq(mails().length, 0, 'the hidden field still stops robots');
await send(env, { form: 'report-listing', name: 'Pat', email: 'pat@example.com', reportedFirm: 'claimed-law', reason: 'closed' });
m = mails();
eq(m.length, 1, 'a report goes to the admins once, not twice');

// a firm only the admin manages counts as nobody; a Featured firm with its own inquiry address is told
raw.prepare('INSERT INTO users (id, email) VALUES (2, ?)').run('boss@lawdb.test');
for (const [slug, feat, mail] of [['admin-law', 0, null], ['feat-law', 1, 'intake@feat.test']]) raw.prepare("INSERT INTO firms (slug, name, city, state, data, about, status, featured, inquiry_email) VALUES (?,?,'Miami','FL',?,'x','live',?,?)").run(slug, slug, '{"phone":"(305) 555-0100"}', feat, mail);
raw.prepare("INSERT INTO firm_members (user_id, firm_slug, status, contact_name) VALUES (2, 'admin-law', 'approved', 'Boss')").run();
await send(env, { form: 'firm-profile', firm: 'admin-law', name: 'Ann', email: 'ann@example.com', message: 'Hi' });
eq(last.notified, false, 'a firm only the admin manages has not been told');
await send(env, { form: 'firm-profile', firm: 'feat-law', name: 'Fay', email: 'fay@example.com', message: 'Hi' });
eq(last.notified, true, 'a Featured firm with an inquiry address has');
await send(env, { form: 'contact', name: 'Zed', email: 'zed@example.com', message: 'Hi' });
ok(!('notified' in last), 'a message to LawDB itself says nothing about a firm');

// the email to the admin: the whole message and the firm's phone, with what people typed escaped
const mail = leadAdminCopyEmail('https://lawdb.ai', { form: 'firm-profile', firmName: 'A <Law>', firmSlug: 'a', firmPhone: '(305) 555-0100', passOn: true, ownersNotified: 0, name: 'Pat', email: 'p@example.com', phone: '1', message: '<b>x</b>' });
ok(['has not been told', '(305) 555-0100', 'p@example.com'].every((v) => mail.text.includes(v) && mail.html.includes(v)) && !/<b>x|<Law>/.test(mail.html), 'it carries the message and the phone number, escaped');

// the admin's Leads list: "Needs passing on"
raw.prepare("UPDATE users SET role = 'admin' WHERE id = 2").run();
const { sha256Hex } = await import('../src/lib/crypto.js');
const list = async (q) => {
  const url = new URL('https://lawdb.ai/api/admin/leads?limit=100' + q);
  return (await listLeads({ request: new Request(url, { headers: { cookie: '__Host-lawdb_session=' + 'a'.repeat(64) } }), env, url })).json();
};
raw.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, 2, datetime('now', '+1 day'))").run(await sha256Hex('a'.repeat(64)));
let l = await list('&passOn=1');
eq(l.leads.map((x) => x.email).sort(), ['ann@example.com', 'lee@example.com'], 'only the messages nobody was told about');
eq(l.leads.find((x) => x.email === 'ann@example.com').firmPhone, '(305) 555-0100', 'with the firm\'s phone number');
raw.prepare("UPDATE leads SET status = 'contacted' WHERE email = 'lee@example.com'").run();
l = await list('&passOn=1'); eq(l.leads.length, 1, 'and marked contacted, one leaves the list');
l = await list('&status=new'); ok(l.leads.length > 1 && l.leads.some((x) => !x.passOn), 'the other filters still work');

// what the person reads: the live form, run against each answer the server can give
const code = LEAD_SCRIPT.replace(/<\/?script>/g, '').replaceAll('{{NAME}}', 'Sample Law').replaceAll('{{SLUG}}', 'sample-law');
const sendForm = async (own, copy) => {
  let submit; const status = { style: {} }, btn = {}, field = { style: {}, value: 'x' };
  const form = { name: field, email: field, phone: field, message: field, botcheck: {}, addEventListener: (_, f) => { submit = f; }, querySelectorAll: () => [field] };
  const answer = (a) => (a === null ? Promise.reject(new Error('offline')) : Promise.resolve({ ok: a.status < 300, json: async () => a.body }));
  new Function('document', 'FormData', 'fetch', 'location', code)({ getElementById: (id) => (id.startsWith('leadForm') ? form : id.startsWith('leadStatus') ? status : btn) }, class {}, (u) => answer(u === '/api/leads' ? own : copy), { pathname: '/samplelaw' });
  submit({ preventDefault() {} }); await new Promise((r) => setTimeout(r, 5));
  return { said: status.textContent, sent: field.style.display === 'none', again: btn.disabled === false };
};
const good = { status: 200, body: { success: true } }, saved = (notified) => ({ status: 201, body: { ok: true, notified } });
const told = await sendForm(saved(true), good), nobody = await sendForm(saved(false), null), only = await sendForm(null, good), none = await sendForm({ status: 500, body: {} }, null);
ok(told.sent && /Sample Law has been notified\./.test(told.said), 'the firm was told: the person reads that');
ok(nobody.sent && /we will pass your message on/.test(nobody.said) && !/notified/.test(nobody.said), 'nobody was told: the person reads that LawDB will pass it on, even if the outside copy fails');
ok(only.sent && /We will pass it on to Sample Law/.test(only.said) && !none.sent && none.again, 'only the outside copy worked: no promise about the firm; nothing worked: try again');
ok(!/will be in touch soon/.test(LEAD_SCRIPT), 'nothing promises that a firm will be in touch');

console.log(`lead copy: ok (${n} checks)`);
