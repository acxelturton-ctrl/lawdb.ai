// The Book a call page (book-a-call.html, book-call.css, book-call.js), the same page as lawdb.ca's:  node --no-warnings scripts/test-book-call.mjs
import { readFileSync, existsSync } from 'node:fs';
import vm from 'node:vm';
import worker from '../src/worker.js';
import { readEvent, forget, keyOf } from '../src/lib/calendly.js';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };
const html = readFileSync('book-a-call.html', 'utf8'), css = readFileSync('book-call.css', 'utf8'), js = readFileSync('book-call.js', 'utf8');
const main = html.slice(html.indexOf('<main class="bk">'), html.indexOf('</main>'));

// ---- the page
ok(/<title>Get Your Law Firm Found on Google \| Free Call \| LawDB\.ai<\/title>/.test(html) && html.includes('rel="canonical" href="https://lawdb.ai/book-a-call"'), 'title and canonical');
ok(html.includes('href="book-call.css?v=3"') && html.includes('src="book-call.js?v=3"') && !/assets\.calendly\.com/.test(html), 'its own stylesheet and script; nothing of Calendly\'s is loaded with the page');
const steps = [...main.matchAll(/data-step="([a-z]+)"/g)].map((m) => m[1]);
ok(steps.join() === 'start,benefits,setup,schedule,booked' && steps.every((s) => main.includes(`id="${s}"`)), 'the progress bar has its five steps, in order, each with its card');
ok(/id="booked"[^>]* hidden>/.test(main), 'the "You\'re booked" card is hidden until a time is booked');
ok(/id="calendlyWidget" hidden data-url="https:\/\/calendly\.com\/lawdb-info\/30min\?/.test(main) && /id="bkAlt" hidden>.*href="https:\/\/calendly\.com\/lawdb-info\/30min"/.test(main) && /<noscript>.*calendly\.com\/lawdb-info\/30min/.test(main), 'the calendar is ours; Calendly\'s own waits, hidden, with a plain link');
for (const id of js.match(/\$\('(\w+)'\)/g).map((m) => m.slice(3, -2))) ok(main.includes(`id="${id}"`), `the page has #${id}`);
ok(!/lawdb\.ca|Canad|provinc|enquir|\$199|7 days|grow-your-practice|request-a-lawyer/i.test(main) && /\$89 a month/.test(main) && /30 days are free/.test(main), 'US terms: $89, 30 days free, nothing Canadian');
ok(!/\b(guarantee|he|his)\b/i.test(main) && /Can you promise we’ll be first on Google\?<\/summary><p>No,/.test(main), 'no promise of a place on Google');
ok(/href="\/add-your-firm"/.test(main) && /Do I need a call\?<\/summary><p>No\./.test(main) && main.includes('href="/get-matched"'), 'a free listing needs no call, and someone looking for a lawyer is sent to the right page');
for (const [, src] of main.matchAll(/<img src="\/([^"]+)"/g)) ok(existsSync(src), `${src} exists`);
for (const [, path] of main.matchAll(/href="\/([a-z-]+)"/g)) ok(existsSync(`${path}.html`), `/${path} exists`);
ok(html.includes('googlesyndication.com') && html.includes('id="menuDrawer"') && html.includes('<footer class="site-footer">'), 'AdSense, menu and footer unchanged');
ok(!/#(fffdf8|f4ecd8|fbf3dc|fffaf0|f7f1e0|faf6ea|fdf8ee|ece6d3)\b/i.test(css) && !/gradient\(/.test(css), 'no cream and no gradients');

// ---- the script, run against a small stand-in page with its own pretend server
function el(tag) {
  const on = {}, at = {}, n = { tag, kids: [], dataset: {}, style: {}, hidden: false, value: '', className: '', _t: '', on, at, scrollIntoView() { n.seen = true; }, focus() { n.focused = true; }, setAttribute(k, v) { at[k] = v; }, removeAttribute(k) { delete at[k]; }, getAttribute: (k) => at[k], addEventListener(t, f) { on[t] = f; }, appendChild(c) { n.kids.push(c); return c; }, querySelector: () => null };
  Object.defineProperty(n, 'textContent', { get: () => n._t + n.kids.map((k) => k.textContent).join(' '), set: (v) => { n._t = String(v); n.kids.length = 0; } });
  return n;
}
const all = (n, f, out = []) => { for (const k of n.kids) { if (f(k)) out.push(k); all(k, f, out); } return out; };
const tops = { start: 500, benefits: 900, setup: 1300, schedule: 1700 }, tick = () => new Promise((r) => setTimeout(r, 5));
const DAY = 86400000, noon = Math.floor(Date.now() / DAY) * DAY + 17 * 3600000, T = [2, 2, 3].map((d, i) => new Date(noon + d * DAY + i * 1800000).toISOString()); // 17:00 UTC: the same day all over the US
async function open({ zone = 'America/Chicago', times = { ready: true, more: false, minutes: 30, asks: { required: false }, times: T }, reply = [201, { ok: true }], user = null, search = '' } = {}) {
  let y = 0, seen; const ids = {}, on = {}, scripts = [], sent = [], asked = [], widgets = [];
  const get = (id) => ids[id] || (ids[id] = Object.assign(el(id), { hidden: new RegExp(`id="${id}"[^>]* hidden`).test(main) }, tops[id] ? { getBoundingClientRect: () => ({ top: tops[id] - y }) } : {}));
  get('bkFill').style.setProperty = (k, v) => { ids.bkFill.p = v; }; get('calendlyWidget').dataset.url = 'https://calendly.com/lawdb-info/30min?x=1';
  get('bkForm').elements = { name: el('input'), email: el('input'), about: el('input'), botcheck: { checked: false } };
  const dots = steps.map((s, i) => { const c = new Set(), a = i < 4 ? el('a') : null; return { classList: { toggle: (k, v) => (v ? c.add(k) : c.delete(k)), has: (k) => c.has(k) }, querySelector: () => a }; });
  class IO { constructor(f) { seen = f; } observe() {} disconnect() {} }
  const win = { innerHeight: 800, addEventListener: (t, f) => { on[t] = f; }, dispatchEvent: (e) => on[e.type] && on[e.type](e), requestAnimationFrame: (f) => f(), matchMedia: () => ({ matches: true }), IntersectionObserver: IO };
  const document = { getElementById: get, querySelectorAll: () => dots, createElement: el, head: { appendChild(s) { scripts.push(s.src); win.Calendly = { initInlineWidget: (o) => widgets.push(o) }; s.onload(); } } };
  const real = Intl.DateTimeFormat, DTF = function (l, o) { const f = new real(l, { timeZone: zone, ...o }); return f; };
  const res = (c, d) => ({ ok: c < 400, status: c, json: async () => d });
  const fetch = async (u, o) => { asked.push(u); if (u === '/api/auth/me') return res(200, { user }); if (u.startsWith('/api/book-call/times')) return times ? res(200, times) : res(500, {}); sent.push(JSON.parse(o.body)); return res(...reply); };
  vm.runInNewContext(js, { window: win, document, IntersectionObserver: IO, fetch, location: { search }, URLSearchParams, CustomEvent: class { constructor(t) { this.type = t; } }, Intl: { DateTimeFormat: DTF }, Promise, Math, Date, parseInt, Object, Error, JSON });
  const p = { ids, on, scripts, sent, asked, widgets, lit: () => dots.filter((d) => d.classList.has('on')).length, scroll: (v) => { y = v; on.scroll(); return [p.lit(), ids.bkFill.p]; }, near: async () => { seen([{ isIntersecting: true }]); await tick(); },
    days: () => all(ids.bkDays, (n) => n.dataset.day), slots: () => all(ids.bkSlots, (n) => n.dataset.at), press: (box, b) => ids[box].on.click({ target: { closest: () => b } }),
    book: async (who) => { p.press('bkSlots', p.slots()[0]); Object.entries(who).forEach(([k, v]) => { ids.bkForm.elements[k].value = v; }); ids.bkForm.on.submit({ preventDefault() {} }); await tick(); } };
  return p;
}
const who = { name: 'Pat Doe', email: 'pat@firm.test', about: 'firm.test' };
{
  const p = await open({ user: { email: 'signed@in.test' }, search: '?utm_source=email' });
  const a = p.scroll(0), b = p.scroll(700), c = p.scroll(2000);
  ok(a[0] === 1 && b[0] === 2 && c[0] === 4 && a[1] < b[1] && b[1] < c[1] && c[1] < 1, 'the bar fills as the reader scrolls, and stops before Booked');
  ok(p.asked.length === 0, 'the open times are not asked for until the calendar is near');
  await p.near();
  ok(p.asked.includes('/api/book-call/times?w=0') && p.ids.bkWait.hidden && !p.ids.bkPick.hidden && p.scripts.length === 0, 'then the calendar shows, with nothing of Calendly\'s');
  ok(p.ids.bkForm.elements.email.value === 'signed@in.test', 'somebody signed in has their email filled in');
  ok(p.ids.bkZone.kids.map((z) => z.textContent).join() === 'Eastern Time,Central Time,Mountain Time,Arizona Time,Pacific Time,Alaska Time,Hawaii Time' && p.ids.bkZone.kids[1].selected, 'the US time zones, with the visitor\'s own picked');
  const first = p.slots().map((s) => s.textContent.replace(/\s/g, ' '));
  ok(p.slots().length === 2 && first.every((t) => /^1[12]:[03]0 (AM|PM)$/.test(t)), `the first open day's times, in the visitor's time zone (${first.join(', ')})`);
  p.press('bkSlots', p.slots()[0]);
  ok(p.ids.bkPick.hidden && !p.ids.bkForm.hidden && /\(Central Time\)$/.test(p.ids.bkChosen.textContent), 'picking a time opens the form and says the time back');
  p.ids.bkBack.on.click(); ok(!p.ids.bkPick.hidden && p.ids.bkForm.hidden, 'Change goes back to the times');
  await p.book(who); const s = p.sent[0];
  ok(s.start === T[0] && s.name === who.name && s.email === who.email && s.about === who.about && s.zone === 'America/Chicago' && s.botcheck === false && s.utm.source === 'email', 'the booking is sent with the time, the person and their time zone');
  ok(p.lit() === 5 && p.ids.bkFill.p === 1 && !p.ids.booked.hidden && p.ids.booked.seen && /Central Time/.test(p.ids.bkWhen.textContent), 'once booked, the last step lights up and the "You\'re booked" card shows the time');
}
{ const p = await open({ zone: 'Europe/London' }); await p.near(); ok(p.ids.bkZone.kids[0].textContent === 'London time' && p.ids.bkZone.kids.length === 8, 'a visitor from elsewhere gets their own zone in the list'); }
{ const p = await open({ reply: [409, { code: 'taken', error: 'Someone just took that time.' }] }); await p.near(); await p.book(who); ok(!p.ids.bkPick.hidden && p.slots().length === 1 && /took that time/.test(p.ids.bkNote.textContent) && p.ids.booked.hidden, 'a time that has just gone: the visitor is told, and it leaves the list'); }
{ const p = await open({ reply: [503, { code: 'off', error: 'Pick below.' }] }); await p.near(); await p.book(who); ok(p.scripts.length === 1 && p.widgets[0].prefill.email === who.email && p.ids.booked.hidden, 'when ours cannot book it, Calendly\'s calendar opens with what was typed'); }
for (const [what, times] of [['no key', { ready: false }], ['a server error', null]]) {
  const p = await open({ times }); await p.near(); const cal = p.ids.calendlyWidget;
  ok(p.scripts.length === 1 && p.widgets.length === 1 && p.widgets[0].parentElement === cal && !cal.hidden && !p.ids.bkAlt.hidden && p.ids.bkPick.hidden && p.ids.bkWait.hidden, `${what}: Calendly's own calendar takes its place`);
  p.on.message({ origin: 'https://evil.example', data: { event: 'calendly.event_scheduled' } }); p.on.message({ origin: 'https://calendly.com', data: 'x' }); ok(p.ids.booked.hidden, 'a message from any other site does nothing');
  p.on.message({ origin: 'https://calendly.com', data: { event: 'calendly.page_height', payload: { height: '980px' } } }); p.on.message({ origin: 'https://calendly.com', data: { event: 'calendly.event_scheduled' } });
  ok(cal.style.height === '980px' && p.lit() === 5 && !p.ids.booked.hidden, 'it grows to fit, and a booking there counts too');
}

// ---- the server side (src/routes/book-call.js, src/lib/calendly.js), through the real Worker with a stand-in Calendly
{
const DAY = 86400000, soon = (days, h = 15) => new Date(Math.floor(Date.now() / DAY) * DAY + days * DAY + h * 3600000).toISOString();
const EVENT = { uri: 'https://api.calendly.com/event_types/E', active: true, duration: 30, scheduling_url: 'https://calendly.com/lawdb-info/30min', locations: [{ kind: 'google_conference' }], custom_questions: [{ name: 'Anything to share?', type: 'text', position: 0, enabled: true, required: false }] };
let open = [soon(2), soon(3), soon(40)], seen = [], posted = [], reply = null, event = EVENT;
globalThis.fetch = async (url, o = {}) => {
  const u = new URL(url), out = (c, d) => new Response(JSON.stringify(d), { status: c, headers: { 'content-type': 'application/json' } });
  seen.push({ path: u.pathname, auth: o.headers.authorization });
  if (reply) { const r = reply(u, o); if (r === 'hang') throw Object.assign(new Error('x'), { name: 'TimeoutError' }); if (r) return out(...r); }
  if (u.pathname === '/users/me') return out(200, { resource: { uri: 'U' } });
  if (u.pathname === '/event_types') return out(200, { collection: [{ ...EVENT, uri: 'other', scheduling_url: 'https://calendly.com/lawdb-info/other' }, event] });
  if (u.pathname === '/event_type_available_times') { const a = Date.parse(u.searchParams.get('start_time')), z = Date.parse(u.searchParams.get('end_time')); return z - a > 31 * DAY || a < Date.now() ? out(400, { title: 'Invalid Argument' }) : out(200, { collection: [...open.filter((t) => Date.parse(t) >= a && Date.parse(t) <= z).map((t) => ({ status: 'available', start_time: t.replace('.000Z', 'Z') })), { status: 'unavailable', start_time: soon(4) }] }); }
  posted.push(JSON.parse(o.body)); return out(201, { resource: { status: 'active' } });
};
const shelf = new Map(), counts = {}, waits = [];
globalThis.caches = { default: { match: async (k) => shelf.get(k.url)?.clone(), put: async (k, r) => { shelf.set(k.url, r); } } };
const DB = { prepare: () => ({ bind: (...a) => ({ first: async () => { const k = a.slice(1).join('|'); counts[k] = (counts[k] || 0) + 1; return { n: counts[k] }; } }) }) };
const ENV = { DB, ASSETS: {}, CALENDLY_TOKEN: 'secret-token', PUBLIC_CACHE_TTL: '0' }, ctx = { waitUntil: (p) => waits.push(p) };
const get = async (q = '', env = ENV) => { const r = await worker.fetch(new Request('https://lawdb.ai/api/book-call/times' + q), env, ctx); await Promise.all(waits); return { status: r.status, cache: r.headers.get('cache-control'), d: await r.json() }; };
const send = async (body, { env = ENV, ip = '1.1.1.1', origin = 'https://lawdb.ai' } = {}) => { const r = await worker.fetch(new Request('https://lawdb.ai/api/book-call', { method: 'POST', headers: { 'content-type': 'application/json', origin, 'cf-connecting-ip': ip }, body: JSON.stringify(body) }), env, ctx); return { status: r.status, text: await r.clone().text(), d: await r.json() }; };
const quiet = console.error; const logs = []; console.error = (...a) => logs.push(a.join(' '));
const good = () => ({ start: open[0], name: 'Test Person', email: 'person@example.com', about: 'example.com', zone: 'America/Los_Angeles', utm: { source: 'email', medium: 'brevo', campaign: 'seo-offer' } });

// the open times
let r = await get(); ok(r.d.ready && r.d.minutes === 30 && r.d.more === true && r.d.times.join() === open.slice(0, 2).join(), 'the first 31 days of open times come back, without the ones that are not open');
r = await get('?w=1'); ok(r.d.times.join() === open[2] && r.d.more === false, 'the next 31 days are a second question');
ok((await get('?w=99')).d.more === false && (await get('?w=abc')).d.more === true, 'nobody can ask further ahead than that');
ok(seen.every((s) => s.auth === 'Bearer secret-token') && !JSON.stringify(r).includes('secret-token'), 'the key goes to Calendly and never to the visitor');
ok(seen.filter((s) => s.path === '/users/me').length === 1, 'the event is looked up once and remembered');
{ const before = seen.length, live = { ...ENV, PUBLIC_CACHE_TTL: undefined }; const a = await get('', live), b = await get('?w=0&junk=1', live); ok(a.d.ready && b.d.ready && seen.length === before + 1 && /max-age=120/.test(a.cache), 'with the live site\'s caching on, a second look costs Calendly nothing, whatever is added to the address'); shelf.clear(); }
ok((await get('', { ...ENV, CALENDLY_TOKEN: '' })).d.ready === false, 'without a key the page is told to use Calendly\'s own calendar');
forget(); reply = () => [401, { title: 'Unauthenticated' }]; r = await get(); ok(r.status === 200 && r.d.ready === false && r.d.why === 'key-refused', 'a key that stopped working does the same, and the answer says why'); reply = null; forget();
reply = (u) => (u.pathname === '/event_types' ? [403, { title: 'Permission Denied' }] : null); ok((await get()).d.why === 'key-lacks-permission', 'a key without a permission says so'); reply = null; forget();
reply = (u) => (u.pathname === '/event_types' ? [200, { collection: [] }] : null); ok((await get()).d.why === 'event-not-found' && (await get('', { ...ENV, CALENDLY_TOKEN: ' ' })).d.why === 'no-key', 'a key from a Calendly account without the event, or a blank one, says so'); reply = null; forget();
ok([' secret-token\n', '"secret-token"', 'Bearer secret-token', 'secret-\ntoken'].every((t) => keyOf({ CALENDLY_TOKEN: t }) === 'secret-token') && keyOf({}) === '', 'a key pasted with spaces, quotes, a line break or the word Bearer still works');

// booking
r = await send(good()); let p = posted[0];
ok(r.status === 201 && r.d.ok && r.d.start === open[0] && p.event_type === EVENT.uri && p.start_time === open[0] && p.invitee.email === 'person@example.com' && p.invitee.timezone === 'America/Los_Angeles', 'a booking reaches Calendly with the right time, person and time zone');
ok(p.location.kind === 'google_conference' && !JSON.stringify(p).includes('undefined') && p.questions_and_answers[0].question === 'Anything to share?' && p.questions_and_answers[0].answer === 'example.com' && p.tracking.utm_source === 'email' && p.tracking.utm_campaign === 'seo-offer', 'with Google Meet, the firm\'s website, and the email campaign it came from');
await Promise.all(waits); ok(counts['ev|booked-call|/book-a-call'] === 1, 'and is counted, with no name');
const n = posted.length;
ok((await send({ ...good(), start: soon(4) }, { ip: '2' })).d.code === 'taken' && posted.length === n, 'a time that has gone is refused before it uses up one of the day\'s bookings');
for (const [what, body] of [['no name', { name: ' ' }], ['a wrong email', { email: 'x@' }], ['a time in the past', { start: soon(-2) }], ['a time a year away', { start: soon(300) }], ['a time that is not one', { start: 'tomorrow' }]]) ok((await send({ ...good(), ...body }, { ip: '3' })).status === 422 && posted.length === n, `${what} is refused`);
ok((await send({ ...good(), botcheck: true }, { ip: '4' })).d.ok && posted.length === n, 'a robot that ticks the hidden box books nothing');
ok((await send(good(), { ip: '5', origin: 'https://evil.example' })).status === 403 && posted.length === n, 'another website cannot book through us');
await send({ ...good(), zone: 'Moon/Base', about: '' }, { ip: '6' }); p = posted.pop(); ok(p.invitee.timezone === 'America/New_York' && !p.questions_and_answers, 'an unknown time zone becomes Eastern Time, and an empty box is not sent');
{ const left = []; for (let i = 0; i < 6; i++) left.push((await send(good(), { ip: '7' })).status); ok(left.join() === '201,201,201,201,503,503', 'one visitor can try four times a day'); }

// when Calendly has a problem
const fail = async (code, data) => { reply = (u) => (u.pathname === '/invitees' ? (code === 'hang' ? 'hang' : [code, data || {}]) : null); const x = await send(good(), { ip: 'f' + Math.random() }); reply = null; return x; };
ok((await fail(429)).d.code === 'off' && (await fail(403, { title: 'Permission Denied' })).d.code === 'off', 'past the daily limit, or without permission, the visitor gets Calendly\'s own calendar');
ok((await fail('hang')).d.code === 'unsure' && (await fail(500)).d.code === 'unsure', 'when it is not known whether the booking went through, the visitor is told so');
ok((await fail(400, { title: 'Invalid Argument', details: [{ parameter: 'invitee.email', message: 'person@example.com is invalid' }] })).status === 422, 'an address Calendly refuses is asked for again');
ok(logs.length > 3 && !/person@example|Test Person|secret-token/.test(logs.join()), 'the logs never hold a name, an address or the key');

// an event the short form cannot book is left to Calendly
ok(readEvent({ ...EVENT, custom_questions: [{ name: 'Phone', type: 'phone_number', enabled: true, required: true, position: 0 }] }) === null && readEvent({ ...EVENT, locations: [{ kind: 'outbound_call' }] }) === null && readEvent({ ...EVENT, locations: [{ kind: 'zoom_conference' }, { kind: 'google_conference' }] }) === null && readEvent({ ...EVENT, active: false }) === null, 'an event that needs a phone number or a choice, or is switched off, is not offered');
ok(readEvent({ ...EVENT, locations: null, custom_questions: [] }).question === null && readEvent({ ...EVENT, custom_questions: [{ name: 'Your website', type: 'string', enabled: true, required: true, position: 2 }] }).question.required === true, 'one with no question, or with one required line of text, is');
const plain = posted.length; await send({ ...good(), utm: {} }, { ip: '9' }); ok(posted[plain].tracking.utm_source === 'lawdb.ai', 'a booking with no campaign says it came from lawdb.ai, so it can be told from lawdb.ca\'s');
console.error = quiet;
}

console.log(bad ? `\n${bad} check(s) FAILED` : '\nbook-a-call page: all checks passed');
process.exit(bad ? 1 : 0);
