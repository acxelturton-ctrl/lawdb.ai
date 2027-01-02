// GET /news: LawDB News, built from the database. Falls back to the static page if the database is unavailable.
import { renderNewsPage, newsList } from '../render/news-page.js';
import { dueFeeds, refreshFirmFeed } from '../lib/feeds.js';
import { storyPath, isIndexableStory, dedupeSameSite, isPlaceholderTitle } from '../lib/stories.js';
import { isBlogPhotoPost } from '../lib/post-photos.js';
import { spread } from '../lib/home-feed.js';
import { TOPIC_LABEL } from '../lib/news-picks.js';
import { seedPicks } from '../lib/news-curate.js';

const ttlOf = (env) => {
  const n = Number(env.PUBLIC_CACHE_TTL ?? 60);
  return Number.isFinite(n) && n >= 0 ? n : 60;
};

export const getSetting = async (env, key, fallback = '') => {
  const r = await env.DB.prepare('SELECT value FROM site_settings WHERE key = ?').bind(key).first();
  return r ? r.value : fallback;
};

// A firm's posts show on News unless an admin held it to its own page (page_only); Featured firms always show.
const VISIBLE = `FROM firm_posts p JOIN firm_feeds ff ON ff.firm_slug = p.firm_slug AND ff.enabled = 1 JOIN firms f ON f.slug = p.firm_slug AND f.status = 'live' AND (ff.page_only = 0 OR f.featured = 1)`;
// LawDB News lists articles that have their own picture only, so the counts and the firm list match the cards on the page.
const PHOTO = "p.image_url IS NOT NULL AND p.image_url != ''";
// LawDB News carries the chosen articles only (src/lib/news-picks.js). One firm's own list, /news?firm=, has all of its articles.
const PICKED = 'JOIN news_picks k ON k.post_id = p.id AND k.picked = 1';
export const SHOWN = 30; // stories at a time; "Show more" brings the next

const COLS = `p.id, p.firm_slug AS firmSlug, json_extract(f.data, '$.name') AS firmName, f.featured AS featured, ff.source AS source, p.title, p.url, p.published_at AS publishedAt, p.excerpt, p.image_url AS image, json_extract(f.data, '$.src') AS logo, json_extract(f.data, '$.website') AS website, json_extract(f.data, '$.social') AS social, json_extract(f.data, '$.tags') AS tags, f.city AS city, f.state AS state, k.topic AS topic`;

// { posts, next }: SHOWN stories from `offset`, newest first. A firm's stories are kept apart; the order is the same on every request, so paging never repeats one.
async function loadPosts(env, featuredOnly, { firm = '', topic = '', offset = 0 } = {}) {
  const where = [PHOTO, featuredOnly ? 'f.featured = 1' : '', firm ? 'p.firm_slug = ?' : topic ? 'k.topic = ?' : ''].filter(Boolean);
  const stmt = env.DB.prepare(`SELECT ${COLS} ${VISIBLE} ${firm ? 'LEFT JOIN news_picks k ON k.post_id = p.id' : PICKED} WHERE ${where.join(' AND ')} ORDER BY p.published_at DESC, p.id DESC LIMIT 1500`);
  const { results } = await (firm || topic ? stmt.bind(firm || topic) : stmt).all();
  const seen = new Set();
  const rows = (firm ? results : dedupeSameSite(results))
    .filter((r) => !isPlaceholderTitle(r.title))
    .filter(isBlogPhotoPost) // a blog article with its own picture: no headshots, logos, templates or people announcements
    .filter((r) => (seen.has(r.firmSlug + '|' + r.url) ? false : seen.add(r.firmSlug + '|' + r.url)));
  const posts = (firm ? rows : spread(rows)).slice(offset, offset + SHOWN);
  return { posts: posts.map((r) => ({ ...r, featured: !!r.featured, indexable: isIndexableStory(r), storyHref: storyPath(r.firmSlug, r.id, r.title) })), next: offset + SHOWN < rows.length ? offset + SHOWN : null };
}

