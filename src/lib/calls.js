// Booking a call with a law firm, on the firm's own page (30 December 2026).
//
// Any firm somebody manages can take bookings, Basic or Featured (the owner: "Make this option available for every firm that just signs up, that claims their listing"). The firm chooses its
// hours first, so a person can only pick a time the firm already offered. Then:
//  - the firm gets the person's name, phone, email and what it is about, and confirms with one button. This is the one message a Basic firm reads in full: it cannot call someone it cannot see.
//  - it is reminded once, halfway to `confirm_by` (24 hours, weekends and holidays not counted, and never later than two hours before the call);
//  - if it still has not confirmed, the time is released and the person is offered another time or another firm. Nothing is sent to another firm unless the person books with it;
//  - both sides are reminded before the call, and afterwards the person is asked whether the firm called;
//  - two missed calls (not confirmed, or the person says nobody called), from two different people, turn the firm's bookings off until an admin turns them on again.
// The person's details are stored once, in `leads` (form 'call'), and cleared with every other message after 12 months. The hours and the open times are in src/lib/call-times.js.
import { HttpError, isEmail } from './http.js';
import { randomToken } from './crypto.js';
import { audit } from './audit.js';
import { adminEmails } from './auth.js';
import { applyFirmEdit } from './firm-edit.js';
import { PRACTICE } from './practice.js';
import { DEFAULT_TIMES, LENGTHS, bookedTimes, bringList, calendarFile, cleanTimes, generateSlots, getTimes, howText, isHoliday, localParts, pad, parseSql, saveTimes, sqlTime, timesReady, tzOf, whenText, zonedToUtc } from './call-times.js';
import { firmMail, personMail, adminHeldMail } from './call-text.js';
import { WANTS, payOf } from './pay.js';

const AREAS = Object.keys(PRACTICE), AREA_LABEL = Object.fromEntries(AREAS.map((a) => [a, PRACTICE[a][1]]));
const firmPath = (slug) => `/${slug}`;
export const NOTICE = [4, 12, 24, 48, 72];
export const MAX_MOVES = 3, MISSES = 2, MAX_LIVE = 3, PER_VISITOR_HOUR = 5;
// what the form starts from: two afternoons a week, a day's notice, three calls a day
export const START = { windows: [{ day: 2, from: '13:00', to: '16:00' }, { day: 4, from: '13:00', to: '16:00' }], minutes: 15, noticeHours: 24, daysAhead: 14, perDay: 3 };
const HOUR = 3600e3, DAY = 24 * HOUR;
const LIVE = "('waiting', 'confirmed')";
const json = (s, or) => { try { return JSON.parse(s) ?? or; } catch { return or; } };
const line = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');

// 24 working hours to confirm (a Friday evening booking is not lost on Saturday), but always two hours before the call at the latest; for a call that is close, halfway to it.
export function confirmBy(now, start, tz) {
  let t = now.getTime(), left = DAY;
  for (let i = 0; i < 20 && left > 0; i++) {
    const p = localParts(t, tz), next = new Date(Date.UTC(p.y, p.m - 1, p.d + 1));
    const midnight = zonedToUtc(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate(), 0, 0, tz) ?? t + DAY;
    if (p.iso > 5 || isHoliday(`${p.y}-${pad(p.m)}-${pad(p.d)}`)) { t = midnight; continue; }
    const step = Math.min(left, midnight - t);
    t += step; left -= step;
  }
  return new Date(Math.min(t, Math.max(start.getTime() - 2 * HOUR, (now.getTime() + start.getTime()) / 2)));
}

// ---------------------------------------------------------------- the firm: is it taking calls, and when
const FIRM = `SELECT f.slug, f.name, f.city, f.state AS us_state, f.featured, f.inquiry_email, f.lat, f.lng, json_extract(f.data, '$.caseTypes') AS types, json_extract(f.data, '$.pay') AS pay, json_extract(f.data, '$.phone') AS phone,
    c.state, c.since, c.settings, EXISTS (SELECT 1 FROM firm_members m JOIN users u ON u.id = m.user_id WHERE m.firm_slug = f.slug AND m.status = 'approved' AND u.disabled = 0) AS managed
  FROM firms f LEFT JOIN firm_calls c ON c.firm_slug = f.slug WHERE f.status = 'live'`;
