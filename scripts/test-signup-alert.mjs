// Tests that a new account emails the owners once (admins + NOTIFY_EMAILS), never mails the new person's own address as an alert, and that NOTIFY_EMAILS grants no admin rights.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { welcomeOnce } from '../src/lib/oauth.js';
import { adminEmails, alertEmails } from '../src/lib/auth.js';

let n = 0; const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const raw = new DatabaseSync(':memory:');
for (const f of readdirSync(new URL('../migrations/', import.meta.url)).filter((x) => x.endsWith('.sql')).sort()) raw.exec(readFileSync(new URL(`../migrations/${f}`, import.meta.url), 'utf8'));
const plain = (r) => (r ? { ...r } : r);
class Stmt {
  constructor(sql) { this.sql = sql; this.args = []; }
  bind(...a) { this.args = a.map((x) => (x === undefined ? null : x)); return this; }
  all() { return { results: raw.prepare(this.sql).all(...this.args).map(plain) }; }
  first() { return plain(raw.prepare(this.sql).get(...this.args)) ?? null; }
  run() { const r = raw.prepare(this.sql).run(...this.args); return { meta: { last_row_id: Number(r.lastInsertRowid), changes: r.changes } }; }
}
const env = { DB: { prepare: (s) => new Stmt(s) }, DEV_ECHO_LINK: '1', ADMIN_EMAILS: 'info@lawdb.test', NOTIFY_EMAILS: ' Owner@Example.test ,info@lawdb.test' };
const pending = [];
const exec = (p) => pending.push(p);
const mails = () => raw.prepare("SELECT entity_id AS to_, detail FROM audit_log WHERE action = 'mail.dev' ORDER BY id").all().map((r) => ({ to: r.to_, subject: JSON.parse(r.detail).subject }));

eq([...alertEmails(env)].sort(), ['info@lawdb.test', 'owner@example.test'], 'alerts go to the admins plus NOTIFY_EMAILS, lower-cased, no duplicates');
eq([...adminEmails(env)], ['info@lawdb.test'], 'NOTIFY_EMAILS grants no admin rights');

const u = raw.prepare("INSERT INTO users (email) VALUES ('new@person.test') RETURNING id, email").get();
await welcomeOnce(env, exec, 'https://lawdb.ai', { ...u }, 'Newby');
await Promise.all(pending.splice(0));
let m = mails();
eq(m.length, 2, 'a new account sends two emails: the welcome and one owner alert');
eq(m.find((x) => x.to === 'new@person.test').subject.startsWith('Welcome'), true, 'the person gets a welcome');
const alert = m.find((x) => x.to !== 'new@person.test');
eq(alert.to.split(',').sort(), ['info@lawdb.test', 'owner@example.test'], 'the alert reaches both owner addresses');
eq(alert.subject, 'New LawDB sign-up: new@person.test', 'and names the new account');

raw.exec("DELETE FROM audit_log WHERE action = 'mail.dev'");
await welcomeOnce(env, exec, 'https://lawdb.ai', { ...u }, 'Newby');
await Promise.all(pending.splice(0));
eq(mails().length, 0, 'signing in again sends nothing more');

raw.exec("DELETE FROM audit_log WHERE action = 'mail.dev'");
const o = raw.prepare("INSERT INTO users (email) VALUES ('owner@example.test') RETURNING id, email").get();
await welcomeOnce(env, exec, 'https://lawdb.ai', { ...o }, '');
await Promise.all(pending.splice(0));
m = mails();
eq(m.some((x) => x.subject.startsWith('New LawDB sign-up') && x.to.split(',').includes('owner@example.test')), false, 'an owner signing up is not alerted about themselves');

console.log(`sign-up alert tests: ${n} passed`);
