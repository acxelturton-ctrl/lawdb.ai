// Every email about a call booked on a firm's page (src/lib/calls.js). Fixed texts in plain words; the look is email-look.js.
import { esc, title, p, strong, small, link, button, heading, bullets, facts, bookCall, callLink, callText, frame } from './email-look.js';

const lines = (l) => l.map(([k, v]) => `${k}: ${v}`).join('\n');
const LENGTH = { phone: 'phone call', video: 'video call', office: 'meeting' };
const mine = (c) => `${c.origin}/your-call#${c.k.token}`;
const theirs = (c) => `${c.origin}/your-call#firm-${c.k.firm_token}`;

// ---- to the person who booked. kind: asked, confirmed, moved, declined, expired, tomorrow, soon, after
export function personMail(kind, c) {
  const url = mine(c), hi = c.first ? `Hi ${c.first},` : 'Hi,', call = `${c.minutes}-minute ${LENGTH[c.kind] || 'call'}`;
  const slot = [['When', c.when], ['With', c.firm], ['Length', `${c.minutes} minutes${c.freeCall ? ', free' : ''}`]];
  const late = c.firmPhone ? `Need to reach them? Call ${c.firm} at ${c.firmPhone}.` : '';
  const T = {
    asked: { s: `We asked ${c.firm} to confirm your call`, t: 'Almost booked', p: [`We sent your ${call} request to ${c.firm}. They confirm each call themselves, and we’ll email you as soon as they do.`], f: slot, b: ['See my call', url], n: 'If they can’t make it, you can pick another time or another firm. We’ll tell you either way.' },
    confirmed: { s: `Your call is confirmed: ${c.when}`, t: 'Your call is confirmed', p: [c.how], f: slot, b: ['Add to my calendar', `${c.origin}/api/call/${c.k.token}/calendar.ics`], l: ['Change or cancel', url], bring: true, n: late },
    moved: { s: `${c.firm} needs another time`, t: 'Pick another time', p: [`${c.firm} can’t make ${c.when}, but they’d still like to talk. Pick a time that works for you.`], b: ['Pick another time', url] },
    declined: { s: `${c.firm} can’t take this call`, t: 'Let’s find you someone else', p: [`${c.firm} can’t take this one. We can show you other firms that have times open. We won’t send your details to a new firm unless you choose it.`], b: ['See other firms', url] },
    expired: { s: `${c.firm} hasn’t confirmed your call`, t: 'Let’s find you another time', p: [`${c.firm} hasn’t confirmed your call for ${c.when}, so we don’t want you waiting by the phone. You can try a new time, or talk to another firm.`], b: ['See my options', url], n: 'We won’t send your details to a new firm unless you choose it.' },
    tomorrow: { s: `Your call with ${c.firm} is coming up`, t: 'Your call is coming up', p: [c.how], f: slot, b: ['See my call', url], bring: true, n: late },
    soon: { s: `Your call with ${c.firm} is in about an hour`, t: 'Starting soon', p: [c.how], f: slot, b: ['See my call', url], n: late },
    after: { s: `Did ${c.firm} call you?`, t: 'Did they call you?', p: [`You had a call booked with ${c.firm} for ${c.when}. Tell us how it went. It takes one tap.`], b: ['Tell LawDB', url], n: 'If nobody called, we’ll help you find another time or another firm.' },
  }[kind];
  const foot = 'LawDB is a directory, not a law firm, and this is not legal advice.';
  const text = [hi, ...T.p, T.f && lines(T.f), `${T.b[0]}: ${T.b[1]}`, T.l && `${T.l[0]}: ${T.l[1]}`, T.bring && `Have these ready if you can:\n${c.bring.map((x) => `- ${x}`).join('\n')}`, T.n, foot].filter(Boolean).join('\n\n');
  const html = frame({ preview: T.p[0], body: title(esc(T.t)) + p(esc(hi)) + T.p.map((x) => p(esc(x))).join('') + (T.f ? facts(T.f) : '') + button(T.b[1], T.b[0]) + (T.l ? p(link(T.l[1], T.l[0])) : '') + (T.bring ? heading('Have these ready if you can') + bullets(c.bring) : '') + (T.n ? small(T.n) : '') + small(foot),
    why: `You got this because you booked a call with ${c.firm} on LawDB.`, reply: !c.replyTo });
  return { subject: T.s, text, html };
}

