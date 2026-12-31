// Calls booked on a firm's page (src/lib/calls.js, src/lib/call-text.js, src/lib/pay.js, src/routes/calls.js, your-call.html/js, firm-call.js):
//   node --no-warnings scripts/test-calls.mjs
// Runs the real code on a real in-memory database built from the migrations. Time is passed in, so a week of reminders runs in a moment.
import { readFileSync } from 'node:fs';
import * as C from '../src/lib/calls.js';
import * as P from '../src/lib/pay.js';
import * as B from '../src/lib/call-times.js';
import { bookingRow } from '../src/render/booking.js';
import { firmMail, personMail, adminHeldMail } from '../src/lib/call-text.js';
import { readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

function makeDb() {
  const raw = new DatabaseSync(':memory:');
  raw.exec('PRAGMA foreign_keys = ON');
  for (const f of readdirSync(new URL('../migrations/', import.meta.url)).filter((x) => x.endsWith('.sql')).sort()) raw.exec(readFileSync(new URL(`../migrations/${f}`, import.meta.url), 'utf8'));
  const plain = (r) => (r ? { ...r } : r);
  class Stmt {
    constructor(sql) { this.sql = sql; this.args = []; }
    bind(...a) { this.args = a.map((x) => (x === undefined ? null : x)); return this; }
    async all() { return { results: raw.prepare(this.sql).all(...this.args).map(plain) }; }
    async first() { return plain(raw.prepare(this.sql).get(...this.args)) ?? null; }
    async run() { const r = raw.prepare(this.sql).run(...this.args); return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }; }
    sync() { const r = raw.prepare(this.sql); return /returning|^\s*select/i.test(this.sql) ? { results: r.all(...this.args).map(plain), meta: {} } : { meta: { changes: Number(r.run(...this.args).changes) } }; }
  }
  return { raw, d1: { prepare: (sql) => new Stmt(sql), batch: async (list) => { raw.exec('BEGIN'); try { const out = list.map((x) => x.sync()); raw.exec('COMMIT'); return out; } catch (e) { raw.exec('ROLLBACK'); throw e; } } } };
}

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const fails = async (fn) => { try { await fn(); return null; } catch (e) { return e.status || e; } };
const HOUR = 3600e3, DAY = 24 * HOUR, TO = 'America/New_York', ORIGIN = 'https://lawdb.ai';

// ---------------------------------------------------------------- the rules that need no database
ok(['2027-01-01', '2027-01-18', '2027-02-15', '2027-05-31', '2027-07-04', '2027-07-05', '2027-09-06', '2027-11-11', '2027-11-25'].every((d) => B.isHoliday(d)) && B.isHoliday('2026-12-25') && !B.isHoliday('2026-12-24') && !B.isHoliday('2027-07-01'), 'the federal holidays fall on the right days');
ok(B.tzOf('FL') === 'America/New_York' && B.tzOf('FL', 30.16, -85.66) === 'America/Chicago' && B.tzOf('AZ') === 'America/Phoenix' && B.tzOf('CA') === 'America/Los_Angeles', 'a firm\'s times are in its own time zone, in states with two as well');
const by = (a, b) => C.confirmBy(new Date(a), new Date(b), TO).toISOString();
ok(by('2027-01-05T15:00:00Z', '2027-01-08T18:00:00Z') === '2027-01-06T15:00:00.000Z', 'a firm has 24 hours to confirm');
ok(by('2027-01-08T23:00:00Z', '2027-01-14T18:00:00Z') === '2027-01-11T23:00:00.000Z', 'a weekend does not count: Friday 6 pm gives until Monday 6 pm');
ok(by('2027-01-05T15:00:00Z', '2027-01-06T15:00:00Z') === '2027-01-06T13:00:00.000Z' && by('2027-01-05T15:00:00Z', '2027-01-05T18:00:00Z') === '2027-01-05T16:30:00.000Z', 'never later than two hours before the call, and halfway for a call that is close');
ok(JSON.stringify(P.cleanPay(['flat', 'free'])) === '["free","flat"]' && (await fails(() => P.cleanPay(['cash']))) === 422 && (await fails(() => P.cleanPay('free'))) === 422 && P.payOf('x').length === 0 && P.payOf(['aid', 'nope']).join() === 'aid', 'payment options are a known list');
ok(Object.keys(P.WANTS).join() === 'free,aid,win,flat,plan,regular,unsure', 'a person can also say they pay a regular rate, or are not sure');
ok((await fails(() => C.cleanSetup({ on: true, windows: [] }, P.cleanPay))) === 422, 'bookings switched on with no day chosen are refused');
ok(C.cleanSetup({ on: false, pay: ['free'] }, P.cleanPay).on === undefined && C.cleanSetup({ on: false, pay: [] }, P.cleanPay) === null && C.cleanSetup(null, P.cleanPay) === null, 'a form left alone stores nothing');