const shape = (r) => (r ? { ...r, types: json(r.types, []) || [], pay: payOf(json(r.pay, [])), times: { ...DEFAULT_TIMES, ...json(r.settings, {}) }, tz: tzOf(r.us_state, r.lat, r.lng), path: firmPath(r.slug) } : null);
export const loadFirm = async (env, slug) => shape(await env.DB.prepare(`${FIRM} AND f.slug = ?`).bind(slug).first());
export const takesCalls = (f) => !!f && f.state === 'on' && timesReady(f.times) && !!(f.managed || (f.featured && f.inquiry_email));

const free = (f, booked, now, days = 0) => generateSlots(f.times, f.tz, { now, booked, every: true, closed: isHoliday, days });
export const slotsOf = async (env, f, { now = new Date(), exceptCall = 0 } = {}) => (takesCalls(f) ? free(f, await bookedTimes(env, f.slug, now, { exceptCall }), now) : []);
export function byDay(slots) {
  const days = [];
  for (const s of slots) { if (!days.length || days[days.length - 1].day !== s.day) days.push({ day: s.day, times: [] }); days[days.length - 1].times.push(s.start); }
  return days;
}
// what the booking sheet and the box on the firm's page need; null when the firm takes no calls
export async function callsOf(env, slug, { now = new Date(), exceptCall = 0 } = {}) {
  const f = await loadFirm(env, slug);
  if (!takesCalls(f)) return null;
  return { slug: f.slug, name: f.name, path: f.path, tz: f.tz, minutes: f.times.minutes, kind: f.times.kind, pay: f.pay, areas: f.types.filter((t) => AREAS.includes(t)).map((t) => [t, AREA_LABEL[t]]), days: byDay(await slotsOf(env, f, { now, exceptCall })) };
}

async function openFirms(env, now, where = '', ...binds) {
  const firms = (await env.DB.prepare(`${FIRM} AND c.state = 'on' ${where}`).bind(...binds).all()).results.map(shape).filter(takesCalls);
  if (!firms.length) return [];
  const { results } = await env.DB.prepare(`SELECT firm_slug, slot_start, slot_end FROM calls WHERE status IN ${LIVE} AND slot_end > ?`).bind(sqlTime(now)).all();
  const booked = new Map();
  for (const r of results) { if (!booked.has(r.firm_slug)) booked.set(r.firm_slug, []); booked.get(r.firm_slug).push({ start: parseSql(r.slot_start).getTime(), end: parseSql(r.slot_end).getTime() }); }
  return firms.map((f) => ({ f, days: byDay(free(f, booked.get(f.slug) || [], now, 3)) })).filter((x) => x.days.length);
}
// For the Find page: { slug: { n: the next open time, z: its zone, d: [[day, how many times], ...three days] } }
export async function openings(env, now = new Date()) {
  return Object.fromEntries((await openFirms(env, now)).map(({ f, days }) => [f.slug, { n: days[0].times[0], z: f.tz, d: days.map((d) => [d.day, d.times.length]) }]));
}
// How each firm says clients can pay: { slug: ['free', ...] }, only for firms that ticked something.
export async function payList(env) {
  const { results } = await env.DB.prepare("SELECT slug, json_extract(data, '$.pay') AS pay FROM firms WHERE status = 'live' AND json_array_length(data, '$.pay') > 0").all();
  return Object.fromEntries(results.map((r) => [r.slug, payOf(json(r.pay, []))]).filter(([, p]) => p.length));
}
// Up to three other firms for the same kind of case in the same state, Featured first, then the same city, then whoever is free soonest.
export async function otherFirms(env, call, now = new Date()) {
  const me = await loadFirm(env, call.firm_slug), area = AREAS.includes(call.area) ? call.area : (me && me.types[0]) || '';
  if (!me || !area) return [];
  const list = await openFirms(env, now, "AND f.state = ?1 AND f.slug != ?2 AND EXISTS (SELECT 1 FROM json_each(f.data, '$.caseTypes') WHERE value = ?3)", me.us_state, me.slug, area);
  return list.sort((a, b) => b.f.featured - a.f.featured || (b.f.city === me.city) - (a.f.city === me.city) || (a.days[0].times[0] < b.days[0].times[0] ? -1 : 1)).slice(0, 3)
    .map(({ f, days }) => ({ name: f.name, city: f.city, path: f.path, next: days[0].times[0], tz: f.tz }));
}

