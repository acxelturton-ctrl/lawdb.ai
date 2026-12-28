// Renders a firm profile page from a database record: the one page every firm has. Built from the same chunks as the saved copies of the pages
// (see scripts/extract-firm-template.mjs), so a rendered page looks like the originals.
import { cleanDetails } from '../lib/details.js';
import { splitAddress } from '../lib/locations.js';
import { AVAILABILITY } from '../lib/profile-strength.js';
import * as C from './firm-chunks.generated.js';
import { renderFirmArticles, renderFirmArticlesPage } from './blog-cards.js';
import { tabNavHtml, tabMeta, tabPath, lawyersBodyHtml, PHOTO, TABNAV_CSS } from './firm-tabs.js';
import { jobsTabHtml, JOBS_CSS } from './jobs-page.js';
import { profilesBox, hasLinkedIn } from './profiles.js';
import { citySlug } from '../lib/hubs.js';
import { PRACTICE } from '../lib/practice.js';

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
// Testimonials the firm posts on its own website (tools/us-data/testimonials.py read them while crawling the site), quoted as written, with the firm named as the source and a link to
// the page they are on. They are the firm's own words about itself, so the page says LawDB has not verified them, and they are never marked up as review structured data.
export function testimonialsHtml(f) {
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
  if (!t.length) return '';
  const shown = t.slice(0, 3);
  const cards = shown.map((x) => `<figure class="pf-rv pf-tm"><blockquote>${esc(x.text)}</blockquote><figcaption>${x.author ? esc(x.author) : 'A client of the firm'}</figcaption></figure>`).join('');
  const link = safeUrl((shown.find((x) => safeUrl(x.url)) || {}).url);
  return `\n    <section class="pf-reviews pf-testimonials" aria-label="Testimonials on the website of ${esc(f.name)}"><p class="pf-eyebrow">In the firm&rsquo;s own words</p><h2>Testimonials from the firm&rsquo;s website</h2><div class="pf-rv-list">${cards}</div>` +
    `<p class="pf-rv-src">Posted by the firm on its own website${link ? ` &middot; <a href="${esc(link)}" target="_blank" rel="noopener nofollow">Read them there</a>` : ''}. LawDB has not verified these testimonials. They describe one client&rsquo;s experience and do not guarantee a similar result.</p></section>`;
}
const localImg = (u) => (/^https:/.test(u) || u.startsWith('/') ? u : `../${u}`);