// ---------------------------------------------------------------- the firms and the people
const { raw: sql, d1 } = makeDb();
sql.exec(`INSERT INTO firms (slug, name, city, state, featured, data, status) VALUES
  ('f1', 'Smith & Co, Attorneys', 'Tampa', 'FL', 0, '{"caseTypes":["family"],"phone":"416-555-0101"}', 'live'),
  ('f2', 'Other Firm', 'Tampa', 'FL', 0, '{"caseTypes":["family","wills"]}', 'live'),
  ('f3', 'Paid Firm', 'Miami', 'FL', 1, '{"caseTypes":["family"]}', 'live'),
  ('f4', 'Nobody Manages', 'Tampa', 'FL', 0, '{"caseTypes":["family"]}', 'live'),
  ('f5', 'West Firm', 'Los Angeles', 'CA', 0, '{"caseTypes":["family"]}', 'live')`);
sql.exec("INSERT INTO users (email) VALUES ('owner@smith.example'), ('second@smith.example'), ('owner@other.example'), ('owner@paid.example'), ('owner@west.example')");
sql.exec("INSERT INTO firm_members (user_id, firm_slug, status, contact_name) VALUES (1, 'f1', 'approved', 'O'), (2, 'f1', 'approved', 'S'), (3, 'f2', 'approved', 'O'), (4, 'f3', 'approved', 'P'), (5, 'f5', 'approved', 'W')");
const env = { DB: d1, SITE_ORIGIN: ORIGIN, ADMIN_EMAILS: 'admin@example.com' };
const sent = [], mail = async (m) => { sent.push(m); };
const take = () => sent.splice(0);
const NOW = new Date('2027-01-05T15:00:00Z'); // Tuesday, 10:00 in Tampa
const ctx = (now = NOW) => ({ origin: ORIGIN, mail, now });
const hours = { on: true, windows: [{ day: 2, from: '13:00', to: '16:00' }, { day: 4, from: '13:00', to: '16:00' }], minutes: 15, noticeHours: 24, perDay: 3 };
const pat = (n = 1, over = {}) => ({ name: `Pat Lee${n}`, email: `pat${n}@example.com`, phone: '416 555 0142', area: 'family', pay: 'free', about: 'We separated in May and need a parenting plan.', ...over });

ok(await C.callsOf(env, 'f1', { now: NOW }) === null && (await fails(() => C.book(env, 'f1', pat(), ctx()))) === 409, 'a firm that has not chosen its hours takes no bookings');
ok((await fails(() => C.saveCalls(env, null, 'f1', { on: true }))) === 422 && (await fails(() => C.saveCalls(env, null, 'f1', { on: true, windows: [] }))) === 422, 'bookings cannot be on with no hours');
for (const s of ['f1', 'f2', 'f3', 'f4', 'f5']) await C.saveCalls(env, null, s, hours);
sql.exec("UPDATE firms SET data = json_set(data, '$.pay', json('[\"free\",\"flat\"]')) WHERE slug = 'f1'");
const open = await C.callsOf(env, 'f1', { now: NOW });
ok(open.minutes === 15 && open.kind === 'phone' && open.pay.join() === 'free,flat' && open.days[0].day === '2027-01-07' && open.days[0].times[0] === '2027-01-07T18:00:00.000Z' && open.days[0].times.length === 12, 'a Basic firm with hours has its times open: with a day\'s notice, this afternoon is too soon and Thursday is not');
ok(open.days.every((d) => ['2', '4'].includes(String(new Date(d.day + 'T12:00:00Z').getUTCDay()))), 'only the days the firm chose');
ok(await C.callsOf(env, 'f4', { now: NOW }) === null, 'a firm nobody manages takes no bookings: there is no one to tell');
sql.exec("UPDATE firms SET featured = 1, inquiry_email = 'desk@nobody.example' WHERE slug = 'f4'");
ok((await C.callsOf(env, 'f4', { now: NOW })) !== null, 'unless it is Featured with an address for its inquiries');
sql.exec("UPDATE firms SET featured = 0, inquiry_email = NULL WHERE slug = 'f4'");
const xmas = await C.callsOf(env, 'f1', { now: new Date('2026-12-28T15:00:00Z') });
ok(!xmas.days.some((d) => d.day === '2027-01-01'), 'nothing on a holiday');