// Every firm that has articles on the page (for the filter and the "firms writing here" strip), the topics and the totals.
async function loadFirms(env, featuredOnly) {
  const where = `WHERE ${PHOTO}${featuredOnly ? ' AND f.featured = 1' : ''}`;
  const [{ results }, topics] = await Promise.all([
    env.DB.prepare(`SELECT p.firm_slug AS slug, json_extract(f.data, '$.name') AS name, json_extract(f.data, '$.src') AS logo, f.city AS city, MAX(p.published_at) AS latest ${VISIBLE} ${PICKED} ${where} GROUP BY p.firm_slug ORDER BY name`).all(),
    env.DB.prepare(`SELECT k.topic AS topic, COUNT(*) AS n, MAX(p.published_at) AS latest ${VISIBLE} ${PICKED} ${where} GROUP BY k.topic ORDER BY n DESC`).all(),
  ]);
  const t = topics.results;
  return { firms: results, articles: t.reduce((n, r) => n + r.n, 0), latest: t.map((r) => r.latest).sort().pop() || null, topics: t.filter((r) => TOPIC_LABEL[r.topic] && r.n >= 5).map((r) => [r.topic, r.n]) };
}

export async function newsPage({ request, env, ctx }) {
  const url = new URL(request.url);
  const selected = (url.searchParams.get('firm') || '').toLowerCase().replace(/[^a-z0-9-]/g, '');
  const topic = Object.hasOwn(TOPIC_LABEL, url.searchParams.get('topic') || '') && !selected ? url.searchParams.get('topic') : '';
  const partial = url.searchParams.get('partial') === '1';
  const offset = partial ? Math.min(Math.max(parseInt(url.searchParams.get('offset') || '0', 10) || 0, 0), 2000) : 0;
  const ttl = ttlOf(env);
  const key = new Request(`${url.origin}/news?${new URLSearchParams({ firm: selected, topic, offset, partial: partial ? 1 : 0 })}`, { method: 'GET' });
  if (ttl > 0) {
    const hit = await caches.default.match(key);
    if (hit) return hit;
  }
  try {
    const featuredOnly = (await getSetting(env, 'news_featured_only', '0')) === '1';
    const want = { firm: selected, topic, offset };
    if (partial) {
      const more = await loadPosts(env, featuredOnly, want);
      const res = new Response(JSON.stringify({ html: newsList(more.posts), next: more.next }), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': ttl > 0 ? `public, max-age=${ttl}` : 'no-cache', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex' } });
      if (ttl > 0) ctx.waitUntil(caches.default.put(key, res.clone()));
      return res;
    }
    const load = () => Promise.all([loadFirms(env, featuredOnly), loadPosts(env, featuredOnly, want)]);
    let [info, found] = await load();
    if (!info.articles && await seedPicks(env)) [info, found] = await load();
    // Blogs are read when someone visits, so the page fills itself: never-read or half-day-old blogs, a few per visit.
    const due = await dueFeeds(env);
    if (due.length) {
      const work = Promise.all(due.map((slug) => refreshFirmFeed(env, slug).catch((err) => console.error('news refresh failed', slug, err))));
      if (!info.articles) {
        // An empty page would be a poor first impression: wait (briefly) for the first posts.
        await Promise.race([work, new Promise((r) => setTimeout(r, 12000))]);
        [info, found] = await load();
      } else ctx.waitUntil(work);
    }
    const firms = info.firms, posts = found.posts;
    const valid = selected && posts.length ? selected : '';
    if (valid && !firms.some((f) => f.slug === valid)) firms.unshift({ slug: valid, name: posts[0].firmName, logo: posts[0].logo, city: posts[0].city, latest: '' }); // a firm with no chosen article still has its own list
    const named = new Set(); // two records of one firm (two offices) are one face
    const people = [...firms].sort((a, b) => String(b.latest).localeCompare(String(a.latest))).filter((f) => { const k = String(f.name).toLowerCase(); return named.has(k) ? false : named.add(k); }).slice(0, 15);
    const stats = { firms: firms.filter((f) => f.latest).length, articles: info.articles, latest: info.latest };
    const res = new Response(renderNewsPage({ posts, firms, people, stats, selected: valid, topics: info.topics, topic, next: found.next }), {
      headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': ttl > 0 && posts.length ? `public, max-age=${ttl}` : 'no-cache', 'x-content-type-options': 'nosniff', 'x-lawdb-source': 'database' },
    });
    if (ttl > 0 && posts.length) ctx.waitUntil(caches.default.put(key, res.clone()));
    return res;
  } catch (err) {
    console.error('news page failed, serving static page', err);
    return env.ASSETS.fetch(request);
  }
}
