// The owner's Calendly, behind the site's own calendar on /book-a-call, the same setup as lawdb.ca's: people book without leaving the page. Calendly still decides which times are open and sends the invite, the Google Meet link, the reminders and the link to change the time. LawDB only shows the
// times and passes the booking on, with the CALENDLY_TOKEN secret, which never leaves the server. Nothing the visitor types is stored or logged here.
//
// The token needs three permissions: users:read, event_types:read, scheduled_events:write. Calendly's free plan allows 50 requests a minute and FIVE bookings a day this way
// (paid: 100 a day), counted for the whole Calendly account, so lawdb.ca's bookings use the same allowance. That is why times are kept for two minutes and the page falls back to Calendly's own calendar whenever this cannot finish the job.
const LINK = 'https://calendly.com/lawdb-info/30min';
export const WINDOWS = 2;             // how far ahead people can look: two stretches of 31 days (Calendly allows 31 days per question)
const DAY = 86400000, WAIT = 8000, KEEP = 600000;

// `code` tells the page what to do: 'off' (use Calendly's own calendar), 'taken' (pick another time), 'email' (check the address), 'unsure' (it may or may not have gone through).
export class CalendlyError extends Error {
  constructor(code, message) { super(message || code); this.code = code; }
}

// The key as saved in Cloudflare, without what slips in when it is pasted: spaces, line breaks, quotes, the word "Bearer".
export const keyOf = (env) => String(env.CALENDLY_TOKEN || '').trim().replace(/^["'`]+|["'`]+$/g, '').replace(/^bearer\s+/i, '').replace(/\s+/g, '');

async function ask(env, path, body) {
  let res;
  try {
    res = await fetch((env.CALENDLY_API_BASE || 'https://api.calendly.com') + path, {
      method: body ? 'POST' : 'GET',
      headers: { authorization: `Bearer ${keyOf(env)}`, accept: 'application/json', ...(body ? { 'content-type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(WAIT),
    });
  } catch (err) {
    throw new CalendlyError(body ? 'unsure' : 'off', `Calendly did not answer (${err.name})`); // a booking that timed out may still have been made
  }
  const data = await res.json().catch(() => null);
  if (res.ok && data) return data;
  // Calendly's own words can repeat what the visitor typed, so only the title and the names of the fields are kept
  const fields = ((data && data.details) || []).map((d) => String(d.parameter || d.code || '')).filter(Boolean).slice(0, 5);
  const err = new CalendlyError(body && (res.ok || res.status >= 500) ? 'unsure' : 'off', `Calendly said ${res.status} ${String((data && data.title) || '').slice(0, 60)} ${fields.join(' ')}`.trim());
  err.status = res.status; err.fields = fields; err.why = { 401: 'key-refused', 403: 'key-lacks-permission', 429: 'busy' }[res.status] || 'calendly-error';
  throw err;
}

// What the owner's event asks for. null = this event needs something the short form does not have (a phone number, a required choice), so Calendly's own calendar is used instead.
const JUST_KIND = ['google_conference', 'zoom_conference', 'microsoft_teams_conference', 'gotomeeting_conference', 'webex_conference', 'inbound_call'];
export function readEvent(t) {
  if (!t || !t.uri || t.active === false) return null;
  const places = t.locations || [], place = places[0];
  if (places.length > 1) return null; // the visitor would have to choose
  let location = null;
  if (place) {
    if (JUST_KIND.includes(place.kind)) location = { kind: place.kind };
    else if (['physical', 'custom'].includes(place.kind) && place.location) location = { kind: place.kind, location: place.location };
    else return null;
  }
  const asked = (t.custom_questions || []).filter((q) => q.enabled), open = asked.find((q) => q.required && ['string', 'text'].includes(q.type)) || asked.find((q) => ['string', 'text'].includes(q.type));
  if (asked.some((q) => q.required && q !== open)) return null;
  return { uri: t.uri, minutes: Number(t.duration) || 30, location, question: open ? { name: open.name, position: open.position, required: !!open.required } : null };
}

let kept = null; // the event, for ten minutes per server copy: two questions saved on every look
export async function theEvent(env, now = Date.now()) {
  const key = keyOf(env);
  if (!key) throw new CalendlyError('off', 'no Calendly key');
  if (kept && kept.key === key && now - kept.at < KEEP) return kept.event;
  const me = await ask(env, '/users/me');
  const list = await ask(env, `/event_types?${new URLSearchParams({ user: me.resource.uri, active: 'true', count: '100' })}`);
  const want = String(env.CALENDLY_EVENT || LINK).replace(/\/+$/, ''), all = list.collection || [];
  const event = readEvent(all.find((t) => String(t.scheduling_url || '').replace(/\/+$/, '') === want));
  if (!event) throw Object.assign(new CalendlyError('off', 'the Calendly event was not found, or asks for something the form does not have'), { why: 'event-not-found' });
  kept = { key, at: now, event };
  return event;
}
export const forget = () => { kept = null; };

// The open times of one 31-day stretch, as UTC moments. The page groups them by day in the visitor's own time zone.
async function between(env, event, from, to) {
  const q = new URLSearchParams({ event_type: event.uri, start_time: new Date(from).toISOString(), end_time: new Date(to).toISOString() });
  return ((await ask(env, `/event_type_available_times?${q}`)).collection || []).filter((s) => s.status === 'available' && s.start_time).map((s) => new Date(s.start_time).toISOString());
}
export async function openTimes(env, stretch = 0, now = Date.now()) {
  const event = await theEvent(env, now), today = Math.floor(now / DAY) * DAY;
  const times = await between(env, event, stretch ? today + stretch * 31 * DAY : now + 60000, today + (stretch + 1) * 31 * DAY);
  return { minutes: event.minutes, asks: event.question ? { required: event.question.required } : null, times: [...new Set(times)].sort() };
}

export async function book(env, { start, name, email, zone, about, utm = {} }, now = Date.now()) {
  const event = await theEvent(env, now), at = Date.parse(start);
  const free = async () => (await between(env, event, at - 60000 > now ? at - 60000 : now + 1000, at + 60000)).includes(new Date(at).toISOString());
  if (!(await free())) throw new CalendlyError('taken'); // asked first, so a time that has gone does not use up one of the day's bookings
  const q = event.question;
  try {
    await ask(env, '/invitees', {
      event_type: event.uri, start_time: new Date(at).toISOString(), invitee: { name, email, timezone: zone },
      ...(event.location ? { location: event.location } : {}),
      ...(q && (about || q.required) ? { questions_and_answers: [{ question: q.name, answer: about || 'Not given', position: q.position }] } : {}),
      tracking: { utm_source: utm.source || null, utm_medium: utm.medium || null, utm_campaign: utm.campaign || null, utm_content: null, utm_term: null, salesforce_uuid: null },
    });
  } catch (err) {
    if (err.status === 400) {
      if ((err.fields || []).some((f) => /email/i.test(f))) throw new CalendlyError('email', err.message);
      if (!(await free().catch(() => true))) throw new CalendlyError('taken'); // somebody took it in the same second
    }
    throw err;
  }
  return { start: new Date(at).toISOString(), minutes: event.minutes };
}