// ---------------------------------------------------------------- booking
const T1 = open.days[0].times[0], T2 = open.days[0].times[1], T3 = open.days[0].times[2], T4 = open.days[0].times[3];
for (const [label, over] of Object.entries({ 'no name': { name: '' }, 'a phone number with no area code': { phone: '555 0142' }, 'a phone number that is words': { phone: 'call me maybe please' }, 'an email that is not one': { email: 'nope' } })) ok((await fails(() => C.book(env, 'f1', { ...pat(), start: T1, ...over }, ctx()))) === 422, `rejected: ${label}`);
ok((await fails(() => C.book(env, 'f1', { ...pat(), start: '2027-01-07T18:05:00.000Z' }, ctx()))) === 409 && (await fails(() => C.book(env, 'f1', { ...pat(), start: '2027-01-06T18:00:00.000Z' }, ctx()))) === 409 && sent.length === 0, 'a time the firm did not open cannot be booked');
const k1 = await C.book(env, 'f1', { ...pat(), start: T1 }, { ...ctx(), ipHash: 'a' });
let m = take();
ok(k1.status === 'waiting' && m.length === 2 && [...m[0].to].sort().join() === 'owner@smith.example,second@smith.example' && m[0].replyTo === 'pat1@example.com' && m[1].to === 'pat1@example.com', 'the firm\'s people get the booking and the person is told it was sent');
ok(['Pat Lee1', '416 555 0142', 'pat1@example.com', 'We separated in May', 'Family Law / Divorce', 'Free first call'].every((w) => m[0].text.includes(w)) && m[0].text.includes(`/your-call#firm-${k1.firm_token}`) && !m[0].text.includes(k1.token), 'a Basic firm reads everything it needs to make the call, and gets only its own link');
ok(m[1].text.includes(`/your-call#${k1.token}`) && !m[1].text.includes(k1.firm_token) && /confirm each call themselves/.test(m[1].text), 'the person gets only their own link, and is not told it is confirmed');
ok((await fails(() => C.book(env, 'f1', { ...pat(2), start: T1 }, ctx()))) === 409 && (await fails(() => C.book(env, 'f1', { ...pat(1), start: T2 }, ctx()))) === 409 && sql.prepare('SELECT COUNT(*) AS n FROM leads').get().n === 1, 'the same time is not sold twice, and one person has one call with a firm; nothing is left behind');
ok(!(await C.callsOf(env, 'f1', { now: NOW })).days[0].times.includes(T1), 'a booked time is no longer offered');
ok(!B.generateSlots(await B.getTimes(env, 'f1'), TO, { now: NOW, booked: await B.bookedTimes(env, 'f1', NOW) }).some((s) => s.start === T1), 'and it is not among the open slots');
await C.book(env, 'f1', { ...pat(2), start: T2 }, ctx()); await C.book(env, 'f1', { ...pat(3), start: T3 }, ctx()); take();
ok((await C.callsOf(env, 'f1', { now: NOW })).days[0].day !== '2027-01-07' && (await fails(() => C.book(env, 'f1', { ...pat(4), start: T4 }, ctx()))) === 409, 'three calls and the day is full');
ok((await fails(async () => { for (let i = 0; i < 6; i++) await C.book(env, 'f2', { ...pat(50 + i), start: (await C.callsOf(env, 'f2', { now: NOW })).days[0].times[0] }, { ...ctx(), ipHash: 'flood' }); })) === 429, 'one visitor cannot fill a firm\'s week');
sql.exec("DELETE FROM leads WHERE ip_hash = 'flood'"); take();
ok(sql.prepare("SELECT COUNT(*) AS n FROM calls WHERE firm_slug = 'f2'").get().n === 0, 'a call goes with its message');

