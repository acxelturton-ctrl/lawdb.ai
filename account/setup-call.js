// The last step of listing a firm (#setup): "Your listing is in. Book your free setup call." Listing stays free and easy, and the call is offered right
// after it, never required: every version of this screen has a way to skip. The times are the owner's real open ones (/api/book-call/times), and the booking goes through the same
// route as the Book a Call page (/api/book-call), with the name, email and firm the person has already given.
import { h, note } from '/admin/ui.js';

const DAYS = 4, FIRST = 8; // the days offered, and the times shown before "More times"
const PAGE = '/book-a-call#schedule';
const ZONE = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/New_York'; } catch { return 'America/New_York'; } })();
const fmt = (o) => new Intl.DateTimeFormat('en-US', { ...o, timeZone: ZONE });
const zoneName = () => { const p = fmt({ timeZoneName: 'long' }).formatToParts(new Date()).find((x) => x.type === 'timeZoneName'); return p ? p.value.replace(/ (Standard|Daylight)\b/, '') : ZONE; };
const clock = (t) => fmt({ hour: 'numeric', minute: '2-digit' }).format(new Date(t));
const dayKey = (t) => fmt({ year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t));
export const callTime = (t) => `${fmt({ weekday: 'long', month: 'long', day: 'numeric' }).format(new Date(t))} at ${clock(t)} (${zoneName()})`;
export const callAhead = (user) => !!user.callAt && Date.parse(user.callAt) > Date.now();

// the first days that have open times: [[day, [times]]]
export function openDays(times, now = Date.now()) {
  const days = new Map();
  for (const t of times.filter((x) => Date.parse(x) > now).sort()) { const k = dayKey(t); if (!days.has(k)) days.set(k, []); days.get(k).push(t); }
  return [...days].slice(0, DAYS);
}
// a few times spread over the day, so the afternoon shows as well as the morning
export const spread = (list, n = FIRST) => (list.length <= n ? list : Array.from({ length: n }, (_, i) => list[Math.round((i * (list.length - 1)) / (n - 1))]));

const booked = (at) => h('div', { class: 'sc-done', role: 'status' }, h('h2', { tabindex: '-1' }, 'You’re booked!'), h('p', null, h('b', null, callTime(at))),
  h('p', null, 'Check your email for the invite. Your Google Meet link is in it, and so is a link to change the time.'));