// ---------------------------------------------------------------- the firm's own settings
export async function settingsOf(env, slug, { now = new Date() } = {}) {
  const f = await loadFirm(env, slug), row = f || shape(await env.DB.prepare(FIRM.replace("WHERE f.status = 'live'", 'WHERE f.slug = ?')).bind(slug).first());
  if (!row) throw new HttpError(404, 'Firm not found');
  const set = timesReady(row.times), t = set ? row.times : { ...DEFAULT_TIMES, ...row.times, ...START };
  const days = takesCalls(row) ? byDay(await slotsOf(env, row, { now })) : [];
  return { state: row.state || 'off', set, live: !!f, managed: !!(row.managed || (row.featured && row.inquiry_email)), tz: row.tz, pay: row.pay, path: row.path,
    times: { windows: t.windows, minutes: t.minutes, noticeHours: t.noticeHours, perDay: t.perDay, kind: t.kind }, choices: { lengths: LENGTHS, notice: NOTICE }, next: days.slice(0, 3).map((d) => d.times[0]), calls: await listCalls(env, slug, { now }) };
}
// checks what a form sent, on top of what is saved (phone only for now: the way a call happens and the reply address are kept as they are); throws 422 with the reason
export function cleanCallTimes(input, saved = DEFAULT_TIMES) {
  const o = input && typeof input === 'object' ? input : {}, t = cleanTimes({ ...saved, windows: o.windows, minutes: Number(o.minutes ?? START.minutes), noticeHours: Number(o.noticeHours ?? START.noticeHours), perDay: Number(o.perDay ?? START.perDay) });
  if (!t.windows.length) throw new HttpError(422, 'Choose at least one day you can take calls.');
  return t;
}
export async function saveCalls(env, actor, slug, input, { admin = false } = {}) {
  const now = await env.DB.prepare('SELECT state FROM firm_calls WHERE firm_slug = ?').bind(slug).first();
  if (input.on === false) {
    if (now) await env.DB.prepare("UPDATE firm_calls SET state = CASE WHEN state = 'held' AND ? = 0 THEN 'held' ELSE 'paused' END, updated_at = datetime('now') WHERE firm_slug = ?").bind(admin ? 1 : 0, slug).run();
  } else if (now && now.state === 'held' && !admin) {
    throw new HttpError(409, 'Your bookings are off because two calls were missed. Reply to our email, or write to info@lawdb.ai, and we will turn them on again.');
  }
  if ('windows' in input) await saveTimes(env, slug, cleanCallTimes(input, await getTimes(env, slug)));
  if (input.on !== false) {
    if (!timesReady(await getTimes(env, slug))) throw new HttpError(422, 'Choose at least one day you can take calls.');
    await env.DB.prepare(`INSERT INTO firm_calls (firm_slug) VALUES (?1) ON CONFLICT (firm_slug) DO UPDATE SET since = CASE WHEN state = 'held' THEN datetime('now') ELSE since END, state = 'on', updated_at = datetime('now')`).bind(slug).run();
  }
  await audit(env, actor, 'calls.settings', 'firm', slug, { on: input.on !== false, ...(admin ? { by: 'admin' } : {}) });
}

// ---- chosen while signing up: checked at once, used when the request is approved (and only for a firm that has not chosen hours of its own)
export function cleanSetup(input, cleanPay) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const pay = cleanPay(input.pay || []), t = input.on === true ? cleanCallTimes(input) : null;
  return t || pay.length ? { pay, ...(t ? { on: true, windows: t.windows, minutes: t.minutes, noticeHours: t.noticeHours, perDay: t.perDay } : {}) } : null;
}
export async function useSetup(env, actor, slug, stored) {
  const s = json(stored, null);
  if (!s || !s.on || timesReady(await getTimes(env, slug))) return false;
  await saveCalls(env, actor, slug, s);
  return true;
}

// Puts them to work: never over what the firm already has, and a problem here never undoes an approval. Answers whether the firm's call times are on now.
export async function startCalls(env, actor, slug, stored) {
  if (!stored) return false;
  try {
    const pay = payOf(JSON.parse(stored).pay), had = await env.DB.prepare("SELECT json_array_length(data, '$.pay') AS n FROM firms WHERE slug = ?").bind(slug).first();
    if (pay.length && !(had && had.n)) await applyFirmEdit(env, actor, slug, { pay }, { admin: true });
    return await useSetup(env, actor, slug, stored);
  } catch (err) { console.error('call setup failed', slug, err); return false; }
}

