// Calls booked on a firm's page (src/lib/calls.js), on the firm's side: the times it can take calls and how clients can pay (asked at sign-up, changed in the dashboard or by the admin),
// and the Calls screen with every booked call and its buttons.
// SECURITY: everything is inserted as text nodes, never as HTML. The dashboard's content security policy refuses style attributes, so styling is by class (account/calls.css).
import { h, api, note } from '/admin/ui.js';

const DAYS = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const PAY = [['free', 'Free first call'], ['aid', 'Legal aid'], ['win', 'No fee unless you win'], ['flat', 'Flat fee'], ['plan', 'Payment plan']];
// what the form starts from at sign-up (the server checks what is sent: cleanCallTimes)
export const START = { windows: [{ day: 2, from: '13:00', to: '16:00' }, { day: 4, from: '13:00', to: '16:00' }], minutes: 15, noticeHours: 24, perDay: 3 };
const stamp = (iso, tz) => { try { return new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: tz || 'America/New_York' }).format(new Date(iso)); } catch { return iso; } };
const chip = (label, on, onchange) => { const box = h('input', { type: 'checkbox', checked: on, onchange: () => onchange(box.checked) }); return h('label', { class: 'cl-chip' }, box, h('span', null, label)); };
const pick = (label, value, options, onchange) => h('label', { class: 'mkc-field' }, label, h('select', { onchange: (e) => onchange(Number(e.target.value)) }, options.map(([v, text]) => h('option', { value: v, selected: v === value }, text))));

// ---- how clients can pay
export function payChips(list) {
  const on = new Set(list || []);
  return { el: h('div', { class: 'cl-chips' }, PAY.map(([k, label]) => chip(label, on.has(k), (yes) => (yes ? on.add(k) : on.delete(k))))), get: () => PAY.map(([k]) => k).filter((k) => on.has(k)) };
}

// ---- days and hours. `short` (the sign-up form) asks only for the days, the hours and the length of a call; the rest keeps its usual value.
export function callHours(times, { short = false, choices = {} } = {}) {
  const t = { ...START, ...times }, of = (n) => t.windows.filter((w) => w.day === n);
  const days = [1, 2, 3, 4, 5, 6, 7].map((n) => { const w = of(n); return { n, on: w.length > 0, from: w[0] ? w[0].from : '13:00', to: w[0] ? w[0].to : '16:00', rest: w.slice(1) }; });
  const rows = h('div', { class: 'cl-days' });
  const time = (d, k, label) => h('input', { type: 'time', step: 900, value: d[k], 'aria-label': `${DAYS[d.n]} ${label}`, onchange: (e) => { d[k] = e.target.value; } });
  const draw = () => rows.replaceChildren(...days.filter((d) => d.on).map((d) => h('div', { class: 'mkc-day' }, h('span', { class: 'mkc-dayname' }, DAYS[d.n]), time(d, 'from', 'from'), h('span', { class: 'muted small' }, 'to'), time(d, 'to', 'until'))));
  draw();
  const set = (k) => (v) => { t[k] = v; };
  const lengths = pick('How long is a call?', t.minutes, (choices.lengths || [15, 20, 30, 45, 60]).map((m) => [m, `${m} minutes`]), set('minutes'));
  return {
    el: h('div', null, h('div', { class: 'cl-chips' }, days.map((d) => chip(DAYS[d.n].slice(0, 3), d.on, (yes) => { d.on = yes; draw(); }))), rows,
      h('div', { class: 'mkc-grid' }, lengths,
        short ? null : pick('Most calls in a day', t.perDay, [1, 2, 3, 4, 5, 6, 8, 10, 12].map((n) => [n, String(n)]), set('perDay')),
        short ? null : pick('How much notice do you need?', t.noticeHours, (choices.notice || [4, 12, 24, 48, 72]).map((n) => [n, n < 24 ? `${n} hours` : n === 24 ? 'A day' : `${n / 24} days`]), set('noticeHours')))),
    get: () => ({ windows: days.filter((d) => d.on).flatMap((d) => [{ day: d.n, from: d.from, to: d.to }, ...d.rest]), minutes: t.minutes, noticeHours: t.noticeHours, perDay: t.perDay }),
  };
}

