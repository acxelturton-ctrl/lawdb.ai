// The site's own calendar on /book-a-call (book-call.js in the browser, src/lib/calendly.js behind it).
//   GET  /api/book-call/times?w=0|1   ->  { ready, minutes, asks, times: [UTC moments] }, or { ready: false, why } when the page should show Calendly's own calendar instead
//        (why: no-key, key-refused, key-lacks-permission, event-not-found, busy, calendly-error; for whoever is setting it up, never the key)
//   POST /api/book-call               Body: { start, name, email, about, zone, page, utm, botcheck }  ->  { ok, start, minutes }, or { error, code }
// When the email belongs to a LawDB account, the time of the call is kept on it (nothing else), so the account can show it and Approvals can say who has not booked.
import { json, readJson, HttpError, isEmail, clampInt, NO_STORE } from '../lib/http.js';
import { sha256Hex } from '../lib/crypto.js';
import { bump } from '../lib/counter.js';
import { keepCall } from '../lib/setup-call.js';
import { openTimes, book, keyOf, CalendlyError, WINDOWS } from '../lib/calendly.js';

const TTL = 120, TTL_OFF = 30;      // seconds the open times are kept; a failure is kept for less, so the calendar comes back quickly
const PER_VISITOR_DAY = 4;          // bookings one visitor can try in a day (Calendly's free plan takes five a day for the whole site)

export async function times({ request, env, exec }) {
  const w = clampInt(new URL(request.url).searchParams.get('w'), 0, 0, WINDOWS - 1), keep = Number(env.PUBLIC_CACHE_TTL ?? 60) !== 0;
  const key = new Request(new URL(`/api/book-call/times?w=${w}`, request.url).toString());
  if (keep) { const hit = await caches.default.match(key); if (hit) return hit; }
  let body = { ready: false, why: 'no-key' };
  if (keyOf(env)) {
    try { body = { ready: true, more: w < WINDOWS - 1, ...(await openTimes(env, w)) }; } catch (err) { console.error('open times failed:', err.message); body.why = err.why || 'calendly-error'; }
  }
  const ttl = body.ready ? TTL : TTL_OFF, res = json(body, 200, { 'cache-control': keep ? `public, max-age=${ttl}, s-maxage=${ttl}` : 'no-cache' });
  if (keep) exec(caches.default.put(key, res.clone()));
  return res;
}

const line = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
const zoneOf = (v) => { const z = line(v, 64); try { new Intl.DateTimeFormat('en-US', { timeZone: z || 'x' }); return z; } catch { return 'America/New_York'; } };
const SAY = {
  off: [503, 'We could not book that here. Please pick your time in the calendar below.'],
  unsure: [502, 'We could not confirm that. If an invite reaches your email in a few minutes, you are booked. If not, please pick a time below.'],
  taken: [409, 'Someone just took that time. Please pick another.'],
  email: [422, 'Please check your email address.'],
};

export async function make({ request, env, exec }) {
  const b = await readJson(request, 4000);
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw new HttpError(400, 'Invalid request body');
  if (b.botcheck) return json({ ok: true }, 200, NO_STORE); // a box people cannot see
  const name = line(b.name, 100), email = line(b.email, 254), start = line(b.start, 40), at = Date.parse(start);
  if (name.length < 2) throw new HttpError(422, 'Please enter your name.');
  if (!isEmail(email)) throw new HttpError(422, 'Please check your email address.');
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(start) || !(at > Date.now()) || at > Date.now() + (WINDOWS * 31 + 1) * 86400000) throw new HttpError(422, 'Please pick a time.');
  const say = (code) => json({ error: SAY[code][1], code }, SAY[code][0], NO_STORE);
  if (!keyOf(env)) return say('off');
  const who = (await sha256Hex('book:' + (request.headers.get('cf-connecting-ip') || 'local'))).slice(0, 20);
  if ((await bump(env, 'book-visitor', who, '')) > PER_VISITOR_DAY) return say('off');
  const u = b.utm && typeof b.utm === 'object' ? b.utm : {};
  try {
    const made = await book(env, { start, name, email, zone: zoneOf(b.zone), about: line(b.about, 500), utm: { source: line(u.source, 80) || 'lawdb.ai', medium: line(u.medium, 80) || 'book-a-call', campaign: line(u.campaign, 80) } });
    exec(bump(env, 'ev', 'booked-call', b.page === 'account' ? '/account' : '/book-a-call').catch((err) => console.error('counting a booked call failed', err)));
    await keepCall(env, email.toLowerCase(), made.start); // the booking stands either way
    return json({ ok: true, ...made }, 201, NO_STORE);
  } catch (err) {
    if (!(err instanceof CalendlyError)) throw err;
    if (err.code !== 'taken') console.error('booking a call failed:', err.message);
    return say(err.code);
  }
}