// ---------------------------------------------------------------- the firm answers
const at = (k) => C.byToken(env, k.token);
ok(await C.byToken(env, k1.firm_token) === null && await C.byFirmToken(env, k1.token) === null && await C.byToken(env, "x' OR 1=1") === null, 'each link opens only its own side');
const c1 = await C.firmDoes(env, await C.byFirmToken(env, k1.firm_token), 'confirm', ctx());
m = take();
ok(c1.status === 'confirmed' && m.length === 1 && m[0].to === 'pat1@example.com' && m[0].subject.startsWith('Your call is confirmed') && m[0].text.includes('Smith & Co, Attorneys will call you at 416 555 0142') && m[0].text.includes('/calendar.ics'), 'one tap confirms it, and the person is told with a calendar link');
await C.firmDoes(env, c1, 'confirm', ctx());
ok(take().length === 0, 'tapping it twice changes nothing');
const ics = await C.calendarOf(env, c1, ORIGIN);
ok(/BEGIN:VEVENT/.test(ics) && /DTSTART:20270107T180000Z/.test(ics) && await C.calendarOf(env, { ...c1, status: 'waiting' }, ORIGIN) === null, 'the calendar file is only there once it is confirmed');
const two = sql.prepare("SELECT k.token, k.firm_token FROM calls k JOIN leads l ON l.id = k.lead_id WHERE l.email = 'pat2@example.com'").get();
const moved = await C.firmDoes(env, await C.byFirmToken(env, two.firm_token), 'another', ctx());
m = take();
ok(moved.status === 'moved' && m[0].to === 'pat2@example.com' && /another time/.test(m[0].subject), 'a firm that cannot make it asks for another time');
ok((await C.callsOf(env, 'f1', { now: NOW })).days[0].times.includes(T2), 'and the old time is open again');
let v = await C.personView(env, moved, { now: NOW });
ok(v.canMove && v.days.length > 0 && v.others.length === 2 && v.others[0].name === 'Paid Firm' && v.others[1].name === 'Other Firm', 'the person sees new times and other firms for the same kind of case in the state, Featured first, never one nobody manages');
const again = await C.personPicks(env, moved, v.days[1].times[0], ctx());
m = take();
ok(again.status === 'waiting' && again.changes === 1 && m.length === 2 && /picked a new time/.test(m[0].subject), 'a new time goes back to the firm to confirm');
const three = sql.prepare("SELECT k.firm_token FROM calls k JOIN leads l ON l.id = k.lead_id WHERE l.email = 'pat3@example.com'").get();
const no = await C.firmDoes(env, await C.byFirmToken(env, three.firm_token), 'decline', ctx());
ok(no.status === 'declined' && /someone else/i.test(take()[0].html) && (await fails(() => C.firmDoes(env, no, 'confirm', ctx()))) === 409 && !(await C.personView(env, no, { now: NOW })).canMove, 'a firm can say no, and cannot take it back');
const gone = await C.personCancels(env, await at(again), ctx());
ok(gone.status === 'cancelled' && take()[0].to.length === 2 && (await fails(() => C.personCancels(env, gone, ctx()))) === 409, 'the person can cancel, and the firm is told');

