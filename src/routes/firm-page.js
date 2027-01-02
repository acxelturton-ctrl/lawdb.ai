// /<handle>: every live firm's page is drawn from the database (src/render/firm-page.js), the same way for every firm, whenever it was listed. Each success
// is cached at the edge for PUBLIC_CACHE_TTL seconds (default 60), so the database is read about once a minute per page, not once per visitor.
// If the database cannot answer, the saved copy of the page in the site files is served instead (an emergency copy, never a second kind of page).
import { storyPath } from '../lib/stories.js';
import { renderFirmPage } from '../render/firm-page.js';
import { tabsFor, TAB_SLUGS } from '../render/firm-tabs.js';
import { listLawyers } from '../lib/lawyers.js';
import { liveJobsOfFirm } from '../lib/jobs.js';
import { isIndexable } from '../lib/indexing.js';
import { getVerification, publicView } from '../lib/verification.js';
import { redirectTarget } from '../lib/firm-slug.js';
import { isReserved } from '../lib/reserved-paths.js';
import { siblingsOf } from '../lib/locations.js';
import { firmStats } from '../lib/firm-stats.js';
import { bookingRow } from '../render/booking.js';
import { callsOf } from '../lib/calls.js';
import { ADSENSE_HEAD } from '../lib/adsense.js';
import { withoutRatings } from '../lib/ratings-switch.js';

const CACHE_GENERATION = 15; // 15: the gold logo with the star; 14: booking on the page, and ways to pay; 13: the navy and gold logo; 12: covers that are a flat graphic are shown whole; 11: the look of lawdb.ca's profile pages, and logos that fill their badge; 10: 10: every contact button opens the form, the map has the firm in the middle, the new menu; 9: the contact form says whether the firm was told; 8: the Locations card, by state; 7: the profile map is a still picture with pins, a card and a View on <city> map button; 6: no bottom Call / Request a consultation bar on phones; 5: a firm with a live job has a Jobs tab; 4: tab bar and tab pages; 3: one page for every firm (the hand-built path is gone); 2: Book a call is locked until a firm is Featured

const ttlOf = (env) => {
  const n = Number(env.PUBLIC_CACHE_TTL ?? 60);
  return Number.isFinite(n) && n >= 0 ? n : 60;
};

async function nearbyFirms(env, f) {
  const cols = 'data';
  const seen = new Set([f.slug]);
  const out = [];
  const take = (rows) => {
    for (const r of rows) {
      const n = withoutRatings(JSON.parse(r.data));
      if (!seen.has(n.slug) && out.length < 10) { seen.add(n.slug); out.push(n); }
    }
  };
  const order = 'ORDER BY featured DESC, rating DESC, review_count DESC, name';
  take((await env.DB.prepare(`SELECT ${cols} FROM firms WHERE status = 'live' AND city = ? AND state = ? AND slug != ? ${order} LIMIT 10`).bind(f.city, f.state, f.slug).all()).results);
  if (out.length < 6 && f.region) {
    take((await env.DB.prepare(`SELECT ${cols} FROM firms WHERE status = 'live' AND region = ? AND slug != ? ${order} LIMIT 10`).bind(f.region, f.slug).all()).results);
  }
  return out;
}

// The firm's latest blog posts (for the cards), only when its feed is switched on.
async function feedPosts(env, slug, limit = 3) {
  try {
    const { results } = await env.DB.prepare(
      `SELECT p.id, p.title, p.url, p.published_at AS publishedAt, p.excerpt, p.image_url AS image, (f.page_only = 1 AND m.featured = 0) AS pageOnly
       FROM firm_posts p JOIN firm_feeds f ON f.firm_slug = p.firm_slug JOIN firms m ON m.slug = p.firm_slug
       WHERE p.firm_slug = ? AND f.enabled = 1 ORDER BY p.published_at DESC, p.id DESC LIMIT ${Math.max(1, Math.min(20, limit | 0))}`
    ).bind(slug).all();
    // Page-only cards go straight to the firm's own article; there is no LawDB story page for them.
    return results.map((r) => (r.pageOnly ? { id: null, title: r.title, url: r.url, publishedAt: r.publishedAt, excerpt: r.excerpt, image: r.image } : { ...r, storyHref: storyPath(slug, r.id, r.title) }));
  } catch (err) {
    console.error('blog cards lookup failed', slug, err);
    return []; // the page always works without the cards
  }
}