// ---------------------------------------------------------------- one call
// +13055550142 as people write it: (305) 555-0142
const phoneText = (p) => String(p || '').replace(/^\+?1?\D*(\d{3})\D*(\d{3})\D*(\d{4})$/, '($1) $2-$3');
const ONE = `SELECT k.*, l.name, l.email, l.phone, l.message, f.name AS firm_name, f.city, json_extract(f.data, '$.phone') AS firm_phone FROM calls k JOIN leads l ON l.id = k.lead_id JOIN firms f ON f.slug = k.firm_slug`;
const TOKEN = /^[0-9a-f]{48}$/;
export const byToken = async (env, t) => (TOKEN.test(String(t)) ? env.DB.prepare(`${ONE} WHERE k.token = ?`).bind(t).first() : null);
export const byFirmToken = async (env, t) => (TOKEN.test(String(t)) ? env.DB.prepare(`${ONE} WHERE k.firm_token = ?`).bind(t).first() : null);
export const byId = (env, slug, id) => env.DB.prepare(`${ONE} WHERE k.id = ? AND k.firm_slug = ?`).bind(Number(id) || 0, slug).first();

const areaName = (a) => AREA_LABEL[a] || '';
const minutesOf = (k) => Math.round((parseSql(k.slot_end) - parseSql(k.slot_start)) / 60000);
const howOf = (times, k) => ({ kind: times.kind, place: times.place || '', link: times.link || '', phone: true, number: k.phone });
async function context(env, k, origin) {
  const f = await loadFirm(env, k.firm_slug), times = f ? f.times : await getTimes(env, k.firm_slug), at = (s) => whenText(parseSql(s), k.tz);
  return { origin, k, firm: k.firm_name, firmPhone: phoneText(k.firm_phone), firmUrl: origin + firmPath(k.firm_slug), first: String(k.name || '').split(/\s+/)[0], when: at(k.slot_start), confirmBy: at(k.confirm_by), minutes: minutesOf(k),
    kind: times.kind, how: times.kind === 'phone' ? `${k.firm_name} will call you at ${k.phone}.` : howText(howOf(times, k), { booked: k.status === 'confirmed' }), area: areaName(k.area), want: WANTS[k.pay] || '', freeCall: !!(f && f.pay.includes('free')), bring: bringList(k.area), replyTo: times.replyTo || '', managed: !!(f && f.managed) };
}
async function firmPeople(env, slug) {
  const { results } = await env.DB.prepare(`SELECT lower(u.email) AS email FROM firm_members m JOIN users u ON u.id = m.user_id WHERE m.firm_slug = ?1 AND m.status = 'approved' AND u.disabled = 0
    UNION SELECT lower(inquiry_email) FROM firms WHERE slug = ?1 AND featured = 1 AND COALESCE(inquiry_email, '') != ''`).bind(slug).all();
  return results.map((r) => r.email);
}
const toPerson = async (env, kind, k, { origin, mail }, extra = {}) => { if (!isEmail(k.email || '')) return null; const c = await context(env, k, origin); return (await mail({ to: k.email, ...(c.replyTo ? { replyTo: c.replyTo } : {}), ...personMail(kind, { ...c, ...extra }) })) !== false; };
const toFirm = async (env, kind, k, { origin, mail }) => { const to = await firmPeople(env, k.firm_slug); if (!to.length) return null; return (await mail({ to, ...(isEmail(k.email || '') && !['cancelled', 'held'].includes(kind) ? { replyTo: k.email } : {}), ...firmMail(kind, await context(env, k, origin)) })) !== false; };