// ---------------------------------------------------------------- the five-minute job
const run = (t) => C.runCallJobs(env, ctx(new Date(t)));
await run('2027-01-05T15:05:00Z');
ok(take().length === 0, 'nothing is due right after a booking');
await run('2027-01-06T18:30:00Z');
m = take();
ok(m.length === 1 && m[0].to === 'pat1@example.com' && /coming up/.test(m[0].subject), 'the person is reminded the day before');
await run('2027-01-06T18:35:00Z');
ok(take().length === 0, 'once');
await run('2027-01-07T17:05:00Z');
m = take();
ok(m.length === 2 && /call Pat Lee1 at 416 555 0142/.test(m[0].subject) && m[1].to === 'pat1@example.com', 'both sides are reminded an hour before, and the firm sees the number to call');
ok((await fails(async () => C.personSays(env, await at(k1), true, ctx(new Date('2027-01-07T18:05:00Z'))))) === 409, 'nobody is asked how it went before it is over');
await run('2027-01-07T18:35:00Z');
m = take();
ok(m.length === 1 && /Did Smith & Co, Attorneys call you/.test(m[0].subject), 'afterwards the person is asked if the firm called');
const done = await C.personSays(env, await at(k1), true, ctx(new Date('2027-01-07T19:00:00Z')));
ok(done.status === 'done' && take().length === 0, 'yes: nothing more to do');

// a firm that never confirms
const L = new Date('2027-01-11T15:00:00Z');
const e1 = await C.book(env, 'f2', { ...pat(11), start: (await C.callsOf(env, 'f2', { now: L })).days[0].times[0] }, ctx(L)); take();
await C.runCallJobs(env, ctx(new Date(L.getTime() + 13 * HOUR)));
m = take();
ok(m.length === 1 && m[0].to.join() === 'owner@other.example' && /Still waiting/.test(m[0].subject), 'the firm is reminded once, halfway');
await C.runCallJobs(env, ctx(new Date(L.getTime() + 25 * HOUR)));
m = take();
ok((await at(e1)).status === 'expired' && m.length === 1 && m[0].to === 'pat11@example.com' && /hasn’t confirmed/.test(m[0].subject) && /unless you choose it/.test(m[0].text), 'then the time is released and the person gets other choices');
ok((await C.callsOf(env, 'f2', { now: L })) !== null, 'one missed call does not switch a firm off');
ok((await fails(async () => C.firmDoes(env, await C.byFirmToken(env, e1.firm_token), 'confirm', ctx(new Date(L.getTime() + 26 * HOUR))))) === 409, 'too late to confirm');
const L2 = new Date('2027-01-12T15:00:00Z');
const e2 = await C.book(env, 'f2', { ...pat(12), start: (await C.callsOf(env, 'f2', { now: L2 })).days[0].times[0] }, ctx(L2)); take();
await C.firmDoes(env, e2, 'confirm', ctx(L2)); take();
const after = new Date(Date.parse(sql.prepare('SELECT slot_end FROM calls WHERE id = ?').get(e2.id).slot_end.replace(' ', 'T') + 'Z') + HOUR);
const miss = await C.personSays(env, await at(e2), false, ctx(after));
m = take();
ok(miss.status === 'missed' && m.length === 2 && m[0].to.join() === 'owner@other.example' && /Bookings are off/.test(m[0].subject) && m[1].to.join() === 'admin@example.com', 'the second person let down turns the firm\'s bookings off, and the firm and the admin are told');
ok(await C.callsOf(env, 'f2', { now: L2 }) === null && !(await C.openings(env, L2)).f2 && (await fails(() => C.saveCalls(env, null, 'f2', { on: true }))) === 409, 'it is out of search, and the firm cannot switch itself back on');
ok((await C.personView(env, miss, { now: after })).others.some((o) => o.name === 'Paid Firm'), 'the person let down is shown other firms');
await C.saveCalls(env, null, 'f2', { on: true }, { admin: true });
ok((await C.callsOf(env, 'f2', { now: L2 })) !== null, 'the admin can');
const twice = async (n, email) => { const now = new Date(L2.getTime() + n * DAY), k = await C.book(env, 'f3', { ...pat(20 + n), email, start: (await C.callsOf(env, 'f3', { now })).days[0].times[0] }, ctx(now)); await C.runCallJobs(env, ctx(new Date(now.getTime() + 5 * DAY))); return k; };
await twice(0, 'same@example.com'); await twice(7, 'same@example.com'); take();
ok((await C.settingsOf(env, 'f3', { now: L2 })).state === 'on', 'one person cannot switch a firm off by booking twice');