// What the Worker adds to the drawn page: the claim line under the button row, the Book a call button in its slot, the member-ratings box under the map, and the small
// script that runs Follow, ratings and the claim button.
const managedBy = async (env, slug) => {
  try { return !!(await env.DB.prepare("SELECT 1 FROM firm_members WHERE firm_slug = ? AND status = 'approved'").bind(slug).first()); } catch { return false; }
};
const claimLine = (slug, managed) => managed
  ? '<p class="lw-claim lw-claimed">&#10003; Managed by the firm</p>'
  : `<p class="lw-claim"><a href="/account/#find/${slug}" data-claim="${slug}">Is this your firm? Claim this listing</a></p>`;

export const withFollow = (res, slug, managed, booking = '') => new HTMLRewriter()
  .on('div.pf-actions', { element(el) { el.after(claimLine(slug, managed), { html: true }); } })
  .on('span[data-slot="book"]', { element(el) { el.replace(booking, { html: true }); } })
  .on('span[data-slot="rate"]', { element(el) { el.replace(`<div class="lw-rate" data-rate="${slug}" id="rate"></div>`, { html: true }); } })
  .on('body', { element(el) { el.append('<script src="/follow.js" defer></script>', { html: true }); } })
  .transform(res);

export const bookingUrlOf = (row) => { try { return JSON.parse(row.data).bookingUrl || ''; } catch { return ''; } };
const nameOf = (row) => { try { return JSON.parse(row.data).name || 'This firm'; } catch { return 'This firm'; } };

// What a lawyer's own page (/lawyers/<slug>) shows of their firm: the same header card, tabs and neighbours as the firm's own pages. null when the firm is not live or cannot be read: the
// lawyer's page then stands alone.
export async function firmForLawyer(env, slug) {
  try {
    const row = await env.DB.prepare("SELECT data, about, featured FROM firms WHERE slug = ? AND status = 'live'").bind(slug).first();
    if (!row) return null;
    const firm = withoutRatings(JSON.parse(row.data));
    const [managed, verified, posts, lawyers, jobs, nearby, calls] = await Promise.all([
      managedBy(env, slug), getVerification(env, slug).then(publicView), feedPosts(env, slug, 20), listLawyers(env, slug), liveJobsOfFirm(env, slug).catch(() => []), nearbyFirms(env, firm), callsOf(env, slug).catch(() => null),
    ]);
    return {
      firm, managed, verified, lawyers, nearby, tabs: tabsFor(firm, posts.length, lawyers.length, jobs.length), counts: { lawyers: lawyers.length, articles: posts.length, jobs: jobs.length },
      booking: bookingRow({ url: bookingUrlOf(row), name: nameOf(row), managed, featured: !!row.featured, slug, calls }),
    };
  } catch (err) {
    console.error('firm of a lawyer: lookup failed', slug, err);
    return null;
  }
}

