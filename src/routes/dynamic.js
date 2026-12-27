// Public pages and data files that are rendered from the database at the edge.
//
// The static site ships firms_data.json, blog_data.json, firms_hours.json, and 64 pages (the city hubs and
// two state hubs) with the firm list baked into an inline <script>. /find-lawyers no longer has one: it fetches /firms_data.json on demand. Those
// static files are now only the FALLBACK: when the database answers, visitors get live data, so admin
// edits show up everywhere within the cache window. If the database fails for any reason, the static
// file is served unchanged, so these pages can never go down because of the database.
import { SLUG_STATE, STATES } from '../lib/us.js';
import { PAID_SQL, MAX_LAWYERS } from '../lib/lawyers.js';
import { withHomeNews } from './home-news.js';
import { withHomeShowcase } from './home-showcase.js';
import { searchOffices } from '../lib/locations.js';
import { searchIndexBody } from '../lib/search-index.js';
import { withoutRatings } from '../lib/ratings-switch.js';

const cacheSeconds = (env) => {
  const n = Number(env.PUBLIC_CACHE_TTL ?? 60);
  return Number.isFinite(n) && n >= 0 ? n : 60;
};

// What the browser needs to list and map a firm. These stay in the database (and on the firm's own page) but are not sent with the
// directory list: a Maps link nobody reads, a one-line blurb, the picture files of the firm's own page, the Directions link, which the
// page rebuilds from the address (see SHIM), and the social links, which only the firm's own page shows (about a sixth of the list).
export const DROPPED_FIELDS = ['mapsUrl', 'blurb', 'dirUrl', 'heroImage', 'bioImage', 'details', 'bookingUrl', 'social', 'offices'];
const slimRow = (json, lawyers, offices) => {
  const o = withoutRatings(JSON.parse(json));
  for (const k of DROPPED_FIELDS) delete o[k];
  const lp = lawyers && lawyers.get(o.slug);
  if (lp && lp.length) o.lp = lp; // the lawyers the firm's Lawyers tab shows, so the search box can find a lawyer by name (suggest.js): n name, t title, a their own page (when they have one)
  if (offices && offices.has(o.slug)) Object.assign(o, offices.get(o.slug)); // `of`, the firm's offices, or `om`, the listing that has them: one row per firm in the search boxes (officesForSearch, src/lib/locations.js)
  return JSON.stringify(o);
};

// Every lawyer the Lawyers tabs show (a live lawyer whose photo an admin approved, or who is on the Lawyer plan), by firm, the way the tab lists them and no more than it lists.
async function searchLawyers(env) {
  const map = new Map();
  try {
    const { results } = await env.DB.prepare(
      `SELECT slug, name, title, firm_slug, ${PAID_SQL} AS paid FROM lawyers WHERE status = 'live' AND firm_slug IS NOT NULL AND firm_slug != '' AND (photo_status = 'approved' OR ${PAID_SQL}) ORDER BY paid DESC, id`
    ).all();
    for (const r of results) {
      const name = String(r.name || '').trim();
      if (!name) continue;
      const list = map.get(r.firm_slug) || [];
      if (list.length >= MAX_LAWYERS) continue;
      list.push({ n: name.slice(0, 80), ...(r.title ? { t: String(r.title).slice(0, 60) } : {}), ...(r.paid ? { a: `lawyers/${r.slug}` } : {}) });
      map.set(r.firm_slug, list);
    }
  } catch (err) {
    console.error('lawyer search list failed, serving firms without it', err);
  }
  return map;
}

// The firm list as JSON. With a state, only that state's firms (a city page lists one state; lawdb-map.js fetches the rest
// the first time someone uses the search box).
async function firmsBody(env, state = null) {
  const st = env.DB.prepare("SELECT data FROM firms WHERE status = 'live'" + (state ? ' AND state = ?' : '') + ' ORDER BY rowid');
  const { results } = await (state ? st.bind(state) : st).all();
  // a state's list goes without the offices: lawdb-map.js takes them from the whole list
  const [lawyers, offices] = await Promise.all([searchLawyers(env), state ? null : searchOffices(env).catch((err) => { console.error('offices for the firm list failed, serving it without them', err); return null; })]);
  return '[' + results.map((r) => slimRow(r.data, lawyers, offices)).join(',') + ']';
}

// A city page or state hub lists one state; anything else gets everything.
const SCOPES = SLUG_STATE;
export const scopeOf = (pathname) => SCOPES[pathname.split('/')[1]] || null;

// Runs right after the list: the Directions link is rebuilt from the address.
const SHIM = "\nfirms.forEach(function(f){ if(!f.dirUrl) f.dirUrl = 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(f.address || f.name).replace(/%20/g, '+'); });";

async function blogBody(env) {
  const { results } = await env.DB.prepare('SELECT data FROM blog_posts ORDER BY sort_order').all();
  return '[' + results.map((r) => r.data).join(',') + ']';
}

async function hoursBody(env) {
  const { results } = await env.DB.prepare("SELECT slug, hours FROM firms WHERE hours IS NOT NULL AND status = 'live' ORDER BY rowid").all();
  return '{' + results.map((r) => JSON.stringify(r.slug) + ':' + r.hours).join(',') + '}';
}

// Safe to embed inside an HTML <script>: no "</script>" and no JS line-separator surprises.
const LS = new RegExp(String.fromCharCode(0x2028), 'g');
const PS = new RegExp(String.fromCharCode(0x2029), 'g');
const forScript = (json) => json.replace(/</g, '\\u003c').replace(LS, '\\u2028').replace(PS, '\\u2029');

const INLINE_FIRMS = /^const firms = \[.*\];$/gm;

