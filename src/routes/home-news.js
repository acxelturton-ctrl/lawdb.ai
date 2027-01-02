// The LawDB News feed on the home page, right under the hero (ranking in src/lib/home-feed.js): the first 15 best-ranked cards are put into the page
// when it is served, and the page asks for the next 15 each time the reader nears the bottom (or presses Load more): GET /api/home-news?offset=15&type=.
// Picking a practice area starts the feed again for that area. The News page (/news) has all of the chosen articles.
import { loadCandidates, rankPosts, isPracticeType } from '../lib/home-feed.js';
import { newsCardsHtml, DIALOG_CSS, STORY_JS, dialogHtml } from '../render/news-page.js';
import { BLOG_CSS } from '../render/blog-cards.js';
import { storyPath } from '../lib/stories.js';
import { seedPicks } from '../lib/news-curate.js';
import { safePostUrl } from '../render/blog-cards.js';
import { STATES } from '../lib/us.js';
import { PRACTICE_NOUN } from '../lib/hubs.js';
import { homeJobs } from '../lib/home-jobs.js';
import { homeJobsCard, intoFeed, HOME_JOBS_CSS, HOME_JOBS_JS } from '../render/home-jobs.js';

export const FIRST = 15; // cards in the page itself
export const STEP = 15;  // cards per request, the same 15 every time
export const MAX = 300;  // the ranked list the API can page through (about twenty screens)

const ttlOf = (env) => {
  const n = Number(env.PUBLIC_CACHE_TTL ?? 60);
  return Number.isFinite(n) && n >= 0 ? n : 60;
};

// The chosen articles; a database that has none yet gets the first choice right away (src/lib/news-curate.js).
async function articles(env, where) {
  const rows = await loadCandidates(env, where);
  return !rows.length && await seedPicks(env) ? loadCandidates(env, where) : rows;
}

// The home page's topic buttons pick by what the article is about, not by what its firm also does.
const ABOUT = { injury: ['injury', 'workers'], business: ['business', 'tax', 'bankruptcy'], litigation: ['court'] };
const isAbout = (r, type) => (type === 'traffic' ? (r.caseTypes || []).includes('traffic') : (ABOUT[type] || [type]).includes(r.topic));

// One slice of the ranked feed: { html, next (offset of the following slice, or null at the end), total }.
export async function homeNewsSlice(env, { offset = 0, type = '', limit = STEP } = {}) {
  const rows = await articles(env);
  const posts = rankPosts(isPracticeType(type) ? rows.filter((r) => isAbout(r, type)) : rows).slice(0, MAX);
  const slice = posts.slice(offset, offset + limit).map((p) => ({ ...p, storyHref: storyPath(p.firmSlug, p.id, p.title) }));
  return { html: newsCardsHtml(slice, { length: 420 }), next: offset + slice.length < posts.length ? offset + slice.length : null, total: posts.length };
}

