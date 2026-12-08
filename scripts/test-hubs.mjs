// State, city and practice landing pages: address parsing, what each page says, which ones are indexed, the sitemap and the 404s. Part of `npm run check`.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { parseHubPath, hubPath, citySlug, resolveHub, stateFirms, MIN_INDEXABLE } from '../src/lib/hubs.js';
import { hubPage, hubSitemap } from '../src/routes/hub-page.js';
import { renderHubPage } from '../src/render/hub-page.js';
import { isFirmRoot } from '../src/lib/reserved-paths.js';

// ---- addresses
assert.deepEqual(parseHubPath('/florida'), { state: 'FL' });
assert.deepEqual(parseHubPath('/florida/miami'), { state: 'FL', city: 'miami' });
assert.deepEqual(parseHubPath('/florida/family-lawyers'), { state: 'FL', practice: 'family' });
assert.deepEqual(parseHubPath('/florida/miami/family-lawyers'), { state: 'FL', city: 'miami', practice: 'family' });
assert.equal(parseHubPath('/smithlaw'), null);
assert.equal(parseHubPath('/florida/miami/family-lawyers/x'), null);
assert.equal(parseHubPath('/florida/family-lawyers/criminal-defense-lawyers'), null);
assert.equal(parseHubPath('/'), null);
assert.equal(hubPath({ state: 'NY', city: 'new-york', practice: 'wills' }), '/new-york/new-york/wills-estate-lawyers');
assert.equal(isFirmRoot('/florida/miami'), false);
assert.equal(citySlug('St. Petersburg'), 'st-petersburg');
assert.equal(citySlug('Saint Petersburg'), 'st-petersburg', 'one city, two spellings');
assert.equal(citySlug('Fort Lauderdale'), 'fort-lauderdale');
assert.equal(citySlug('Cañon City'), 'canon-city');

// ---- a D1-shaped wrapper over node:sqlite
const raw = new DatabaseSync(':memory:');
raw.exec(readFileSync(new URL('../migrations/0001_schema.sql', import.meta.url), 'utf8'));
class Stmt {
  constructor(sql) { this.sql = sql; this.args = []; }
  bind(...a) { this.args = a; return this; }
  all() { return { results: raw.prepare(this.sql).all(...this.args).map((r) => ({ ...r })) }; }
}
const env = { DB: { prepare: (sql) => new Stmt(sql) }, PUBLIC_CACHE_TTL: '0' };
const cache = { match: async () => undefined, put: async () => {} };
globalThis.caches = { default: cache };
const ctx = { waitUntil() {} };
const firm = (slug, name, city, st, { types = ['family'], tags, featured = 0, status = 'live', logo = '' } = {}) => raw.prepare('INSERT INTO firms (slug, name, city, state, featured, data, status) VALUES (?,?,?,?,?,?,?)')
  .run(slug, name, city, st, featured, JSON.stringify({ slug, name, city, state: st, caseTypes: types, tags: tags || types, address: `1 Main St, ${city}, ${st} 33101`, phone: '+13055550100', src: logo, initials: name.slice(0, 2) }), status);
firm('a1', 'Alpha Family Law', 'Miami', 'FL', { types: ['family', 'wills'], featured: 1 });
firm('a2', 'Bravo Family Law', 'Miami', 'FL', { types: ['family'] });
firm('a3', 'Charlie Injury', 'Miami', 'FL', { types: ['injury'] });
firm('a4', 'Delta <b>Law</b>', 'Miami', 'FL', { types: ['family'], logo: 'https://example.com/logo.png' });
firm('a5', 'Echo Law', 'St. Petersburg', 'FL', { types: ['family'] });
firm('a6', 'Foxtrot Law', 'Saint Petersburg', 'FL', { types: ['family'] });
firm('a7', 'Golf Law', 'Saint Petersburg', 'FL', { types: ['injury'] });
firm('a8', 'Hotel Law', 'Tampa', 'FL', { types: ['business'] });
firm('a9', 'Hidden Law', 'Miami', 'FL', { types: ['family'], status: 'draft' });
firm('b1', 'India Law', 'Austin', 'TX', { types: ['family'] });
firm('b2', 'Juliet Law', 'Austin', 'TX', { types: ['family'] });

const get = async (path) => hubPage({ request: new Request('https://lawdb.ai' + path), env, ctx });

