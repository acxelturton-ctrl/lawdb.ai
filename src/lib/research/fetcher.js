// Reading pages from a firm's own website, politely: the engine names itself, obeys robots.txt, never asks one site twice at once and never reads a page that is not HTML.
// It does not log in, does not get around a block (a 403 or a robots rule ends it for that page) and does not touch sites that forbid automated readers.
import { htmlToText, titleOf, linksOf, sha1 } from './text.js';

export const UA = 'LawDB-Research/1.0 (+https://lawdb.ai/about)';
export const tune = { pause: 1500, timeout: 15000, maxBytes: 1_500_000 };   // the runner and the tests set these

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const next = new Map();   // host -> the earliest time the next request may start (a queue, so concurrent callers line up instead of arriving together)
async function polite(host) {
  const at = Math.max(Date.now(), next.get(host) || 0);
  next.set(host, at + tune.pause);
  if (at > Date.now()) await sleep(at - Date.now());
}

const robots = new Map();
export const resetRobots = () => { robots.clear(); next.clear(); };

// robots.txt: the rules that apply to us (the "*" group, or one that names LawDB). The longest matching rule wins; "Allow" beats "Disallow" on a tie.
export function parseRobots(text) {
  const groups = []; let cur = null, lastWasAgent = false;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(line);
    if (!m) continue;
    const k = m[1].toLowerCase(), v = m[2].trim();
    if (k === 'user-agent') { if (!lastWasAgent) { cur = { agents: [], rules: [] }; groups.push(cur); } cur.agents.push(v.toLowerCase()); lastWasAgent = true; continue; }
    lastWasAgent = false;
    if (!cur) continue;
    if ((k === 'disallow' || k === 'allow') && v) cur.rules.push([k === 'allow', v]);
    else if (k === 'disallow' && !v) cur.rules.push([true, '/']);   // "Disallow:" with nothing = everything allowed
    else if (k === 'crawl-delay') cur.delay = Number(v) || 0;
  }
  const named = groups.filter((g) => g.agents.some((a) => a && a !== '*' && 'lawdb-research'.includes(a.replace(/\/.*$/, ''))));
  const pick = named.length ? named : groups.filter((g) => g.agents.includes('*'));
  return { rules: pick.flatMap((g) => g.rules), delay: Math.max(0, ...pick.map((g) => g.delay || 0)) };
}
export function robotsAllows(rules, path) {
  let verdict = true, best = -1;
  for (const [allow, pat] of rules) {
    const re = new RegExp('^' + pat.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$'));
    if (re.test(path) && (pat.length > best || (pat.length === best && allow))) { best = pat.length; verdict = allow; }
  }
  return verdict;
}
async function robotsFor(u) {
  let r = robots.get(u.host);
  if (r) return r;
  r = { rules: [], delay: 0 };
  try {
    await polite(u.host);
    const res = await fetch(`${u.origin}/robots.txt`, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(8000), redirect: 'follow' });
    if (res.ok && /text\//.test(res.headers.get('content-type') || 'text/plain')) r = parseRobots(await res.text());
    else if (res.status === 401 || res.status === 403) r = { rules: [[false, '/']], delay: 0 };   // a site that refuses even robots.txt does not want to be read
  } catch { /* no robots.txt we could read: nothing is forbidden */ }
  if (r.delay) tune.pause = Math.max(tune.pause, Math.min(r.delay * 1000, 10000));
  if (robots.size > 500) robots.clear();
  robots.set(u.host, r);
  return r;
}

// One page. { status: 200, url, html, text, title, hash, links } or { status: 'robots' | 'not html' | 'error ...' | <http status> }
export async function fetchPage(url) {
  let u;
  try { u = new URL(url); } catch { return { status: 'bad address' }; }
  if (!/^https?:$/.test(u.protocol)) return { status: 'bad address' };
  const rb = await robotsFor(u);
  if (!robotsAllows(rb.rules, u.pathname + u.search)) return { status: 'robots' };
  await polite(u.host);
  try {
    const r = await fetch(u.href, { headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml' }, signal: AbortSignal.timeout(tune.timeout), redirect: 'follow' });
    if (!r.ok) return { status: r.status };
    if (!/html/.test(r.headers.get('content-type') || '')) return { status: 'not html' };
    const buf = new Uint8Array(await r.arrayBuffer());
    const html = new TextDecoder('utf-8', { fatal: false }).decode(buf.slice(0, tune.maxBytes));
    const finalUrl = r.url || u.href;
    const text = htmlToText(html);
    // the contact and locations pages keep the address in the footer, so those are read with the footer too
    const full = /contact|location|office|find-us|directions/i.test(finalUrl) ? htmlToText(html, { keepChrome: true }) : text;
    return { status: 200, url: finalUrl, html, text: full, title: titleOf(html), hash: sha1(full), links: linksOf(html, finalUrl) };
  } catch (e) { return { status: 'error ' + (e.name || 'fetch') }; }
}