// { user, firm: { name, city, status, firmStatus, contactName }, notes: [lines to show first] }
export function viewSetupCall({ user, firm, notes = [] }) {
  const live = firm.status === 'approved', fresh = firm.firmStatus === 'pending';
  const steps = !live && h('ol', { class: 'sc-steps' }, [[fresh ? 'Listing sent' : 'Request sent', 'on'], ['Setup call', callAhead(user) ? 'on' : 'now'], ['You’re live', '']].map(([t, c]) => h('li', { class: c, 'aria-current': c === 'now' ? 'step' : false }, h('span', { 'aria-hidden': 'true' }), t)));
  const pick = h('div', { class: 'sc-pick' }, h('p', { class: 'muted' }, 'Loading open times…')), out = h('div', { role: 'status' });
  const skip = h('a', { class: 'sc-skip', href: '#dashboard' }, 'Skip, go to my dashboard');
  const elsewhere = (text) => pick.replaceChildren(h('p', null, text), h('a', { class: 'dxc-btn', href: PAGE }, 'Pick a time'));
  let times = [], day = '', chosen = '', all = false;

  function draw(focus) {
    const days = openDays(times);
    if (!days.length) return elsewhere('Pick a time in the full calendar.');
    if (!days.some(([k]) => k === day)) { day = days[0][0]; chosen = ''; }
    const list = days.find(([k]) => k === day)[1], shown = all || list.includes(chosen) && !spread(list).includes(chosen) ? list : spread(list);
    const go = chosen && h('button', { class: 'dxc-btn', type: 'button', onclick: () => book(go) }, 'Book this time');
    pick.replaceChildren(
      h('div', { class: 'sc-days', role: 'group', 'aria-label': 'Day' }, days.map(([k, [first]]) => h('button', { type: 'button', 'aria-pressed': String(k === day), onclick: () => { day = k; chosen = ''; all = false; draw(); } },
        h('small', null, fmt({ weekday: 'short' }).format(new Date(first))), fmt({ month: 'short', day: 'numeric' }).format(new Date(first))))),
      h('div', { class: 'sc-times', role: 'group', 'aria-label': 'Time' }, shown.map((t) => h('button', { type: 'button', 'aria-pressed': String(t === chosen), onclick: () => { chosen = t; draw(true); } }, clock(t))),
        shown.length < list.length && h('button', { class: 'sc-more', type: 'button', onclick: () => { all = true; draw(); } }, 'More times')),
      chosen ? h('div', { class: 'sc-sure' }, h('p', null, h('b', null, callTime(chosen)), h('br'), `The invite goes to ${user.email}.`), go) : h('p', { class: 'muted sc-zone' }, `Times are in ${zoneName()}. `, h('a', { href: PAGE }, 'See the full calendar')));
    if (focus && go) { go.focus({ preventScroll: true }); go.scrollIntoView({ block: 'nearest' }); }
  }

  async function book(go) {
    go.disabled = true; go.textContent = 'Booking…'; out.replaceChildren();
    let ok = false, d = {};
    try {
      const res = await fetch('/api/book-call', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ start: chosen, name: user.name || firm.contactName || user.email.split('@')[0], email: user.email, about: `${firm.name}, ${firm.city} (setup call)`, zone: ZONE, page: 'account', utm: { source: 'lawdb.ai', medium: 'setup-call' } }) });
      d = await res.json().catch(() => ({})); ok = res.ok && d.ok;
    } catch { d = { code: 'unsure', error: 'We could not confirm that. If an invite reaches your email in a few minutes, you are booked. If not, please pick a time again.' }; }
    if (ok) {
      user.callAt = chosen;
      if (steps) { steps.children[1].className = 'on'; steps.children[1].removeAttribute('aria-current'); }
      const done = booked(chosen); card.replaceChildren(done); skip.textContent = 'Go to my dashboard'; done.querySelector('h2').focus({ preventScroll: true }); scrollTo({ top: 0 });
      return;
    }
    out.replaceChildren(note('msg-err', d.error || 'Something went wrong. Please try again.'));
    if (d.code === 'taken') { times = times.filter((t) => t !== chosen); chosen = ''; draw(); }
    else if (d.code === 'off' || d.code === 'unsure') elsewhere('You can still book on our calendar page.');
    else { go.disabled = false; go.textContent = 'Book this time'; }
  }

  const card = h('section', { class: 'sc-card' }, callAhead(user) ? booked(user.callAt) : [
    h('div', { class: 'sc-who' }, h('img', { src: '/images/acxel-turton-2.jpg', width: 56, height: 56, alt: '' }), h('div', null, h('h2', null, 'Book your free setup call'), h('p', { class: 'muted' }, '30 minutes on Google Meet with Acxel, who runs LawDB.'))),
    h('ul', { class: 'sc-list' }, ['We go through your profile together, so nothing is missing.', 'We look up your firm the way a client would, and show you what comes up.', 'If you want more clients from it, we tell you what we offer and what it costs.'].map((t) => h('li', null, t))),
    pick, out,
    h('p', { class: 'sc-small' }, 'By booking, you agree that LawDB may contact you about your call. See our ', h('a', { href: '/terms', target: '_blank', rel: 'noopener' }, 'Terms'), ' and ', h('a', { href: '/privacy-policy', target: '_blank', rel: 'noopener' }, 'Privacy Policy'), '.')]);

  if (!callAhead(user)) fetch('/api/book-call/times?w=0', { headers: { accept: 'application/json' } }).then((r) => r.json()).then((d) => { if (!d.ready) throw 0; times = d.times; draw(); }).catch(() => elsewhere('Pick a time that suits you.'));

  return h('div', { class: 'sc' }, steps,
    h('h1', null, live ? 'You’re live on LawDB.' : fresh ? 'Your listing is in.' : 'Your request is in.'),
    h('p', { class: 'sc-sub' }, live ? `You manage ${firm.name} now. Want a hand with your page?` : `We check ${firm.name} and email you, usually within a day. You don’t need the call to be approved.`),
    notes.map((t) => note('msg-err', t)), card, skip);
}
