// The LawDB News feed on the home page: firms' blog articles, the firms with the strongest profiles and the best Google ratings first.
//
// Each article is ranked by its firm's strength (0 to 100) plus a freshness bonus (0 to 20, fading over four months), so a new article from a
// well-rated firm leads and an old one from a top firm still beats a new one from a firm with a thin profile. At most two articles per firm
// in the feed, and only articles that have a picture (it is a visual feed; News has the rest). Then, so it reads like a feed and not a list of
// one firm's posts (13 December 2026, the owner: "no duplicate images or back-to-back posts from the same firm"): a picture shows once in the
// whole feed (the best-ranked story keeps it) and a firm's stories are kept GAP places apart where the feed has enough firms.
// Pure functions here, the query in loadCandidates.
import { PRACTICE } from './practice.js';
import { dedupeSameSite, isPlaceholderTitle } from './stories.js';
import { isBlogPhotoPost } from './post-photos.js';
import { SHOW_GOOGLE_RATINGS } from './ratings-switch.js';

export const PER_FIRM = 2;
export const FRESH_DAYS = 120;
export const GAP = 4; // other firms' stories between two stories from one firm (when there are enough firms to do it)

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

// Strength of a firm's profile: 25 Featured, 35 Google rating, 15 how many reviews (300 or more is full marks), 8 a written description,
// 5 facts from its own site, 4 each for a logo, a cover picture and opening hours.
export function firmStrength(f, ratings = SHOW_GOOGLE_RATINGS) {
  const rating = ratings ? clamp(Number(f.rating) || 0, 0, 5) : 0; // a hidden rating does not rank anything either
  const reviews = ratings ? clamp(Math.log10((Number(f.reviewCount) || 0) + 1) / Math.log10(301), 0, 1) : 0;
  const aboutWords = Number(f.aboutWords) || 0;
  return (f.featured ? 25 : 0) + (rating / 5) * 35 + reviews * 15 + (aboutWords >= 60 ? 8 : aboutWords >= 40 ? 5 : 0) +
    (f.hasDetails ? 5 : 0) + (f.hasLogo ? 4 : 0) + (f.hasCover ? 4 : 0) + (f.hasHours ? 4 : 0);
}

export function freshness(publishedAt, now = Date.now()) {
  const t = Date.parse(String(publishedAt || '').replace(' ', 'T') + 'Z');
  if (Number.isNaN(t)) return 0;
  const days = (now - t) / 86400000;
  return clamp(20 * (1 - days / FRESH_DAYS), 0, 20);
}

// The same picture is the same picture under any size suffix or query string: host and path, lower case, without a WordPress "-300x200" before the extension.
export function imageKey(url) {
  try {
    const u = new URL(url);
    return (u.hostname.replace(/^www\./, '') + u.pathname).toLowerCase().replace(/-\d{2,4}x\d{2,4}(?=\.[a-z0-9]+$)/, '').replace(/@\dx(?=\.[a-z0-9]+$)/, '');
  } catch { return String(url || '').toLowerCase(); }
}

// Stories keep their order, but no firm repeats inside GAP places while another firm can go there. A firm with two stories left is brought
// forward in time to still fit them GAP+1 apart before the list runs out, so the last stories are not two from one firm side by side. If only the
// same firm is left it goes anyway, except straight after itself when anything else is left.
export function spread(posts, gap = GAP) {
  const left = posts.slice(), out = [], count = new Map();
  for (const r of left) count.set(r.firmSlug, (count.get(r.firmSlug) || 0) + 1);
  while (left.length) {
    const recent = new Set(out.slice(-gap).map((r) => r.firmSlug));
    const n = left.length;
    const urgent = (r) => { const c = count.get(r.firmSlug); return c > 1 && n - 1 - (c - 1) * (gap + 1) <= 0; };
    let i = left.findIndex((r) => !recent.has(r.firmSlug) && urgent(r));
    if (i === -1) i = left.findIndex((r) => !recent.has(r.firmSlug));
    if (i === -1) { const last = out.length ? out[out.length - 1].firmSlug : null; i = left.findIndex((r) => r.firmSlug !== last); }
    if (i === -1) i = 0;
    const [r] = left.splice(i, 1);
    count.set(r.firmSlug, count.get(r.firmSlug) - 1);
    out.push(r);
  }
  return out;
}