// ---- An email is part of the booking: a firm that never got it cannot confirm, and a client who never got it does not know. So what is owed is written on the call first and cleared
// once it was sent; anything still owed is tried again by the five-minute job, for about nine hours. `later` lets a page answer without waiting for the mail (ctx.waitUntil).
const RETRY = [5, 15, 45, 120, 360]; // minutes
const PAST = { // an email that says nothing true any more is dropped, never sent late
  new: (k, now) => k.status !== 'waiting' || parseSql(k.confirm_by) <= now, asked: (k) => k.status !== 'waiting',
  confirmed: (k, now) => k.status !== 'confirmed' || parseSql(k.slot_start) <= now, after: (k) => k.status !== 'confirmed',
};
PAST.changed = PAST.nudge = PAST.new; PAST.tomorrow = PAST.soon = PAST.confirmed;
for (const s of ['moved', 'declined', 'expired', 'cancelled']) PAST[s] = (k) => k.status !== s;
async function deliver(env, id, { origin, mail, now = new Date() }) {
  const k = await env.DB.prepare(`${ONE} WHERE k.id = ?`).bind(id).first(), out = {};
  if (!k) return out;
  let failed = false;
  for (const [side, send] of [['firm', toFirm], ['person', toPerson]]) {
    const kind = k[`owe_${side}`];
    if (!kind) continue;
    out[side] = PAST[kind](k, now) ? null : await send(env, kind, k, { origin, mail }).catch((err) => { console.error('call mail failed', id, err); return false; });
    if (out[side] === false) { failed = true; continue; }
    await env.DB.prepare(`UPDATE calls SET owe_${side} = NULL${side === 'firm' && out.firm && ['new', 'changed', 'nudge'].includes(kind) ? ', firm_told = 1' : ''} WHERE id = ? AND owe_${side} = ?`).bind(id, kind).run();
  }
  const wait = failed && RETRY[k.owe_tries]; // no more tries: it stays on the call, and every failure is in the admin's Activity
  await env.DB.prepare('UPDATE calls SET owe_tries = owe_tries + ?, owe_next = ? WHERE id = ?').bind(failed ? 1 : 0, wait ? sqlTime(new Date(now.getTime() + wait * 60000)) : null, id).run();
  return out;
}
async function tell(env, k, owed, { origin, mail, later = (p) => p, now = new Date() }) {
  await env.DB.prepare('UPDATE calls SET owe_firm = COALESCE(?, owe_firm), owe_person = COALESCE(?, owe_person), owe_tries = 0, owe_next = ? WHERE id = ?').bind(owed.firm || null, owed.person || null, sqlTime(new Date(now.getTime() + RETRY[0] * 60000)), k.id).run();
  return (await later(deliver(env, k.id, { origin, mail, now }))) || {};
}

// ---------------------------------------------------------------- booking
const SAY_TAKEN = 'That time was just taken. Please choose another.';
const NOT_TAKEN = `NOT EXISTS (SELECT 1 FROM calls b WHERE b.firm_slug = ?1 AND b.status IN ${LIVE} AND b.id != ?4 AND b.slot_start < ?3 AND b.slot_end > ?2)`;