// ---------------------------------------------------------------- what everyone sees
const list = await C.openings(env, NOW);
ok(Object.keys(list).sort().join() === 'f1,f2,f3,f5' && list.f5.z === 'America/Los_Angeles' && list.f1.d.length <= 3 && /^\d{4}-\d\d-\d\dT/.test(list.f1.n), 'the Find page gets each firm\'s next open time and three days');
ok(!JSON.stringify(list).includes('example.com') && !JSON.stringify(await C.callsOf(env, 'f1', { now: NOW })).includes('example.com'), 'and nobody\'s details');
const own = await C.settingsOf(env, 'f1', { now: NOW });
ok(own.state === 'on' && own.set && own.calls.length === 3 && own.calls.some((c) => c.person.phone === '416 555 0142') && !JSON.stringify(own).includes(k1.token) && !JSON.stringify(own).includes(k1.firm_token), 'the firm sees its calls in the dashboard, without the secret links');
sql.exec("INSERT INTO firms (slug, name, city, state, data, status) VALUES ('f9', 'New Firm', 'Tampa', 'FL', '{}', 'pending')");
const fresh = await C.settingsOf(env, 'f9', { now: NOW });
ok(!fresh.set && fresh.state === 'off' && fresh.times.windows.length === 2 && fresh.times.minutes === 15 && fresh.times.perDay === 3, 'a new firm starts from two afternoons, 15 minutes and three calls a day, and nothing is on until it says so');
await C.saveCalls(env, null, 'f1', { on: false });
ok((await C.settingsOf(env, 'f1', { now: NOW })).state === 'paused' && await C.callsOf(env, 'f1', { now: NOW }) === null && (await B.getTimes(env, 'f1')).windows.length === 2, 'a pause keeps the hours');
await B.saveTimes(env, 'f1', { ...(await B.getTimes(env, 'f1')), kind: 'video', link: 'https://meet.example.com/a', replyTo: 'desk@smith.example' });
await C.saveCalls(env, null, 'f1', { ...hours, minutes: 30 });
const kept = await B.getTimes(env, 'f1');
ok(kept.kind === 'video' && kept.replyTo === 'desk@smith.example' && kept.minutes === 30, 'changing call hours keeps the firm\'s other consultation settings');

// ---- the choices made while signing up
const setup = JSON.stringify(C.cleanSetup({ on: true, windows: hours.windows, minutes: 20, pay: ['free'] }, P.cleanPay));
sql.exec("UPDATE firms SET status = 'live' WHERE slug = 'f9'; INSERT INTO users (email) VALUES ('new@example.com'); INSERT INTO firm_members (user_id, firm_slug, status, contact_name) VALUES (6, 'f9', 'approved', 'N')");
ok(await C.useSetup(env, null, 'f9', setup) && (await C.callsOf(env, 'f9', { now: NOW })).minutes === 20 && !(await C.useSetup(env, null, 'f9', JSON.stringify({ on: true, ...hours }))) && !(await C.useSetup(env, null, 'f9', 'not json')) && !(await C.useSetup(env, null, 'f9', null)), 'hours chosen at sign-up work from the approval, and never replace hours a firm already has');

