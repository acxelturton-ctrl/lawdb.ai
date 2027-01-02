// State, city and practice-area landing pages: /florida, /florida/miami, /florida/family-lawyers, /florida/miami/family-lawyers.
// They are drawn from the database, so a firm that lists itself shows up on them within the cache window, and a new state needs no new files.
// A page with fewer than MIN_INDEXABLE firms still loads but carries a noindex tag and stays out of /sitemap-hubs.xml (a thin page does a directory more harm than good).
import { SLUG_STATE, STATES, STATE_SLUG } from './us.js';
import { PRACTICE } from './practice.js';
import { TOPICS, topicPath } from '../topics/index.js';
import { topicFirms } from './topic-firms.js';
import { SHOW_GOOGLE_RATINGS } from './ratings-switch.js';

export const MIN_INDEXABLE = 3;
export const MAX_FIRMS_SHOWN = 60;

// The practice pages' address slug -> case type ("family-lawyers" -> "family").
export const PRACTICE_BY_SLUG = Object.fromEntries(Object.entries(PRACTICE).map(([ct, [slug, label]]) => [slug, { ct, slug, label }]));

// Plural noun for titles and headings: "Family Lawyers in Miami, FL".
// What people type before "lawyers" ("family lawyers", not "family law lawyers").
export const PRACTICE_PEOPLE = {
  family: 'Family', criminal: 'Criminal Defense', injury: 'Personal Injury', traffic: 'Traffic Ticket', realestate: 'Real Estate',
  wills: 'Estate Planning', business: 'Business', employment: 'Employment', immigration: 'Immigration', litigation: 'Civil Litigation',
};
export const PRACTICE_NOUN = {
  family: 'Family Law', criminal: 'Criminal Defense', injury: 'Personal Injury', traffic: 'Traffic Ticket', realestate: 'Real Estate',
  wills: 'Wills & Estate', business: 'Business', employment: 'Employment', immigration: 'Immigration', litigation: 'Civil Litigation',
};

// "St. Petersburg", "Saint Petersburg" and "St Petersburg" are one city; accents and punctuation do not make a new one.
export const citySlug = (c) => String(c ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/\bsaint\b/g, 'st').replace(/\bst\b\.?/g, 'st').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

// "/florida" -> { state: 'FL' }, "/florida/miami" -> { state, city: 'miami' }, "/florida/family-lawyers" -> { state, practice },
// "/florida/miami/family-lawyers" -> { state, city, practice }. Anything else (including a state's own unknown page) is null.
export function parseHubPath(path) {
  const seg = String(path || '').split('/').filter(Boolean);
  if (!seg.length || seg.length > 3) return null;
  const state = SLUG_STATE[seg[0]];
  if (!state) return null;
  if (seg.length === 1) return { state };
  const p2 = PRACTICE_BY_SLUG[seg[1]];
  if (seg.length === 2) return p2 ? { state, practice: p2.ct } : { state, city: seg[1] };
  const p3 = PRACTICE_BY_SLUG[seg[2]];
  return p3 && !p2 ? { state, city: seg[1], practice: p3.ct } : null;
}

export const hubPath = ({ state, city, practice }) => `/${STATE_SLUG[state]}${city ? `/${city}` : ''}${practice ? `/${PRACTICE[practice][0]}` : ''}`;

// Every live firm of a state, with only the fields a list needs.
export async function stateFirms(env, state) {
  const { results } = await env.DB.prepare(
    `SELECT slug, name, city, featured, rating, review_count AS reviews,
       json_extract(data, '$.caseTypes') AS ct, json_extract(data, '$.tags') AS tags, json_extract(data, '$.address') AS address, json_extract(data, '$.phone') AS phone,
       json_extract(data, '$.src') AS src, json_extract(data, '$.logoUrl') AS logoUrl, json_extract(data, '$.initials') AS initials
     FROM firms WHERE status = 'live' AND state = ?
     ORDER BY featured DESC, rating DESC, review_count DESC, name`
  ).bind(state).all();
  return results.map((r) => ({
    slug: r.slug, name: r.name, city: r.city, citySlug: citySlug(r.city), featured: !!r.featured, rating: SHOW_GOOGLE_RATINGS ? Number(r.rating) || 0 : 0, reviews: SHOW_GOOGLE_RATINGS ? Number(r.reviews) || 0 : 0,
    ct: parseList(r.ct), tags: parseList(r.tags), address: r.address || '', phone: r.phone || '', logo: r.src || r.logoUrl || '', initials: r.initials || '',
  }));
}