// ---- to the firm. kind: new, changed, nudge, soon, cancelled, held
export function firmMail(kind, c) {
  const url = theirs(c), k = c.k, who = k.name || 'A client';
  const person = [['When', c.when], ['Name', k.name], ['Phone', k.phone], ['Email', k.email], ['About', c.area], ['Would like to pay', c.want], ['What happened', k.message]].filter(([, v]) => v);
  const rule = `Please confirm by ${c.confirmBy}. After that we offer them another time or another firm.`;
  const T = {
    new: { s: `Confirm your call with ${who}: ${c.when}`, t: 'Someone booked a call with you', p: `${who} picked one of the times you opened for ${c.firm}.`, f: person, b: ['Confirm this call', url], l: ['Suggest another time', url], n: rule },
    changed: { s: `${who} picked a new time: ${c.when}`, t: 'A new time to confirm', p: `${who} chose another time for the call with ${c.firm}.`, f: person, b: ['Confirm this call', url], l: ['Suggest another time', url], n: rule },
    nudge: { s: `Still waiting: ${who}, ${c.when}`, t: 'This call is still waiting for you', p: `${who} is waiting to hear if ${c.firm} can talk.`, f: person, b: ['Confirm this call', url], l: ['Suggest another time', url], n: rule },
    soon: { s: `In about an hour: call ${who}${k.phone ? ` at ${k.phone}` : ''}`, t: 'You have a call soon', p: c.kind === 'phone' ? `Please call ${who} at ${k.phone}.` : `Your ${LENGTH[c.kind] || 'call'} with ${who} is coming up.`, f: person, b: ['See this call', url] },
    cancelled: { s: `${who} cancelled their call`, t: 'A call was cancelled', p: `${who} cancelled the call that was set for ${c.when}. That time is open again.`, b: ['Open my calls', `${c.origin}/account/#calls/${k.firm_slug}`] },
    held: { s: `Bookings are off for ${c.firm}`, t: 'We turned your bookings off', p: `Two people booked a call with ${c.firm} and didn’t hear from anyone. So nobody else is let down, we turned bookings off. Your page stays up. Reply to this email and we’ll turn them back on together.`, b: ['Change my call times', `${c.origin}/account/#calls/${k.firm_slug}`] },
  }[kind];
  const call = callLink(c.origin, 'firm-call');
  const text = [T.p, T.f && lines(T.f), `${T.b[0]}: ${T.b[1]}`, T.n, callText(call)].filter(Boolean).join('\n\n');
  const html = frame({ preview: T.p, body: title(esc(T.t)) + p(esc(T.p)) + (T.f ? facts(T.f) : '') + button(T.b[1], T.b[0]) + (T.l ? p(link(T.l[1], T.l[0])) : '') + (T.n ? small(T.n) : '') + bookCall('line', call), why: `You got this because you take calls for ${c.firm} on LawDB.`, reply: kind === 'held' || kind === 'cancelled' });
  return { subject: T.s, text, html };
}

export function adminHeldMail(c) {
  const url = `${c.origin}/admin/#firms/edit/${c.k.firm_slug}`;
  const f = [['Firm', c.firm], ['Firm phone', c.firmPhone]].filter(([, v]) => v), why = `Two people booked a call with ${c.firm} and didn’t hear from anyone, so its bookings are off. Call the firm, then turn them on again in its editor.`;
  return { subject: `Bookings are off: ${c.firm} missed two calls`, text: `${why}\n\n${lines(f)}\n\n${url}`, html: frame({ preview: why, body: title('A firm missed two calls') + p(`${strong(c.firm)} is not taking bookings any more.`) + p(esc(why)) + facts(f) + button(url, 'Open the firm'), why: 'Sent to you as the LawDB admin.', reply: false }) };
}