// ---------------------------------------------------------------- when things go wrong
{
  const { raw, d1: db } = makeDb();
  raw.exec("INSERT INTO firms (slug, name, city, state, featured, data, status) VALUES ('g1', 'Gee One', 'Tampa', 'FL', 0, '{\"caseTypes\":[\"family\"]}', 'live')");
  raw.exec("INSERT INTO users (email) VALUES ('owner@gee.example')"); raw.exec("INSERT INTO firm_members (user_id, firm_slug, status, contact_name) VALUES (1, 'g1', 'approved', 'G')");
  const e2 = { DB: db, SITE_ORIGIN: ORIGIN, ADMIN_EMAILS: 'admin@example.com' }, out = []; let down = false;
  const post = async (m) => { if (down) return false; out.push(m); return true; }, at = (n) => ({ origin: ORIGIN, mail: post, now: n }), row = (id) => raw.prepare('SELECT * FROM calls WHERE id = ?').get(id);
  const later = (ms) => new Date(NOW.getTime() + ms), MIN = 60000;
  await C.saveCalls(e2, null, 'g1', { ...hours, perDay: 12 });
  // many people, one time
  const slot = (await C.callsOf(e2, 'g1', { now: NOW })).days[0].times[0];
  const tries = await Promise.allSettled(Array.from({ length: 25 }, (_, i) => C.book(e2, 'g1', pat(100 + i, { start: slot }), at(NOW))));
  ok(tries.filter((t) => t.status === 'fulfilled').length === 1 && tries.every((t) => t.status === 'fulfilled' || t.reason.status === 409) && raw.prepare("SELECT COUNT(*) AS n FROM leads WHERE form = 'call'").get().n === 1, 'twenty-five people tap the same time at the same moment: one gets it, the others are told, nothing is left behind');
  // the mail service is down
  out.length = 0; down = true;
  const day = (await C.callsOf(e2, 'g1', { now: NOW })).days[0].times;
  const a1 = await C.book(e2, 'g1', pat(1, { start: day[0] }), at(NOW));
  ok(a1.status === 'waiting' && row(a1.id).owe_firm === 'new' && row(a1.id).owe_person === 'asked', 'the mail service is down: the booking is kept, and what is owed is written down');
  await C.runCallJobs(e2, at(later(6 * MIN))); ok(out.length === 0 && row(a1.id).owe_tries === 2, 'it is tried again after five minutes');
  await C.runCallJobs(e2, at(later(10 * MIN))); ok(row(a1.id).owe_tries === 2, 'and not at every run: the waits get longer');
  down = false;
  await C.runCallJobs(e2, at(later(30 * MIN)));
  ok(out.length === 2 && out[0].to.includes('owner@gee.example') && out[1].to === 'pat1@example.com' && row(a1.id).owe_firm === null && row(a1.id).owe_next === null && row(a1.id).firm_told === 1, 'once the service is back both get their email');
  await C.runCallJobs(e2, at(later(40 * MIN))); ok(out.length === 2, 'once each');
  // an email that is no longer true is never sent late
  out.length = 0; down = true; await C.firmDoes(e2, a1, 'confirm', at(later(HOUR))); down = false;
  await C.personCancels(e2, await C.byToken(e2, a1.token), at(later(HOUR + MIN)));
  await C.runCallJobs(e2, at(later(2 * HOUR))); ok(!out.some((m) => /confirmed/i.test(m.subject) && m.to === 'pat1@example.com'), 'a confirmation that failed is not sent after the call was cancelled');
  // a firm our emails never reached is not switched off
  down = true;
  for (const i of [2, 3, 4]) await C.book(e2, 'g1', pat(i, { start: day[i] }), at(NOW));
  await C.runCallJobs(e2, at(later(25 * HOUR)));
  ok(raw.prepare("SELECT COUNT(*) AS n FROM calls WHERE status = 'expired' AND firm_told = 0").get().n === 3 && raw.prepare("SELECT state FROM firm_calls WHERE firm_slug = 'g1'").get().state === 'on', 'three calls ran out while our emails were not arriving: the firm is not blamed or switched off');
  // the clocks change on 14 March 2027
  const march = (await C.callsOf(e2, 'g1', { now: new Date('2027-03-09T15:00:00Z') })).days, first = (d) => march.find((x) => x.day === d)?.times[0];
  ok(first('2027-03-11') === '2027-03-11T18:00:00.000Z' && first('2027-03-16') === '2027-03-16T17:00:00.000Z', 'one in the afternoon stays one in the afternoon when the clocks change');
}

