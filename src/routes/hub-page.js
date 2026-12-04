// GET /<state>, /<state>/<city>, /<state>/<practice>, /<state>/<city>/<practice>: landing pages built from the database (src/lib/hubs.js),
// and /sitemap-hubs.xml, the list of those that have enough firms to be worth indexing.
// Each success is cached at the edge for PUBLIC_CACHE_TTL seconds (default 60). A page with nothing to show is a plain 404.
import { parseHubPath, stateFirms, resolveHub, sitemapPaths } from '../lib/hubs.js';
import { renderHubPage } from '../render/hub-page.js';

const ttlOf = (env) => {
  const n = Number(env.PUBLIC_CACHE_TTL ?? 60);
  return Number.isFinite(n) && n >= 0 ? n : 60;
};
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
    const hub = resolveHub(spec, await stateFirms(env, spec.state));
    if (!hub) return notFound();
    const res = new Response(renderHubPage(hub), { headers: { ...HTML, 'cache-control': ttl > 0 ? `public, max-age=${ttl}` : 'no-cache', 'x-lawdb-source': 'database' } });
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

export async function hubSitemap({ request, env }) {
  const origin = (env.SITE_ORIGIN || new URL(request.url).origin).replace(/\/+$/, '');
  try {
    const paths = await sitemapPaths(env);
    const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
      paths.slice(0, 49000).map((p) => `  <url><loc>${origin}${p}</loc></url>`).join('\n') + '\n</urlset>\n';
    return new Response(xml, { headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=600' } });
  } catch (err) {
    console.error('hub sitemap failed', err);
    return new Response('Unavailable', { status: 503, headers: { 'retry-after': '60' } });
  }
}