// rows: [{ firmSlug, publishedAt, id, caseTypes: [...], image, ...firm fields for firmStrength }]. type: '' or a practice-area key.
// perFirm: how many of one firm's stories may be in the feed (a state's own feed has fewer firms, so it allows more).
export function rankPosts(rows, { type = '', now = Date.now(), perFirm = PER_FIRM } = {}) {
  const scored = rows
    .filter((r) => !type || (r.caseTypes || []).includes(type))
    .map((r) => ({ ...r, score: firmStrength(r) + freshness(r.publishedAt, now) }))
    .sort((a, b) => b.score - a.score || String(b.publishedAt).localeCompare(String(a.publishedAt)) || b.id - a.id);
  const pics = new Set();
  const per = new Map();
  const kept = scored.filter((r) => {
    const key = r.image ? imageKey(r.image) : '';
    if (key && pics.has(key)) return false; // that picture is already in the feed, on a better-ranked story
    const n = (per.get(r.firmSlug) || 0) + 1;
    if (n > perFirm) return false;
    per.set(r.firmSlug, n);
    if (key) pics.add(key);
    return true;
  });
  return spread(kept);
}

export const isPracticeType = (t) => Object.prototype.hasOwnProperty.call(PRACTICE, t);

// Every visible article that has a picture, newest 600, with what is needed to rank its firm. The same visibility rule as LawDB News.
// state: only that state's firms (the newest 600 of the whole country hold too few for one state).
export async function loadCandidates(env, { state = '' } = {}) {
  const query = env.DB.prepare(
    `SELECT p.id, p.firm_slug AS firmSlug, json_extract(f.data, '$.name') AS firmName, f.featured AS featured, ff.source AS source,
            p.title, p.url, p.published_at AS publishedAt, p.excerpt, p.image_url AS image, json_extract(f.data, '$.src') AS logo, json_extract(f.data, '$.website') AS website, f.city AS city, f.state AS state,
            f.rating AS rating, f.review_count AS reviewCount, f.about AS about,
            (json_extract(f.data, '$.details') IS NOT NULL) AS hasDetails, (json_extract(f.data, '$.src') IS NOT NULL) AS hasLogo,
            (json_extract(f.data, '$.heroImage') IS NOT NULL) AS hasCover, (f.hours IS NOT NULL) AS hasHours, json_extract(f.data, '$.caseTypes') AS ct
     FROM firm_posts p JOIN firm_feeds ff ON ff.firm_slug = p.firm_slug AND ff.enabled = 1
     JOIN firms f ON f.slug = p.firm_slug AND f.status = 'live' AND (ff.page_only = 0 OR f.featured = 1)
     WHERE p.image_url IS NOT NULL AND p.image_url != ''${state ? ' AND f.state = ?' : ''}
     ORDER BY p.published_at DESC, p.id DESC LIMIT 600`
  );
  const { results } = await (state ? query.bind(state) : query).all();
  const seen = new Set();
  return dedupeSameSite(results)
    .filter((r) => !isPlaceholderTitle(r.title))
    .filter(isBlogPhotoPost)
    .filter((r) => (seen.has(r.firmSlug + '|' + r.url) ? false : seen.add(r.firmSlug + '|' + r.url)))
    .map((r) => {
      let caseTypes = [];
      try { caseTypes = JSON.parse(r.ct || '[]'); } catch { /* none */ }
      return { ...r, featured: !!r.featured, caseTypes, aboutWords: String(r.about || '').trim().split(/\s+/).filter(Boolean).length, about: undefined, ct: undefined };
    });
}
