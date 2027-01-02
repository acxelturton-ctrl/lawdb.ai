// GET /<state>, /<state>/<city>, /<state>/<practice>, /<state>/<city>/<practice>: landing pages built from the database (src/lib/hubs.js),
// and /sitemap-hubs.xml, the list of those that have enough firms to be worth indexing.
// Each success is cached at the edge for HUB_CACHE_TTL seconds (default 1 hour; these pages change slowly and a crawler can ask for thousands of them),
// and the firm list of a state is kept in memory for a few minutes so the city and practice pages of one state share a single database read.
// PUBLIC_CACHE_TTL=0 turns both off (used by the tests and for debugging). A page with nothing to show is a plain 404.
import { parseHubPath, stateFirms, resolveHub, sitemapPaths } from '../lib/hubs.js';
import { renderHubPage } from '../render/hub-page.js';
import { renderCityMapPage } from '../render/hub-map-page.js';
import { localNews } from './home-news.js';
import { TOPICS, topicPath } from '../topics/index.js';
import { topicFirms } from '../lib/topic-firms.js';
import { MIN_INDEXABLE } from '../lib/hubs.js';

const ttlOf = (env) => {
  if (Number(env.PUBLIC_CACHE_TTL) === 0) return 0;
  const n = Number(env.HUB_CACHE_TTL ?? 3600);
  return Number.isFinite(n) && n >= 0 ? n : 3600;
};
const MEMO_MS = 300_000, MEMO_MAX = 60;
const memo = new Map(); // state -> { at, firms, pending }
async function firmsOf(env, state, useMemo) {
  if (!useMemo) return stateFirms(env, state);
  const hit = memo.get(state);
  if (hit && Date.now() - hit.at < MEMO_MS) return hit.pending;
  const pending = stateFirms(env, state);
  memo.set(state, { at: Date.now(), pending });
  if (memo.size > MEMO_MAX) memo.delete(memo.keys().next().value);
  pending.catch(() => { if (memo.get(state)?.pending === pending) memo.delete(state); });
  return pending;
}
const HTML = { 'content-type': 'text/html; charset=utf-8', 'x-content-type-options': 'nosniff' };

export async function hubPage({ request, env, ctx }) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const spec = parseHubPath(path);
  if (!spec) return notFound();
  const ttl = ttlOf(env);
  const key = new Request(`${url.origin}${path}`, { method: 'GET' });
  if (ttl > 0) {
    const hit = await caches.default.match(key);
    if (hit) return hit;
  }
  try {
    const hub = resolveHub(spec, await firmsOf(env, spec.state, ttl > 0));
    if (!hub) return notFound();
    // a state's practice page links to the pages about one kind of case in that state (/truck-accident-lawyers/texas)
    if (spec.practice && !spec.city) {
      hub.topics = [];
      for (const t of Object.values(TOPICS)) {
        if (t.firms.caseType !== spec.practice) continue;
        try { const n = (await topicFirms(env, t)).byState[spec.state] || 0; if (n >= MIN_INDEXABLE) hub.topics.push({ practice: spec.practice, href: topicPath(t, spec.state), label: `${t.name} in ${hub.stateName}`, n }); } catch (err) { console.error('hub page: topic link left out', err); }
      }
    }
    // A city or state page is the Find page's map set to that place, with the news from its firms under it; a practice-area page (or anything that goes wrong getting the
    // Find page) is the plain page.
    let body = null;
    if (!spec.practice && env.ASSETS) {
      try {
        const asset = await env.ASSETS.fetch(new Request(new URL('/find-lawyers', request.url)));
        if (asset.status === 200) {
          let news = null;
          try { news = await localNews(env, { state: spec.state, city: hub.cityName || '' }); } catch (err) { console.error('local news failed, page served without it', path, err); }
          body = renderCityMapPage(hub, await asset.text(), { news });
        }
      } catch (err) { console.error('map page failed, serving the plain page', path, err); }
    }
    const res = new Response(body || renderHubPage(hub), { headers: { ...HTML, 'cache-control': ttl > 0 ? `public, max-age=${ttl}` : 'no-cache', 'x-lawdb-source': 'database' } });
    if (ttl > 0) ctx.waitUntil(caches.default.put(key, res.clone()));
    return res;
  } catch (err) {
    console.error('hub page failed', path, err);
    return new Response('<!DOCTYPE html><meta charset="UTF-8"><title>LawDB.ai</title><p>This page is unavailable right now. Please try again shortly.</p>', { status: 503, headers: { ...HTML, 'cache-control': 'no-store' } });
  }
}

function notFound() {
  return new Response('<!DOCTYPE html><meta charset="UTF-8"><meta name="robots" content="noindex"><title>Page not found | LawDB.ai</title><p>We could not find that page. <a href="/find-lawyers">Find a lawyer</a></p>', { status: 404, headers: { ...HTML, 'cache-control': 'public, max-age=60' } });
}

export async function hubSitemap({ request, env, ctx }) {
  const ttl = ttlOf(env);
  const key = new Request(new URL('/sitemap-hubs.xml', request.url), { method: 'GET' });
  if (ttl > 0) {
    const hit = await caches.default.match(key);
    if (hit) return hit;
  }
  const origin = (env.SITE_ORIGIN || new URL(request.url).origin).replace(/\/+$/, '');
  try {
    const paths = await sitemapPaths(env);
    const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
      paths.slice(0, 49000).map((p) => `  <url><loc>${origin}${p}</loc></url>`).join('\n') + '\n</urlset>\n';
    const res = new Response(xml, { headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': `public, max-age=${Math.min(ttl, 600)}` } });
    if (ttl > 0) ctx?.waitUntil(caches.default.put(key, res.clone()));
    return res;
  } catch (err) {
    console.error('hub sitemap failed', err);
    return new Response('Unavailable', { status: 503, headers: { 'retry-after': '60' } });
  }
}