// Totals typed into a static page (home page, For Law Firms, the Browse-by-city chips) are marked data-live="firms" | "cities" | "states" | "state:ST" | "city:ST|City".
// The numbers in the file are the fallback; when the database answers, the page shows today's count, so a firm that lists itself or a batch
// that is released never leaves a stale number behind.
async function liveStats(env) {
  const total = await env.DB.prepare("SELECT COUNT(*) AS firms, COUNT(DISTINCT state || '|' || city) AS cities, COUNT(DISTINCT state) AS states FROM firms WHERE status = 'live'").first();
  const { results } = await env.DB.prepare("SELECT state || '|' || city AS k, COUNT(*) AS n FROM firms WHERE status = 'live' GROUP BY 1").all();
  const byState = {};
  for (const r of results) { const st = r.k.split('|')[0]; byState[st] = (byState[st] || 0) + r.n; }
  return { firms: total.firms, cities: total.cities, states: total.states, byCity: Object.fromEntries(results.map((r) => [r.k, r.n])), byState };
}
const withLiveStats = async (html, stats) => {
  const num = (n) => Number(n).toLocaleString('en-US');
  return new HTMLRewriter().on('[data-live]', {
    element(el) {
      const k = el.getAttribute('data-live');
      const v = k === 'firms' ? stats.firms : k === 'cities' ? stats.cities : k === 'states' ? stats.states : k.startsWith('city:') ? stats.byCity[k.slice(5)] : k.startsWith('state:') ? stats.byState[k.slice(6)] : undefined;
      if (v !== undefined) el.setInnerContent(num(v));
    },
  }).transform(new Response(html)).text();
};

const cacheKey = (request, part = '') => {
  const u = new URL(request.url);
  return new Request(u.origin + u.pathname + (part ? `?${part}` : ''), { method: 'GET' }); // one entry per path (and per state, for the firm list), ignoring other query strings
};

const respond = (body, contentType, ttl) =>
  new Response(body, {
    headers: {
      'content-type': contentType,
      'cache-control': ttl > 0 ? `public, max-age=${ttl}` : 'no-cache',
      'x-content-type-options': 'nosniff',
      'x-lawdb-source': 'database',
    },
  });

async function serveData({ request, env, ctx }, build, part = '') {
  const ttl = cacheSeconds(env);
  const key = cacheKey(request, part);
  if (ttl > 0) {
    const hit = await caches.default.match(key);
    if (hit) return hit;
  }
  let body;
  try {
    body = await build();
  } catch (err) {
    console.error('database read failed, serving static file', new URL(request.url).pathname, err);
    return env.ASSETS.fetch(request);
  }
  const res = respond(body, 'application/json; charset=utf-8', ttl);
  if (ttl > 0) ctx.waitUntil(caches.default.put(key, res.clone()));
  return res;
}

// /firms_data.json is every live firm; /firms_data.json?state=FL is that state's firms only (a city page starts with these, so it does not download the whole country).
export const firmsJson = (c) => {
  const st = (new URL(c.request.url).searchParams.get('state') || '').toUpperCase();
  const state = STATES[st] ? st : null;
  return serveData(c, () => firmsBody(c.env, state), state ? `state=${state}` : '');
};
// what the search box needs beyond the firm list, fetched once someone types
export const searchIndexJson = (c) => serveData({ ...c, ctx: { waitUntil: c.exec } }, () => searchIndexBody(c.env)); // an /api route gets `exec`, not the whole context
export const blogJson = (c) => serveData(c, () => blogBody(c.env));
export const hoursJson = (c) => serveData(c, () => hoursBody(c.env));

// Any HTML page that carries the inline firm list gets the database's list instead.
// Everything else (redirects, 404s, pages without the list) passes through untouched.
export async function page({ request, env, ctx }) {
  const ttl = cacheSeconds(env);
  const key = cacheKey(request);
  if (ttl > 0) {
    const hit = await caches.default.match(key);
    if (hit) return hit;
  }

  const asset = await env.ASSETS.fetch(request);
  if (asset.status !== 200 || !(asset.headers.get('content-type') || '').includes('text/html')) return asset;

  const html = await asset.text();
  const passthrough = () => new Response(html, { status: asset.status, headers: asset.headers });
  if (html.includes('data-live="')) {
    let live;
    try { live = await withLiveStats(html, await liveStats(env)); } catch (err) { console.error('live totals failed, serving static page', new URL(request.url).pathname, err); return passthrough(); }
    try { live = await withHomeNews(live, env); } catch (err) { console.error('home news failed', err); } // the home page's LawDB News feed (does nothing on other pages, and never fails the page)
    try { live = await withHomeShowcase(live, env); } catch (err) { console.error('home showcase failed', err); } // the home page's firm cards, spotlight and articles, new each day (does nothing on other pages, and never fails the page)
    const res = respond(live, 'text/html; charset=utf-8', ttl);
    if (ttl > 0) ctx.waitUntil(caches.default.put(key, res.clone()));
    return res;
  }
  if ((html.match(INLINE_FIRMS) || []).length !== 1) return passthrough(); // not a page we know how to refresh

  let out;
  try {
    const scope = scopeOf(new URL(request.url).pathname);
    const json = forScript(await firmsBody(env, scope));
    // function replacer: "$" in data must not be interpreted
    out = html.replace(INLINE_FIRMS, () => `const firms = ${json};${SHIM}${scope ? `\nvar LAWDB_SCOPE = ${JSON.stringify(scope)};` : ''}`);
  } catch (err) {
    console.error('database read failed, serving static page', new URL(request.url).pathname, err);
    return passthrough();
  }
  const res = respond(out, 'text/html; charset=utf-8', ttl);
  if (ttl > 0) ctx.waitUntil(caches.default.put(key, res.clone()));
  return res;
}