// ---- in the two sign-up forms: off until the firm ticks it, because a call nobody expects is a call nobody makes
export function callSetup() {
  const hours = callHours(START, { short: true }), pay = payChips([]);
  const more = h('div', { class: 'cl-more', hidden: true }, h('p', { class: 'muted' }, 'Which days can you take calls? Clients can only pick a time you open here.'), hours.el,
    h('p', { class: 'muted small' }, 'At most 3 calls a day, with a day’s notice. We email you each one, you confirm it, and you call them. You can change all of this later.'));
  const on = h('input', { type: 'checkbox', onchange: () => { more.hidden = !on.checked; } });
  return {
    el: h('div', { class: 'cl-setup' },
      h('h3', null, 'Let clients book a call with you'),
      h('label', { class: 'check' }, on, h('span', null, 'Yes, show my open times on LawDB. It’s free.')), more,
      h('h3', null, 'How can clients pay you?'), h('p', { class: 'muted' }, 'Tick all that apply. People can search by this, so it helps the right clients find you.'), pay.el),
    get: () => ({ on: on.checked, pay: pay.get(), ...(on.checked ? hours.get() : {}) }),
  };
}

// ---------------------------------------------------------------- one booked call
const SAYS = { waiting: ['New', 'hot'], confirmed: ['Confirmed', 'ok'], moved: ['You asked for another time', ''], declined: ['You can’t take it', ''], expired: ['Not confirmed in time', ''], cancelled: ['Cancelled by the client', ''], done: ['Done', ''], missed: ['The client says nobody called', 'hot'] };
function callCard(c, act) {
  const [label, tone] = SAYS[c.status] || [c.status, ''], p = c.person, msg = h('span', { 'aria-live': 'polite' }), late = c.status === 'confirmed' && c.over;
  const b = (text, what, { main, sure } = {}) => h('button', { type: 'button', class: main ? 'primary' : '', onclick: async (e) => {
    if (sure && !confirm(sure)) return;
    e.target.disabled = true;
    try { await act(c.id, what); } catch (err) { msg.replaceChildren(note('msg-err', err.message)); e.target.disabled = false; }
  } }, text);
  const open = (c.status === 'waiting' || c.status === 'confirmed') && !c.started;
  return h('article', { class: 'cl-call' + (open ? '' : ' past') },
    h('div', { class: 'cl-top' }, h('b', { class: 'cl-when' }, stamp(c.start, c.tz)), h('span', { class: 'cl-tag ' + (late ? '' : tone) }, late ? 'Took place' : label)),
    h('p', { class: 'cl-who' }, h('b', null, p.name), p.phone ? h('a', { href: `tel:${p.phone.replace(/[^\d+]/g, '')}` }, p.phone) : null, p.email ? h('a', { href: `mailto:${p.email}` }, p.email) : null),
    c.area || c.want ? h('p', { class: 'muted small' }, [c.area, c.want ? `Would like to pay: ${c.want}` : ''].filter(Boolean).join(' · ')) : null,
    p.message ? h('p', { class: 'cl-msg' }, p.message) : null,
    open ? h('div', { class: 'row' }, c.status === 'waiting' ? b('Confirm this call', 'confirm', { main: true }) : null, b('Ask for another time', 'another', { sure: `Ask ${p.name} to pick another time? We’ll email them.` }), b('I can’t take this case', 'decline', { sure: `Tell ${p.name} you can’t take this one? We’ll help them find another firm.` }), msg) : null,
    c.status === 'waiting' ? h('p', { class: 'muted small' }, `Please confirm by ${c.confirmBy}. After that we offer them another time or another firm.`) : null);
}