export async function firmPage({ request, env, ctx }) {
  const url = new URL(request.url);
  // A firm's page is lawdb.ai/<handle> (the Overview); /<handle>/lawyers and /articles are sub-pages that exist only for firms with that content (see src/render/firm-tabs.js).
  // The old /firms/<slug> addresses go permanently to the new ones.
  const legacy = url.pathname.match(/^\/firms\/([a-z0-9][a-z0-9-]*?)(?:\/(lawyers|articles|jobs))?\/?$/);
  const m = legacy || url.pathname.match(/^\/([a-z0-9][a-z0-9-]*?)(?:\/(lawyers|articles|jobs))?\/?$/);
  if (!m || (!legacy && isReserved(m[1]))) return env.ASSETS.fetch(request);
  const tab = m[2] || 'overview';
  if (tab !== 'overview' && !TAB_SLUGS.includes(tab)) return env.ASSETS.fetch(request);
  const here = (slug) => `/${slug}${tab === 'overview' ? '' : '/' + tab}${url.search}`;

  if (legacy) {
    try {
      const own = await env.DB.prepare('SELECT 1 AS x FROM firms WHERE slug = ?').bind(m[1]).first();
      const to = own ? m[1] : await redirectTarget(env, m[1]);
      if (to) return new Response(null, { status: 301, headers: { location: here(to), 'cache-control': 'public, max-age=3600' } });
    } catch (err) { console.error('old firm address lookup failed', m[1], err); }
    return env.ASSETS.fetch(request);
  }

  const ttl = ttlOf(env);
  const key = new Request(url.origin + url.pathname + '?g=' + CACHE_GENERATION, { method: 'GET' });
  if (ttl > 0) {
    const hit = await caches.default.match(key);
    if (hit) return hit;
  }

  let row = null;
  try {
    row = await env.DB.prepare('SELECT data, hours, about, status, featured FROM firms WHERE slug = ?').bind(m[1]).first();
  } catch (err) {
    console.error('firm lookup failed, serving the saved copy', m[1], err);
    return env.ASSETS.fetch(request);
  }

  // An address the firm used to have goes permanently to the one it has now (see src/lib/firm-slug.js); this comes before the saved copy, which could be an old page.
  if (!row) {
    let moved = null;
    try { moved = await redirectTarget(env, m[1]); } catch (err) { console.error('firm redirect lookup failed', m[1], err); }
    if (moved) return new Response(null, { status: 301, headers: { location: here(moved), 'cache-control': 'public, max-age=3600' } });
  }

  // A firm switched off in the admin is shown nowhere. A firm that is not live (waiting for approval) or not listed at all has no page.
  if (row && row.status === 'hidden') return env.ASSETS.fetch(new Request(url.origin + '/__hidden-firm__'));
  if (!row || row.status !== 'live') return env.ASSETS.fetch(request);

  // the open call times of a firm that takes bookings (src/lib/calls.js); the page always works without them
  const calls = await callsOf(env, m[1]).catch((err) => { console.error('call times lookup failed', m[1], err); return null; });
  const managed = await managedBy(env, m[1]); // someone from the firm has an approved account for it: the badge on the cover, the claim line, the booking
  let html;
  try {
    const firm = { ...withoutRatings(JSON.parse(row.data)), about: row.about || '' };
    const hours = row.hours ? JSON.parse(row.hours) : null;
    const photos = (await env.DB.prepare("SELECT id, alt FROM firm_images WHERE firm_slug = ? AND kind = 'photo' ORDER BY created_at, id").bind(m[1]).all()).results;
    const verified = publicView(await getVerification(env, m[1])); // only a firm the admin has checked; never the name or number the firm gave us
    const allPosts = await feedPosts(env, m[1], 20);
    const lawyers = await listLawyers(env, m[1]);
    // a firm's live jobs make its Jobs tab (src/lib/jobs.js); the page always works without them
    const jobs = await liveJobsOfFirm(env, m[1]).catch((err) => { console.error('jobs lookup failed', m[1], err); return []; });
    const tabs = tabsFor(firm, allPosts.length, lawyers.length, jobs.length);
    // A tab the firm has no content for has no page (a plain 404, not a thin page).
    if (!tabs.includes(tab)) return env.ASSETS.fetch(new Request(url.origin + '/__no-such-tab__'));
    html = renderFirmPage({ firm, hours, images: photos, tab, tabs, allPosts, lawyers, jobs, nearby: await nearbyFirms(env, firm), locations: await siblingsOf(env, m[1]).catch((err) => { console.error('locations lookup failed', m[1], err); return []; }), stats: await firmStats(env, firm), verified, managed: !!managed, origin: env.SITE_ORIGIN || url.origin });
  } catch (err) {
    console.error('profile render failed, serving the saved copy', m[1], err);
    return env.ASSETS.fetch(request);
  }
  // No real description yet: keep the page out of Google (it stays reachable and its links still count) until there is one.
  const held = !isIndexable(row.about);
  if (held) html = html.replace(ADSENSE_HEAD + '\n', '').replace('</head>', '<meta name="robots" content="noindex,follow">\n</head>'); // and no ad lines on a page kept out of search
  const res = withFollow(new Response(html, {
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': ttl > 0 ? `public, max-age=${ttl}` : 'no-cache',
      'x-content-type-options': 'nosniff',
      'x-lawdb-source': 'database',
      ...(held ? { 'x-robots-tag': 'noindex, follow' } : {}),
    },
  }), m[1], managed, bookingRow({ url: bookingUrlOf(row), name: nameOf(row), managed, featured: !!row.featured, slug: m[1], calls }));
  if (ttl > 0) ctx.waitUntil(caches.default.put(key, res.clone()));
  return res;
}