// ---- state hub
let res = await get('/florida');
assert.equal(res.status, 200);
let html = await res.text();
assert.doesNotMatch(html, /(?:href|src)="\.\.\//, 'no relative links on a page three folders deep');
assert.match(html, /<title>Florida Lawyers &amp; Law Firms \| LawDB\.ai<\/title>/);
assert.match(html, /rel="canonical" href="https:\/\/lawdb\.ai\/florida"/);
assert.doesNotMatch(html, /name="robots"/, 'a state with enough firms is indexable');
assert.match(html, /<h1>Lawyers and law firms in Florida<\/h1>/);
assert.match(html, /8 law firms in Florida, across 3 cities/, 'draft firms are not counted; the two St. Petersburg spellings are one city');
assert.doesNotMatch(html, /Hidden Law/);
assert.match(html, /href="\/florida\/miami"/);
assert.match(html, /href="\/florida\/st-petersburg"/);
assert.match(html, /href="\/florida\/family-lawyers"/);
assert.match(html, /"@type":"BreadcrumbList"/);
assert.match(html, /"@type":"ItemList"/);
assert.doesNotMatch(html, /Delta <b>/, 'firm names are escaped');
assert.match(html, /Delta &lt;b&gt;Law&lt;\/b&gt;/);

// ---- city hub
res = await get('/florida/miami');
html = await res.text();
assert.equal(res.status, 200);
assert.match(html, /<title>Miami, FL Lawyers &amp; Law Firms \| LawDB\.ai<\/title>/);
assert.match(html, /4 law firms in Miami, Florida/);
assert.ok(html.indexOf('Alpha Family Law') < html.indexOf('Bravo Family Law'), 'Featured firms come first');
assert.match(html, /<img src="https:\/\/example\.com\/logo\.png"[^>]*referrerpolicy="no-referrer"/);
assert.match(html, /href="\/florida\/miami\/family-lawyers"/);
assert.match(html, /href="\/florida\/tampa"/, 'other cities are linked');
assert.doesNotMatch(html, /name="robots"/);

// the merged spelling answers on the merged slug, and the page lists both spellings' firms
res = await get('/florida/st-petersburg');
html = await res.text();
assert.equal(res.status, 200);
assert.match(html, /Echo Law/); assert.match(html, /Foxtrot Law/); assert.match(html, /Golf Law/);

// ---- practice pages
res = await get('/florida/family-lawyers');
html = await res.text();
assert.match(html, /<title>Family Law Lawyers in Florida \| LawDB\.ai<\/title>/);
assert.match(html, /5 law firms in Florida that handle family law matters/);
assert.doesNotMatch(html, /Charlie Injury/, 'only family firms');
res = await get('/florida/miami/family-lawyers');
html = await res.text();
assert.match(html, /3 law firms in Miami, Florida/);
assert.match(html, /<link rel="canonical" href="https:\/\/lawdb\.ai\/florida\/miami\/family-lawyers">/);

// ---- thin pages load but are not indexed
res = await get('/florida/tampa');
html = await res.text();
assert.equal(res.status, 200);
assert.match(html, /<meta name="robots" content="noindex,follow">/, `fewer than ${MIN_INDEXABLE} firms: noindex`);
html = await (await get('/texas')).text();
assert.match(html, /name="robots" content="noindex,follow"/);

// ---- nothing to show is a 404
for (const p of ['/florida/nowhere', '/florida/tampa/family-lawyers', '/florida/immigration-lawyers', '/alaska', '/florida/miami/immigration-lawyers']) {
  res = await get(p); assert.equal(res.status, 404, `${p} is a 404`);
}
assert.match(await (await get('/florida/nowhere')).text(), /noindex/);

// ---- sitemap: only pages with enough firms
res = await hubSitemap({ request: new Request('https://lawdb.ai/sitemap-hubs.xml'), env });
const xml = await res.text();
assert.match(xml, /<loc>https:\/\/lawdb\.ai\/florida<\/loc>/);
assert.match(xml, /<loc>https:\/\/lawdb\.ai\/florida\/miami<\/loc>/);
assert.match(xml, /<loc>https:\/\/lawdb\.ai\/florida\/st-petersburg<\/loc>/);
assert.match(xml, /<loc>https:\/\/lawdb\.ai\/florida\/miami\/family-lawyers<\/loc>/);
assert.match(xml, /<loc>https:\/\/lawdb\.ai\/florida\/family-lawyers<\/loc>/);
assert.doesNotMatch(xml, /\/florida\/tampa/, 'one firm is not worth indexing');
assert.doesNotMatch(xml, /\/texas/, 'two firms is not worth indexing');
assert.doesNotMatch(xml, /miami\/wills/, 'one wills firm');

// ---- title and description lengths on a long name
const long = resolveHub({ state: 'FL', city: 'fort-lauderdale', practice: 'wills' }, [1, 2, 3].map((i) => ({ slug: `x${i}`, name: `X${i}`, city: 'Fort Lauderdale', citySlug: 'fort-lauderdale', ct: ['wills'], tags: [], featured: false })));
const lh = renderHubPage(long);
const title = /<title>([^<]*)<\/title>/.exec(lh)[1];
assert.ok(title.length <= 65, `title too long (${title.length}): ${title}`);
assert.ok(/name="description" content="([^"]*)"/.exec(lh)[1].length <= 160, 'description too long');
// ---- scale: with caching on, many pages of one state share one database read, and a second visit to a page reads none
{
  let reads = 0;
  const counted = { DB: { prepare: (sql) => { if (/FROM firms WHERE status = 'live' AND state = \?/.test(sql)) reads++; return new Stmt(sql); } }, HUB_CACHE_TTL: '3600' };
  const store = new Map();
  globalThis.caches = { default: { match: async (k) => store.get(k.url)?.clone(), put: async (k, v) => { store.set(k.url, v); } } };
  const waits = []; const c2 = { waitUntil: (p) => waits.push(p) };
  for (const p of ['/florida', '/florida/miami', '/florida/family-lawyers', '/florida/miami/family-lawyers']) {
    const r = await hubPage({ request: new Request('https://lawdb.ai' + p), env: counted, ctx: c2 });
    assert.equal(r.status, 200, p);
    assert.match(r.headers.get('cache-control'), /max-age=3600/);
  }
  await Promise.all(waits);
  assert.equal(reads, 1, 'four pages of one state, one query');
  await hubPage({ request: new Request('https://lawdb.ai/florida/miami'), env: counted, ctx: c2 });
  assert.equal(reads, 1, 'a repeat visit is served from the edge cache');
  globalThis.caches = { default: cache };
}
console.log('hubs: ok');
