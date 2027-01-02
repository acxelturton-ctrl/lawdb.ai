// Keeps LawDB News at about 1,000 chosen articles (the rules are in src/lib/news-picks.js). A little work every minute, then the choice once an hour:
//   scan   the headlines and previews of posts nobody has looked at yet, oldest first; the promising ones get a row in news_picks
//   read   the most promising unread articles are opened once: how long, how many sources, does the picture load
//   choose the best of them are marked picked. Only rows that change are written.
// A new database starts from news-seed.generated.js, so the page is full from the first minute.
import { judge, pick, worth, topicOf, PICKS, MAX_READ_BONUS } from './news-picks.js';
import { readArticle, pictureLoads } from './news-read.js';
import { isBlogPhotoPost } from './post-photos.js';
import { isPlaceholderTitle } from './stories.js';
import { SEED } from './news-seed.generated.js';

export const SCAN = 200, READ = 4, MIN_POINTS = 52;
const get = async (env, key) => (await env.DB.prepare('SELECT value FROM site_settings WHERE key = ?').bind(key).first())?.value;
const put = (env, key, value) => env.DB.prepare('INSERT INTO site_settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value').bind(key, String(value)).run();
const FROM = "FROM firm_posts p JOIN firm_feeds ff ON ff.firm_slug = p.firm_slug AND ff.enabled = 1 JOIN firms f ON f.slug = p.firm_slug AND f.status = 'live' AND (ff.page_only = 0 OR f.featured = 1)";
const COLS = "p.id, p.url, p.title, p.excerpt, p.image_url AS image, p.published_at AS publishedAt, p.firm_slug AS firmSlug, f.name AS firmName, f.city, f.state, f.featured";

// rows: [[post id, points, topic, words, sources, picked]]
const insert = (env, rows) => env.DB.prepare(
  `INSERT OR IGNORE INTO news_picks (post_id, points, topic, words, sources, picked)
   SELECT json_extract(j.value, '$[0]'), json_extract(j.value, '$[1]'), json_extract(j.value, '$[2]'), json_extract(j.value, '$[3]'), json_extract(j.value, '$[4]'), json_extract(j.value, '$[5]')
   FROM json_each(?) j JOIN firm_posts p ON p.id = json_extract(j.value, '$[0]')`
).bind(JSON.stringify(rows)).run();

export async function seedPicks(env) {
  if (!SEED.length || (await env.DB.prepare('SELECT 1 FROM news_picks LIMIT 1').first())) return false;
  await insert(env, SEED);
  return true;
}

export async function scanPosts(env, now = Date.now()) {
  const from = Number(await get(env, 'news_scanned_to')) || 0;
  const { results } = await env.DB.prepare(`SELECT ${COLS} ${FROM} WHERE p.id > ? AND p.image_url IS NOT NULL AND p.image_url != '' ORDER BY p.id LIMIT ${SCAN}`).bind(from).all();
  if (!results.length) return 0;
  const good = [];
  for (const r of results) {
    if (!isBlogPhotoPost(r)) continue;
    const j = judge(r, now);
    if (!j.out && j.points >= MIN_POINTS) good.push([r.id, j.points, j.topic, null, 0, 0]);
  }
  if (good.length) await insert(env, good);
  await put(env, 'news_scanned_to', results[results.length - 1].id);
  return results.length;
}

export async function readNext(env, limit = READ) {
  const floor = Number(await get(env, 'news_floor')) || 0; // what the last article on the page is worth
  const { results } = await env.DB.prepare('SELECT k.post_id AS id, p.url, p.image_url AS image FROM news_picks k JOIN firm_posts p ON p.id = k.post_id WHERE k.words IS NULL AND k.points > ? ORDER BY k.points DESC LIMIT ?').bind(floor - MAX_READ_BONUS, limit).all();
  await Promise.all(results.map(async (r) => {
    let m = { words: -1, sources: 0 };
    try { if (await pictureLoads(env, r.image)) m = await readArticle(env, r.url); } catch { m = { words: 0, sources: 0 }; }
    await env.DB.prepare('UPDATE news_picks SET words = ?, sources = ? WHERE post_id = ?').bind(m.words, m.sources, r.id).run();
  }));
  return results.length;
}

export async function choosePicks(env, now = Date.now()) {
  // A Featured firm's newest articles are always looked at, whatever their headlines: it is part of the plan.
  const mine = (await env.DB.prepare(`SELECT ${COLS} ${FROM} LEFT JOIN news_picks k ON k.post_id = p.id WHERE f.featured = 1 AND k.post_id IS NULL AND p.image_url IS NOT NULL AND p.image_url != '' ORDER BY p.published_at DESC LIMIT 200`).all()).results
    .filter((r) => isBlogPhotoPost(r) && !isPlaceholderTitle(r.title)).map((r) => { const j = judge(r, now); return [r.id, j.points ?? 30, j.topic || topicOf(r.title, r.excerpt), 0, 0, 0]; });
  if (mine.length) await insert(env, mine);
  const { results } = await env.DB.prepare(`SELECT p.id, p.url, p.title, p.image_url AS image, p.published_at AS publishedAt, p.firm_slug AS firmSlug, f.state, f.featured, k.points, k.topic, k.words, k.sources, k.picked ${FROM}
    JOIN news_picks k ON k.post_id = p.id AND (k.words IS NOT NULL OR k.picked = 1) WHERE p.image_url IS NOT NULL AND p.image_url != ''`).all();
  const ids = pick(results, { now });
  if (!ids.size) return 0;
  const on = [], off = [];
  let floor = Infinity;
  for (const r of results) { const yes = ids.has(r.id); if (yes && !r.picked) on.push(r.id); if (!yes && r.picked) off.push(r.id); if (yes && !r.featured) floor = Math.min(floor, worth(r, now)); }
  const mark = (v, list) => env.DB.prepare('UPDATE news_picks SET picked = ? WHERE post_id IN (SELECT value FROM json_each(?))').bind(v, JSON.stringify(list));
  await env.DB.batch([...(on.length ? [mark(1, on)] : []), ...(off.length ? [mark(0, off)] : []), env.DB.prepare('DELETE FROM news_picks WHERE post_id NOT IN (SELECT id FROM firm_posts)')]);
  await put(env, 'news_floor', ids.size >= PICKS * 0.95 && Number.isFinite(floor) ? Math.round(floor * 10) / 10 : 0);
  return ids.size;
}

// Every minute (src/worker.js); never in local development, which does not open real websites.
export async function newsTick(env, minute) {
  if (env.DEV_ECHO_LINK === '1') return;
  await seedPicks(env);
  await scanPosts(env);
  await readNext(env);
  if (minute % 60 === 11) await choosePicks(env);
}
