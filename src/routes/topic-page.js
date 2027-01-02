// GET /truck-accident-lawyers and every other page in src/topics. ?in=TX is the same page opened at one state (search engines are told it is the same page);
// ?partial=1 sends only the list, for /topic.js.
import { parseTopicPath, topicPath } from '../topics/index.js';
import { topicFirms, firmsShown, facesOf, topicReads } from '../lib/topic-firms.js';
import { renderTopicPage, firmCards, listLine } from '../render/topic-page.js';
import { isState } from '../lib/us.js';

const MAX_STATE = 120, MAX_ALL = 9;
const ttlOf = (env) => (Number(env.PUBLIC_CACHE_TTL) === 0 ? 0 : 3600);

export async function topicPage({ request, env, ctx }) {
  const url = new URL(request.url), path = url.pathname.replace(/\/+$/, '');
  const { topic, state: old } = parseTopicPath(path);
  // a state's old page. Never send ?state= anywhere: browsers still remember that it once led to the old page, and would go round in circles.
  if (old) return Response.redirect(url.origin + topicPath(topic, old), 301);
  const q = (url.searchParams.get('in') || url.searchParams.get('state') || '').toUpperCase(), state = isState(q) ? q : '', partial = url.searchParams.get('partial') === '1';
  const ttl = ttlOf(env), key = new Request(`${url.origin}${path}?in=${state}&partial=${partial ? 1 : 0}`, { method: 'GET' });
  if (ttl) { const hit = await caches.default.match(key); if (hit) return hit; }
  const headers = { 'content-type': partial ? 'application/json; charset=utf-8' : 'text/html; charset=utf-8', 'x-content-type-options': 'nosniff', 'cache-control': ttl ? 'public, max-age=600' : 'no-cache', ...(partial ? { 'x-robots-tag': 'noindex' } : {}) };
  try {
    const all = await topicFirms(env, topic, { fresh: !ttl });
    const shown = firmsShown(all, state, state ? MAX_STATE : MAX_ALL);
    const [faces, reads] = await Promise.all([facesOf(env, shown.map((f) => f.slug)), partial ? [] : topicReads(env, topic)]);
    const body = partial ? JSON.stringify({ html: firmCards(topic, shown, faces), line: listLine(topic, all, state, shown.length) }) : renderTopicPage(topic, { all, shown, faces, reads, state });
    const res = new Response(body, { headers });
    if (ttl) { const keep = res.clone(); keep.headers.set('cache-control', `public, max-age=${ttl}`); ctx.waitUntil(caches.default.put(key, keep)); }
    return res;
  } catch (err) {
    console.error('topic page failed', path, err);
    if (partial) return new Response('{"error":"unavailable"}', { status: 503, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
    return new Response('<!DOCTYPE html><meta charset="UTF-8"><title>LawDB.ai</title><p>This page is unavailable right now. Please try again shortly.</p>', { status: 503, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'retry-after': '30' } });
  }
}