// ---------------------------------------------------------------- the Calls screen. base: /api/account/firms/<slug>/calls, or the admin's; `admin` can turn bookings on again after two missed calls
export async function callsScreen(base, { admin = false, onChange = () => {} } = {}) {
  let d = await api('GET', base);
  const root = h('div', { class: 'cl' });
  const put = async (body) => { d = await api('PUT', base, body); draw(); onChange(d); };
  const act = async (id, what) => { await api('POST', `${base}/${id}/${what}`, {}); d = await api('GET', base); draw(); onChange(d); };
  function state() {
    if (d.state === 'held') return h('div', { class: 'cl-state held' }, h('b', null, 'Bookings are off'), h('p', null, admin ? 'Two people booked a call and didn’t hear from anyone. Talk to the firm first, then turn bookings on again below.' : 'Two people booked a call and didn’t hear from anyone. Write to info@lawdb.ai and we’ll turn them on again together.'));
    if (d.state === 'on' && d.set && !d.managed) return h('div', { class: 'cl-state held' }, h('b', null, 'Not showing yet'), h('p', null, 'Nobody manages this page, so there is no one to email when a call is booked. Invite someone from the firm, or make it Featured with an email for its inquiries.'));
    if (d.state === 'on' && d.set) return h('div', { class: 'cl-state on' }, h('b', null, admin ? 'Clients can book a call with this firm' : 'Clients can book a call with you'), h('p', null, d.next.length ? `Next open times: ${d.next.map((s) => stamp(s, d.tz)).join(' · ')}` : 'Every time you opened is taken for the next two weeks.', ' ', h('a', { href: d.path, target: '_blank', rel: 'noopener' }, 'See it on your page')));
    if (d.state === 'paused') return h('div', { class: 'cl-state' }, h('b', null, 'Bookings are paused'), h('p', null, 'Your hours are kept. Turn them back on whenever you like.'));
    return h('div', { class: 'cl-state' }, h('b', null, admin ? 'This firm takes no booked calls yet' : 'Choose when clients can book a call'), h('p', null, admin ? 'It’s free for every claimed firm. Ask which afternoons they can take calls, then set them here.' : 'It’s free. Clients pick a time you open, and we email you their name, number and what it’s about. You confirm, then you call them.'));
  }
  function draw() {
    const hours = callHours(d.times, { choices: d.choices }), pay = payChips(d.pay), msg = h('span', { 'aria-live': 'polite' }), on = d.state === 'on' && d.set, stuck = d.state === 'held' && !admin;
    const save = (label, body, main) => h('button', { type: 'button', class: main ? 'primary' : '', disabled: stuck, onclick: async (e) => {
      e.target.disabled = true;
      try { await put(body()); root.querySelector('.cl-saved').replaceChildren(note('msg-ok', 'Saved.')); } catch (err) { msg.replaceChildren(note('msg-err', err.message)); e.target.disabled = false; }
    } }, label);
    const now = d.calls.filter((c) => (c.status === 'waiting' || c.status === 'confirmed') && !c.over), old = d.calls.filter((c) => !now.includes(c));
    // replaceChildren writes the word "null" for an empty part
    root.replaceChildren(...[state(),
      now.length ? h('section', null, h('h2', null, now.length === 1 ? '1 call coming up' : `${now.length} calls coming up`), now.map((c) => callCard(c, act))) : null,
      h('div', { class: 'card mkc-card' }, h('h2', null, admin ? 'Call times' : 'Your call times'), h('p', { class: 'muted' }, 'Pick the days, then the hours. We leave out federal holidays.'), hours.el,
        h('h2', null, admin ? 'How can clients pay them?' : 'How can clients pay you?'), h('p', { class: 'muted' }, admin ? 'Only tick what the firm told you. It shows on their page and people can search by it.' : 'Tick all that apply. It shows on your page and people can search by it.'), pay.el,
        h('div', { class: 'row cl-go' }, save(on ? 'Save changes' : 'Turn on bookings', () => ({ on: true, ...hours.get(), pay: pay.get() }), true), on ? null : save('Save payment options only', () => ({ pay: pay.get() })), on ? save('Pause bookings', () => ({ on: false })) : null, h('span', { class: 'cl-saved', 'aria-live': 'polite' }), msg)),
      old.length ? h('details', { class: 'cl-old' }, h('summary', null, `Earlier calls (${old.length})`), old.map((c) => callCard(c, act))) : null].filter(Boolean));
  }
  draw();
  return root;
}