function parseList(s) { try { const a = JSON.parse(s || '[]'); return Array.isArray(a) ? a.filter((x) => typeof x === 'string') : []; } catch { return []; } }

// Cities with the number of firms, most firms first. The name shown is the spelling most firms use.
export function citiesOf(firms) {
  const m = new Map();
  for (const f of firms) {
    if (!f.citySlug) continue;
    const c = m.get(f.citySlug) || { slug: f.citySlug, n: 0, names: new Map() };
    c.n++; c.names.set(f.city, (c.names.get(f.city) || 0) + 1);
    m.set(f.citySlug, c);
  }
  return [...m.values()].map((c) => ({ slug: c.slug, n: c.n, name: [...c.names.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0] })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
}

// Practice areas with the number of firms that handle them, most first.
export function practiceCounts(firms) {
  const m = new Map();
  for (const f of firms) for (const ct of new Set(f.ct)) if (PRACTICE[ct]) m.set(ct, (m.get(ct) || 0) + 1);
  return [...m.entries()].map(([ct, n]) => ({ ct, n })).sort((a, b) => b.n - a.n || a.ct.localeCompare(b.ct));
}

// What a hub request resolves to: the page's firms plus the context lists, or null when there is nothing to show (a real 404).
export function resolveHub(spec, firms) {
  const cities = citiesOf(firms);
  let scope = firms, cityName = null;
  if (spec.city) {
    const c = cities.find((x) => x.slug === spec.city);
    if (!c) return null;
    cityName = c.name;
    scope = firms.filter((f) => f.citySlug === spec.city);
  }
  const inCity = scope;
  if (spec.practice) scope = scope.filter((f) => f.ct.includes(spec.practice));
  if (!scope.length) return null;
  return {
    spec, stateName: STATES[spec.state], cityName, firms: scope, total: scope.length, indexable: scope.length >= MIN_INDEXABLE,
    cities, practices: practiceCounts(inCity), nearby: spec.city ? cities.filter((c) => c.slug !== spec.city).slice(0, 12) : [],
  };
}

// Every page worth putting in the sitemap: states, cities, and practice pages with at least MIN_INDEXABLE firms.
export async function sitemapPaths(env) {
  const { results } = await env.DB.prepare(
    `SELECT f.state, f.city, ct.value AS ct, COUNT(*) AS n FROM firms f, json_each(f.data, '$.caseTypes') ct WHERE f.status = 'live' GROUP BY 1, 2, 3`
  ).all();
  const { results: all } = await env.DB.prepare("SELECT state, city, COUNT(*) AS n FROM firms WHERE status = 'live' GROUP BY 1, 2").all();
  const states = new Map(), cities = new Map(), spCount = new Map(), cpCount = new Map();
  const add = (map, key, n) => map.set(key, (map.get(key) || 0) + n);
  for (const r of all) {
    if (!STATE_SLUG[r.state] || !citySlug(r.city)) continue;
    add(states, r.state, r.n); add(cities, `${r.state}|${citySlug(r.city)}`, r.n);
  }
  for (const r of results) {
    if (!STATE_SLUG[r.state] || !citySlug(r.city) || !PRACTICE[r.ct]) continue;
    add(spCount, `${r.state}|${r.ct}`, r.n); add(cpCount, `${r.state}|${citySlug(r.city)}|${r.ct}`, r.n);
  }
  const out = [];
  for (const t of Object.values(TOPICS)) {
    out.push(topicPath(t));
    try { const { byState } = await topicFirms(env, t); for (const [s, n] of Object.entries(byState)) if (n >= MIN_INDEXABLE) out.push(topicPath(t, s)); } catch (err) { console.error('sitemap: states of a topic left out', t.slug, err); }
  }
  for (const [s, n] of states) if (n >= MIN_INDEXABLE) out.push(hubPath({ state: s }));
  for (const [k, n] of spCount) { if (n >= MIN_INDEXABLE) { const [state, practice] = k.split('|'); out.push(hubPath({ state, practice })); } }
  for (const [k, n] of cities) { if (n >= MIN_INDEXABLE) { const [state, city] = k.split('|'); out.push(hubPath({ state, city })); } }
  for (const [k, n] of cpCount) { if (n >= MIN_INDEXABLE) { const [state, city, practice] = k.split('|'); out.push(hubPath({ state, city, practice })); } }
  return out.sort();
}
