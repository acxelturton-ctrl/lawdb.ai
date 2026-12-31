// Booking on a firm's page, under its main buttons. Three cases:
//  - the firm takes bookings on LawDB (src/lib/calls.js; free for every firm somebody manages): a box with its next open days, each opening the pop-up (firm-call.js);
//  - otherwise a Featured firm with its own booking page: a light-gold button that opens it (a link a firm has saved stays saved and goes live the moment the firm is Featured);
//  - otherwise the same button in a pale gold with muted text and a soft shine, and tapping it says how the firm turns bookings on.
// Like the Profiles box, the snippet carries its own style so it looks the same on database pages and on the hand-built pages the Worker adds it to.
import { cleanBookingUrl } from '../lib/booking.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');

const CAL = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="M9 14.5l2 2 4-4"/></svg>';

const CSS = '<style>.li-book-row{margin:10px 0 0;max-width:470px}' +
  '.li-book-row .li-btn{width:100%;flex:none;gap:8px;cursor:pointer;font-family:inherit}' +
  '.li-book-row .ic{width:19px;height:19px;flex:none}' +
  '.li-book{background:#fff;border:1.5px solid #c9a050;color:#3a3a3a}' +
  '.li-book .ic{color:#e2bd6a}' +
  '.li-book:hover{background:#e6d4a4;color:#3a3a3a}' +
  '.li-book-off{position:relative;overflow:hidden;background:linear-gradient(180deg,rgba(255,255,255,.5) 0%,rgba(255,255,255,0) 58%),#e6d4a4;border:1.5px solid #e6d4a4;color:#8c8c8c;box-shadow:inset 0 1px 0 rgba(255,255,255,.75),0 1px 3px rgba(201,160,80,.28)}' +
  '.li-book-off:hover{background:linear-gradient(180deg,rgba(255,255,255,.5) 0%,rgba(255,255,255,0) 58%),#e6d4a4;color:#8c8c8c;transform:none;filter:none;box-shadow:inset 0 1px 0 rgba(255,255,255,.75),0 1px 3px rgba(201,160,80,.28)}' +
  '.li-book-off::after{content:"";position:absolute;top:0;bottom:0;left:-60%;width:40%;pointer-events:none;background:linear-gradient(100deg,rgba(255,255,255,0),rgba(255,255,255,.7),rgba(255,255,255,0));transform:skewX(-18deg);animation:lw-book-shine 5s ease-in-out infinite}' +
  '@keyframes lw-book-shine{0%,62%{left:-60%}100%{left:130%}}' +
  '@media (prefers-reduced-motion:reduce){.li-book-off::after{animation:none;display:none}}' +
  '.lw-book-note{margin:8px 0 0;max-width:470px;font:500 13.5px/1.5 Inter,system-ui,sans-serif;color:#5f5f5f}' +
  '</style>';

const dayText = (iso, tz, o) => new Intl.DateTimeFormat('en-US', { ...o, timeZone: tz }).format(new Date(iso));
// `calls`: what src/lib/calls.js callsOf gives (null when the firm takes no bookings on LawDB)
function callBox(slug, c) {
  const free = c.pay.includes('free'), how = { phone: 'by phone', video: 'by video', office: 'at their office' }[c.kind] || 'by phone';
  const tile = (href, day, a, b, more = '') => `<a class="fc-tile li-book${more}" href="#book${href}" data-book="${day}">${a}${b ? `<small>${b}</small>` : ''}</a>`;
  const tiles = c.days.slice(0, 3).map((d) => tile(`=${d.day}`, d.day, `<b>${esc(dayText(d.times[0], c.tz, { weekday: 'short' }))}</b><span>${esc(dayText(d.times[0], c.tz, { month: 'short', day: 'numeric' }))}</span>`, d.times.length === 1 ? '1 time' : `${d.times.length} times`)).join('');
  return `<link rel="stylesheet" href="/firm-call.css?v=1"><div class="fc-box" data-call="${esc(slug)}"><div class="fc-boxhead"><b>Book a call</b><span>${c.minutes} minutes, ${free ? 'free, ' : ''}${how}</span></div>` +
    (tiles ? `<div class="fc-tiles">${tiles}${tile('', '', '<b>More</b><span>times</span>', '', ' more')}</div>` : '<p class="fc-note">Every open time is taken for the next two weeks. Send them a message instead.</p>') +
    '</div><script src="/firm-call.js?v=1" defer></script>';
}

// The booking part of one firm's page. `url` is whatever is stored; it only counts when the firm is `featured` and the link is valid.
export function bookingRow({ url, name, managed = false, featured = false, slug = '', calls = null }) {
  if (calls && slug) return callBox(slug, calls);
  const good = cleanBookingUrl(url || '');
  if (featured && good) {
    return `${CSS}<div class="li-book-row"><a class="li-btn li-book" href="${esc(good)}" target="_blank" rel="noopener nofollow" title="Opens ${esc(name)}'s own booking page">${CAL}<span>Book a call</span></a></div>`;
  }
  // The page already has its own "Claim this listing" line right under the buttons, so the note points to it instead of repeating the link.
  const note = managed
    ? `${esc(name)} hasn&#x27;t opened any call times yet. You can send them a message instead.`
    : `${esc(name)} hasn&#x27;t opened any call times yet. If you run this firm, use &ldquo;Claim this listing&rdquo; below, then choose when clients can book a call. It&#x27;s free.`;
  return `${CSS}<div class="li-book-row"><button type="button" class="li-btn li-book li-book-off" aria-disabled="true" aria-expanded="false" aria-controls="lw-book-note"><span>Book a call</span></button>` +
    `<p class="lw-book-note" id="lw-book-note" hidden>${note}</p></div>`;
}