export async function book(env, slug, input, { origin, mail, later, ipHash = '', now = new Date() } = {}) {
  const f = await loadFirm(env, slug);
  if (!f) throw new HttpError(404, 'Firm not found');
  if (!takesCalls(f)) throw new HttpError(409, `${f.name} is not taking bookings right now. You can still send them a message.`);
  const name = line(input.name, 100), email = line(input.email, 254).toLowerCase(), phone = line(input.phone, 40), digits = phone.replace(/\D/g, ''), about = String(input.about || '').trim().slice(0, 1500);
  if (name.length < 2) throw new HttpError(422, 'Please enter your name.');
  if (digits.length < 10 || digits.length > 15 || !/^[+0-9 ().x-]+$/i.test(phone)) throw new HttpError(422, 'Please enter a phone number with its area code.');
  if (!isEmail(email)) throw new HttpError(422, 'Please check your email address.');
  const area = AREAS.includes(input.area) ? input.area : 'other', pay = Object.hasOwn(WANTS, input.pay) ? input.pay : null;
  const slot = (await slotsOf(env, f, { now })).find((s) => s.start === input.start);
  if (!slot) throw new HttpError(409, SAY_TAKEN);
  const [mine, visits] = await Promise.all([
    env.DB.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(k.firm_slug = ?2), 0) AS here FROM calls k JOIN leads l ON l.id = k.lead_id WHERE lower(l.email) = ?1 AND k.status IN ${LIVE} AND k.slot_end > ?3`).bind(email, slug, sqlTime(now)).first(),
    env.DB.prepare("SELECT COUNT(*) AS n FROM leads WHERE ip_hash = ? AND form = 'call' AND created_at > datetime('now', '-1 hour')").bind(ipHash).first(),
  ]);
  if (mine.here) throw new HttpError(409, `You already have a call booked with ${f.name}. Use the link in your email to change it.`);
  if (mine.n >= MAX_LIVE || (ipHash && visits.n >= PER_VISITOR_HOUR)) throw new HttpError(429, 'You have a few calls booked already. Please wait for those first.');

  const start = new Date(slot.start), by = confirmBy(now, start, f.tz), when = whenText(start, f.tz);
  const lead = await env.DB.prepare("INSERT INTO leads (form, name, email, phone, message, payload, page, firm_slug, ip_hash) VALUES ('call', ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(name, email, phone, about || null, JSON.stringify({ call: when, about: areaName(area) || 'Something else', ...(pay ? { 'would like to pay': WANTS[pay] } : {}) }), line(input.page, 300) || null, slug, ipHash || null).run();
  const leadId = lead.meta.last_row_id, token = randomToken(24);
  const made = await env.DB.prepare(`INSERT INTO calls (firm_slug, slot_start, slot_end, lead_id, token, firm_token, tz, area, pay, confirm_by, nudge_at) SELECT ?1, ?2, ?3, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12 WHERE ${NOT_TAKEN}`)
    .bind(slug, sqlTime(start), sqlTime(new Date(slot.end)), 0, leadId, token, randomToken(24), f.tz, area, pay, sqlTime(by), sqlTime(new Date((now.getTime() + by.getTime()) / 2))).run()
    .catch((err) => { if (/UNIQUE/i.test(String(err.message))) return { meta: { changes: 0 } }; throw err; });
  if (!made.meta.changes) { await env.DB.prepare('DELETE FROM leads WHERE id = ?').bind(leadId).run(); throw new HttpError(409, SAY_TAKEN); }
  const k = await byToken(env, token);
  await tell(env, k, { firm: 'new', person: 'asked' }, { origin, mail, later, now });
  await audit(env, null, 'call.booked', 'firm', slug, { call: k.id });
  return k;
}

const setStatus = async (env, k, to, from, more = '') => (await env.DB.prepare(`UPDATE calls SET status = ?${more} WHERE id = ? AND status IN (${from.map((s) => `'${s}'`).join(', ')})`).bind(to, k.id).run()).meta.changes === 1;

// ---- the firm: 'confirm', 'another' (it cannot make this time) or 'decline' (it cannot take this case)
export async function firmDoes(env, k, act, { origin, mail, later, now = new Date() } = {}) {
  const ctx = { origin, mail, later, now };
  if (!k.email) throw new HttpError(410, 'This call is no longer active.');
  if (act === 'confirm') {
    if (k.status === 'confirmed') return k;
    if (parseSql(k.slot_start) <= now || !(await setStatus(env, k, 'confirmed', ['waiting'], ", confirmed_at = datetime('now')"))) throw new HttpError(409, 'This time is no longer held. The client has been offered other times.');
    const fresh = await byToken(env, k.token);
    await tell(env, fresh, { person: 'confirmed' }, ctx);
    await audit(env, null, 'call.confirmed', 'firm', k.firm_slug, { call: k.id });
    return fresh;
  }
  if (act !== 'another' && act !== 'decline') throw new HttpError(422, 'Choose confirm, another or decline.');
  if (!(await setStatus(env, k, act === 'another' ? 'moved' : 'declined', ['waiting', 'confirmed']))) throw new HttpError(409, 'This call is not open any more.');
  const fresh = await byToken(env, k.token);
  await tell(env, fresh, { person: fresh.status }, ctx);
  await audit(env, null, `call.${act === 'another' ? 'moved' : 'declined'}`, 'firm', k.firm_slug, { call: k.id });
  return fresh;
}

// ---- the person
const CAN_PICK = ['waiting', 'confirmed', 'moved', 'expired'];
export async function personPicks(env, k, startIso, { origin, mail, later, now = new Date() } = {}) {
  if (!k.email || !CAN_PICK.includes(k.status) || (LIVE.includes(`'${k.status}'`) && parseSql(k.slot_start) <= now)) throw new HttpError(409, 'This call can’t be changed any more.');
  if (k.changes >= MAX_MOVES) throw new HttpError(409, `You have changed this call ${MAX_MOVES} times. Please call the firm instead.`);
  const f = await loadFirm(env, k.firm_slug), slot = (await slotsOf(env, f, { now, exceptCall: k.id })).find((s) => s.start === startIso);
  if (!slot) throw new HttpError(409, SAY_TAKEN);
  const start = new Date(slot.start), by = confirmBy(now, start, f.tz);
  const res = await env.DB.prepare(`UPDATE calls SET slot_start = ?2, slot_end = ?3, status = 'waiting', tz = ?5, confirm_by = ?6, nudge_at = ?7, confirmed_at = NULL, nudged = 0, reminded24 = 0, reminded1 = 0, asked = 0, firm_told = 0, changes = changes + 1
    WHERE id = ?4 AND firm_slug = ?1 AND status = ?8 AND ${NOT_TAKEN}`).bind(k.firm_slug, sqlTime(start), sqlTime(new Date(slot.end)), k.id, f.tz, sqlTime(by), sqlTime(new Date((now.getTime() + by.getTime()) / 2)), k.status).run()
    .catch((err) => { if (/UNIQUE/i.test(String(err.message))) return { meta: { changes: 0 } }; throw err; });
  if (!res.meta.changes) throw new HttpError(409, SAY_TAKEN);
  const fresh = await byToken(env, k.token);
  await tell(env, fresh, { firm: 'changed', person: 'asked' }, { origin, mail, later, now });
  return fresh;
}
export async function personCancels(env, k, { origin, mail, later, now = new Date() } = {}) {
  const live = LIVE.includes(`'${k.status}'`);
  if (!(await setStatus(env, k, 'cancelled', ['waiting', 'confirmed', 'moved', 'expired']))) throw new HttpError(409, 'There is nothing to cancel.');
  if (live) await tell(env, k, { firm: 'cancelled' }, { origin, mail, later, now });
  await audit(env, null, 'call.cancelled', 'firm', k.firm_slug, { call: k.id });
  return byToken(env, k.token);
}
export async function personSays(env, k, called, { origin, mail, later, now = new Date() } = {}) {
  if (k.status !== 'confirmed' || parseSql(k.slot_end) > now) throw new HttpError(409, 'You can tell us after the call.');
  if (!(await setStatus(env, k, called ? 'done' : 'missed', ['confirmed']))) return byToken(env, k.token);
  if (called) await env.DB.prepare("UPDATE firm_calls SET since = datetime('now') WHERE firm_slug = ? AND state != 'held'").bind(k.firm_slug).run(); // a call that took place clears an older miss
  else await missed(env, k, { origin, mail, later });
  await audit(env, null, called ? 'call.done' : 'call.missed', 'firm', k.firm_slug, { call: k.id });
  return byToken(env, k.token);
}

// Two different people let down: the firm's bookings go off, the firm is told why, and the admin is told to call it.
async function missed(env, k, { origin, mail, later = (p) => p }) {
  const n = await env.DB.prepare(`SELECT COUNT(DISTINCT lower(l.email)) AS n FROM calls k JOIN leads l ON l.id = k.lead_id JOIN firm_calls c ON c.firm_slug = k.firm_slug WHERE k.firm_slug = ? AND (k.status = 'missed' OR (k.status = 'expired' AND k.firm_told = 1)) AND k.created_at >= c.since`).bind(k.firm_slug).first();
  if (n.n < MISSES || !(await env.DB.prepare("UPDATE firm_calls SET state = 'held', updated_at = datetime('now') WHERE firm_slug = ? AND state = 'on'").bind(k.firm_slug).run()).meta.changes) return;
  const admins = [...adminEmails(env)]; // (if these two do not go, the firm is still on the admin's to-do list)
  await later((async () => { await toFirm(env, 'held', k, { origin, mail }); if (admins.length) await mail({ to: admins, ...adminHeldMail(await context(env, k, origin)) }); })());
  await audit(env, null, 'calls.held', 'firm', k.firm_slug, {});
}

// ---------------------------------------------------------------- what each side's page shows
const iso = (s) => parseSql(s).toISOString();
export async function personView(env, k, { now = new Date() } = {}) {
  const c = await context(env, k, ''), over = parseSql(k.slot_end) <= now, alive = !!k.email;
  const canPick = alive && CAN_PICK.includes(k.status) && k.changes < MAX_MOVES && !(LIVE.includes(`'${k.status}'`) && parseSql(k.slot_start) <= now);
  const open = canPick ? await callsOf(env, k.firm_slug, { now, exceptCall: k.id }) : null;
  return { who: 'person', alive, status: k.status, over, firm: { name: k.firm_name, path: c.firmUrl, phone: c.firmPhone }, first: c.first, phone: k.phone || '', start: iso(k.slot_start), tz: k.tz, when: c.when, minutes: c.minutes, kind: c.kind, how: c.how, area: c.area, freeCall: c.freeCall,
    confirmBy: iso(k.confirm_by), bring: c.bring, canMove: canPick && !!open && open.days.length > 0, days: open ? open.days : [], others: alive && ['moved', 'expired', 'declined', 'missed'].includes(k.status) ? await otherFirms(env, k, now) : [] };
}
export async function firmView(env, k, { now = new Date() } = {}) {
  const c = await context(env, k, '');
  return { who: 'firm', alive: !!k.email, id: k.id, status: k.status, over: parseSql(k.slot_end) <= now, started: parseSql(k.slot_start) <= now, firm: { name: k.firm_name, path: c.firmUrl, managed: c.managed }, start: iso(k.slot_start), tz: k.tz, when: c.when, minutes: c.minutes, kind: c.kind, confirmBy: c.confirmBy,
    person: { name: k.name || '', phone: k.phone || '', email: k.email || '', message: k.message || '' }, area: c.area, want: c.want };
}
export async function listCalls(env, slug, { now = new Date() } = {}) {
  const { results } = await env.DB.prepare(`${ONE} WHERE k.firm_slug = ? AND (k.status IN ('waiting', 'confirmed') OR k.created_at > ?) AND l.email IS NOT NULL ORDER BY (k.status IN ('waiting', 'confirmed') AND k.slot_end > ?) DESC, k.slot_start LIMIT 60`).bind(slug, sqlTime(new Date(now.getTime() - 60 * DAY)), sqlTime(now)).all();
  return Promise.all(results.map((k) => firmView(env, k, { now })));
}
export async function calendarOf(env, k, origin) {
  if (k.status !== 'confirmed') return null;
  const c = await context(env, k, origin);
  return calendarFile({ id: `call-${k.id}`, start: parseSql(k.slot_start).getTime(), end: parseSql(k.slot_end).getTime(), summary: `Call with ${k.firm_name}`, description: c.how, location: '', url: `${origin}/your-call#${k.token}` });
}

// ---------------------------------------------------------------- every five minutes, with the blog finder
// Each message is claimed with an UPDATE before it is sent, so two runs that overlap never send it twice.
export async function runCallJobs(env, { origin, mail, now = new Date(), limit = 40 } = {}) {
  const ctx = { origin, mail, now }, at = (ms) => sqlTime(new Date(now.getTime() + ms)), did = { nudged: 0, expired: 0, reminded: 0, asked: 0, retried: 0 };
  const each = async (where, binds, fn) => {
    const { results } = await env.DB.prepare(`${ONE} WHERE l.email IS NOT NULL AND ${where} ORDER BY k.id LIMIT ?`).bind(...binds, limit).all();
    for (const k of results) { try { await fn(k); } catch (err) { console.error('call job failed', k.id, err); } }
  };
  const claim = async (col, k, status) => (await env.DB.prepare(`UPDATE calls SET ${col} = 1 WHERE id = ? AND ${col} = 0 AND status = ?`).bind(k.id, status).run()).meta.changes === 1;
  await each('k.owe_next <= ?', [at(0)], async (k) => { await deliver(env, k.id, ctx); did.retried++; });
  await each("k.status = 'waiting' AND k.confirm_by <= ?", [at(0)], async (k) => {
    if (!(await setStatus(env, k, 'expired', ['waiting']))) return;
    did.expired++;
    await tell(env, k, { person: 'expired' }, ctx);
    if (k.firm_told) await missed(env, k, ctx); // a firm our emails never reached did nothing wrong
  });
  await each("k.status = 'waiting' AND k.nudged = 0 AND k.nudge_at <= ? AND k.confirm_by > ?", [at(0), at(0)], async (k) => { if (await claim('nudged', k, 'waiting') && (await tell(env, k, { firm: 'nudge' }, ctx)).firm) did.nudged++; });
  // the day before (only for a call confirmed more than a day ahead), and an hour before, to both sides
  await each("k.status = 'confirmed' AND k.reminded24 = 0 AND k.slot_start <= ? AND k.slot_start > ? AND k.confirmed_at <= datetime(k.slot_start, '-25 hours')", [at(DAY), at(3 * HOUR)], async (k) => { if (await claim('reminded24', k, 'confirmed') && (await tell(env, k, { person: 'tomorrow' }, ctx)).person) did.reminded++; });
  await each("k.status = 'confirmed' AND k.reminded1 = 0 AND k.slot_start <= ? AND k.slot_start > ?", [at(HOUR), at(0)], async (k) => { if (await claim('reminded1', k, 'confirmed') && (await tell(env, k, { firm: 'soon', person: 'soon' }, ctx)).person) did.reminded++; });
  await each("k.status = 'confirmed' AND k.asked = 0 AND k.slot_end <= ? AND k.slot_end > ?", [at(-15 * 60000), at(-3 * DAY)], async (k) => { if (await claim('asked', k, 'confirmed') && (await tell(env, k, { person: 'after' }, ctx)).person) did.asked++; });
  await env.DB.prepare("UPDATE calls SET status = 'done' WHERE status = 'confirmed' AND slot_end <= ?").bind(at(-7 * DAY)).run(); // nobody said otherwise for a week
  return did;
}
