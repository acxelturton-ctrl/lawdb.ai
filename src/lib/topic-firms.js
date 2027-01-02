// The firms on a topic page: live firms with the right practice area whose own website has articles on the subject. Writing about it is the evidence; nobody is added by hand.
import { MAX_LAWYERS } from './lawyers.js';
import { storyPath } from './stories.js';
import { judge } from './news-picks.js';

// A report of one local crash, a firm's own news and an article in another language do not count as writing about the subject (the same rules LawDB News uses).
const FILLER = 'A preview long enough for the headline to be judged by itself: what happened, who decides, what it costs and how long it takes in an ordinary case like this one.';
const counts = (p) => !['crash', 'language', 'firm'].includes(judge({ title: p.title, excerpt: FILLER, publishedAt: p.at || '2026-06-01' }).out);
const hostOf = (u) => { try { return new URL(/^https?:/i.test(u) ? u : `https://${u}`).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; } };
const SELLING = /lawyer|attorney|law firm|\bhir(?:e|ing) (?:a|an|the)\b/i;

const MEMO_MS = 600_000;
const memo = new Map();

// { firms: [{ slug, name, city, state, featured, phone, logo..., n, latest }], byState: { TX: 94 } }, best first
export async function topicFirms(env, topic, { fresh = false } = {}) {
  const hit = memo.get(topic.slug);
  if (!fresh && hit && Date.now() - hit.at < MEMO_MS) return hit.value;
  const value = load(env, topic);
  memo.set(topic.slug, { at: Date.now(), value });
  value.catch(() => { if (memo.get(topic.slug)?.value === value) memo.delete(topic.slug); });
  return value;
}

async function load(env, { firms: q }) {
  const { results: posts } = await env.DB.prepare(
    `SELECT p.id, p.firm_slug AS firm, p.title, p.url, p.published_at AS at FROM firm_posts p JOIN firm_feeds ff ON ff.firm_slug = p.firm_slug AND ff.enabled = 1
     WHERE ${q.like.map(() => 'p.title LIKE ?').join(' OR ')} ORDER BY p.published_at DESC LIMIT 6000`
  ).bind(...q.like).all();
  const by = new Map();
  for (const p of posts) {
    if (!q.is.test(p.title) || q.not.test(p.title) || !counts(p)) continue;
    const f = by.get(p.firm) || { titles: new Set(), latest: p };
    if (SELLING.test(f.latest.title) && !SELLING.test(p.title)) f.latest = p; // show one that explains something, if there is one
    f.titles.add(p.title.toLowerCase().trim());
    by.set(p.firm, f);
  }
  const { results } = by.size ? await env.DB.prepare(
    `SELECT slug, name, city, state, featured, json_extract(data, '$.phone') AS phone, json_extract(data, '$.website') AS site, json_extract(data, '$.src') AS src, json_extract(data, '$.logoUrl') AS logoUrl, json_extract(data, '$.logoBg') AS logoBg,
       json_extract(data, '$.dark') AS dark, json_extract(data, '$.initials') AS initials
     FROM firms WHERE status = 'live' AND slug IN (SELECT value FROM json_each(?)) AND EXISTS (SELECT 1 FROM json_each(firms.data, '$.caseTypes') c WHERE c.value = ?)`
  ).bind(JSON.stringify([...by.keys()]), q.caseType).all() : { results: [] };
  // A listing whose web address now forwards to another listed firm has that firm's articles, not its own: leave it out.
  const sites = new Set(results.map((r) => hostOf(r.site)).filter(Boolean));
  const own = results.filter((r) => { const from = hostOf(by.get(r.slug).latest.url), site = hostOf(r.site); return !site || from === site || !sites.has(from); });
  const firms = own.map(({ site, ...r }) => {
    const f = by.get(r.slug), l = f.latest;
    return { ...r, featured: !!r.featured, dark: r.dark === 1 || r.dark === true, n: f.titles.size, latest: { title: l.title, at: l.at || '', href: storyPath(r.slug, l.id, l.title) } };
  });
  // Featured first, then firms that have written more (five is as good as fifty), then whoever wrote last
  firms.sort((a, b) => (b.featured - a.featured) || (Math.min(b.n, 5) - Math.min(a.n, 5)) || b.latest.at.localeCompare(a.latest.at) || a.name.localeCompare(b.name));
  const byState = {};
  for (const f of firms) byState[f.state] = (byState[f.state] || 0) + 1;
  return { firms, byState };
}

// The list for one state, or a first look at the whole country: Featured firms, then one firm from each state.
export function firmsShown(all, state, max) {
  if (state) return all.firms.filter((f) => f.state === state).slice(0, max);
  const seen = {}, out = [];
  for (const f of all.firms) { if (!f.featured) { if (seen[f.state]) continue; seen[f.state] = 1; } out.push(f); if (out.length >= max) break; }
  return out;
}

// Up to three faces for each firm shown: lawyers with a photo an admin approved. The page works without them.
export async function facesOf(env, slugs) {
  const out = {};
  if (!slugs.length) return out;
  try {
    const { results } = await env.DB.prepare(
      `SELECT firm_slug AS firm, name, photo_id AS photo FROM lawyers WHERE status = 'live' AND photo_status = 'approved' AND firm_slug IN (SELECT value FROM json_each(?)) ORDER BY id LIMIT ${MAX_LAWYERS * 60}`
    ).bind(JSON.stringify(slugs)).all();
    for (const r of results) if (/^[0-9a-f]{24}$/.test(r.photo || '') && (out[r.firm] ||= []).length < 3) out[r.firm].push({ name: String(r.name), photo: `/img/${r.photo}` });
  } catch (err) { console.error('topic page: lawyers not loaded', err); }
  return out;
}

// The chosen articles, in the order they were chosen. One that has been taken down, or whose firm is no longer listed, is left out.
export async function topicReads(env, topic) {
  const ids = topic.reads.map(([id]) => id);
  const { results } = await env.DB.prepare(
    `SELECT p.id, p.firm_slug AS firm, f.name AS firmName, f.city, f.state, p.title, p.image_url AS image FROM firm_posts p JOIN firms f ON f.slug = p.firm_slug AND f.status = 'live'
     JOIN firm_feeds ff ON ff.firm_slug = p.firm_slug AND ff.enabled = 1 WHERE p.id IN (SELECT value FROM json_each(?))`
  ).bind(JSON.stringify(ids)).all();
  const by = new Map(results.map((r) => [r.id, r]));
  return topic.reads.filter(([id]) => by.has(id)).map(([id, why]) => { const r = by.get(id); return { ...r, why, href: storyPath(r.firm, r.id, r.title) }; });
}
