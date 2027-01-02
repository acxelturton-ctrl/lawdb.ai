// Renders a firm profile page from a database record: the one page every firm has. Built from the same chunks as the saved copies of the pages
// (see scripts/extract-firm-template.mjs), so a rendered page looks like the originals.
import { cleanDetails } from '../lib/details.js';
import { splitAddress } from '../lib/locations.js';
import { AVAILABILITY } from '../lib/profile-strength.js';
import { payOf, payLabel } from '../lib/pay.js';
import * as C from './firm-chunks.generated.js';
import { renderFirmArticlesPage } from './blog-cards.js';
import { tabNavHtml, tabMeta, tabPath, lawyerPath, lawyersBodyHtml, TABNAV_CSS } from './firm-tabs.js';
import { jobsTabHtml, JOBS_CSS } from './jobs-page.js';
import { profilesBox, hasLinkedIn } from './profiles.js';
import { citySlug, PRACTICE_PEOPLE } from '../lib/hubs.js';
import { PRACTICE } from '../lib/practice.js';

import { logoLook, coverLook, bgStyle } from '../lib/logo-look.js';
import { STATES, STATE_SLUG, STATE_TZ as TZ } from '../lib/us.js';
import { ADSENSE_HEAD } from '../lib/adsense.js';
export { STATES };
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export const esc = (s) =>
  String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');

const fill = (tpl, map) => tpl.replace(/\{\{([A-Z]+)\}\}/g, (m, k) => (k in map ? map[k] : m));
export const jsonForHtml = (o) => JSON.stringify(o, null, 2).replace(/</g, '\\u003c');
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

// Hours come in two shapes in the source data: "08:30" strings, or minutes after midnight (510 = 8:30).
const hm = (v) => {
  if (typeof v === 'number' && Number.isFinite(v)) return `${String(Math.floor(v / 60) % 24).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`;
  const [h, m = '00'] = String(v).split(':');
  return `${String(Number(h) || 0).padStart(2, '0')}:${String(Number(m) || 0).padStart(2, '0')}`;
};

// "08:30" -> "8:30 am", "17:00" -> "5 pm"
function t12(hhmm) {
  const [h, m] = hm(hhmm).split(':').map(Number);
  const ap = h >= 12 ? 'pm' : 'am';
  const hh = h % 12 === 0 ? 12 : h % 12;
  return m ? `${hh}:${String(m).padStart(2, '0')} ${ap}` : `${hh} ${ap}`;
}

export function hoursCard(hours, state) {
  if (!hours || typeof hours !== 'object') return '';
  const rows = DAYS.map((name, i) => {
    const ivs = Array.isArray(hours[String(i + 1)]) ? hours[String(i + 1)] : [];
    if (!ivs.length) return `<li data-d="${i + 1}" data-iv=""><span class="hd">${name}</span><span class="ht closed">Closed</span></li>`;
    const iv = ivs.map(([a, b]) => `${hm(a)}-${hm(b)}`).join(';');
    const label = ivs.map(([a, b]) => `${t12(a)} – ${t12(b)}`).join(', ');
    return `<li data-d="${i + 1}" data-iv="${iv}"><span class="hd">${name}</span><span class="ht">${label}</span></li>`;
  });
  if (!hours || !Object.values(hours).some((v) => Array.isArray(v) && v.length)) return '';
  return fill(C.HOURS_HEAD, { TZ: TZ[state] || 'America/New_York' }) + '<ul class="hc-list">' + rows.join('') + '</ul>' + C.HOURS_TAIL.replace('Hours as shown on the firm&rsquo;s Google listing.', 'Hours as provided by the firm.');
}

function monogram(f) {
  const ini = esc((f.initials || f.name || '?').slice(0, 3).toUpperCase());
  const col = '#3a3a3a'; // one navy for every monogram (a firm's own color is not used)
  return `<svg viewBox="0 0 60 60" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${ini}"><rect width="60" height="60" rx="10.8" fill="${col}"/><text x="50%" y="50%" dy="0.35em" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-weight="700" font-size="24.0" fill="#ffffff" letter-spacing="0.02em">${ini}</text></svg>`;
}