// The sliding "latest from the firms" cards on the home page: the best-ranked posts that have a picture, one small JSON object each.
export const SLIDER_POSTS = 8;
// The slider shows the best-ranked posts that have a picture, one per firm. The article list under it (src/routes/home-showcase.js) continues where it stops.
export const sliderPosts = (ranked) => {
  const seen = new Set();
  return ranked.filter((p) => safePostUrl(p.image) && !seen.has(p.firmSlug) && seen.add(p.firmSlug)).slice(0, SLIDER_POSTS);
};
export async function homeSliderApi({ request, env, exec }) {
  const url = new URL(request.url);
  const ttl = ttlOf(env);
  const key = new Request(`${url.origin}/api/home-slider`, { method: 'GET' });
  if (ttl > 0) {
    const hit = await caches.default.match(key);
    if (hit) return hit;
  }
  const ranked = rankPosts(await articles(env), {});
  const posts = sliderPosts(ranked).map((p) => ({
    t: String(p.title || '').slice(0, 160), x: String(p.excerpt || '').replace(/\s+/g, ' ').slice(0, 170), i: p.image, d: p.publishedAt,
    f: p.firmName, c: p.city || '', s: p.state || '', u: storyPath(p.firmSlug, p.id, p.title),
  }));
  const res = new Response(JSON.stringify({ posts }), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': ttl > 0 ? `public, max-age=${ttl}` : 'no-cache', 'x-content-type-options': 'nosniff' } });
  if (ttl > 0) exec(caches.default.put(key, res.clone()));
  return res;
}

export async function homeNewsApi({ request, env, exec }) {
  const url = new URL(request.url);
  const offset = Math.min(Math.max(parseInt(url.searchParams.get('offset') || '0', 10) || 0, 0), MAX);
  const type = isPracticeType(url.searchParams.get('type') || '') ? url.searchParams.get('type') : '';
  const ttl = ttlOf(env);
  const key = new Request(`${url.origin}/api/home-news?offset=${offset}&type=${type}`, { method: 'GET' });
  if (ttl > 0) {
    const hit = await caches.default.match(key);
    if (hit) return hit;
  }
  const slice = await homeNewsSlice(env, { offset, type });
  const res = new Response(JSON.stringify(slice), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': ttl > 0 ? `public, max-age=${ttl}` : 'no-cache', 'x-content-type-options': 'nosniff' } });
  if (ttl > 0) exec(caches.default.put(key, res.clone()));
  return res;
}

// Puts the first cards (and what they need: card styles, the story dialog and its script) into the home page. The section is
// hidden in the file and only shown here, so if the database cannot answer the page is the same as before, minus the feed.
export async function withHomeNews(html, env) {
  if (!html.includes('id="homeNews"')) return html;
  let first;
  try { first = await homeNewsSlice(env, { offset: 0, limit: FIRST }); } catch (err) { console.error('home news failed, page served without it', err); return html; }
  if (!first.html) return html;
  // the jobs card sits after the second story; if the jobs cannot be read the feed is there without it
  let jobs = '';
  try { jobs = homeJobsCard(await homeJobs(env)); } catch (err) { console.error('home jobs failed, feed served without them', err); }
  return new HTMLRewriter()
    .on('head', { element(el) { el.append(BLOG_CSS + DIALOG_CSS + (jobs ? HOME_JOBS_CSS : ''), { html: true }); } })
    .on('section#homeNews', { element(el) { el.removeAttribute('hidden'); } })
    .on('div#homeNewsGrid', { element(el) { el.setAttribute('data-next', first.next === null ? '' : String(first.next)); el.setInnerContent(intoFeed(first.html, jobs), { html: true }); } })
    .on('div#homeNewsDlg', { element(el) { el.setInnerContent(dialogHtml + '<script>' + STORY_JS + (jobs ? HOME_JOBS_JS : '') + '</script><script src="/follow.js" defer></script>', { html: true }); } })
    .transform(new Response(html)).text();
}

// The news feed under the map on the Find page, a state page and a city page: stories from the firms in that place (and practice area), as the same cards the home page has.
// GET /api/local-news?state=FL&city=Miami&type=injury&offset=15 -> { html, next, total, title }. A place with too few stories widens to its state, then to the whole country,
// and the title always says which one it is. A firm is never shown twice in a row.
export const LOCAL_MIN = 5, LOCAL_MIN_FIRMS = 3, LOCAL_PER_FIRM = 6;
const noRepeat = (posts) => { const i = posts.findIndex((p, n) => n > 0 && p.firmSlug === posts[n - 1].firmSlug); return i === -1 ? posts : posts.slice(0, i); };
const lawyersOf = (type) => (type ? `${PRACTICE_NOUN[type].toLowerCase().replace(/ law$/, '')} lawyers` : 'lawyers');
export async function localNews(env, { state = '', city = '', type = '', offset = 0, limit = STEP } = {}) {
  const st = STATES[state] ? state : '';
  const ct = isPracticeType(type) ? type : '';
  const rank = (rows) => noRepeat(rankPosts(rows, { type: ct, perFirm: LOCAL_PER_FIRM })).slice(0, MAX);
  const enough = (posts) => posts.length >= LOCAL_MIN && new Set(posts.map((p) => p.firmSlug)).size >= LOCAL_MIN_FIRMS;
  let posts = [], place = '';
  if (st) {
    const rows = await articles(env, { state: st });
    const want = String(city || '').trim().toLowerCase();
    if (want) {
      const here = rows.filter((r) => String(r.city || '').toLowerCase() === want);
      posts = rank(here);
      if (enough(posts)) place = `${here[0].city}, ${st}`;
    }
    if (!place) { posts = rank(rows); if (enough(posts)) place = STATES[st]; }
  }
  if (!place) { posts = rank(await articles(env)); place = 'the United States'; }
  const slice = posts.slice(offset, offset + limit).map((p) => ({ ...p, storyHref: storyPath(p.firmSlug, p.id, p.title) }));
  return { html: newsCardsHtml(slice, { length: 420 }), next: offset + slice.length < posts.length ? offset + slice.length : null, total: posts.length, title: `News from ${lawyersOf(ct)} in ${place}` };
}

export async function localNewsApi({ request, env, exec }) {
  const q = new URL(request.url).searchParams;
  const state = (q.get('state') || '').toUpperCase().slice(0, 2);
  const city = (q.get('city') || '').trim().toLowerCase().slice(0, 80);
  const type = isPracticeType(q.get('type') || '') ? q.get('type') : '';
  const offset = Math.min(Math.max(parseInt(q.get('offset') || '0', 10) || 0, 0), MAX);
  const ttl = ttlOf(env) > 0 ? Math.max(ttlOf(env), 300) : 0;
  const key = new Request(`${new URL(request.url).origin}/api/local-news?${new URLSearchParams({ state, city, type, offset })}`, { method: 'GET' });
  if (ttl > 0) {
    const hit = await caches.default.match(key);
    if (hit) return hit;
  }
  const slice = await localNews(env, { state, city, type, offset });
  const res = new Response(JSON.stringify(slice), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': ttl > 0 ? `public, max-age=${ttl}` : 'no-cache', 'x-content-type-options': 'nosniff' } });
  if (ttl > 0) exec(caches.default.put(key, res.clone()));
  return res;
}

// The look of the story cards and the story that opens over the page, for pages that are static files (the Find page). One source: src/render/blog-cards.js and news-page.js.
const inner = (css) => css.replace(/<\/?style[^>]*>/g, '');
const asset = (body, type) => new Response(body, { headers: { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'public, max-age=300', 'x-content-type-options': 'nosniff' } });
export const newsCardsCss = () => asset(inner(BLOG_CSS) + inner(DIALOG_CSS), 'text/css');
export const newsCardsJs = () => asset(`document.body.insertAdjacentHTML('beforeend',${JSON.stringify(dialogHtml)});${STORY_JS}`, 'text/javascript');