// ---------------------------------------------------------------- the box on the firm's page, and signing up
{
  const calls = { tz: TO, minutes: 15, kind: 'phone', pay: ['free'], days: [['2027-01-05', 1], ['2027-01-07', 3], ['2027-01-12', 12], ['2027-01-14', 12]].map(([day, n]) => ({ day, times: Array.from({ length: n }, (_, i) => new Date(Date.parse(`${day}T18:00:00Z`) + i * 9e5).toISOString()) })) };
  const box = bookingRow({ url: 'https://calendly.com/x', name: 'A <b>', featured: true, slug: 'a-law', calls });
  ok(box.includes('data-call="a-law"') && box.includes('15 minutes, free, by phone') && (box.match(/data-book="2027/g) || []).length === 3 && box.includes('<b>Tue</b><span>Jan 5</span>') && box.includes('<small>1 time</small>') && !box.includes('calendly.com') && !box.includes('li-book-off'), 'a firm that takes bookings shows its next three open days and a way to the rest');
  ok(bookingRow({ name: 'A', slug: 'a-law', calls: { ...calls, days: [], pay: [] } }).includes('Every open time is taken'), 'a full calendar says so');
  const off = bookingRow({ name: 'A <b>', url: 'https://calendly.com/x' });
  ok(off.includes('li-book-off') && !off.includes('calendly.com') && !off.includes('A <b>') && off.includes('It&#x27;s free') && bookingRow({ name: 'A', url: 'https://calendly.com/x', featured: true }).includes('https://calendly.com/x'), 'without call times: a Featured firm keeps its own booking page, any other the greyed-out button');
  const { raw, d1: db } = makeDb();
  raw.exec("INSERT INTO firms (slug, name, city, state, data, status) VALUES ('n1', 'New One', 'Miami', 'FL', '{\"name\":\"New One\",\"city\":\"Miami\",\"state\":\"FL\"}', 'live'); INSERT INTO users (email) VALUES ('n@example.com'); INSERT INTO firm_members (user_id, firm_slug, status, contact_name) VALUES (1, 'n1', 'approved', 'N')");
  const e3 = { DB: db, SITE_ORIGIN: ORIGIN }, stored = JSON.stringify(C.cleanSetup({ on: true, windows: hours.windows, minutes: 15, pay: ['flat'] }, P.cleanPay));
  ok(await C.startCalls(e3, { email: 'n@example.com' }, 'n1', stored) && JSON.parse(raw.prepare("SELECT data FROM firms WHERE slug = 'n1'").get().data).pay.join() === 'flat' && (await C.callsOf(e3, 'n1', { now: NOW })).pay.join() === 'flat', 'the hours and payment options chosen while claiming a firm are on its page from the approval');
  ok(await C.startCalls(e3, null, 'n1', 'broken') === false && await C.startCalls(e3, null, 'n1', null) === false, 'and a bad value never stops an approval');
}

// ---------------------------------------------------------------- the emails
const nasty = { ...k1, name: '<b>Pat</b>', message: '<script>x</script>', firm_name: 'A <i>B</i>' };
const cx = { origin: ORIGIN, k: nasty, firm: nasty.firm_name, firmPhone: '1', firmUrl: ORIGIN, first: '<b>Pat</b>', when: 'Thu', confirmBy: 'Wed', minutes: 15, kind: 'phone', how: '<u>x</u>', area: 'Family', want: 'Flat fee', freeCall: true, bring: ['a', 'b'], replyTo: '' };
const all = [...['asked', 'confirmed', 'moved', 'declined', 'expired', 'tomorrow', 'soon', 'after'].map((k) => personMail(k, cx)), ...['new', 'changed', 'nudge', 'soon', 'cancelled', 'held'].map((k) => firmMail(k, cx)), adminHeldMail(cx)];
ok(all.every((x) => x.subject && x.text && x.html && !/<script>x|<b>Pat<\/b>|<i>B<\/i>|<u>x<\/u>/.test(x.html) && !/undefined|null|\[object/.test(x.text + x.html)), 'every email has a subject and both versions, and nothing a person typed becomes code');
ok(all.slice(0, 8).every((x) => /not a law firm/.test(x.text)), 'every email to a person says LawDB is not a law firm');
ok(/'0 8 \* \* \*'|\*\/5/.test(read('wrangler.jsonc')) && /runCallJobs/.test(read('src/worker.js')), 'the reminders run every five minutes');
ok(/form === 'call'|asked === 'call'/.test(read('src/routes/public.js')) && /form != 'call'/.test(read('src/lib/leads.js')), 'a message cannot pretend to be a booked call, and a booked call is not counted as a message too');

console.log(bad ? `\n${bad} check(s) failed` : '\nBooked call checks passed');
process.exit(bad ? 1 : 0);
