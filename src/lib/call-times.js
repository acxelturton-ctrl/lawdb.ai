// When a firm can take calls: its hours, the open times cut from them, time zones, holidays, and the small texts and calendar file that go with a time.
// Used by src/lib/calls.js. No library: the platform's own Intl does the time zones. The hours are kept in firm_calls.settings.
import { HttpError, isEmail } from './http.js';
import { STATE_TZ } from './us.js';

export const KINDS = ['phone', 'video', 'office'];
export const LENGTHS = [15, 20, 30, 45, 60];
export const NOTICE_HOURS = [2, 4, 12, 24, 48, 72];
export const DAYS_AHEAD = [7, 14, 21, 30];
export const DAY_NAMES = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const DEFAULT_TIMES = { windows: [], minutes: 30, noticeHours: 12, daysAhead: 14, perDay: 6, kind: 'phone', place: '', link: '', replyTo: '', auto: false };

export const sqlTime = (d) => d.toISOString().slice(0, 19).replace('T', ' ');           // what SQLite's datetime('now') looks like
export const parseSql = (s) => new Date(String(s).replace(' ', 'T') + 'Z');
export const pad = (n) => String(n).padStart(2, '0');
const parse = (s, fallback) => { try { const v = JSON.parse(s); return v === null || v === undefined ? fallback : v; } catch { return fallback; } };
const toMin = (hm) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3));
const HM = /^([01]\d|2[0-3]):([0-5]\d)$/;

// The firm's own clock. Most states have one time zone; for the ones with two, the firm's place on the map decides (Panama City is an hour behind Miami). The lines are close, not exact:
// the zone is always written next to a time, so a firm right at a border can see which one is used.
const C = 'America/Chicago', E = 'America/New_York', M = 'America/Denver', P = 'America/Los_Angeles';
const SPLIT = {
  FL: (lat, lng) => (lng < -85.0 ? C : E),
  TN: (lat, lng) => (lng > -84.95 || (lat < 35.45 && lng > -85.45) ? E : C),
  KY: (lat, lng) => (lng < -86.1 || (lat < 37.2 && lng < -85.2) ? C : E),
  IN: (lat, lng) => ((lat > 40.7 && lng < -86.9) || (lat < 38.45 && lng < -87.05) ? C : null),
  TX: (lat, lng) => (lng < -104.9 ? M : C),
  KS: (lat, lng) => (lng < -101.5 && lat < 40 && lat > 37.7 ? M : C),
  NE: (lat, lng) => (lng < -101.3 ? M : C),
  SD: (lat, lng) => (lng < -100.6 ? M : C),
  ND: (lat, lng) => (lng < -101.3 && lat < 47.5 ? M : C),
  ID: (lat) => (lat > 45.6 ? P : null),
  OR: (lat, lng) => (lng > -117.6 && lat > 42.45 && lat < 44.5 ? 'America/Boise' : P),
};
export function tzOf(state, lat, lng) {
  const s = String(state || '').toUpperCase(), split = Object.hasOwn(SPLIT, s) && Number.isFinite(lat) && Number.isFinite(lng) ? SPLIT[s](lat, lng) : null;
  return split || (Object.hasOwn(STATE_TZ, s) ? STATE_TZ[s] : E);
}

