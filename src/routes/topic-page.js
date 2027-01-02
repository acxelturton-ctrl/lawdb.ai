// GET /truck-accident-lawyers, /truck-accident-lawyers/texas and every other page in src/topics. ?state=TX goes to the state's page;
// ?partial=1 sends only the list, for /topic.js.
import { parseTopicPath, topicPath } from '../topics/index.js';
import { topicFirms, firmsShown, facesOf, topicReads } from '../lib/topic-firms.js';
import { renderTopicPage, renderTopicStatePage, firmCards, listLine } from '../render/topic-page.js';
import { isState } from '../lib/us.js';

const MAX_STATE = 120, MAX_ALL = 9;
const ttlOf = (env) => (Number(env.PUBLIC_CACHE_TTL) === 0 ? 0 : 3600);

export async function topicPage({ request, env, ctx }) {
  const url = new URL(request.url), path = url.pathname.replace(/\/+$/, '');
  const { topic, state: here } = parseTopicPath(path);
  const q = (url.searchParams.get('state') || '').toUpperCase(), partial = url.searchParams.get('partial') === '1', state = here || (isState(q) ? q : '');
  // the menus without JavaScript, and old links: one address for each state
  if (!partial && url.searchParams.has('state')) return Response.redirect(url.origin + topicPath(topic, isState(q) ? q : ''), 301);
  const ttl = ttlOf(env), key = new Request(`${url.origin}${path}?state=${state}&partial=${partial ? 1 : 0}`, { method: 'GET' });
  if (ttl) { const hit = await caches.default.match(key); if (hit) return hit; }
  const headers = { 'content-type': partial ? 'application/json; charset=utf-8' : 'text/html; charset=utf-8', 'x-content-type-options': 'nosniff', 'cache-control': ttl ? 'public, max-age=600' : 'no-cache', ...(partial ? { 'x-robots-tag': 'noindex' } : {}) };
  try {
    const all = await topicFirms(env, topic, { fresh: !ttl });
    const shown = firmsShown(all, state, state ? MAX_STATE : MAX_ALL);
    const [faces, reads] = await Promise.all([facesOf(env, shown.map((f) => f.slug)), partial || state ? [] : topicReads(env, topic)]);
    const body = partial ? JSON.stringify({ html: firmCards(topic, shown, faces), line: listLine(topic, all, state, shown.length) }) : state ? renderTopicStatePage(topic, { all, shown, faces, state }) : renderTopicPage(topic, { all, shown, faces, reads });
    const res = new Response(body, { headers });
    if (ttl) { const keep = res.clone(); keep.headers.set('cache-control', `public, max-age=${ttl}`); ctx.waitUntil(caches.default.put(key, keep)); }
    return res;
  } catch (err) {
    console.error('topic page failed', path, err);
    if (partial) return new Response('{"error":"unavailable"}', { status: 503, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
    return new Response('<!DOCTYPE html><meta charset="UTF-8"><title>LawDB.ai</title><p>This page is unavailable right now. Please try again shortly.</p>', { status: 503, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'retry-after': '30' } });
  }
}
