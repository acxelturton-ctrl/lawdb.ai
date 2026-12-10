// Reading a web page: its text, its links, what kind of page it is, and the matching helpers the evidence checks use.
// Pure functions (no network), so they are easy to test and the same code can run in a Worker or in a GitHub Action.
import { createHash } from 'node:crypto';
import { decode } from '../jobs-finder.js';

export const sha1 = (s) => createHash('sha1').update(String(s)).digest('hex');

const DROP = /<(script|style|noscript|svg|template|iframe|form)\b[\s\S]*?<\/\1>/gi;
const CHROME = /<(nav|footer|header)\b[\s\S]*?<\/\1>/gi;   // menus and footers repeat on every page and are not evidence about the firm

// The readable text of a page. Block tags become line breaks, so a list of attorneys or practice areas stays a list.
// keepChrome: keep the header and footer (the contact page's footer is often where the address is).
export function htmlToText(html, { keepChrome = false } = {}) {
  let h = String(html || '').replace(/<!--[\s\S]*?-->/g, ' ').replace(DROP, ' ');
  if (!keepChrome) h = h.replace(CHROME, ' ');
  h = h.replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/section|\/article|\/ul|\/ol|\/table|\/address)\b[^>]*>/gi, '\n').replace(/<li\b[^>]*>/gi, '\n• ').replace(/<h[1-6]\b[^>]*>/gi, '\n');
  h = h.replace(/<[^>]+>/g, ' ');
  return decode(h).replace(/[ \t\f\v ]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

export const titleOf = (html) => { const m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html || ''); return m ? decode(m[1]).replace(/\s+/g, ' ').trim().slice(0, 200) : ''; };

// ---- links
export function linksOf(html, base) {
  const out = [], seen = new Set();
  const re = /<a\b[^>]*?href=["']([^"'#][^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html || ''))) {
    let u;
    try { u = new URL(decode(m[1]).trim(), base); } catch { continue; }
    if (!/^https?:$/.test(u.protocol)) continue;
    u.hash = '';
    const k = u.href;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ url: k, host: u.hostname.replace(/^www\./, ''), path: u.pathname, text: decode(m[2].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim().slice(0, 120) });
  }
  return out;
}

// ---- what kind of page is it? From its address and its link text. A rough guess is enough: it only decides which pages are read first.
const SKIP = /\.(pdf|jpe?g|png|gif|webp|svg|zip|docx?|mp[34]|css|js)(\?|$)|\/(wp-admin|wp-login|cart|checkout|login|signin|tag|category|author|feed|privacy|terms|disclaimer|sitemap|search)\b|\/(testimonials?|client-?reviews?|reviews?|accessibility|disclaimer|cookie-?policy|login|thank-?you)\b|\/(page|p)\/\d+\/?$|[?&](s|q|replytocom|share)=/i;
const TYPES = [
  ['attorney', /\/(attorneys?|lawyers?|our-(attorneys|lawyers|team)|team|people|professionals?|staff|bio)\/[^/]+|\/(attorney|lawyer|bio|profile)s?[-_/][a-z]+/i],
  ['team', /\/(attorneys?|lawyers?|our-(attorneys|lawyers|team|people)|meet-(the|our)[a-z-]*|team|people|professionals?|staff|our-firm\/team)\/?$/i],
  ['about', /\/(about|about-us|our-firm|firm|firm-profile|who-we-are|our-story|history|our-history|why-[a-z-]+|overview|mission)\/?$/i],
  ['practice', /\/(practice-?areas?|areas?-of-practice|our-practice|practices|services|what-we-do|legal-services|case-types|we-handle)\b/i],
  ['results', /\/(results?|case-results?|verdicts?(-and-settlements?)?|settlements?|recoveries|victories|successes|our-results|notable-cases?|case-studies)\b/i],
  ['news', /\/(news|press|media|blog|articles|insights|publications|in-the-news|awards|recognition|accolades)\b/i],
  ['contact', /\/(contact|contact-us|get-in-touch|free-consultation|consultation|request-a-consultation)\/?$/i],
  ['locations', /\/(locations?|offices?|our-offices|office-locations|find-us|directions|service-areas?|areas-we-serve)\b/i],
  ['faq', /\/(faqs?|frequently-asked-questions|questions)\b/i],
  ['fees', /\/(fees?|pricing|payment|billing|rates|cost|contingency|how-we-work|process|what-to-expect)\b/i],
];
export function classifyPage(url, anchor = '') {
  let path = '/';
  try { path = new URL(url).pathname.replace(/\.(html?|php|aspx?)$/i, ''); } catch { /* keep '/' */ }
  if (path === '/' || path === '' || /^\/(index|home|default)$/i.test(path)) return 'home';
  if (SKIP.test(url)) return 'skip';
  const hay = path + ' ' + anchor.toLowerCase().replace(/\s+/g, '-');
  for (const [type, re] of TYPES) if (re.test(path) || (anchor && re.test('/' + anchor.toLowerCase().replace(/[^a-z]+/g, '-') + '/'))) return type;
  void hay;
  return 'other';
}

