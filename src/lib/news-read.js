// Opens one article and measures it: how many words it really has, and how many sources it names (links to laws, courts and government pages, and section numbers).
// Nothing of the article is kept but the two numbers.
import { safeGet, checkFeedUrl } from './feeds.js';

const DROP = /<(?:(script|style|noscript|svg|nav|header|footer|aside|form|template|iframe)\b|!--)/gi;
const BLOCK = /<(p|li|h2|h3|td)\b[^<>]*>/gi;
// What lies between each opening tag and its closing tag: cut out of the page (keep = false), or returned as a list. One pass, so a page with thousands of unclosed tags is no slower.
function between(html, open, keep) {
  const low = html.toLowerCase(), out = [], missing = new Set();
  let at = 0, m;
  const re = new RegExp(open.source, open.flags);
  while ((m = re.exec(html))) {
    const close = m[1] ? `</${m[1].toLowerCase()}>` : '-->';
    if (missing.has(close)) continue;
    const end = low.indexOf(close, re.lastIndex);
    if (end === -1) { missing.add(close); continue; }
    if (keep) out.push(html.slice(re.lastIndex, end)); else out.push(html.slice(at, m.index));
    at = re.lastIndex = end + close.length;
  }
  if (!keep) out.push(html.slice(at));
  return keep ? out : out.join(' ');
}
const SOURCE_HOST = /(?:\.gov|\.mil|\.gov\.[a-z]{2}|\.courts?\.[a-z.]+|law\.cornell\.edu|law\.justia\.com|supreme\.justia\.com|casetext\.com|courtlistener\.com|findlaw\.com|oyez\.org|scotusblog\.com|legislature\.[a-z.]+|leg\.[a-z.]+|legis\.[a-z.]+|ncsl\.org|americanbar\.org)$/i;
const text = (h) => h.replace(/<[^<>]*>/g, ' ').replace(/&(?:nbsp|#160);/gi, ' ').replace(/&(?:sect|#167);/gi, '\u00a7').replace(/&[#\w]+;/g, ' ').replace(/\s+/g, ' ').trim();

export function measure(html) {
  const clean = between(String(html || ''), DROP, false);
  const inside = /<article\b[\s\S]*<\/article>/i.exec(clean) || /<main\b[\s\S]*<\/main>/i.exec(clean);
  const count = (h) => between(h, BLOCK, true).map(text).filter((t) => t.length > 25).join(' ');
  let body = inside ? count(inside[0]) : '';
  if (body.split(' ').length < 200) body = count(clean); // some themes put the words outside <article>
  const words = body ? body.split(' ').length : 0;
  const hosts = new Set();
  for (const m of (inside ? inside[0] : clean).matchAll(/<a\b[^<>]*?\bhref=["'](https?:\/\/[^"'\s]+)["']/gi)) { try { const u = new URL(m[1]); if (SOURCE_HOST.test(u.hostname)) hosts.add(u.hostname + u.pathname); } catch { /* not an address */ } }
  const sections = new Set((body.match(/\u00a7+ ?[\d.:()\-a-z]+|\b\d+ U\.?S\.?C\.? ?\u00a7? ?\d+|\b\d+ C\.?F\.?R\.? ?\u00a7? ?[\d.]+|\bv\. [A-Z][a-z]+/g) || []).map((x) => x.replace(/[.\s]+$/, '')));
  return { words, sources: Math.min(99, hosts.size + sections.size) };
}

// { words, sources }; words 0 when the site would not open the page to us, or it is drawn by a script: then the article is judged on its headline and preview alone.
export async function readArticle(env, url) {
  const { text: html } = await safeGet(env, url, { maxBytes: 1_200_000, accept: 'text/html,*/*' });
  const m = measure(html);
  return m.words < 120 ? { words: 0, sources: 0 } : m;
}

// Does the story's picture open? "No" only when the site says it is gone or sends something that is not a picture; a site that refuses us may still show it to a reader.
export async function pictureLoads(env, src) {
  let res;
  try { res = await fetch(checkFeedUrl(src, { allowLocal: env.DEV_ECHO_LINK === '1' }).toString(), { headers: { accept: 'image/*', 'user-agent': 'Mozilla/5.0 (compatible; LawDB/1.0; +https://lawdb.ai)' }, signal: AbortSignal.timeout(8000) }); } catch { return false; }
  try { await res.body?.cancel(); } catch { /* closed already */ }
  if (res.status === 404 || res.status === 410 || res.status >= 500) return false;
  return !res.ok || /^(?:image\/|application\/octet-stream)/i.test(res.headers.get('content-type') || 'image/');
}