// ---------------------------------------------------------------- time zones (no library: the platform's Intl)
// The wall-clock parts of an instant in a zone: { y, m, d, hh, mm, iso } with iso = 1 (Monday) to 7 (Sunday).
const CLOCKS = new Map(); // one formatter for each zone: making one is slow, and the Find page asks for the open times of every firm at once
const clock = (tz) => { if (!CLOCKS.has(tz)) CLOCKS.set(tz, new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })); return CLOCKS.get(tz); };
export function localParts(ms, tz) {
  const parts = clock(tz).formatToParts(new Date(ms));
  const g = (t) => Number(parts.find((p) => p.type === t).value);
  const y = g('year'), m = g('month'), d = g('day');
  return { y, m, d, hh: g('hour') % 24, mm: g('minute'), ss: g('second'), iso: ((new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7) + 1 };
}
const offsetMin = (ms, tz) => { const p = localParts(ms, tz); return Math.round((Date.UTC(p.y, p.m - 1, p.d, p.hh, p.mm, p.ss) - Math.floor(ms / 1000) * 1000) / 60000); };
// The instant that shows this wall-clock time in the zone (null when the clock skips it, on the night the clocks go forward).
export function zonedToUtc(y, m, d, hh, mm, tz) {
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  let t = guess - offsetMin(guess, tz) * 60000;
  t = guess - offsetMin(t, tz) * 60000;
  const p = localParts(t, tz);
  return p.y === y && p.m === m && p.d === d && p.hh === hh && p.mm === mm ? t : null;
}
const dayKey = (ms, tz) => { const p = localParts(ms, tz); return `${p.y}-${pad(p.m)}-${pad(p.d)}`; };

// ---------------------------------------------------------------- the days most law offices are closed: the federal holidays, on the day they are observed, except Columbus Day
const YEARS = new Map();
export function holidays(y) {
  if (YEARS.has(y)) return YEARS.get(y);
  const key = (m, d) => `${y}-${pad(m)}-${pad(d)}`, dow = (m, d) => new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const nth = (m, day, n) => 1 + ((7 + day - dow(m, 1)) % 7) + (n - 1) * 7;
  const observed = (m, d) => { const x = new Date(Date.UTC(y, m - 1, d)), w = x.getUTCDay(); x.setUTCDate(d + (w === 6 ? -1 : w === 0 ? 1 : 0)); return x.toISOString().slice(0, 10); }; // Saturday: the Friday before; Sunday: the Monday after
  const both = (m, d) => [key(m, d), observed(m, d)];
  const nextNewYear = new Date(Date.UTC(y + 1, 0, 1)).getUTCDay() === 6 ? [key(12, 31)] : [];
  const set = new Set([...both(1, 1), key(1, nth(1, 1, 3)), key(2, nth(2, 1, 3)), key(5, 31 - ((dow(5, 31) + 6) % 7)), ...both(6, 19), ...both(7, 4), key(9, nth(9, 1, 1)), ...both(11, 11), key(11, nth(11, 4, 4)), ...both(12, 25), ...nextNewYear]);
  YEARS.set(y, set);
  return set;
}
export const isHoliday = (day) => holidays(Number(day.slice(0, 4))).has(day);

// ---------------------------------------------------------------- the firm's hours
// Checked on every save (the browser is never trusted). `windows` are the hours of each weekday the firm takes calls ({ day: 1..7, from: '09:00', to: '17:00' }, two a day at most).
export function cleanTimes(input) {
  const o = input && typeof input === 'object' ? input : {};
  const pick = (v, allowed, what) => { const n = Number(v); if (!allowed.includes(n)) throw new HttpError(422, `${what} is not one of the choices.`); return n; };
  const minutes = pick(o.minutes ?? DEFAULT_TIMES.minutes, LENGTHS, 'The length of a call');
  const windows = [];
  for (const w of Array.isArray(o.windows) ? o.windows : []) {
    const day = Number(w && w.day), from = String((w && w.from) ?? ''), to = String((w && w.to) ?? '');
    if (!Number.isInteger(day) || day < 1 || day > 7) throw new HttpError(422, 'Each time needs a day of the week.');
    if (!HM.test(from) || !HM.test(to)) throw new HttpError(422, 'Use times like 09:00 and 17:00.');
    if (toMin(to) - toMin(from) < minutes) throw new HttpError(422, `${DAY_NAMES[day]}: the hours must be at least ${minutes} minutes long.`);
    windows.push({ day, from, to });
  }
  if (windows.length > 14) throw new HttpError(422, 'That is too many time blocks (two a day at most).');
  windows.sort((a, b) => a.day - b.day || toMin(a.from) - toMin(b.from));
  for (let i = 1; i < windows.length; i++) if (windows[i].day === windows[i - 1].day && toMin(windows[i].from) < toMin(windows[i - 1].to)) throw new HttpError(422, `${DAY_NAMES[windows[i].day]}: the two time blocks overlap.`);
  const kind = String(o.kind ?? DEFAULT_TIMES.kind);
  if (!KINDS.includes(kind)) throw new HttpError(422, 'Choose phone, video or in person.');
  const text = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
  const place = text(o.place, 200);
  let link = '';
  if (kind === 'office' && place.length < 3) throw new HttpError(422, 'Say where your office is (the address people should come to).');
  if (kind === 'video') {
    link = text(o.link, 300);
    let u = null; try { u = new URL(link); } catch { /* checked below */ }
    if (!u || u.protocol !== 'https:' || u.username || u.password) throw new HttpError(422, 'Paste the video call link (it must start with https://).');
    link = u.toString();
  }
  const replyTo = text(o.replyTo, 254).toLowerCase();
  if (replyTo && !isEmail(replyTo)) throw new HttpError(422, 'Replies need a valid email address (or leave it empty).');
  return {
    windows, minutes, kind, place, link, replyTo, auto: o.auto === true,
    noticeHours: pick(o.noticeHours ?? DEFAULT_TIMES.noticeHours, NOTICE_HOURS, 'The notice'),
    daysAhead: pick(o.daysAhead ?? DEFAULT_TIMES.daysAhead, DAYS_AHEAD, 'How far ahead'),
    perDay: (() => { const n = Number(o.perDay ?? DEFAULT_TIMES.perDay); if (!Number.isInteger(n) || n < 1 || n > 12) throw new HttpError(422, 'Calls a day must be 1 to 12.'); return n; })(),
  };
}
export const timesReady = (t) => !!(t && t.windows && t.windows.length);

export async function getTimes(env, slug) {
  const row = await env.DB.prepare('SELECT settings FROM firm_calls WHERE firm_slug = ?').bind(slug).first();
  return { ...DEFAULT_TIMES, ...(row ? parse(row.settings, {}) : {}) };
}
// (a firm that saves hours for the first time starts paused; saveCalls in calls.js switches it on)
export async function saveTimes(env, slug, input) {
  const t = cleanTimes(input);
  await env.DB.prepare("INSERT INTO firm_calls (firm_slug, state, settings) VALUES (?, 'paused', ?) ON CONFLICT (firm_slug) DO UPDATE SET settings = excluded.settings, updated_at = datetime('now')").bind(slug, JSON.stringify(t)).run();
  return t;
}

// ---------------------------------------------------------------- open times
// The firm's open times from now: its hours, cut into slots of its length, minus what is booked, minus what is too soon. `every` offers every time of a day that still has room (the day's
// limit counts calls, not choices), `closed(day)` leaves out holidays, and `days` stops after that many days with something open.
export function generateSlots(times, tz, { now = new Date(), booked = [], every = false, closed = null, days = 0 } = {}) {
  const out = [];
  if (!timesReady(times)) return out;
  let found = 0;
  const { minutes } = times, earliest = now.getTime() + times.noticeHours * 3600e3, today = localParts(now.getTime(), tz);
  for (let off = 0; off <= times.daysAhead; off++) {
    const dt = new Date(Date.UTC(today.y, today.m - 1, today.d + off));
    const y = dt.getUTCFullYear(), m = dt.getUTCMonth() + 1, d = dt.getUTCDate(), iso = ((dt.getUTCDay() + 6) % 7) + 1, key = `${y}-${pad(m)}-${pad(d)}`;
    if (closed && closed(key)) continue;
    const room = times.perDay - booked.filter((b) => dayKey(b.start, tz) === key).length;
    const day = [];
    for (const w of times.windows.filter((x) => x.day === iso)) {
      for (let t = toMin(w.from); t + minutes <= toMin(w.to); t += minutes) {
        const start = zonedToUtc(y, m, d, Math.floor(t / 60), t % 60, tz);
        if (start === null || start < earliest) continue;
        const end = start + minutes * 60000;
        if (booked.some((b) => b.start < end && b.end > start)) continue;
        day.push({ start: new Date(start).toISOString(), end: new Date(end).toISOString(), day: key });
      }
    }
    const open = room <= 0 ? [] : every ? day : day.slice(0, room);
    out.push(...open);
    if (open.length && ++found === days) break;
  }
  return out;
}
export async function bookedTimes(env, slug, now, { exceptCall = 0 } = {}) {
  const { results } = await env.DB.prepare("SELECT slot_start, slot_end FROM calls WHERE firm_slug = ? AND status IN ('waiting', 'confirmed') AND slot_end > ? AND id != ?").bind(slug, sqlTime(now), exceptCall).all();
  return results.map((r) => ({ start: parseSql(r.slot_start).getTime(), end: parseSql(r.slot_end).getTime() }));
}

// ---------------------------------------------------------------- what to have ready (a short fixed list per kind of lawyer; it is not advice, only what makes a first call useful)
export const BRING = {
  business: ['Your company’s name and its incorporation papers', 'The contract or agreement in question', 'Emails or letters with the other side', 'Any deadlines you have been given'],
  criminal: ['Any charging papers, tickets or notices you received', 'Your court date and the court’s location', 'The name of the police department or officer, if you have it', 'A short written timeline of what happened'],
  traffic: ['Your ticket or summons', 'Your driver’s licence number', 'Your court date, if you have one', 'Photos or dashcam video, if any'],
  injury: ['Photos of your injuries and of the scene', 'The names of the doctors and clinics you have seen', 'Any insurance letters or claim numbers', 'A police or incident report number, if there is one'],
  employment: ['Your employment contract or offer letter', 'Your termination letter, or recent emails from your employer', 'Your last few pay stubs', 'The dates: when you started and when things changed'],
  family: ['The names and birth dates of any children', 'Your date of marriage, or when you separated', 'Any agreement or court order you already have', 'A list of the main assets and debts, if you can'],
  litigation: ['Any court papers you have received', 'The contract or documents at the centre of the dispute', 'Emails and letters with the other side', 'A short timeline of what happened'],
  wills: ['A list of your assets (home, accounts, investments)', 'The names of the people you want to include', 'Any existing will or power of attorney', 'If someone has died: the death certificate and any will you have found'],
  immigration: ['Your passport and any permits or visas', 'Your application number, or any letters from the immigration authorities', 'Your history: when you arrived, studied or worked in the United States', 'Any refusal letters'],
  realestate: ['The purchase agreement, or the listing', 'The names of the other parties and of their lawyers or agents', 'Any deed, title or survey documents you have', 'The key dates: closing, financing, deadlines'],
};
export const bringList = (area) => BRING[area] || BRING.litigation;

// "Thursday, December 10, 10:00 AM EST" in the firm's time zone (the person's page also shows it in their own)
export function whenText(d, tz) {
  try { return new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: tz, timeZoneName: 'short' }).format(d); } catch { return d.toISOString(); }
}
export function howText(how, { booked = false } = {}) {
  if (how.kind === 'video') return booked && how.link ? `Video call. Join here: ${how.link}` : 'Video call. The link comes with your confirmation.';
  if (how.kind === 'office') return `In person: ${how.place}`;
  return 'Phone call: the firm will call you at the number you gave.';
}

// ---------------------------------------------------------------- the calendar file
function fold(line) { // lines are cut at 75 bytes, never in the middle of a character
  const enc = new TextEncoder(), out = []; let cur = '', bytes = 0;
  for (const ch of line) { const n = enc.encode(ch).length; if (bytes + n > 75) { out.push(cur); cur = ' '; bytes = 1; } cur += ch; bytes += n; }
  out.push(cur); return out.join('\r\n');
}
const icsText = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const icsTime = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
export function calendarFile({ id, start, end, summary, description = '', location = '', url = '', now = new Date() }) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//LawDB//Call//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VEVENT', `UID:${id}@lawdb.ai`, `DTSTAMP:${icsTime(now.getTime())}`,
    `DTSTART:${icsTime(start)}`, `DTEND:${icsTime(end)}`, `SUMMARY:${icsText(summary)}`, ...(description ? [`DESCRIPTION:${icsText(description)}`] : []), ...(location ? [`LOCATION:${icsText(location)}`] : []), ...(url ? [`URL:${url}`] : []),
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Call', 'TRIGGER:-PT1H', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'];
  return lines.map(fold).join('\r\n') + '\r\n';
}