// A logo that is drawn on its own color (a white wordmark on black, say) says so with `logoBg` (#rrggbb): it then fills the whole badge, with no white padding around it.
const logoBgOf = (f) => (/^#[0-9a-fA-F]{6}$/.test(f?.logoBg || '') ? f.logoBg : '');

function logoSpan(f) {
  const src = safeUrl(f.src);
  const remote = safeUrl(f.logoUrl);
  const bg = logoBgOf(f);
  if (src) return `<span class="li-logo${bg ? ' li-logo-full' : ''}"${bg ? ` style="background:${bg}"` : ''}><img src="${esc(localImg(src))}" alt="${esc(f.name)} logo" width="96" height="96"></span>`;
  if (remote) return `<span class="li-logo">${monogram(f)}<img src="${esc(remote)}" alt="${esc(f.name)} logo" width="96" height="96" referrerpolicy="no-referrer" onerror="this.remove()"></span>`;
  return `<span class="li-logo">${monogram(f)}</span>`;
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
  const logo = '<img src="/images/logo-icon.svg" alt="" width="28" height="28" decoding="async">';
  return `<details class="li-badge"><summary title="${label}" aria-label="${label}: tap for details">${logo}</summary><div class="li-badge-pop" role="status">${lines}</div></details>`;
}
const BADGE_JS = "<script>(function(){var d=document.querySelector('details.li-badge');if(!d)return;document.addEventListener('click',function(e){if(d.open&&!d.contains(e.target))d.open=false});document.addEventListener('keydown',function(e){if(e.key==='Escape')d.open=false})})();</script>";
function coverDiv(f, badge = null) {
  const hero = safeUrl(f.heroImage);
  if (hero) return `<div class="li-cover"><img src="${esc(localImg(hero))}" alt="${esc(f.name)}" style="object-position:${coverPos(f.heroPos)};">${statusBadge(badge)}</div>`;
  return `<div class="li-cover gen"><span class="li-cover-city">${esc(f.city)}, ${esc(f.state)}</span>${statusBadge(badge)}</div>`;
}

function carouselCard(n) {
  const feat = n.featured ? '<span class="lc-feat">Featured</span>' : '';
  const hero = safeUrl(n.heroImage), src = safeUrl(n.src), remote = safeUrl(n.logoUrl);
  let cover, logo = '';
  if (hero) cover = `<div class="lc-cover"><img src="${esc(localImg(hero))}" alt="" loading="lazy"></div>`;
  else if (src) { const bg = logoBgOf(n); cover = `<div class="lc-cover brand${n.dark ? ' dark' : ''}"${bg ? ` style="background:${bg};border-bottom-color:${bg}"` : ''}><img src="${esc(localImg(src))}" alt="${esc(n.name)} logo" loading="lazy"></div>`; }
  else if (remote) cover = `<div class="lc-cover brand${n.dark ? ' dark' : ''}"><img src="${esc(remote)}" alt="${esc(n.name)} logo" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()"></div>`;
  else {
    cover = `<div class="lc-cover gen"><span>${esc(n.city)}</span></div>`;
    logo = `<span class="lc-logo mono">${esc((n.initials || n.name || '?').slice(0, 3).toUpperCase())}</span>`;
  }
  const rate = num(n.rating) > 0 && num(n.count) > 0 ? `<span class="lc-rate"><b>&#9733; ${num(n.rating).toFixed(1)}</b> <i>(${num(n.count)})</i></span>` : '';
  const tags = (n.tags || []).slice(0, 2).map((t) => `<span>${esc(t)}</span>`).join('');
  const call = n.phone ? `<a class="lc-call" href="tel:${esc(n.phone)}">Call</a>` : '';
  return `<article class="lc">${feat}${cover}${logo}<div class="lc-body"><h3><a href="${esc(n.slug)}">${esc(n.name)}</a></h3>${rate}<div class="lc-addr">${esc(n.address || '')}</div><div class="lc-tags">${tags}</div><div class="lc-btns">${call}<a class="lc-view" href="${esc(n.slug)}">View profile</a></div></div></article>`;
}

function carousel(f, nearby) {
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

// The search-result description is the first sentence of the firm's own written profile when that sentence reads as a summary
// (50 to 160 characters); otherwise the generic line below is used.
export function metaFromAbout(about) {
  // A full stop after St., Ste., Inc., Ltd. and similar abbreviations does not end the sentence.
  const first = String(about || '').trim().split(/(?<!\b(?:St|Ste|Mt|Dr|Mr|Mrs|Ms|Inc|Ltd|Co|Corp|No|vs|Prof)\.)(?<=[.!?])\s+(?=[A-Z"“])/)[0] || '';
  return first.length >= 50 && first.length <= 160 && !/[\n<>]/.test(first) ? first : '';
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
  const grid = cards.length ? `<div class="pa-grid">${cards.map((c) => `<a class="pa-card" href="${esc(c.href)}"><b>${esc(c.label)}</b><span>${c.count} ${c.count === 1 ? 'firm' : 'firms'} listed across ${esc(prov)}, compared by real Google ratings.</span><em>Compare all &rarr;</em></a>`).join('')}</div>` : '';
  return `\n    <div class="pa-wrap"><h2>Practice areas</h2>${list}${grid}</div>`;
}

// Two things a visitor wants to know before calling: is the firm taking new clients, and does it do consultations online. Both are set by the firm's owner.
const CHIPS_CSS = '<style>.pf-chips{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0 0;padding:0;list-style:none}.pf-chip{display:inline-flex;align-items:center;gap:7px;padding:4px 11px;border:1px solid #e6d4a4;border-radius:999px;background:#f5f5f5;color:#2a2a2a;font-size:13px;font-weight:600;line-height:1.4}.pf-chip i{width:8px;height:8px;border-radius:50%;background:#2a2a2a;flex:none}.pf-chip.is-limited i{background:#e2bd6a}.pf-chip.is-closed i{background:#8c8c8c}</style>';
const TICK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
function chipsHtml(f, v) {
  const chips = [];
  if (v) chips.push(`<li class="pf-chip is-verified">${TICK_SVG}<a href="#verified">Verified by LawDB</a></li>`);
  if (Object.hasOwn(AVAILABILITY, f.availability)) chips.push(`<li class="pf-chip is-${f.availability}"><i aria-hidden="true"></i>${esc(AVAILABILITY[f.availability])}</li>`);
  if (f.virtual === true) chips.push('<li class="pf-chip">Virtual consultations available</li>');
  // from the firm's own website (the bio says so too): shown plainly, with the source in the tooltip
  const pk = f.perks || {}, src = ' title="Stated on the firm\'s own website"';
  if (pk.free) chips.push(`<li class="pf-chip"${src}>Free consultation</li>`);
  if (pk.h24) chips.push(`<li class="pf-chip"${src}>Available 24/7</li>`);
  if (pk.virtual && f.virtual !== true) chips.push(`<li class="pf-chip"${src}>Virtual consultations</li>`);
  if (pk.contingency) chips.push(`<li class="pf-chip"${src}>Contingency fee cases</li>`);
  return chips.length ? `        <ul class="pf-chips" aria-label="Good to know">${chips.join('')}</ul>\n` : '';
}

// "Verified by LawDB": what the admin checked, when, and a link to the state bar's own directory. It never shows the name or number the firm gave us,
// and says plainly that it is a check made on a date, not an endorsement (see src/lib/verification.js).
const VERIFIED_CSS = '<style>.pf-chip.is-verified{background:#2a2a2a;border-color:#2a2a2a;color:#fffdf8}.pf-chip.is-verified svg{width:14px;height:14px;flex:none;color:#e2bd6a}.pf-chip a{color:inherit;text-decoration:none}.verified{margin:22px 0;padding:16px 18px;border:1px solid #e6d4a4;border-radius:12px;background:#fff;color:#2a2a2a}.verified h2{display:flex;align-items:center;gap:8px;font-size:18px;margin:0 0 6px}.verified h2 svg{width:20px;height:20px;flex:none}.verified p{margin:6px 0 0;font-size:14.5px;line-height:1.55}.verified ul{margin:8px 0 0;padding:0;list-style:none;display:grid;gap:4px;font-size:14.5px;line-height:1.5}.verified li:before{content:"\\2713";margin-right:8px;font-weight:700}.verified .vf-note{font-size:13px;color:#5f5f5f}.verified a{color:#2a2a2a;font-weight:600}</style>';
function verifiedHtml(v) {
  if (!v) return '';
  let when = v.at;
  try { const d = new Date(`${v.at}T12:00:00Z`); if (!Number.isNaN(d.getTime())) when = d.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }); } catch { /* keep the plain date */ }
  const items = [
    v.checked.identity && 'The person who manages this profile is who they say they are',
    v.checked.registration && `The lawyer is listed in the ${v.society.name}\u2019s public directory`,
    v.checked.office && 'The office address and phone number match',
  ].filter(Boolean);
  return `\n    <section class="verified" id="verified" aria-label="Verified by LawDB"><h2>${TICK_SVG}Verified by LawDB</h2><p>Checked in ${esc(when)}:</p><ul>${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>` +
    `<p>Look for yourself: <a href="${esc(v.society.directory)}" target="_blank" rel="noopener nofollow">${esc(v.society.name)} directory</a>.</p>` +
    '<p class="vf-note">This is a check that was made on that date. It is not an endorsement of the firm or its lawyers, and a lawyer\u2019s status can change, so check the directory before you hire anyone.</p></section>';
}
const GLANCE_CSS = '<style>.glance{margin:22px 0}.glance h2{font-size:18px;margin:0 0 10px}.glance dl{margin:0;display:grid;grid-template-columns:max-content 1fr;gap:8px 18px;font-size:15px;line-height:1.5}.glance dt{font-weight:700;color:#5f5f5f}.glance dd{margin:0}.glance ul{margin:0;padding:0;list-style:none;display:flex;flex-wrap:wrap;gap:6px 14px}@media(max-width:520px){.glance dl{grid-template-columns:1fr;gap:2px}.glance dd{margin-bottom:8px}}</style>';
// The Locations card: one row per state that opens and closes (<details>, so it needs no script), an office in each with its buttons.
const OFFICES_CSS = '<style>.locs{background:#fff;border:1px solid #e8e8e8;border-radius:22px;padding:24px 24px 22px;margin:0 0 18px;box-shadow:0 18px 40px -34px rgba(42,42,42,.5)}'
  + ".locs-top{display:flex;align-items:baseline;justify-content:space-between;gap:12px}.locs h2{font:700 22px/1.2 'Source Serif 4',Georgia,serif;color:#2a2a2a;margin:0;display:flex;align-items:center;gap:12px}"
  + ".locs h2::before{content:'';flex:none;width:4px;height:22px;border-radius:3px;background:linear-gradient(180deg,#e2bd6a,#c9a050)}"
  + '.locs-n{flex:none;font-size:13.5px;color:#6b6b6b}.locs-sub{margin:8px 0 14px;font-size:15px;color:#5f5f5f}'
  + '.locs details{border:1px solid #e8e8e8;border-radius:12px;overflow:hidden;margin:0 0 8px}.locs details:last-of-type{margin-bottom:0}'
  + '.locs summary{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:13px 16px;background:#f6f6f6;font-weight:600;font-size:15.5px;color:#2a2a2a;cursor:pointer;list-style:none}'
  + '.locs summary::-webkit-details-marker{display:none}.locs summary:hover{background:#f0f0f0}.locs summary:focus-visible{outline:2px solid #c9a050;outline-offset:-2px}'
  + ".locs summary::after{content:'+';font-size:21px;line-height:1;font-weight:400}.locs details[open] summary::after{content:'\\2212'}"
  + '.locs-o{padding:14px 16px 16px;border-top:1px solid #e8e8e8}.locs-c{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;font-size:15.5px;color:#2a2a2a}.locs-c a{color:inherit}'
  + '.locs-b{font-size:12px;font-weight:600;color:#7a5a16;border:1px solid #dcc48c;border-radius:6px;padding:2px 7px}.locs-a{margin:4px 0 0;font-size:15px;line-height:1.45;color:#5f5f5f}'
  + '.locs-r{display:flex;flex-wrap:wrap;gap:8px;margin-top:11px}.locs-r a{display:inline-flex;align-items:center;gap:6px;min-height:38px;padding:0 13px;border:1px solid #e0e0e0;border-radius:10px;font-size:14px;font-weight:600;color:#2a2a2a;text-decoration:none;background:#fff}'
  + '.locs-r a:hover{border-color:#c9a050}.locs-r .locs-v{background:#2a2a2a;border-color:#2a2a2a;color:#fff}.locs-r svg{width:16px;height:16px;color:#b8892f}.locs-note{margin:12px 0 0;font-size:14px;color:#5f5f5f}@media(max-width:719px){.locs{padding:20px 18px;border-radius:20px}}</style>';
const IMG_ID = /^[0-9a-f]{24}$/;

// Facts the firm's own website states (see src/lib/details.js): shown as a plain list, never as claims of our own.
function glanceHtml(f) {
  const d = cleanDetails(f.details);
  if (!d) return '';
  const row = (label, html) => `<dt>${label}</dt><dd>${html}</dd>`;
  const rows = [
    d.founded ? row('Founded', String(d.founded)) : '',
    d.lawyers ? row('Lawyers named by the firm', `<ul>${d.lawyers.slice(0, 10).map((l) => `<li>${esc(l.name)}${l.title ? ` <span style="color:#5f5f5f">(${esc(l.title)})</span>` : ''}</li>`).join('')}</ul>`) : '',
    d.languages ? row('Languages', esc(d.languages.join(', '))) : '',
    d.serving ? row('Places served', esc(d.serving.join(', '))) : '',
    d.areas ? row('Areas of law listed', `<ul>${d.areas.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>`) : '',
  ].filter(Boolean);
  // one row alone (usually just the year founded) makes a box too thin to be worth showing
  return rows.length >= 2 ? `\n    <section class="glance" aria-label="${esc(f.name)} at a glance"><h2>At a glance</h2><dl>${rows.join('')}</dl></section>` : '';
}

// Every location of the firm in one card, by state: this page's own address, the other offices saved on its record (firm.offices) and the firm's other pages
// (siblingsOf in src/lib/locations.js). Shown only when there is more than one.
function locationsHtml(f, siblings) {
  const own = (Array.isArray(f.offices) ? f.offices : []).filter((o) => o && typeof o.address === 'string' && o.address.trim()).slice(0, 25);
  const pages = (Array.isArray(siblings) ? siblings : []).filter((l) => l && l.slug && l.slug !== f.slug).slice(0, 60);
  if (!own.length && !pages.length) return '';
  const mainElsewhere = pages.some((l) => l.main);
  const same = (x) => String(x || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const seen = new Set([same(f.address)].filter(Boolean));
  const list = [{ here: true, city: f.city, state: f.state, address: f.address, phone: f.phone, website: f.website, badge: own.length && !mainElsewhere ? 'Main office' : 'This page' }];
  for (const l of pages) { if (l.address) seen.add(same(l.address)); list.push({ slug: l.slug, city: l.city, state: l.state, address: l.address, phone: l.phone, website: l.website, badge: l.main ? 'Main office' : '' }); }
  for (const o of own) {
    if (seen.has(same(o.address))) continue;
    seen.add(same(o.address));
    const at = splitAddress(o.address);
    list.push({ city: o.name || at.city || 'Office', state: at.state, address: o.address, phone: o.phone, website: o.website, badge: '' });
  }
  if (list.length < 2) return '';
  const office = (o) => {
    const a = String(o.address || '').trim(), at = splitAddress(a);
    const digits = /^\+?[0-9 ()\-.]{7,30}$/.test(String(o.phone || '')) ? String(o.phone).replace(/\D/g, '') : '';
    // the firm's website is at the top of the page already: a button only for an office that has one of its own
    const site = /^https?:\/\/[^\s"'<>]+$/i.test(String(o.website || '')) && same(o.website) !== same(f.website) ? o.website : '';
    const btn = (href, icon, label, more, ext) => `<a href="${esc(href)}"${ext || ''} aria-label="${esc(more)}">${icon}${label}</a>`;
    const where = [o.city, o.state].filter(Boolean).join(', ');
    // the street alone when the city is already the title
    const line = at.city && String(at.city).toLowerCase() === String(o.city || '').toLowerCase() ? at.street : a;
    return `<div class="locs-o"><div class="locs-c">${o.slug ? `<b><a href="/${esc(o.slug)}">${esc(o.city)}</a></b>` : `<b>${esc(o.city)}</b>`}${o.badge ? `<span class="locs-b">${o.badge}</span>` : ''}</div>`
      + (line ? `<p class="locs-a">${esc(line)}</p>` : '') + '<div class="locs-r">'
      + (o.slug ? btn(`/${o.slug}`, '', 'View', `View the ${where} office`, ' class="locs-v"') : '')
      + (digits ? btn(`tel:+${digits.length === 10 ? '1' + digits : digits}`, C.ICONS.phone, 'Call', `Call the ${where} office`) : '')
      + (a ? btn(`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(a).replace(/%20/g, '+')}`, C.ICONS.pin, 'Directions', `Directions to the ${where} office`, ' target="_blank" rel="noopener"') : '')
      + (site ? btn(site, C.ICONS.globe, 'Website', `Website of the ${where} office`, ` target="_blank" rel="${f.featured ? 'noopener sponsored' : 'noopener nofollow'}"`) : '')
      + '</div></div>';
  };
  const by = new Map();
  for (const o of list) { const k = STATES[o.state] ? o.state : ''; if (!by.has(k)) by.set(k, []); by.get(k).push(o); }
  // this page's state first and open, the rest by name; an address with no state we can read comes last
  const states = [...by.keys()].sort((x, y) => (y === f.state) - (x === f.state) || (x === '') - (y === '') || String(STATES[x]).localeCompare(String(STATES[y])));
  const rows = states.map((k, i) => `<details${i === 0 ? ' open' : ''}><summary>${esc(k ? STATES[k] : 'Other locations')} (${by.get(k).length})</summary>${by.get(k).map(office).join('')}</details>`).join('');
  const count = states.filter(Boolean).length > 1 ? `${states.filter(Boolean).length} states` : `${list.length} offices`;
  const note = f.appointmentOnly ? '<p class="locs-note">All offices are by appointment only.</p>' : '';
  // "offices" is what the owner's page editor looks for: there only when the record has offices the owner can edit
  return `\n    <section class="locs${own.length ? ' offices' : ''}" id="locations" aria-label="${esc(f.name)} locations"><div class="locs-top"><h2>${String(f.name).length <= 24 ? `${esc(f.name)} locations` : 'Locations'}</h2><span class="locs-n">${count}</span></div>`
    + `<p class="locs-sub">Find ${/^[aeiou]/i.test(f.name) ? 'an' : 'a'} ${esc(f.name)} office near you.</p>${rows}${note}</section>`;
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
  const hero = safeUrl(f.heroImage), src = safeUrl(f.src), remote = safeUrl(f.logoUrl);
  if (hero) return `<span class="pmc-img"><img src="${esc(localImg(hero))}" alt="" width="56" height="56"></span>`;
  if (src) { const bg = logoBgOf(f); return `<span class="pmc-img pmc-logo"${bg ? ` style="background:${bg}"` : ''}><img src="${esc(localImg(src))}" alt="" width="56" height="56"></span>`; }
  const ini = esc((f.initials || f.name || '?').slice(0, 2).toUpperCase());
  // a logo from the firm's own website sits over the initials, so if it does not load the tile is not blank
  if (remote) return `<span class="pmc-img pmc-mono" aria-hidden="true">${ini}<img src="${esc(remote)}" alt="" width="56" height="56" referrerpolicy="no-referrer" onerror="this.remove()"></span>`;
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
  return '<div class="pf-map" id="pfMap">\n      <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/maplibre-gl/5.12.0/maplibre-gl.min.css">\n' +
    '      <script src="/map-style.js?v=2" defer></script>\n' +
    `      <div id="firmMap" class="firm-map" role="img" aria-label="Map of ${esc(f.name)} and the firms near it"></div>\n` +
    `      ${expand}${card}\n` +
    `      <script type="application/json" id="pfMapData">${data}</script>\n` +
    '      <p class="pf-attr">&copy; <a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> &middot; <a href="https://openmaptiles.org" target="_blank" rel="noopener">OpenMapTiles</a> &middot; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a></p>\n' +
    '      <script src="https://cdnjs.cloudflare.com/ajax/libs/maplibre-gl/5.12.0/maplibre-gl.min.js" defer></script>\n' +
    '      <script src="/firm-map.js?v=4" defer></script>\n    </div>';
}

function locationHtml(f, { dir, withMap, hours, nearby }) {
  const addr = f.address ? `<div class="pf-addr">${C.ICONS.pin}<span><b>${esc(f.address)}</b></span><a class="pf-btn pf-sm pf-dir" href="${esc(dir)}" target="_blank" rel="noopener">Directions</a></div>` : '';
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

function breadcrumb(f, prov) {
  const ps = STATE_SLUG[f.state];
  const cs = citySlug(f.city);
  const sep = '<span class="sep" aria-hidden="true">&rsaquo;</span>';
  return '<nav class="pf-crumb" aria-label="Breadcrumb">' +
    `<a class="pf-crumb-home" href="/" aria-label="LawDB home"><img src="/images/logo-icon.png" alt="" width="20" height="20"></a>${sep}` +
    `<a href="/find-lawyers">United States</a>${sep}` +
    (ps ? `<a href="/${ps}">${esc(prov)}</a>` : `<span>${esc(prov)}</span>`) + sep +
    (ps && cs ? `<a href="/${ps}/${cs}">${esc(f.city)}</a>` : `<span>${esc(f.city)}</span>`) +
    '</nav>';
}

// "Firms you may like": three nearby firms with a Follow button. Beside the page on a wide screen; on a phone the "other lawyers" row at the bottom does this job.
function likeAside(nearby, articlesHtml = '') {
  const rows = (nearby || []).slice(0, 3).map((n) => {
    const src = safeUrl(n.src), remote = safeUrl(n.logoUrl);
    const av = src ? `<img src="${esc(rootImg(src))}" alt="" loading="lazy">` : remote ? `<img src="${esc(remote)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : monogram(n);
    const sub = (n.tags || []).filter(Boolean)[0] || 'Law practice';
    return `<div class="pf-like-row"><a class="pf-like-av" href="/${esc(n.slug)}" tabindex="-1" aria-hidden="true">${av}</a><div class="pf-like-t"><a href="/${esc(n.slug)}"><b>${esc(n.name)}</b></a><span>${esc(sub)} &middot; ${esc(n.city)}</span><button class="lw-fbtn pf-btn pf-sm" type="button" data-follow="${esc(n.slug)}">+ Follow</button></div></div>`;
  }).join('');
  if (!rows && !articlesHtml) return '';
  // Two tabs when the firm has articles: the firms nearby, and the firm's own recent articles. One panel alone gets a plain heading.
  if (rows && articlesHtml) {
    return `\n   <aside class="pf-aside" aria-label="Firms you may like and recent articles"><section class="pf-like pf-tabcard">` +
      `<div class="pf-tabs" role="tablist"><button type="button" role="tab" id="pfTab1" aria-selected="true" aria-controls="pfPan1">Firms you may like</button><button type="button" role="tab" id="pfTab2" aria-selected="false" aria-controls="pfPan2" tabindex="-1">Recent articles</button></div>` +
      `<div class="pf-pan" role="tabpanel" id="pfPan1" aria-labelledby="pfTab1">${rows}</div><div class="pf-pan" role="tabpanel" id="pfPan2" aria-labelledby="pfTab2" hidden>${articlesHtml}</div></section>${TABS_JS}</aside>`;
  }
  return rows ? `\n   <aside class="pf-aside" aria-label="Firms you may like"><section class="pf-like"><h2>Firms you may like</h2>${rows}</section></aside>`
    : `\n   <aside class="pf-aside" aria-label="Recent articles"><section class="pf-like pf-tabcard"><div class="pf-pan">${articlesHtml}</div></section></aside>`;
}

const TABS_JS = "<script>(function(){var t=document.querySelectorAll('.pf-tabs [role=tab]');function sel(b){for(var i=0;i<t.length;i++){var on=t[i]===b;t[i].setAttribute('aria-selected',on);t[i].tabIndex=on?0:-1;document.getElementById(t[i].getAttribute('aria-controls')).hidden=!on;}}for(var i=0;i<t.length;i++){t[i].addEventListener('click',function(){sel(this);});t[i].addEventListener('keydown',function(e){if(e.key==='ArrowRight'||e.key==='ArrowLeft'){var o=t[0]===this?t[1]:t[0];o.focus();sel(o);}});}})();</script>";

// Every button that leads to the contact form also opens it, so nobody has to press Send message as well: the header card's Request a consultation, and a visitor who arrives at
// /<firm>#contact from anywhere else (the map's Request consultation, another tab, a case page, LawDB AI). The button then says Close, as when it is pressed (setOpen in site.js).
// A visitor who arrives from LawDB AI's "Request consultation" button has a short, neutral note about the need put in the message box.
export const CONTACT_JS = "<script>(function(){var d=document,s=d.querySelector('.lead-slim');if(!s)return;function open(){s.classList.add('open');var t=s.querySelector('.ls-toggle');if(t){t.setAttribute('aria-expanded','true');t.textContent='Close';}}function hash(){if(location.hash==='#contact')open();}d.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a[href$=\"#contact\"]');if(a&&a.pathname===location.pathname)open();});window.addEventListener('hashchange',hash);hash();var q=new URLSearchParams(location.search),a=(q.get('ask')||'').slice(0,240),m=s.querySelector('textarea[name=message]');if(a&&m){if(!m.value)m.value=(q.get('lang')==='es'?'Hola, encontr\\u00e9 su firma a trav\\u00e9s de LawDB AI. (Escribo en espa\\u00f1ol.) ':'Hello, I found your firm through LawDB AI. ')+a;open();}})();</script>";


// `tab` is 'overview' (the whole profile, at /<handle>) or one of the sub-pages (see firm-tabs.js); `tabs` is the list this firm has; `allPosts` feeds the Articles tab.
// LawDB member ratings (the stars box on the page and the "Rate this firm on LawDB" link) are switched off until the site has real traffic.
// To bring them back set this to true: follow.js, /api/firms/:slug/ratings and the Worker's rating box are all still in place.
const MEMBER_RATINGS = false;
const RATINGS_SLOT = MEMBER_RATINGS ? '\n    <span class="pf-rate-slot" data-slot="rate"></span>' : '';

// The lawyers with an approved photo, as a row of cards on the main profile page (the whole list is on the Lawyers tab).
const STRIP_CSS = '<style>.lp-strip{margin:22px 0}.lp-head{display:flex;align-items:baseline;justify-content:space-between;gap:12px;flex-wrap:wrap;margin:0 0 12px}.lp-head h2{font-size:18px;margin:0}.lp-all{font:600 14px Inter,sans-serif;color:#8a6a1f;text-decoration:none}.lp-all:hover{text-decoration:underline}.lp-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(112px,1fr));gap:14px;list-style:none;margin:0;padding:0}.lp-card{display:flex;flex-direction:column;align-items:center;text-align:center;gap:2px;font-size:14px;line-height:1.3}.lp-card img{width:88px;height:88px;border-radius:14px;object-fit:cover;background:#fff;display:block;margin-bottom:6px}.lp-card b{font-weight:700}.lp-card span.lp-t{color:#5f5f5f;font-size:13px}</style>';
const LAWYER_STRIP_MAX = 6;
function lawyersStripHtml(f, lawyers, tabs) {
  const withPhoto = lawyers.filter((l) => l.photo);
  if (!withPhoto.length) return '';
  const all = tabs.includes('lawyers') ? `<a class="lp-all" href="${esc(tabPath(f.slug, 'lawyers'))}">See all ${lawyers.length} lawyer${lawyers.length === 1 ? '' : 's'} &rarr;</a>` : '';
  const cards = withPhoto.slice(0, LAWYER_STRIP_MAX).map((l) => `<li class="lp-card">${PHOTO(l, f, 88)}<b>${esc(l.name)}</b>${l.title ? `<span class="lp-t">${esc(l.title)}</span>` : ''}</li>`).join('');
  return `\n    <section class="lp-strip" aria-label="Lawyers at ${esc(f.name)}"><div class="lp-head"><h2>Lawyers at ${esc(f.name)}</h2>${all}</div><ul class="lp-grid">${cards}</ul></section>${STRIP_CSS}`;
}

export function renderFirmPage({ firm: f, hours, images = [], posts = [], nearby = [], locations = [], origin = 'https://lawdb.ai', stats = null, verified = null, managed = false, tab = 'overview', tabs = ['overview'], allPosts = [], lawyers = [], jobs = [] }) {
  const prov = STATES[f.state] || f.state;
  const customCover = /^img\/[0-9a-f]{24}$/.test(f.heroImage || '');
  const ogImage = customCover ? `${origin}/${f.heroImage}` : `${origin}/images/og-default.jpg`;
  const baseUrl = `${origin}/${f.slug}`;
  const url = `${origin}${tabPath(f.slug, tab)}`; // this page's own address (the canonical); the Overview keeps the firm's address
  const isTab = tab !== 'overview';
  const about = typeof f.about === 'string' ? f.about.trim() : '';
  const desc0 = metaFromAbout(about) || description(f);
  const rated = num(f.rating) > 0 && num(f.count) > 0;
  const glance = cleanDetails(f.details);
  const tm = isTab ? tabMeta(f, tab, { lawyers: lawyers.length ? lawyers : (glance && glance.lawyers) || [], postCount: allPosts.length, jobs }) : null;
  const desc = tm ? tm.description : desc0;
  const title = tm ? esc(tm.title) : `${esc(f.name)} | ${esc(f.city)}, ${esc(f.state)} Lawyers | LawDB`;
  const ogTitle = tm ? esc(tm.title.replace(/ \| LawDB$/, '')) : `${esc(f.name)}, ${esc(f.city)}, ${esc(f.state)}`;
  const website = /^https?:\/\/[^\s"'<>]+$/i.test(f.website || '') ? f.website : '';
  const q = encodeURIComponent(`${f.name} ${f.city} ${prov}`).replace(/%20/g, '+');
  const mapsSearch = `https://www.google.com/maps/search/${q}`;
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

  // Buttons, as on MSPdatabase: Follow (filled), Message, Book a call (the Worker puts it in the slot), and the phone number. The website is in the icon row and
  // Directions is on the location card.
  const actions =
    '<div class="li-actions pf-actions">' +
    `<a class="pf-btn pf-primary" href="#contact" data-open-contact>${IC.msg}<span>Request a consultation</span></a>` +
    (f.phone ? `<a class="pf-btn" href="tel:${esc(f.phone)}">${C.ICONS.phone}<span>${esc(showPhone(f.phone))}</span></a>` : '') +
    '<span class="pf-slot" data-slot="book"></span>' +
    `<button class="lw-fbtn pf-btn pf-follow" type="button" data-follow="${esc(f.slug)}">+ Follow</button>` +
    '</div>';

  const planLine = f.featured
    ? ''
    : '<p class="li-meta pf-plan">Basic listing &middot; <a href="/list-your-firm">Own this firm? Get featured</a></p>';

  // The icon row: where the firm is, its website, its Google rating, and how many members follow it.
  const meta =
    `<div class="pf-meta"><span class="pf-mi">${C.ICONS.pin}${esc(f.city)}, ${esc(prov)}</span>` +
    (website ? `<a class="pf-mi" href="${esc(website)}" target="_blank" rel="${f.featured ? 'noopener sponsored' : 'noopener nofollow'}">${IC.link}${esc(hostOf(website))}</a>` : '') +
    (rated ? `<a class="pf-mi" href="${esc(mapsSearch)}" target="_blank" rel="noopener">${C.ICONS.star}<b>${num(f.rating).toFixed(1)}</b> from ${num(f.count)} Google reviews</a>` : '') +
    (MEMBER_RATINGS ? `<a class="pf-mi pf-lrate" href="#rate" data-lawdb-rating="${esc(f.slug)}">${C.ICONS.star}<span>Rate this firm on LawDB</span></a>` : '') +
    `<span class="pf-mi lw-fcount" data-fcount="${esc(f.slug)}"></span></div>`;

  const card =
    `<section class="li-card pf-card" aria-label="${esc(f.name)} profile">\n      ${coverDiv(f, { featured: !!f.featured, managed: !!managed, verified: !!verified })}\n      <div class="li-body">\n        ${logoSpan(f)}\n` +
    `        <h1 class="li-name">${esc(f.name)}${f.featured ? ' ' + C.TICK : ''}</h1>\n        <p class="pf-handle">@${esc(f.slug)}</p>\n        <p class="li-tag">${tagline(f)}</p>\n${chipsHtml(f, verified)}` +
    `        ${meta}\n        ${actions}${planLine ? '\n        ' + planLine : ''}\n      </div>\n    </section>${f.featured || managed || verified ? BADGE_JS : ''}`;

  const aboutParas = about ? about.split(/\n{2,}/).map((t) => t.trim()).filter(Boolean).map((t) => `<p>${esc(t).replace(/\n/g, '<br>')}</p>`).join('') : '';
  const aboutHtml = about ? `\n    <section class="pf-about" aria-label="About ${esc(f.name)}"><p class="pf-eyebrow">About the firm</p><h2>About ${esc(f.name)}</h2><div class="article">${aboutParas}</div></section>` : '';
  // The Profiles box (the firm's social icons) sits right under the description; a firm without one still has it where the description would be.
  const profilesHtml = profilesBox(f.social, f.name);
  // A picture that does not suit the cover goes under the description, like a bio or blog picture.
  const bio = safeUrl(f.bioImage);
  const bioHtml = bio ? `\n    <figure style="margin:0 0 18px;"><img src="${esc(localImg(bio))}" alt="${esc(f.name)}, ${esc(f.city)}" loading="lazy" style="display:block;width:100%;max-width:520px;height:auto;border-radius:12px;"></figure>` : '';
  const photoTags = images.filter((i) => IMG_ID.test(i.id)).map((i) => `<img src="/img/${i.id}" alt="${esc(i.alt || `${f.name} photo`)}" loading="lazy" width="320" height="240">`);
  const photosHtml = photoTags.length ? `\n    <div class="photos"><h2>Photos</h2><div class="photo-grid">${photoTags.join('')}</div></div>` : '';
  const cards = stats?.practice || [];
  const hoursHtml = hoursCard(hours, f.state);
  // Same text on every firm of a case type, so only Featured firms show it (see also the Worker, which does the same for hand-built pages).
  const guide = f.featured ? (C.GUIDES[(f.caseTypes || [])[0]] || '') : '';

  const toks = { NAME: esc(f.name), SLUG: esc(f.slug), LAT: esc(f.lat), LNG: esc(f.lng) };
  const locHtml = locationHtml(f, { dir, hours, nearby, withMap: !!(num(f.lat) && num(f.lng) && !f.approxCoords) });
  // The firm's own articles come after the profile, as on MSPdatabase.
  const articlesHtml = renderFirmArticles({ firmName: f.name, posts });
  // The lead script is JavaScript, so the name goes in as a JS-safe string, not HTML.
  const jsName = String(f.name).replace(/[\\'"<>&\n\r]/g, ' ');
  const leadScript = fill(C.LEAD_SCRIPT, { SLUG: String(f.slug).replace(/[^a-z0-9-]/g, ''), NAME: jsName });

  // The Overview is the whole profile; a tab page is its own content, then the contact form.
  const overviewBody = aboutHtml + lawyersStripHtml(f, lawyers, tabs) + reviewsHtml(f) + testimonialsHtml(f) + practiceHtml(f, cards) + bioHtml + verifiedHtml(verified) + glanceHtml(f) + blockHtml(f.block) + photosHtml + '\n    <span id="contact" class="pf-anchor"></span>' + fill(C.LEAD_SLIM, toks) + locationsHtml(f, locations) + (locHtml ? '\n    ' + locHtml : '') + (hoursHtml ? '\n    ' + hoursHtml : '') + '' + RATINGS_SLOT + '' + profilesHtml + (guide ? '\n    ' + guide : '');
  const jobsBody = () => `<section class="pf-tabpage" aria-label="Jobs at ${esc(f.name)}"><h2>Jobs at ${esc(f.name)}</h2><p class="pf-lead">${jobs.length === 1 ? 'An open job' : `${jobs.length} open jobs`} at ${esc(f.name)}, a firm in ${esc(f.city)}, ${esc(f.state)}. Each opens on its own page, with how to apply. Applications go straight to the firm: LawDB does not collect them.</p>${jobsTabHtml(jobs)}</section>`;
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
    C.STYLE + (tab === 'jobs' ? JOBS_CSS : '') + (tabs.length > 1 ? TABNAV_CSS : '') + PHOTO_CSS + GLANCE_CSS + OFFICES_CSS + (chipsHtml(f, verified) ? CHIPS_CSS : '') + (verified ? VERIFIED_CSS : '') + (f.block && f.block.image ? BLOCK_CSS : '') + (practiceHtml(f, cards) ? PRACTICE_CSS : '') + '\n<link rel="stylesheet" href="../desktop.css">\n<link rel="stylesheet" href="../site.css">\n<link rel="stylesheet" href="/profile-v2.css?v=1">\n</head>',
    '<body class="pg-firm pg-msp">\n  ' + C.HEADER,
    '  <div class="wrap pf-wrap">\n   <div class="pf-main">\n    ' + breadcrumb(f, prov) + card + tabNavHtml(f, tabs, tab) + (isTab ? tabBody + '\n    <span id="contact" class="pf-anchor"></span>' + fill(C.LEAD_SLIM, toks) + '' + RATINGS_SLOT + '' : overviewBody),
    carousel(f, nearby),
    '\n\n    ' + leadScript,
    '\n    ' + CONTACT_JS,
    '\n   </div>' + likeAside(nearby, articlesHtml) + '\n  </div>\n  ' + C.FOOTER,
  ].join('\n');
  // The Overview sits one folder below the site root, so the shared chunks link to ../site.css; a tab is one folder deeper, so make those links absolute.
  return isTab ? page.replace(/\b(href|src)="\.\.\//g, '$1="/') : page;
}