// Image URLs we are willing to put in a page: our own paths, or https.
export const safeUrl = (u) => (typeof u === 'string' && (/^https:\/\/[^\s"'<>]+$/.test(u) || /^\/?[A-Za-z0-9_\-./]+$/.test(u)) ? u : '');

// Three of the best Google reviews, word for word, with Google named as the source, the reviewer's name and a link to the place (Google's display rules).
// Google lets the content be kept for 30 days, so reviews older than 35 days are not shown; the monthly reviews run refreshes them.
const REVIEWS_MAX_AGE_DAYS = 35;
export function reviewsHtml(f, now = Date.now()) {
  const r = f && f.reviews;
  if (!r || !Array.isArray(r.items) || r.items.length < 3) return '';
  const age = (now - Date.parse(r.fetchedAt || '')) / 86400000;
  if (!(age >= 0) || age > REVIEWS_MAX_AGE_DAYS) return '';
  const stars = (n) => '★'.repeat(Math.max(0, Math.min(5, n | 0)));
  const maps = safeUrl(r.mapsUrl);
  const cards = r.items.slice(0, 3).map((x) =>
    `<figure class="pf-rv"><div class="pf-rv-stars" role="img" aria-label="${x.rating} out of 5 stars">${stars(x.rating)}</div><blockquote>${esc(x.text).replace(/\n/g, '<br>')}</blockquote>` +
    `<figcaption>${safeUrl(x.authorUrl) ? `<a href="${esc(x.authorUrl)}" target="_blank" rel="noopener nofollow">${esc(x.author)}</a>` : esc(x.author)}${x.when ? ` · ${esc(x.when)}` : ''}</figcaption></figure>`).join('');
  const head = r.rating > 0 && r.count > 0 ? `<span class="pf-rv-sum"><b>${Number(r.rating).toFixed(1)}</b> from ${Number(r.count)} Google reviews</span>` : '';
  return `\n    <section class="pf-reviews" aria-label="Google reviews of ${esc(f.name)}"><p class="pf-eyebrow">What clients say</p><h2>Google reviews</h2>${head}<div class="pf-rv-list">${cards}</div>` +
    `<p class="pf-rv-src">Reviews from Google${maps ? ` · <a href="${esc(maps)}" target="_blank" rel="noopener nofollow">See all on Google Maps</a>` : ''}</p></section>`;
}
const REVIEWS_CSS = `<style>
.pf-reviews{margin:28px 0}
.pf-rv-sum{display:inline-block;margin:0 0 12px;color:#5f5f5f;font-size:15px}
.pf-rv-list{display:grid;gap:14px}
@media(min-width:900px){.pf-rv-list{grid-template-columns:repeat(3,1fr)}}
.pf-rv{margin:0;padding:16px 18px;border:1px solid #e8e8e8;border-radius:10px;background:#fff}
.pf-rv-stars{color:#b8892b;letter-spacing:2px;font-size:16px;margin-bottom:8px}
.pf-rv blockquote{margin:0 0 10px;font-size:15px;line-height:1.55;color:#1a1a1a;display:-webkit-box;-webkit-line-clamp:8;-webkit-box-orient:vertical;overflow:hidden}
.pf-rv figcaption{font-size:13px;color:#5f5f5f}
.pf-rv figcaption a{color:inherit}
.pf-rv-src{margin:10px 0 0;font-size:13px;color:#5f5f5f}
</style>`;
const COMMENTS_CSS = `<style>
.cm{position:relative;margin:26px 0;padding:28px 26px 22px;border-radius:22px;overflow:hidden;color:#2a2a2a;background:#fff;border:1px solid #e8e8e8;box-shadow:0 18px 40px -30px rgba(42,42,42,.35)}
.cm::before{content:"\\201C";position:absolute;right:18px;top:-30px;font:700 230px/1 Georgia,serif;color:#efefef;pointer-events:none}
.cm-head{position:relative;display:flex;align-items:flex-end;justify-content:space-between;gap:16px;margin-bottom:20px}
.cm-eyebrow{margin:0 0 6px;font:700 11px/1.2 Inter,sans-serif;letter-spacing:.18em;text-transform:uppercase;color:#c9a050}
.cm h2{margin:0;font-size:26px;line-height:1.15;color:#2a2a2a}
.cm-ctl{display:none;gap:10px;flex:none}
.cm-ar{width:42px;height:42px;padding:0;border-radius:50%;border:1.5px solid #c9a050;background:#fff;color:#2a2a2a;display:grid;place-items:center;cursor:pointer;transition:background .2s,color .2s}
.cm-ar:hover:not([disabled]){background:#c9a050;color:#2a2a2a}
.cm-ar[disabled]{opacity:.35;cursor:default}
.cm-track{position:relative;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}
.cm-track.n2{grid-template-columns:repeat(2,minmax(0,1fr))}
.cm-track.n1{grid-template-columns:minmax(0,1fr)}
.cm-track.n1 blockquote{max-width:46em}
.cm-card{position:relative;margin:0;padding:26px 20px 18px;border-radius:16px;background:#fff;border:1px solid #e8e8e8;display:flex;flex-direction:column;gap:14px;transition:transform .25s,border-color .25s}
.cm-card:hover{transform:translateY(-3px);border-color:#c9a050}
.cm-card::before{content:"";position:absolute;left:20px;top:-1px;width:44px;height:3px;border-radius:0 0 3px 3px;background:#c9a050}
.cm-card blockquote{margin:0;font:400 16px/1.6 "Source Serif 4",Georgia,serif;color:#2a2a2a}
.cm-card blockquote::before{content:"\\201C";color:#c9a050;font-size:1.35em;line-height:0;margin-right:3px;vertical-align:-.25em}
.cm-js .cm-card:not(.open) blockquote{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:8;line-clamp:8;overflow:hidden}
.cm-foot{margin-top:auto;display:flex;flex-direction:column;align-items:flex-start;gap:10px}
.cm-more{display:none;padding:0 0 1px;border:0;border-bottom:1px solid #c9a050;background:none;color:#2a2a2a;font:600 13.5px Inter,sans-serif;cursor:pointer}
.cm-js .cm-card.cut .cm-more{display:inline-block}
.cm-more:hover{color:#5f5f5f}
.cm-by{font:600 13px Inter,sans-serif;color:#5f5f5f}
.cm-by::before{content:"\\2014\\00a0"}
.cm-dots{display:none;justify-content:center;gap:8px;margin-top:16px}
.cm-dots button{width:8px;height:8px;padding:0;border:0;border-radius:99px;background:#e8e8e8;cursor:pointer;transition:width .3s,background .3s}
.cm-dots button[aria-current="true"]{width:26px;background:#c9a050}
.cm-note{position:relative;margin:18px 0 0;font-size:12.5px;line-height:1.55;color:#5f5f5f}
.cm-note a{color:#2a2a2a;font-weight:600}
.cm-track:focus-visible,.cm-ar:focus-visible,.cm-more:focus-visible,.cm-dots button:focus-visible{outline:2px solid #c9a050;outline-offset:3px}
@media(max-width:760px){
.cm{padding:24px 16px 20px}
.cm h2{font-size:22px}
.cm-ctl{display:flex}
.cm-dots{display:flex}
.cm-track,.cm-track.n2,.cm-track.n1{display:flex;align-items:flex-start;overflow-x:auto;scroll-snap-type:x mandatory;gap:12px;padding:4px 2px 8px;scrollbar-width:none;-webkit-overflow-scrolling:touch;overscroll-behavior-x:contain}
.cm-track::-webkit-scrollbar{display:none}
.cm-card{flex:0 0 88%;scroll-snap-align:center}
.cm-js .cm-card:not(.open) blockquote{-webkit-line-clamp:7;line-clamp:7}
.cm-track.n1 .cm-card{flex-basis:100%}
.cm-card:hover{transform:none}
}
@media(prefers-reduced-motion:reduce){.cm-card,.cm-ar,.cm-dots button{transition:none}}
</style>`;
// The behaviour of the section: "See more" on a comment that is cut short, and on phones the strip (swipe, arrows, dots and arrow keys move the same strip).
// Without JavaScript nothing is cut short and the cards simply show the whole comment.
const COMMENTS_JS = "<script>(function(){var s=document.currentScript.parentNode,t=s.querySelector('.cm-track'),c=t.children,p=s.querySelector('[data-cm=prev]'),n=s.querySelector('[data-cm=next]'),d=s.querySelectorAll('.cm-dots button'),rm=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches,q=0;s.classList.add('cm-js');" +
  "function fit(){var k,e,b;for(k=0;k<c.length;k++){e=c[k];if(e.classList.contains('open'))continue;b=e.querySelector('blockquote');e.classList.toggle('cut',b.scrollHeight>b.clientHeight+1)}}" +
  "function at(){var m=t.scrollLeft+t.clientWidth/2,b=0,x=1e9,k,y;for(k=0;k<c.length;k++){y=Math.abs(c[k].offsetLeft+c[k].offsetWidth/2-m);if(y<x){x=y;b=k}}return b}" +
  "function go(i){i=Math.max(0,Math.min(c.length-1,i));t.scrollTo({left:c[i].offsetLeft+c[i].offsetWidth/2-t.clientWidth/2,behavior:rm?'auto':'smooth'})}" +
  "function sync(){q=0;var i=at(),k;for(k=0;k<d.length;k++)d[k].setAttribute('aria-current',k===i?'true':'false');if(p)p.disabled=i===0;if(n)n.disabled=i===c.length-1}" +
  "s.addEventListener('click',function(e){var m=e.target.closest&&e.target.closest('.cm-more');if(!m)return;var card=m.closest('.cm-card'),o=card.classList.toggle('open');m.textContent=o?'See less':'See more';m.setAttribute('aria-expanded',o?'true':'false');if(!o)fit()});" +
  "t.addEventListener('scroll',function(){if(!q)q=requestAnimationFrame(sync)},{passive:true});" +
  "if(p)p.addEventListener('click',function(){go(at()-1)});if(n)n.addEventListener('click',function(){go(at()+1)});" +
  "d.forEach(function(b,k){b.addEventListener('click',function(){go(k)})});" +
  "t.addEventListener('keydown',function(e){if(e.key==='ArrowLeft'){e.preventDefault();go(at()-1)}else if(e.key==='ArrowRight'){e.preventDefault();go(at()+1)}});" +
  "window.addEventListener('resize',function(){fit();sync()});window.addEventListener('load',fit);if(document.fonts&&document.fonts.ready)document.fonts.ready.then(fit);fit();sync()})()</script>";
// Testimonials the firm posts on its own website (tools/us-data/testimonials.py read them while crawling the site), quoted as written, with the firm named as the source and a link to
// the page they are on. They are the firm's own words about itself, so the page says LawDB has not verified them, and they are never marked up as review structured data.
// Every one that is good enough to show, cleaned, the longest named ones first. The card in the search results quotes from the same list (src/lib/card-facts.js).
export function clientWords(f) {
  // What the crawler saved is cleaned again here, so anything saved earlier shows correctly too: a review widget's reviewer and time in front of the words ("Karina Rangel 5 years ago ...")
  // and its stars after them are taken off (the reviewer becomes the name), the same testimonial saved twice shows once, and the same person never shows twice.
  const WIDGET = /^\s*([A-Z][A-Za-z'\u2019.-]+(?: [A-Z][A-Za-z'\u2019.-]+){0,3})\s+(?:\d+|an?|one)\s+(?:minute|hour|day|week|month|year)s?\s+ago\b[\s:,.-]*/;
  // A name is the part before a dash, bar or comma, without labels (HAPPY CLIENT), and never a topic or heading ("Conservatorship"). Contact-form text is never a testimonial.
  const NOISE = /\b(?:happy|satisfied|verified|former|past|current|previous|google|yelp|facebook|avvo)?\s*(?:client|customer|review(?:er)?|testimonial)s?\b/gi;
  const TOPIC = /divorc|custody|conservator|guardian|probate|injur|accident|dui\b|dwi\b|criminal|immigra|bankrupt|litigat|attorney|lawyer|\blaw\b|\bfirm\b|paralegal|esq|spouse|case\b|matter\b|real estate|employment|tickets?/i;
  const FORM = /best time to call|briefly,? what|what happened|morning\s+afternoon|any time\s+morning|submit|captcha|required field|your (?:name|email|phone)|send (?:us )?a message|request a (?:free )?(?:consultation|case|callback)|reach out to us|fill out|disclaimer|terms of use/i;
  const niceName = (raw) => {
    let a = String(raw || '').replace(/\s+/g, ' ').trim().replace(/^(?:[-\u2013\u2014~]+\s*|by\s+|posted by\s+|reviewed by\s+|client:?\s+)/i, '');
    a = a.split(/\s+[-\u2013\u2014|\u00b7]\s+|\s*\|\s*|,\s+(?!(?:jr|sr|ii|iii)\b)/i)[0].replace(NOISE, '').replace(/\s+/g, ' ').trim();
    const ini = a.match(/^([A-Z]{2,3})\s+(.+)$/);   // an avatar's initials in front of the name: "SO Sandra O."
    if (ini && (ini[2].match(/[A-Za-z][\w'\u2019.-]*/g) || []).map((w) => w[0]).join('').toUpperCase().startsWith(ini[1])) a = ini[2];
    if (!a || a.length > 60 || a.split(' ').length > 5 || TOPIC.test(a) || /\d|@|http|www|stars?|read more|google|yelp|avvo|facebook/i.test(a)) return '';
    return /^[A-Za-z][A-Za-z .,'\u2019-]*$/.test(a) ? a : '';
  };
  const tidy = (x) => {
    let text = x.text.replace(/\s+/g, ' ').trim().replace(/^[A-Z]+(?:[-_][A-Z]+)+\s+(?=[A-Z])/, ''), author = typeof x.author === 'string' ? x.author : '';   // a widget label stuck to the words (R-CONTENT ...)
    const m = text.match(WIDGET);
    if (m) { author = m[1]; text = text.slice(m[0].length); }
    return { ...x, text: text.replace(/[\s\u2605\u2606\u2B50\uFE0F\u2729\u272D*]+$/u, '').trim(), author: niceName(author) };
  };
  const GENERIC = /^(?:the best way|when you|if you|are you|looking for|at our firm|our (?:firm|team|attorneys|lawyers|clients|goal|mission)|we (?:are|will|believe|offer|provide|pride|fight|help|understand|know)|you (?:deserve|need|can|should)|call us|contact us)\b/i;
  const looksReal = (t) => {
    if (t.length < 40 || FORM.test(t) || /\?/.test(t.slice(0, 80)) || !/[.!\u2026]/.test(t) || t.split(' ').length < 8 || GENERIC.test(t)) return false;
    const singular = /\b(?:I|I'm|I've|I'd|I'll|my|me)\b/.test(t);
    if (!singular && (t.match(/\byou(?:r|rs)?\b/gi) || []).length >= 3) return false;   // the firm talking to the reader
    return singular || (/\b(?:we|our|us)\b/i.test(t) && /\b(?:they|he|she|him|her|them|his|their|team|staff|firm|attorneys?|lawyers?)\b/i.test(t));   // a client speaking
  };
  const all = f && Array.isArray(f.testimonials) ? f.testimonials.filter((x) => x && typeof x.text === 'string').map(tidy).filter((x) => looksReal(x.text)) : [];
  const norm = (x) => x.toLowerCase().replace(/[^a-z0-9]+/g, '');
  const words = (x) => new Set(x.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
  const same = (a, b) => {
    const na = norm(a), nb = norm(b);
    if (!na || !nb) return false;
    if (na === nb || na.includes(nb) || nb.includes(na)) return true;
    const k = Math.min(40, na.length, nb.length);
    if (k >= 25 && na.slice(0, k) === nb.slice(0, k)) return true;
    if (na.length >= 25 && nb.length >= 25 && na.slice(-25) === nb.slice(-25)) return true;
    const wa = words(a), wb = words(b);
    let both = 0; for (const w of wa) if (wb.has(w)) both++;
    return both / (wa.size + wb.size - both) >= 0.75;
  };
  const uniq = [];
  for (const x of [...all].sort((a, b) => (b.author ? 1 : 0) - (a.author ? 1 : 0) || b.text.length - a.text.length)) if (!uniq.some((k) => same(k.text, x.text))) uniq.push(x);
  const count = {};
  for (const x of uniq) if (x.author) count[x.author.toLowerCase()] = (count[x.author.toLowerCase()] || 0) + 1;
  const seenName = new Set(), t = [];
  for (const x of uniq) {   // one name on three or more is a label shared by the whole box, not a reviewer: the name goes, the words stay
    const k = x.author.toLowerCase();
    if (k && count[k] >= 3) { t.push({ ...x, author: '' }); continue; }
    if (k && seenName.has(k)) continue;   // the same person is never shown twice
    if (k) seenName.add(k);
    t.push(x);
  }
  return t;
}
export function testimonialsHtml(f) {
  const t = clientWords(f);
  if (!t.length) return '';
  const shown = t.slice(0, 3);
  const many = shown.length > 1;
  const cards = shown.map((x, i) => `<figure class="cm-card" role="group" aria-roledescription="slide" aria-label="${i + 1} of ${shown.length}"><blockquote>${esc(x.text)}</blockquote><div class="cm-foot"><button type="button" class="cm-more" aria-expanded="false">See more</button><figcaption class="cm-by">${x.author ? esc(x.author) : 'A client of the firm'}</figcaption></div></figure>`).join('');
  const arrow = (dir, label, d) => `<button type="button" class="cm-ar" data-cm="${dir}" aria-label="${label}"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg></button>`;
  const ctl = many ? `<div class="cm-ctl">${arrow('prev', 'Previous comment', 'M15 5l-7 7 7 7')}${arrow('next', 'Next comment', 'M9 5l7 7-7 7')}</div>` : '';
  const dots = many ? `<div class="cm-dots">${shown.map((_, i) => `<button type="button" aria-label="Show comment ${i + 1}" aria-current="${i === 0}"></button>`).join('')}</div>` : '';
  const link = safeUrl((shown.find((x) => safeUrl(x.url)) || {}).url);
  return `\n    <section class="cm" aria-labelledby="cmH" aria-roledescription="carousel"><div class="cm-head"><div><p class="cm-eyebrow">Client comments</p><h2 id="cmH">What clients say</h2></div>${ctl}</div><div class="cm-track n${shown.length}" tabindex="0" role="group" aria-label="Client comments">${cards}</div>${dots}` +
    `<p class="cm-note">Posted by the firm on its own website. LawDB has not verified these testimonials. They describe one client&rsquo;s experience and do not guarantee a similar result.${link ? ` <a href="${esc(link)}" target="_blank" rel="noopener nofollow">Read more on the firm&rsquo;s website &#8599;</a>` : ''} &middot; Firm owner? <a href="/contact">Ask us to change or remove this</a>.</p>${COMMENTS_JS}</section>`;
}
const localImg = (u) => (/^https:/.test(u) || u.startsWith('/') ? u : `../${u}`);

function logoSpan(f) {
  const src = safeUrl(f.src) || safeUrl(f.logoUrl);
  if (!src) return `<span class="li-logo">${monogram(f)}</span>`;
  const l = logoLook(f);
  return `<span class="li-logo${l.full ? ' li-logo-full' : ''}"${bgStyle(l)}>${monogram(f)}<img src="${esc(localImg(src))}" alt="${esc(f.name)} logo" width="96" height="96" referrerpolicy="no-referrer"${bgStyle(l)} onerror="this.remove()"></span>`;
}

// Which part of a picture the banner shows, e.g. "center 25%" (default: the middle).
const coverPos = (p) => (/^(?:center|\d{1,3}%)(?: (?:center|top|bottom|\d{1,3}%))?$/.test(p || '') ? p : 'center');

// The LawDB mark at the top right of the cover (it replaces the "Featured on LawDB" text on a Featured firm's profile, as on lawdb.ca). Tap or click it and a small box says what it stands for:
// "Featured on LawDB" for a Featured firm, "Verified by LawDB" (a lawyer of the firm was checked; links to the box) and "Managed by the firm" (someone from the firm has an approved LawDB account for it).
// It is a <details>, so it opens and closes with no script (BADGE_JS only closes it on an outside tap or Escape). b: null (no badge) or { featured, managed, verified }.
function statusBadge(b) {
  if (!b || !(b.featured || b.managed || b.verified)) return '';
  const label = b.featured ? 'Featured on LawDB' : b.verified ? 'Verified by LawDB' : 'Managed by the firm';
  const lines = [
    b.featured ? '<p class="bp-line">Featured on LawDB</p>' : '',
    b.verified ? '<p class="bp-line"><a href="#verified" title="Checked by LawDB">Verified by LawDB</a></p>' : '',
    b.managed ? '<p class="bp-line" title="This profile is run by the firm itself through its LawDB account">Managed by the firm</p>' : '',
  ].join('');
  const logo = '<img src="/images/logo-badge.svg" alt="" width="30" height="30" decoding="async">'; // solid shapes with a white star and a thin white edge, so it is readable on any photo
  return `<details class="li-badge"><summary title="${label}" aria-label="${label}: tap for details">${logo}</summary><div class="li-badge-pop" role="status">${lines}</div></details>`;
}
const BADGE_JS = "<script>(function(){var d=document.querySelector('details.li-badge');if(!d)return;document.addEventListener('click',function(e){if(d.open&&!d.contains(e.target))d.open=false});document.addEventListener('keydown',function(e){if(e.key==='Escape')d.open=false})})();</script>";
function coverDiv(f, badge = null) {
  const hero = safeUrl(f.heroImage);
  const flat = coverLook(hero);
  if (hero) return `<div class="li-cover${flat ? ' whole' : ''}"${bgStyle({ bg: flat })}><img src="${esc(localImg(hero))}" alt="${esc(f.name)}" style="object-position:${coverPos(f.heroPos)};" onerror="this.remove()">${statusBadge(badge)}</div>`;
  return `<div class="li-cover gen"><span class="li-cover-city">${esc(f.city)}, ${esc(f.state)}</span>${statusBadge(badge)}</div>`;
}

function carouselCard(n) {
  const feat = n.featured ? '<span class="lc-feat">Featured</span>' : '';
  const hero = safeUrl(n.heroImage), src = safeUrl(n.src) || safeUrl(n.logoUrl), l = logoLook(n);
  let cover, logo = '';
  const flat = coverLook(hero);
  if (hero) cover = `<div class="lc-cover${flat ? ' whole' : ''}"${bgStyle({ bg: flat })}><img src="${esc(localImg(hero))}" alt="" loading="lazy" onerror="this.remove()"></div>`;
  else if (src) cover = `<div class="lc-cover brand"${l.bg ? ` style="background:${l.bg};border-bottom-color:${l.bg}"` : ''}><img src="${esc(localImg(src))}" alt="${esc(n.name)} logo" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()"></div>`;
  else {
    cover = `<div class="lc-cover gen"><span>${esc(n.city)}</span></div>`;
    logo = `<span class="lc-logo mono">${esc((n.initials || n.name || '?').slice(0, 3).toUpperCase())}</span>`;
  }
  const rate = num(n.rating) > 0 && num(n.count) > 0 ? `<span class="lc-rate"><b>&#9733; ${num(n.rating).toFixed(1)}</b> <i>(${num(n.count)})</i></span>` : '';
  const tags = (n.tags || []).slice(0, 2).map((t) => `<span>${esc(t)}</span>`).join('');
  const call = n.phone ? `<a class="lc-call" href="tel:${esc(n.phone)}">Call</a>` : '';
  return `<article class="lc">${feat}${cover}${logo}<div class="lc-body"><h3><a href="${esc(n.slug)}">${esc(n.name)}</a></h3>${rate}<div class="lc-addr">${esc(n.address || '')}</div><div class="lc-tags">${tags}</div><div class="lc-btns">${call}<a class="lc-view" href="${esc(n.slug)}">View profile</a></div></div></article>`;
}

export function carousel(f, nearby) {
  if (!nearby || !nearby.length) return '';
  return (
    `<section class="lw-car" aria-label="Lawyers in ${esc(f.city)}"><div class="lw-car-head"><h2>Browse other lawyers in ${esc(f.city)}</h2><div class="lw-car-nav"><button type="button" class="lw-prev" aria-label="Previous">&#8249;</button><button type="button" class="lw-next" aria-label="Next">&#8250;</button></div></div><div class="lw-track" tabindex="0">` +
    nearby.map(carouselCard).join('') +
    '</div></section>'
  );
}

function tagline(f) {
  const prov = STATES[f.state] || f.state;
  const tags = (f.tags || []).filter(Boolean).slice(0, 2);
  if (!tags.length) return `Law firm serving ${esc(f.city)}, ${esc(prov)}.`;
  return `${esc(tags.join(' and '))} lawyers serving ${esc(f.city)}, ${esc(prov)}.`;
}

// The search-result description is the opening of the firm's own written profile: whole sentences while they fit, else the first one cut at a word.
// Without a profile, the generic line below is used.
const DESC_MAX = 155;
export function metaFromAbout(about) {
  const text = String(about || '').replace(/\s+/g, ' ').trim();
  if (text.length < 50 || /[<>]/.test(text)) return '';
  // A full stop after an initial ("George S. Keller"), St., Inc. and similar does not end the sentence.
  const parts = text.split(/(?<!\b(?:St|Ste|Mt|Dr|Mr|Mrs|Ms|Jr|Sr|Esq|Inc|Ltd|Co|Corp|No|vs|Prof|[A-Z]|[A-Z]\.[A-Z])\.)(?<=[.!?])\s+(?=[A-Z"“])/);
  let out = parts[0];
  for (const p of parts.slice(1)) { if (out.length + 1 + p.length > DESC_MAX) break; out += ` ${p}`; }
  if (out.length <= DESC_MAX) return out.length >= 50 ? out : '';
  return `${out.slice(0, DESC_MAX - 1).replace(/\s+\S*$/, '').replace(/(?:[,;:]|\s(?:and|or|the|a|an|of|in|to|for|with|by|its))+$/i, '')}…`;
}

// The main field, as the firm's own profile states it in its first lines ("... is a personal injury law firm in ...").
const KINDS = { 'personal injury': 'Personal Injury', 'car accident': 'Car Accident', 'criminal defense': 'Criminal Defense', family: 'Family', 'real estate': 'Real Estate', immigration: 'Immigration', employment: 'Employment', bankruptcy: 'Bankruptcy', business: 'Business', 'estate planning': 'Estate Planning', 'wills, trusts and probate': 'Estate Planning', 'workers’ compensation': 'Workers’ Compensation', "workers' compensation": 'Workers’ Compensation' };
const KIND_RE = new RegExp(`\\b(${Object.keys(KINDS).join('|')}) law firm\\b`, 'i');
// "Armada Law | Criminal Defense Lawyers in Greenville, SC | LawDB": the kind of lawyer from the profile, or when the firm has only one practice area. Long names push out the site's name, then the rest.
export function firmTitle(f) {
  const ct = Array.isArray(f.caseTypes) ? f.caseTypes : [];
  const said = KIND_RE.exec(String(f.about || '').slice(0, 260));
  const kind = said ? `${KINDS[said[1].toLowerCase()]} ` : ct.length === 1 && PRACTICE_PEOPLE[ct[0]] ? `${PRACTICE_PEOPLE[ct[0]]} ` : '';
  const name = String(f.name || '').split(/\s+\|\s+/)[0].trim(), place = `${f.city}, ${f.state}`;
  const tries = [`${name} | ${kind}Lawyers in ${place} | LawDB`, `${name} | ${kind}Lawyers in ${place}`, `${name} | Lawyers in ${place}`, `${name} | ${place}`];
  return tries.find((t) => t.length <= 62) || tries[3];
}

function description(f) {
  const prov = STATES[f.state] || f.state;
  const lead = `${f.name} is a law firm in ${f.city}, ${prov}`;
  const rated = num(f.rating) > 0 && num(f.count) > 0;
  return rated
    ? `${lead} with a ${num(f.rating).toFixed(1)}-star Google rating from ${num(f.count)} reviews. Practice areas, address, phone, directions and reviews on LawDB.`
    : `${lead}. Practice areas, address, phone and directions on LawDB.`;
}

const PHOTO_CSS = '<style>.photos{margin:22px 0}.photos h2{font-size:18px;margin:0 0 10px}.photo-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}.photo-grid img{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:8px;display:block;background:#fff}</style>';
const BLOCK_CSS = '<style>.article-photo{width:100%;height:auto;border-radius:6px;margin:12px 0;display:block}</style>';

// A small hand-written block under the description ("From the Firm", "Related reading"): headline, teaser, optional picture, one link.
// It comes from the hand-built page this firm used to have (data/firm-blocks.json); every part is checked before it is shown.
const okLink = (u) => typeof u === 'string' && (/^https:\/\/[^\s"'<>]+$/.test(u) || /^\/[A-Za-z0-9_\-./]*$/.test(u));
function blockHtml(b) {
  if (!b || typeof b !== 'object' || !b.title || !b.teaser || !okLink(b.href)) return '';
  const img = safeUrl(b.image);
  const ext = /^https:/.test(b.href);
  return `\n    <div class="from-firm"><h2>${esc(String(b.heading || 'From the Firm').slice(0, 60))}</h2><div class="post-title">${esc(String(b.title).slice(0, 220))}</div>` +
    (img ? `<img class="article-photo" src="${esc(localImg(img))}" alt="${esc(String(b.alt || '').slice(0, 200))}" loading="lazy">` : '') +
    `<p class="article-teaser">${esc(String(b.teaser).slice(0, 500))}</p><a class="read-link" href="${esc(b.href)}"${ext ? ' target="_blank" rel="noopener nofollow"' : ''}>${esc(String(b.linkText || 'Read more').slice(0, 120))}</a></div>`;
}

const PRACTICE_CSS = '<style>.pa-wrap{margin-bottom:20px}.pa-wrap h2{font-family:\'Source Serif 4\',serif;font-size:16px;margin:0 0 10px}.pa-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px}.pa-card{display:block;background:var(--card);border:1px solid var(--line);border-left:4px solid var(--brass);border-radius:8px;padding:14px 16px;text-decoration:none;color:var(--ink)}.pa-card:hover{border-color:var(--brass);box-shadow:0 2px 10px rgba(42,42,42,0.08)}.pa-card b{display:block;font-size:15px;margin-bottom:4px}.pa-card span{display:block;font-size:12.5px;color:var(--ink-soft);line-height:1.45}.pa-card em{display:block;font-style:normal;font-size:12.5px;font-weight:700;color:var(--brass-deep);margin-top:8px}.pa-tags{list-style:none;margin:0 0 12px;padding:0;display:flex;flex-wrap:wrap;gap:8px}.pa-tags li{background:#f5f5f5;border:1px solid #e6d4a4;border-radius:999px;padding:6px 14px;font:600 13.5px Inter,system-ui,sans-serif;color:#2a2a2a}</style>';

// The "Practice areas" block, right under the description: the areas the firm practises as pills (its own list, or the categories it is filed under when it
// has none), then cards to the state practice pages for its case types (only pages that exist), with how many firms each page compares.
function practiceHtml(f, cards) {
  const tags = (f.tags || []).filter(Boolean);
  const areas = tags.length ? tags : (f.caseTypes || []).map((t) => (PRACTICE[t] ? PRACTICE[t][1] : '')).filter(Boolean);
  if (!areas.length && !cards.length) return '';
  const prov = STATES[f.state] || f.state;
  const list = areas.length ? `<ul class="pa-tags">${areas.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : '';
  const grid = cards.length ? `<div class="pa-grid">${cards.map((c) => `<a class="pa-card" href="${esc(c.href)}"><b>${esc(c.label)}</b><span>${c.count} ${c.count === 1 ? 'firm' : 'firms'} listed across ${esc(prov)}.</span><em>Compare all &rarr;</em></a>`).join('')}</div>` : '';
  return `\n    <div class="pa-wrap"><h2>Practice areas</h2>${list}${grid}</div>`;
}

const TICK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';

// "Verified by LawDB": what the admin checked, when, and a link to the state bar's own directory. It never shows the name or number the firm gave us,
// and says plainly that it is a check made on a date, not an endorsement (see src/lib/verification.js).
const VERIFIED_CSS = '<style>' +
  '.verified{position:relative;margin:24px 0;padding:24px 24px 20px;border:1px solid #e6d4a4;border-top:4px solid #c9a050;border-radius:20px;background:#fff;color:#2a2a2a;box-shadow:0 18px 40px -30px rgba(42,42,42,.4)}' +
  '.vf-head{display:flex;align-items:center;gap:14px;margin:0 0 18px}.vf-badge{flex:none;display:grid;place-items:center;width:52px;height:52px;border-radius:50%;background:#f5f5f5;border:1.5px solid #c9a050;color:#2a2a2a}.vf-badge svg{width:26px;height:26px}' +
  '.verified h2{margin:0;font-size:22px;line-height:1.2}.verified p.vf-when{display:inline-block;margin:6px 0 0;padding:3px 11px;border-radius:999px;background:#f5f5f5;border:1px solid #e8e8e8;color:#5f5f5f;font-size:12.5px;font-weight:600;line-height:1.5}' +
  '.vf-list{margin:0;padding:0;list-style:none;display:grid;gap:12px}.vf-list li{display:flex;gap:12px;align-items:flex-start;font-size:15px;line-height:1.5}.vf-tick{flex:none;display:grid;place-items:center;width:24px;height:24px;margin-top:1px;border-radius:50%;background:#c9a050;color:#2a2a2a}.vf-tick svg{width:13px;height:13px}' +
  '.verified p.vf-look{margin:20px 0 0;padding:14px 16px;border-radius:14px;background:#fff;border:1px solid #e8e8e8}.vf-lead{display:block;margin:0 0 8px;font-size:12.5px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#5f5f5f}' +
  '.verified .vf-look a{display:inline-block;max-width:100%;box-sizing:border-box;min-height:44px;padding:10px 16px;border:1.5px solid #c9a050;border-radius:12px;background:#fff;color:#2a2a2a;font-size:14.5px;font-weight:700;line-height:1.35;text-decoration:none}.verified .vf-look a:hover{background:#f5f5f5}.verified .vf-look a::first-letter{text-transform:uppercase}.verified .vf-look a::after{content:"\\2197";margin-left:8px;font-size:16px}' +
  '.verified .vf-look+p:not(.vf-note){margin:14px 0 0;font-size:14.5px;line-height:1.5;color:#3a3a3a}.verified .vf-look+p:not(.vf-note) b{display:inline-block;margin-left:4px;padding:2px 10px;border-radius:8px;background:#f5f5f5;border:1px solid #e6d4a4;color:#2a2a2a;letter-spacing:.04em}' +
  '.verified p.vf-note{margin:16px 0 0;padding-top:14px;border-top:1px solid #e8e8e8;font-size:13px;line-height:1.55;color:#5f5f5f}@media(max-width:520px){.verified{padding:20px 18px 18px}.verified h2{font-size:20px}}</style>';
function verifiedHtml(v) {
  if (!v) return '';
  let when = v.at;
  try { const d = new Date(`${v.at}T12:00:00Z`); if (!Number.isNaN(d.getTime())) when = d.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }); } catch { /* keep the plain date */ }
  const items = [
    v.checked.identity && 'The person who manages this profile is who they say they are',
    v.checked.registration && `The lawyer is listed in the ${v.society.name}\u2019s public directory`,
    v.checked.office && 'The office address and phone number match',
  ].filter(Boolean);
  const SHIELD = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6l7-3z"/><path d="M8.8 12.2l2.2 2.2 4.2-4.4"/></svg>';
  return `\n    <section class="verified" id="verified" aria-label="Verified by LawDB"><div class="vf-head"><span class="vf-badge" aria-hidden="true">${SHIELD}</span><div><h2>Verified by LawDB</h2><p class="vf-when">Checked in ${esc(when)}</p></div></div>` +
    `<ul class="vf-list">${items.map((i) => `<li><span class="vf-tick" aria-hidden="true">${TICK_SVG}</span><span>${esc(i)}</span></li>`).join('')}</ul>` +
    `<p class="vf-look"><span class="vf-lead">Look for yourself</span><a href="${esc(v.society.directory)}" target="_blank" rel="noopener nofollow">${esc(v.society.name)} directory</a></p>` +
    '<p class="vf-note">This is a check that was made on that date. It is not an endorsement of the firm or its lawyers, and a lawyer\u2019s status can change, so check the directory before you hire anyone.</p></section>';
}
const GLANCE_CSS = '<style>.glance{margin:22px 0}.glance h2{font-size:18px;margin:0 0 10px}.glance dl{margin:0;display:grid;grid-template-columns:max-content 1fr;gap:8px 18px;font-size:15px;line-height:1.5}.glance dt{font-weight:700;color:#5f5f5f}.glance dd{margin:0}.glance ul{margin:0;padding:0;list-style:none;display:flex;flex-wrap:wrap;gap:6px 14px}@media(max-width:520px){.glance dl{grid-template-columns:1fr;gap:2px}.glance dd{margin-bottom:8px}}</style>';
// The offices of a firm with more than one (locationsHtml): lawdb.ca's card, a map with a pin for every office and a row for each under it.
const OFFICES_CSS = "<style>.offs h1,.offs h2{font:700 18px/1.3 'Inter',system-ui,sans-serif;margin:0;padding:15px 16px 13px;color:#2a2a2a}.offs h1{font-size:20px}.offs .pf-map .firm-map{height:250px;cursor:default}.offs ul{margin:0;padding:0;list-style:none}.offs li,.offs .of-full{border-top:1px solid #e8e8e8}.offs .of-row{display:flex;align-items:center;gap:14px;min-height:56px;padding:12px 14px 12px 16px;color:#2a2a2a;text-decoration:none;-webkit-tap-highlight-color:transparent}.offs .of-row:active{background:#f5f5f5}@media(hover:hover){.offs .of-row:hover{background:#fff}.offs .of-row:hover svg{transform:translateX(3px)}}.offs .of-row:focus-visible{outline:2px solid #c9a050;outline-offset:-3px;border-radius:12px}.offs .of-row svg{flex:none;width:20px;height:20px;color:#c9a050;transition:transform .15s}.offs .of-t{flex:1 1 auto;min-width:0}.offs .of-full{min-height:50px;font:600 14.5px/1.35 'Inter',system-ui,sans-serif}.offs .office-name{font:700 15.5px/1.35 'Inter',system-ui,sans-serif;color:#2a2a2a}.offs .of-a{display:block;margin-top:2px;font:400 14px/1.45 'Inter',system-ui,sans-serif;color:#5f5f5f}.offs .of-a span,.offs .pf-addr b span{white-space:nowrap}.offs .of-near{display:inline-block;margin-left:8px;padding:1px 8px;border:1px solid #c9a050;border-radius:999px;font:600 12px/1.5 'Inter',system-ui,sans-serif;color:#2a2a2a;white-space:nowrap;vertical-align:1px}.offs .of-more{border-top:1px solid #e8e8e8}.offs .of-more>summary{display:flex;align-items:center;justify-content:center;min-height:48px;font:600 14.5px/1 'Inter',system-ui,sans-serif;color:#2a2a2a;cursor:pointer;list-style:none}.offs .of-more>summary::-webkit-details-marker{display:none}.offs .of-more[open]>summary{display:none}.offs .of-more li:first-child{border-top:0}.offs .pf-pin{width:28px;height:38px}.offs .pf-pin.is-dot{height:28px}.offs .pf-pin b{font-size:12px;padding:3px 8px}.offs .pf-pin.no-label b{display:none}.offs .pf-pin.is-sel b{display:flex}.offs-note{margin:0;padding:12px 16px 14px;border-top:1px solid #e8e8e8;font-size:14px;color:#5f5f5f}.offs .of-tel{flex:none;font:600 14px/1 Inter,system-ui,sans-serif;color:#2a2a2a;padding:14px 0;text-decoration:underline;text-underline-offset:3px}.offs li{display:flex;align-items:center}.offs li .of-row{flex:1 1 auto;min-width:0}.offs li .of-tel{padding-right:16px}@media(min-width:700px){.offs h1,.offs h2{padding:16px 20px 14px}.offs .of-row{padding:13px 18px 13px 20px}.offs .pf-map .firm-map{height:290px}.offs-note{padding:12px 20px 14px}}</style>";
const CHEV_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 5 7 7-7 7"/></svg>';
const IMG_ID = /^[0-9a-f]{24}$/;

// Facts the firm's own website states (see src/lib/details.js): shown as a plain list, never as claims of our own.
function glanceHtml(f, { lawyersShown = false } = {}) {
  const d = cleanDetails(f.details) || {};
  const row = (label, html) => `<dt>${label}</dt><dd>${html}</dd>`;
  const pk = f.perks || {};
  const know = [pk.free && 'Free consultation', pk.h24 && 'Available 24/7', pk.virtual && f.virtual !== true && 'Virtual consultations', pk.contingency && 'Contingency fee cases'].filter(Boolean);
  const rows = [
    num(f.rating) > 0 && num(f.count) > 0 ? row('Google rating', `<span><b>${num(f.rating).toFixed(1)}</b> from ${num(f.count)} Google reviews</span>`) : '',
    Object.hasOwn(AVAILABILITY, f.availability) ? row('Availability', esc(AVAILABILITY[f.availability])) : '',
    f.virtual === true ? row('Virtual consultations', 'Available') : '',
    payOf(f.pay).length ? row('Ways to pay', esc(payOf(f.pay).map(payLabel).join(', '))) : '', // only what the firm itself ticked
    know.length ? row('Good to know', `<span title="Stated on the firm's own website">${know.join(', ')}</span>`) : '',
    d.founded ? row('Founded', String(d.founded)) : '',
    d.lawyers && !lawyersShown ? row('Lawyers named by the firm', `<ul>${d.lawyers.slice(0, 10).map((l) => `<li>${esc(l.name)}${l.title ? ` <span style="color:#5f5f5f">(${esc(l.title)})</span>` : ''}</li>`).join('')}</ul>`) : '',
    d.languages ? row('Languages', esc(d.languages.join(', '))) : '',
    d.serving ? row('Places served', esc(d.serving.join(', '))) : '',
    d.areas ? row('Areas of law listed', `<ul>${d.areas.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>`) : '',
  ].filter(Boolean);
  return rows.length ? `\n    <section class="glance" aria-label="${esc(f.name)} at a glance"><h2>At a glance</h2><dl>${rows.join('')}</dl></section>` : '';
}

// Every office of the firm in ONE card, in place of the location card, as on lawdb.ca: a map with a pin and the city's name for every office, this page's own address with Directions, and
// under it a row per office. A row is a link to that office's own LawDB page; an office that is only saved on this firm's record (firm.offices) has no page, so its row opens directions and
// shows its phone number. The offices are this page's address, the ones on the record and the firm's other pages (siblingsOf in src/lib/locations.js). More than six: the rest are behind "Show N more".
function officesOf(f, siblings) {
  const own = (Array.isArray(f.offices) ? f.offices : []).filter((o) => o && typeof o.address === 'string' && o.address.trim()).slice(0, 25);
  const pages = (Array.isArray(siblings) ? siblings : []).filter((l) => l && l.slug && l.slug !== f.slug).slice(0, 60);
  const same = (x) => String(x || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const seen = new Set([same(f.address)].filter(Boolean));
  const at = (o) => (num(o.lat) && num(o.lng) && !o.approxCoords ? { lat: o.lat, lng: o.lng } : {});
  const list = [{ here: true, city: f.city, state: f.state, address: f.address, ...at(f) }];
  for (const l of pages) { if (l.address) seen.add(same(l.address)); list.push({ slug: l.slug, city: l.city, state: l.state, address: l.address, ...at(l) }); }
  for (const o of own) {
    if (seen.has(same(o.address))) continue;
    seen.add(same(o.address));
    const a = splitAddress(o.address);
    list.push({ city: o.name || a.city || 'Office', state: a.state, address: o.address, phone: o.phone, ...at(o) });
  }
  return list.length > 1 ? { list: list.map((o, i) => ({ ...o, i })), editable: own.length > 0 } : null;
}
export function officesTitle(list) {
  const st = new Set(list.map((o) => o.state || '')), n = `${list.length} offices`;
  if ([...st].some((k) => !STATES[k])) return n;
  return st.size === 1 ? `${n} in ${STATES[[...st][0]]}` : `${n} in ${st.size} states`;
}
// no "USA" at the end, and the ZIP code is never split over two lines
const shortAddress = (a) => esc(String(a).trim().replace(/,?\s*(USA|United States)\.?$/i, '')).replace(/\b([A-Z]{2} \d{5}(?:-\d{4})?)$/, '<span>$1</span>');
const dirTo = (a) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(a).replace(/%20/g, '+')}`;
function officeRows(list) {
  const rows = list.map((o) => {
    const digits = /^\+?[0-9 ()\-.]{7,30}$/.test(String(o.phone || '')) ? String(o.phone).replace(/\D/g, '') : '';
    const text = `<span class="of-t"><span class="office-name">${esc(o.city)}</span>${o.address ? `<span class="of-a">${shortAddress(o.address)}</span>` : ''}</span>`;
    const where = [o.city, o.state].filter(Boolean).join(', ');
    return `<li data-office="${o.i}">` + (o.slug ? `<a class="of-row" href="/${esc(o.slug)}">${text}${CHEV_SVG}</a>`
      : `<a class="of-row" href="${esc(dirTo(o.address))}" target="_blank" rel="noopener" aria-label="${esc(`Directions to the ${where} office`)}">${text}${digits ? '' : CHEV_SVG}</a>` + (digits ? `<a class="of-tel" href="tel:+${digits.length === 10 ? '1' + digits : digits}" aria-label="${esc(`Call the ${where} office`)}">${esc(showPhone(digits))}</a>` : '')) + '</li>';
  });
  const keep = rows.length > 6 ? 5 : rows.length;
  return `<ul>${rows.slice(0, keep).join('')}</ul>` + (rows.length > keep ? `<details class="of-more"><summary>Show ${rows.length - keep} more offices</summary><ul>${rows.slice(keep).join('')}</ul></details>` : '');
}
// The map of the offices: the same still map as the one for a single firm, one pin per office with its city under it, each a link to that office's page (firm-map.js, `offices` in the data block).
function officesMapHtml(f, list) {
  const pins = list.filter((o) => o.lat).map((o) => ({ i: o.i, n: String(o.city || ''), h: o.slug ? `/${o.slug}` : '', lat: o.lat, lng: o.lng, ...(f.featured ? { f: 1 } : {}) }));
  const data = JSON.stringify({ offices: 1, pins }).replace(/</g, '\\u003c');
  return mapShell(`Map of the offices of ${f.name}`, data, '', ' no-link');
}
function officesHtml(f, o, { dir, withMap, hours, nearby }) {
  const map = o.list.filter((x) => x.lat).length > 1 ? officesMapHtml(f, o.list) : withMap ? firmMapHtml(f, { hours, nearby }) : '';
  const note = f.appointmentOnly ? '<p class="offs-note">All offices are by appointment only.</p>' : '';
  // "offices" is what the owner's page editor looks for: there only when the record has offices the owner can edit
  return `<section class="pf-loc offs${o.editable ? ' offices' : ''}" id="locations" aria-label="Offices of ${esc(f.name)}">\n      <h2>${officesTitle(o.list)}</h2>${map}${addressRow(f, dir)}${officeRows(o.list.filter((x) => !x.here))}${note}\n    </section>`;
}

// "123 Main St, Miami, FL 33131" -> street and ZIP code, the way schema.org wants them.
function postal(f) {
  const a = String(f.address || '');
  const m = a.match(/^(.*?),\s*([^,]+?),\s*([A-Z]{2})\s+(\d{5})(?:-\d{4})?\s*$/i);
  const ok = m && m[3].toUpperCase() === f.state;
  return { '@type': 'PostalAddress', streetAddress: ok ? m[1] : a, addressLocality: f.city, addressRegion: f.state, ...(ok ? { postalCode: m[4] } : {}), addressCountry: 'US' };
}

// The Location card on a profile, right under the contact card: the map (MapLibre, drawn in the same green, Google-style look as the Find page map: map-style.js) and under it the
// address with a Directions link. It is a still picture (a thumb scrolling the page never moves it) with this firm as a gold pin with its name above it, the nearest few firms as
// smaller pins, and a card along the bottom with the firm's picture, name, rating, kind of firm and whether it is open now. A labelled "View on <city> map" button in the corner and a
// tap anywhere on the map open the firm's city page with the firm selected and zoomed to (?firm=<slug>, which the city page reads). The behaviour is in /firm-map.js (tested:
// scripts/test-profile-map.mjs). The site has no Google Maps key, so the map is drawn here. The map's own attribution bar is switched off: the credit that OpenFreeMap,
// OpenMapTiles and OpenStreetMap require sits in a small line under the map instead, so it is still shown but never covers the map. A firm with no usable coordinates
// (or only approximate ones) still gets the address row.
const KM = (a, b) => {
  const r = (d) => (d * Math.PI) / 180, h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};
// Where a tap on the map leads: the firm's city page (every city with a live firm has one); a firm with no usable city goes to the Find page opened on the firm.
const FIND_MAP = '/find-lawyers';
const hubOf = (n) => { const ps = STATE_SLUG[n.state], cs = citySlug(n.city); return ps && cs ? `/${ps}/${cs}` : FIND_MAP; };
const ratingOf = (n) => (num(n.rating) > 0 && num(n.count) > 0 ? Math.round(num(n.rating) * 10) / 10 : 0);
// Opening hours as minutes after midnight per day (1 = Monday ... 7 = Sunday), the shape /firm-map.js reads.
function hoursMinutes(hours) {
  const out = {};
  if (!hours || typeof hours !== 'object') return out;
  for (let d = 1; d <= 7; d++) {
    const rows = (Array.isArray(hours[String(d)]) ? hours[String(d)] : []).map(([a, b]) => {
      const [ah, am] = hm(a).split(':').map(Number), [bh, bm] = hm(b).split(':').map(Number);
      return [ah * 60 + am, bh * 60 + bm];
    }).filter(([a, b]) => b > a);
    if (rows.length) out[d] = rows;
  }
  return out;
}
// The picture in the card: the cover photo, else the logo, else the initials.
function mapCardImg(f) {
  const hero = safeUrl(f.heroImage), src = safeUrl(f.src) || safeUrl(f.logoUrl);
  const flat = coverLook(hero);
  if (hero) return `<span class="pmc-img${flat ? ' whole' : ''}"${bgStyle({ bg: flat })}><img src="${esc(localImg(hero))}" alt="" width="56" height="56" onerror="this.remove()"></span>`;
  const ini = esc((f.initials || f.name || '?').slice(0, 2).toUpperCase());
  // the logo sits over the initials, so if it does not load the tile is not blank
  const l = logoLook(f);
  if (src) return `<span class="pmc-img pmc-mono${l.full ? ' pmc-full' : ''}" aria-hidden="true">${ini}<img src="${esc(localImg(src))}" alt="" width="56" height="56" referrerpolicy="no-referrer"${bgStyle(l)} onerror="this.remove()"></span>`;
  return `<span class="pmc-img pmc-mono" aria-hidden="true">${ini}</span>`;
}
const SVG_ATTR = 'viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
const EXPAND_SVG = `<svg ${SVG_ATTR}><path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/></svg>`;
const GO_SVG = `<svg ${SVG_ATTR}><path d="M5 12h14M13 6l6 6-6 6"/></svg>`;

function firmMapHtml(f, { hours = null, nearby = [] } = {}) {
  const me = { lat: Number(f.lat), lng: Number(f.lng) };
  const hub = hubOf(f);
  // this firm, then up to six of the nearest others that have a real position, within 6 km (firm-map.js shows the three nearest that fit around this firm, which is always in the middle)
  const near = (nearby || []).filter((n) => n && n.slug !== f.slug && num(n.lat) && num(n.lng) && !n.approxCoords)
    .map((n) => ({ n, d: KM(me, { lat: Number(n.lat), lng: Number(n.lng) }) })).filter((x) => x.d <= 6).sort((a, b) => a.d - b.d).slice(0, 6).map((x) => x.n);
  const pin = (n, sel) => ({ s: String(n.slug || ''), n: String(n.name || ''), r: ratingOf(n), lat: Number(n.lat), lng: Number(n.lng), h: hubOf(n), ...(n.featured ? { f: 1 } : {}), ...(sel ? { sel: 1 } : {}) });
  // JSON in a script block that is not run: only a closing tag has to be kept out of it
  const data = JSON.stringify({ tz: TZ[f.state] || 'America/New_York', hours: hoursMinutes(hours), pins: [pin(f, true), ...near.map((n) => pin(n))] }).replace(/</g, '\\u003c');
  const cat = (f.tags || []).filter(Boolean)[0] || (f.caseTypes || []).map((t) => (PRACTICE[t] ? PRACTICE[t][1] : '')).filter(Boolean)[0] || 'Law firm';
  const rated = ratingOf(f);
  const link = (cls, inner, extra = '') => `<a class="${cls}" href="${esc(hub)}" data-hub="${esc(hub)}" data-slug="${esc(f.slug)}"${extra}>${inner}</a>`;
  const card = link('pmc', `${mapCardImg(f)}<span class="pmc-txt"><span class="pmc-name">${esc(f.name)}</span><span class="pmc-sub">${rated ? `<s>&#9733;</s> ${rated.toFixed(1)} &middot; ` : ''}${esc(cat)}</span><span class="pmc-st" id="pfMapSt" hidden><b></b><i></i></span></span><span class="pmc-go" aria-hidden="true">${GO_SVG}</span>`);
  // a labelled button in the corner, so it is clear that the map leads somewhere: the city page with this firm selected
  const cityPage = hub !== FIND_MAP;
  const expand = link('pmc-expand', `${EXPAND_SVG}<span>${cityPage ? `View on ${esc(f.city)} map` : 'View on the map'}</span>`, ` title="${cityPage ? `Open the ${esc(f.city)} page with ${esc(f.name)} selected` : `Open the LawDB map with ${esc(f.name)} selected`}"`);
  return mapShell(`Map of ${f.name} and the firms near it`, data, `      ${expand}${card}\n`);
}
const mapShell = (label, data, over, cls = '') => `<div class="pf-map${cls}" id="pfMap">\n      <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/maplibre-gl/5.12.0/maplibre-gl.min.css">\n` +
  '      <script src="/map-style.js?v=2" defer></script>\n' +
  `      <div id="firmMap" class="firm-map" role="img" aria-label="${esc(label)}"></div>\n${over}` +
  `      <script type="application/json" id="pfMapData">${data}</script>\n` +
  '      <p class="pf-attr">&copy; <a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> &middot; <a href="https://openmaptiles.org" target="_blank" rel="noopener">OpenMapTiles</a> &middot; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a></p>\n' +
  '      <script src="https://cdnjs.cloudflare.com/ajax/libs/maplibre-gl/5.12.0/maplibre-gl.min.js" defer></script>\n' +
  '      <script src="/firm-map.js?v=5" defer></script>\n    </div>';
const addressRow = (f, dir) => (f.address ? `<div class="pf-addr">${C.ICONS.pin}<span><b>${esc(f.address)}</b></span><a class="pf-btn pf-sm pf-dir" href="${esc(dir)}" target="_blank" rel="noopener">Directions</a></div>` : '');

function locationHtml(f, { dir, withMap, hours, nearby, offices = null }) {
  if (offices) return officesHtml(f, offices, { dir, withMap, hours, nearby });
  const addr = addressRow(f, dir);
  const map = withMap ? firmMapHtml(f, { hours, nearby }) : '';
  if (!map && !addr) return '';
  return `<section class="pf-loc" aria-label="Location of ${esc(f.name)}">\n      ${map}${addr}\n    </section>`;
}

// ---- the page frame, as on MSPdatabase: a breadcrumb above the card, and a "firms you may like" column beside the page on a wide screen ----
// +14168268610 -> (416) 826-8610 for display; the tel: link keeps the stored number. Anything that is not a plain North American number is shown as stored.
const showPhone = (p) => { const d = String(p || '').replace(/\D/g, ''); const m = d.length === 11 && d[0] === '1' ? d.slice(1) : d; return m.length === 10 ? `(${m.slice(0, 3)}) ${m.slice(3, 6)}-${m.slice(6)}` : String(p || ''); };
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };
const rootImg = (u) => (/^https:/.test(u) || u.startsWith('/') ? u : `/${u}`);
const SVG = (inner) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
const IC = {
  link: SVG('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'),
  msg: SVG('<path d="M4 5.5h16v11H9.5L5 20.5v-4H4z"/>'),
  out: SVG('<path d="M14 4h6v6M20 4l-9 9M18 14v5H5V6h5"/>'),
};

export function breadcrumb(f, prov, last = '') {
  const ps = STATE_SLUG[f.state];
  const cs = citySlug(f.city);
  const sep = '<span class="sep" aria-hidden="true">&rsaquo;</span>';
  return '<nav class="pf-crumb" aria-label="Breadcrumb">' +
    `<a class="pf-crumb-home" href="/" aria-label="LawDB home"><img src="/images/logo-icon.png" alt="" width="20" height="20"></a>${sep}` +
    `<a href="/find-lawyers">United States</a>${sep}` +
    (ps ? `<a href="/${ps}">${esc(prov)}</a>` : `<span>${esc(prov)}</span>`) + sep +
    (ps && cs ? `<a href="/${ps}/${cs}">${esc(f.city)}</a>` : `<span>${esc(f.city)}</span>`) + (last ? `${sep}<span>${esc(last)}</span>` : '') +
    '</nav>';
}

// "Firms you may like": three nearby firms with a Follow button, beside the page on a wide screen; on a phone the "other lawyers" row at the bottom does this job.
export function likeAside(nearby) {
  const rows = (nearby || []).slice(0, 3).map((n) => {
    const src = safeUrl(n.src) || safeUrl(n.logoUrl);
    const av = monogram(n) + (src ? `<img src="${esc(rootImg(src))}" alt="" loading="lazy" referrerpolicy="no-referrer"${bgStyle(logoLook(n))} onerror="this.remove()">` : '');
    const sub = (n.tags || []).filter(Boolean)[0] || 'Law practice';
    return `<div class="pf-like-row"><a class="pf-like-av" href="/${esc(n.slug)}" tabindex="-1" aria-hidden="true">${av}</a><div class="pf-like-t"><a href="/${esc(n.slug)}"><b>${esc(n.name)}</b></a><span>${esc(sub)} &middot; ${esc(n.city)}</span><button class="lw-fbtn pf-btn pf-sm" type="button" data-follow="${esc(n.slug)}">+ Follow</button></div></div>`;
  }).join('');
  return rows ? `\n   <aside class="pf-aside" aria-label="Firms you may like"><section class="pf-like"><h2>Firms you may like</h2>${rows}</section></aside>` : '';
}

// Every button that leads to the contact form also opens it, so nobody has to press Send message as well: the header card's Request a consultation, and a visitor who arrives at
// /<firm>#contact from anywhere else (the map's Request consultation, another tab, a case page, LawDB AI). The button then says Close, as when it is pressed (setOpen in site.js).
// A visitor who arrives from LawDB AI's "Request consultation" button has a short, neutral note about the need put in the message box.
export const CONTACT_JS = "<script>(function(){var d=document,s=d.querySelector('.lead-slim');if(!s)return;function open(){s.classList.add('open');var t=s.querySelector('.ls-toggle');if(t){t.setAttribute('aria-expanded','true');t.textContent='Close';}}function hash(){if(location.hash==='#contact')open();}d.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a[href$=\"#contact\"]');if(a&&a.pathname===location.pathname)open();});window.addEventListener('hashchange',hash);hash();var q=new URLSearchParams(location.search),a=(q.get('ask')||'').slice(0,240),m=s.querySelector('textarea[name=message]');if(a&&m){if(!m.value)m.value=(q.get('lang')==='es'?'Hola, encontr\\u00e9 su firma a trav\\u00e9s de LawDB AI. (Escribo en espa\\u00f1ol.) ':'Hello, I found your firm through LawDB AI. ')+a;open();}})();</script>";


// `tab` is 'overview' (the whole profile, at /<handle>) or one of the sub-pages (see firm-tabs.js); `tabs` is the list this firm has; `allPosts` feeds the Articles tab.
// LawDB member ratings (the stars box on the page and the "Rate this firm on LawDB" link) are switched off until the site has real traffic.
// To bring them back set this to true: follow.js, /api/firms/:slug/ratings and the Worker's rating box are all still in place.
const MEMBER_RATINGS = false;
const RATINGS_SLOT = MEMBER_RATINGS ? '\n    <span class="pf-rate-slot" data-slot="rate"></span>' : '';

// On the Overview: the firm's lawyers by name, each linking to their own page when they have one, and a link to the Lawyers page (photos and titles are there).
function lawyersTeaser(f, list) {
  if (!list.length) return '';
  const shown = list.slice(0, 8).map((l) => `<li>${l.paid && l.slug ? `<a href="${esc(lawyerPath(l.slug))}">${esc(l.name)}</a>` : `<span>${esc(l.name)}</span>`}</li>`).join('');
  return `\n    <section class="pf-lawyers" aria-label="Lawyers at ${esc(f.name)}"><h2>Lawyers at ${esc(f.name)}</h2><ul>${shown}</ul><a class="all" href="${esc(tabPath(f.slug, 'lawyers'))}">${list.length > 8 ? `See all ${list.length} lawyers` : 'See the lawyers page'} &rarr;</a></section>`;
}

// The header card: cover, logo, name, @handle, tagline, where the firm is and its website, and the buttons. The same card tops every page of the profile (each tab, and a lawyer's own page);
// only the Overview's name is the page's h1. `contact` is where Request a consultation goes.
export function profileCard(f, { overview = true, managed = false, verified = null, contact = '#contact' } = {}) {
  const prov = STATES[f.state] || f.state;
  const website = /^https?:\/\/[^\s"'<>]+$/i.test(f.website || '') ? f.website : '';
  // Request a consultation (the main one), the phone number, Book a call (the Worker puts it in the slot) and Follow. Directions is on the location card.
  const actions =
    '<div class="li-actions pf-actions">' +
    `<a class="pf-btn pf-primary" href="${esc(contact)}"${contact === '#contact' ? ' data-open-contact' : ''}>${IC.msg}<span>Request a consultation</span></a>` +
    (f.phone ? `<a class="pf-btn" href="tel:${esc(f.phone)}">${C.ICONS.phone}<span>${esc(showPhone(f.phone))}</span></a>` : '') +
    '<span class="pf-slot" data-slot="book"></span>' +
    `<button class="lw-fbtn pf-btn pf-follow" type="button" data-follow="${esc(f.slug)}">+ Follow</button>` +
    '</div>';
  const planLine = f.featured ? '' : '<p class="li-meta pf-plan">Basic listing &middot; <a href="/list-your-firm">Own this firm? Get featured</a></p>';
  // Only where the firm is and its website: availability, virtual consultations and the rest are in "At a glance".
  const meta =
    `<div class="pf-meta"><span class="pf-mi">${C.ICONS.pin}${esc(f.city)}, ${esc(prov)}</span>` +
    (website ? `<a class="pf-mi" href="${esc(website)}" target="_blank" rel="${f.featured ? 'noopener sponsored' : 'noopener nofollow'}">${IC.link}${esc(hostOf(website))}</a>` : '') +
    (MEMBER_RATINGS ? `<a class="pf-mi pf-lrate" href="#rate" data-lawdb-rating="${esc(f.slug)}">${C.ICONS.star}<span>Rate this firm on LawDB</span></a>` : '') +
    '</div>';
  const h = overview ? 'h1' : 'p';
  return `<section class="li-card pf-card" aria-label="${esc(f.name)} profile">\n      ${coverDiv(f, { featured: !!f.featured, managed: !!managed, verified: !!verified })}\n      <div class="li-body">\n        ${logoSpan(f)}\n` +
    `        <${h} class="li-name">${esc(f.name)}${f.featured ? ' ' + C.TICK : ''}</${h}>\n        <p class="pf-handle">@${esc(f.slug)}</p>\n        <p class="li-tag">${tagline(f)}</p>\n` +
    `        ${meta}\n        ${actions}${planLine ? '\n        ' + planLine : ''}\n      </div>\n    </section>${f.featured || managed || verified ? BADGE_JS : ''}`;
}

export function renderFirmPage({ firm: f, hours, images = [], nearby = [], locations = [], origin = 'https://lawdb.ai', stats = null, verified = null, managed = false, tab = 'overview', tabs = ['overview'], allPosts = [], lawyers = [], jobs = [] }) {
  const prov = STATES[f.state] || f.state;
  const customCover = /^img\/[0-9a-f]{24}$/.test(f.heroImage || '');
  const ogImage = customCover ? `${origin}/${f.heroImage}` : `${origin}/images/og-default.jpg`;
  const baseUrl = `${origin}/${f.slug}`;
  const url = `${origin}${tabPath(f.slug, tab)}`; // this page's own address (the canonical); the Overview keeps the firm's address
  const isTab = tab !== 'overview';
  const about = typeof f.about === 'string' ? f.about.trim() : '';
  const desc0 = metaFromAbout(about) || description(f);
  const glance = cleanDetails(f.details);
  const tm = isTab ? tabMeta(f, tab, { lawyers: lawyers.length ? lawyers : (glance && glance.lawyers) || [], postCount: allPosts.length, jobs }) : null;
  const desc = tm ? tm.description : desc0;
  const title = esc(tm ? tm.title : firmTitle(f));
  const ogTitle = tm ? esc(tm.title.replace(/ \| LawDB$/, '')) : `${esc(f.name)}, ${esc(f.city)}, ${esc(f.state)}`;
  const website = /^https?:\/\/[^\s"'<>]+$/i.test(f.website || '') ? f.website : '';
  const dir = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(f.address || `${f.name} ${f.city}`).replace(/%20/g, '+')}`;

  // The same trail as the visible breadcrumb (United States, state, city when it has a page, the firm), so search engines can show it under the result.
  const ps = STATE_SLUG[f.state], cs = citySlug(f.city);
  const trail = [['LawDB', `${origin}/`], ['United States', `${origin}/find-lawyers`], ...(ps ? [[prov, `${origin}/${ps}`]] : []), ...(ps && cs ? [[f.city, `${origin}/${ps}/${cs}`]] : []), [f.name, baseUrl], ...(isTab ? [[tm.crumb, url]] : [])];
  const crumbLd = { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: trail.map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })) };
  // No aggregateRating here on purpose: the rating on the page is Google's, collected on Google, and Google's structured data rules say ratings that are
  // marked up must come from the site itself (a business's own reviews of itself are not eligible either). The visible Google rating stays, named as Google's.
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'LegalService',
    name: f.name,
    description: about || desc,
    address: postal(f),
    ...(f.phone ? { telephone: f.phone } : {}),
    ...(num(f.lat) && num(f.lng) && !f.approxCoords ? { geo: { '@type': 'GeoCoordinates', latitude: f.lat, longitude: f.lng } } : {}),
    url: baseUrl,
    ...(customCover ? { image: ogImage } : {}),
    ...(website ? { sameAs: [website] } : {}),
    ...(glance ? { ...(glance.founded ? { foundingDate: String(glance.founded) } : {}), ...(glance.languages ? { knowsLanguage: glance.languages } : {}), ...(glance.serving ? { areaServed: glance.serving } : {}) } : {}),
  };

  const card = profileCard(f, { overview: !isTab, managed, verified });
  const lawyerNames = lawyers.length ? lawyers : (glance && glance.lawyers) || [];
  const teaser = tabs.includes('lawyers') ? lawyersTeaser(f, lawyerNames) : '';

  const aboutHtml = about ? `\n    <div class="article">${esc(about).replace(/\n{2,}/g, '<br><br>').replace(/\n/g, '<br>')}</div>` : '';
  // The Profiles box (the firm's social icons) sits right under the description; a firm without one still has it where the description would be.
  const profilesHtml = profilesBox(f.social, f.name);
  // A picture that does not suit the cover goes under the description, like a bio or blog picture.
  const bio = safeUrl(f.bioImage);
  const bioHtml = bio ? `\n    <figure style="margin:0 0 18px;"><img src="${esc(localImg(bio))}" alt="${esc(f.name)}, ${esc(f.city)}" loading="lazy" style="display:block;width:100%;max-width:520px;height:auto;border-radius:12px;"></figure>` : '';
  const photoTags = images.filter((i) => IMG_ID.test(i.id)).map((i) => `<img src="/img/${i.id}" alt="${esc(i.alt || `${f.name} photo`)}" loading="lazy" width="320" height="240">`);
  const photosHtml = photoTags.length ? `\n    <div class="photos"><h2>Photos</h2><div class="photo-grid">${photoTags.join('')}</div></div>` : '';
  const cards = stats?.practice || [];
  const hoursHtml = hoursCard(hours, f.state);

  const toks = { NAME: esc(f.name), SLUG: esc(f.slug), LAT: esc(f.lat), LNG: esc(f.lng) };
  const offices = officesOf(f, locations);
  const locHtml = locationHtml(f, { dir, hours, nearby, offices, withMap: !!(num(f.lat) && num(f.lng) && !f.approxCoords) });
  // The lead script is JavaScript, so the name goes in as a JS-safe string, not HTML.
  const jsName = String(f.name).replace(/[\\'"<>&\n\r]/g, ' ');
  const leadScript = fill(C.LEAD_SCRIPT, { SLUG: String(f.slug).replace(/[^a-z0-9-]/g, ''), NAME: jsName });

  // The Overview is the whole profile; a tab page is its own content, then the contact form.
  const testimonials = testimonialsHtml(f), reviews = reviewsHtml(f);
  const overviewBody = aboutHtml + practiceHtml(f, cards) + teaser + reviews + testimonials + '\n    <span id="contact" class="pf-anchor"></span>' + fill(C.LEAD_SLIM, toks) + (locHtml ? '\n    ' + locHtml : '') + RATINGS_SLOT + profilesHtml + bioHtml + verifiedHtml(verified) + glanceHtml(f, { lawyersShown: !!teaser }) + blockHtml(f.block) + photosHtml + (hoursHtml ? '\n    ' + hoursHtml : '');
  const jobsBody = () => `<section class="pf-tabpage" aria-label="Jobs at ${esc(f.name)}"><h1 class="pf-h1">Jobs at ${esc(f.name)}</h1><p class="pf-lede">${jobs.length === 1 ? 'An open job' : `${jobs.length} open jobs`} at ${esc(f.name)}, a firm in ${esc(f.city)}, ${esc(f.state)}. Each opens on its own page, with how to apply. Applications go straight to the firm: LawDB does not collect them.</p>${jobsTabHtml(jobs)}</section>`;
  const tabBody = tab === 'jobs' ? jobsBody() : tab === 'lawyers' ? lawyersBodyHtml(f, glance, lawyers) : tab === 'articles' ? renderFirmArticlesPage({ firmName: f.name, posts: allPosts }) : '';

  const page = [
    '<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="UTF-8">\n' + ADSENSE_HEAD + '\n' + C.FAVICONS + '\n<meta name="viewport" content="width=device-width, initial-scale=1.0">',
    `<title>${title}</title>`,
    `<meta name="description" content="${esc(desc)}">`,
    `<meta property="og:title" content="${ogTitle}">`,
    `<meta property="og:description" content="${esc(desc)}">`,
    '<meta property="og:type" content="website">',
    `<link rel="canonical" href="${esc(url)}">`,
    `<meta property="og:url" content="${esc(url)}">`,
    `<meta name="lawdb-firm" content="${esc(f.slug)}">`,
    '<meta property="og:site_name" content="LawDB.ai">\n<meta property="og:locale" content="en_US">',
    `<meta property="og:image" content="${ogImage}">${customCover ? '' : '<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">'}`,
    `<meta name="twitter:card" content="summary_large_image">\n<meta name="twitter:title" content="${ogTitle}">`,
    `<meta name="twitter:description" content="${esc(desc)}">\n<meta name="twitter:image" content="${ogImage}">`,
    `<script type="application/ld+json">\n${jsonForHtml(ld)}\n</script>`,
    `<script type="application/ld+json">\n${jsonForHtml(crumbLd)}\n</script>`,
    C.STYLE + (tab === 'jobs' ? JOBS_CSS : '') + (tabs.length > 1 ? TABNAV_CSS : '') + (isTab ? '' : PHOTO_CSS + GLANCE_CSS + (offices ? OFFICES_CSS : '') + (testimonials ? COMMENTS_CSS : '') + (reviews ? REVIEWS_CSS : '') + (verified ? VERIFIED_CSS : '') + (f.block && f.block.image ? BLOCK_CSS : '') + (practiceHtml(f, cards) ? PRACTICE_CSS : '')) + '\n<link rel="stylesheet" href="../desktop.css">\n<link rel="stylesheet" href="../site.css?v=3">\n</head>',
    '<body class="pg-firm pg-msp">\n  ' + C.HEADER,
    '  <div class="wrap pf-wrap">\n   <div class="pf-main">\n    ' + breadcrumb(f, prov, isTab ? tm.crumb : '') + card + tabNavHtml(f, tabs, tab, { lawyers: lawyerNames.length, articles: allPosts.length, jobs: jobs.length }) + (isTab ? tabBody + '\n    <span id="contact" class="pf-anchor"></span>' + fill(C.LEAD_SLIM, toks) + RATINGS_SLOT : overviewBody),
    carousel(f, nearby),
    '\n\n    ' + leadScript,
    '\n    ' + CONTACT_JS,
    '\n   </div>' + likeAside(nearby) + '\n  </div>\n  ' + C.FOOTER,
  ].join('\n');
  // The Overview sits one folder below the site root, so the shared chunks link to ../site.css; a tab is one folder deeper, so make those links absolute.
  return isTab ? page.replace(/\b(href|src)="\.\.\//g, '$1="/') : page;
}