// How worth reading is a page type, for a firm that has not been researched yet (higher = sooner), and how many of each type to read at most.
export const PAGE_PLAN = {
  home: { rank: 100, max: 1 }, about: { rank: 90, max: 2 }, team: { rank: 85, max: 2 }, practice: { rank: 80, max: 4 }, contact: { rank: 75, max: 1 },
  locations: { rank: 70, max: 2 }, results: { rank: 60, max: 2 }, fees: { rank: 55, max: 1 }, faq: { rank: 50, max: 1 }, news: { rank: 40, max: 2 }, attorney: { rank: 45, max: 5 }, other: { rank: 10, max: 2 },
};

// ---- matching text against a source page (the evidence check)
// Make two spellings of the same words equal: curly quotes, dashes, case, spacing, the non-breaking space, a trailing full stop.
export function norm(s) {
  return String(s ?? '').normalize('NFKC').toLowerCase()
    .replace(/[‘’‚‛′`´]/g, "'").replace(/[“”„‟″]/g, '"')
    .replace(/[‐-―−]/g, '-').replace(/[••·●▪◦]/g, ' ').replace(/…/g, '...')
    .replace(/\s+/g, ' ').trim();
}
// is `quote` really on the page? Both are made equal first. Ellipsis ("...") in a quote splits it into pieces that must each appear, in order.
export function quoteOnPage(quote, pageText) {
  const q = norm(quote).replace(/^[\s"'.,;:-]+|[\s"'.,;:-]+$/g, '');
  if (q.length < 12) return false;
  const page = norm(pageText);
  let from = 0;
  for (const piece of q.split(/\s*(?:\.\.\.|\[\.\.\.\]|…)\s*/).filter((p) => p.length >= 6)) {
    const i = page.indexOf(piece, from);
    if (i < 0) return false;
    from = i + piece.length;
  }
  return true;
}

// the numbers (years, amounts, counts) and the capitalised words in a text, the two things a model most easily gets wrong
export const numbersIn = (s) => [...String(s ?? '').matchAll(/\$?\d[\d,]*(?:\.\d+)?(?:\s?(?:million|billion|thousand|[mkb])\b)?/gi)].map((m) => m[0].toLowerCase().replace(/[\s,$]/g, '').replace(/million$/, 'm').replace(/billion$/, 'b').replace(/thousand$/, 'k'));
export function namesIn(s) {
  return [...new Set([...String(s ?? '').matchAll(/\b[A-Z][a-zA-Z'’.-]{1,}(?:\s+(?:de|del|la|van|von|der|le|bin|al|el|st\.?|mc|mac)?\s*[A-Z][a-zA-Z'’.-]+)*/g)].map((m) => m[0].trim().replace(/[.'’-]+$/, '')).filter((w) => w.length > 1))];
}
