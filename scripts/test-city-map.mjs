// A city page with the map (/florida/miami = the Find page set to Miami, src/render/hub-map-page.js), the state-scoped firm list it starts from, and the plain page it falls back to.
// Part of `npm run check`.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { hubPage } from '../src/routes/hub-page.js';
import { renderCityMapPage } from '../src/render/hub-map-page.js';
import { resolveHub, stateFirms } from '../src/lib/hubs.js';

const FIND = readFileSync(new URL('../find-lawyers.html', import.meta.url), 'utf8');

const raw = new DatabaseSync(':memory:');
raw.exec(readFileSync(new URL('../migrations/0001_schema.sql', import.meta.url), 'utf8'));
raw.exec(readFileSync(new URL('../migrations/0011_news_picks.sql', import.meta.url), 'utf8'));
raw.exec("CREATE TRIGGER all_picked AFTER INSERT ON firm_posts BEGIN INSERT OR IGNORE INTO news_picks (post_id, points, topic, picked) VALUES (NEW.id, 60, 'court', 1); END"); // here every article is on LawDB News
// (the lawyers table is added further down, so the first checks also show a firm list is still served when it is missing)
class Stmt {
  constructor(sql) { this.sql = sql; this.args = []; }
  bind(...a) { this.args = a; return this; }
  all() { return { results: raw.prepare(this.sql).all(...this.args).map((r) => ({ ...r })) }; }
}
const DB = { prepare: (sql) => new Stmt(sql) };
const firm = (slug, name, city, st) => raw.prepare('INSERT INTO firms (slug, name, city, state, featured, data, status) VALUES (?,?,?,?,0,?,?)')
  .run(slug, name, city, st, JSON.stringify({ slug, name, city, state: st, caseTypes: ['family'], tags: ['family'], address: `1 Main St, ${city}, ${st} 33101`, phone: '+13055550100', src: '', initials: 'XX' }), 'live');
firm('a1', 'Alpha Family Law', 'Miami', 'FL');
firm('a2', 'Bravo Family Law', 'Miami', 'FL');
firm('a3', 'Charlie Law', 'Miami', 'FL');
firm('t1', 'Tango Law', 'Tampa', 'FL'); // a city with one firm: the page loads, stays out of search results
firm('x1', 'Evil </script><b>Law</b>', 'Miami', 'FL');

globalThis.caches = { default: { match: async () => undefined, put: async () => {} } };
const ctx = { waitUntil() {} };
const ok = (c, label) => { assert.ok(c, label); console.log('PASS ', label); };
const ASSETS = { fetch: async () => new Response(FIND, { status: 200, headers: { 'content-type': 'text/html' } }) };
const env = { DB, ASSETS, PUBLIC_CACHE_TTL: '0' };
const get = (path, e = env) => hubPage({ request: new Request('https://lawdb.ai' + path), env: e, ctx });

// ---- the city page
let res = await get('/florida/miami');
let html = await res.text();
ok(res.status === 200 && html.includes('id="results"') && html.includes('lawdb-map.js'), 'a city page is the Find page (map, list, search)');
ok(/<title>Miami, FL Lawyers &amp; Law Firms \| LawDB\.ai<\/title>/.test(html) && (html.match(/<title>/g) || []).length === 1, "its title is the city's, and there is only one");
ok(/<link rel="canonical" href="https:\/\/lawdb\.ai\/florida\/miami">/.test(html) && (html.match(/rel="canonical"/g) || []).length === 1, "its canonical address is the city page's, not the Find page's");
ok(!/<meta property="og:url" content="https:\/\/lawdb\.ai\/find-lawyers"/.test(html) && !/<meta name="description" content="Search law firms by city/.test(html) && /<meta name="description" content="4 law firms in Miami, Florida/.test(html) && /<meta property="og:url" content="https:\/\/lawdb\.ai\/florida\/miami"/.test(html), "the Find page's description and address are gone, the city's description and address are in");
ok((html.match(/application\/ld\+json/g) || []).length === 2 && /"@type":"BreadcrumbList"/.test(html) && /"@type":"CollectionPage"/.test(html) && !/"@type": "WebPage"/.test(html), "the page's structured data is the city's (breadcrumbs and the list of firms), not the Find page's");
ok(html.includes('<div class="city-hero"><h1>Find a Lawyer in Miami, Florida</h1></div>') && (html.match(/<h1[ >]/g) || []).length === 1 && (html.match(/property="og:image"/g) || []).length === 1, 'the heading above the map is "Find a Lawyer in Miami, Florida" (the map script styles it), and the page has one h1 and one share picture');
ok(html.includes('<script>var LAWDB_SCOPE = "FL";</script>') && html.indexOf('var LAWDB_SCOPE') < html.indexOf('lawdb-map.js'), "the page starts with Florida's firms only (LAWDB_SCOPE is set before the map script)");
ok(/var NAME = "Miami", ST = "FL";/.test(html) && /pageScriptsP\.then/.test(html) && /findCity\(NAME \+ ', ' \+ ST\)/.test(html) && /showResults\(true\)/.test(html), 'a script picks the city once the page scripts have run, without scrolling');
ok(/<section class="hb-main hb-below"><nav class="hb-crumb"/.test(html) && html.includes('href="/a1"') && html.includes('class="hb-list"') && !html.includes('Practice areas in') && !html.includes('About lawyers in'), 'under the map: the breadcrumb, and a link to every firm (for search engines)');
ok(/<details class="hb-fold"><summary><span>Law firms in Miami, Florida<\/span><small>\(4 firms\)<\/small>/.test(html) && !/<details[^>]*hb-fold[^>]* open/.test(html), 'the firm list is a closed row, not a long list on the page');
ok(html.indexOf('id="localNews"') > html.indexOf('id="results"') && html.indexOf('id="localNews"') < html.indexOf('class="hb-fold"') && html.includes('/local-news.js') && html.includes('/api/news-cards.css'), 'the news feed comes straight after the map, before those rows');
ok(!/(?:href|src)="(?!https?:|\/|#|data:|mailto:|tel:)/.test(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, (m) => m.match(/^<script\b[^>]*>/)[0] + '</script>')), 'every address in a tag is absolute (the page is a folder down from the Find page)');
ok(html.includes('href="${f.dirUrl}"') && !html.includes('href="/${f.dirUrl}"'), "the page's own script templates are left alone");
ok(html.includes('lawdb-map.css?v=') && /href="\/lawdb-map\.css/.test(html) && /src="\/lawdb-map\.js/.test(html) && /src="\/map-style\.js/.test(html), 'the map script, its style and the map look are loaded from the site root');
ok(!/home-map\.(js|css)/.test(html), "the home page's decorative map is not loaded");
ok(html.includes('.fyh,.fyh-stats{display:none!important}') && !/usmap|class="browse"|us-map\.svg/.test(html), "the Find page's own hero is hidden, and there is no US logo map or browse list");
ok(html.includes('google-adsense-account') && html.includes('adsbygoogle.js'), 'a city with enough firms keeps the ad code');
ok(!html.includes('<b>Law</b>') && !html.includes('Evil </script>') && html.includes('Evil &lt;/script&gt;'), 'a firm name with markup cannot break out of the page');

// ---- a city with too few firms is still there, out of search results and without ads
res = await get('/florida/tampa');
html = await res.text();
ok(res.status === 200 && /<meta name="robots" content="noindex,follow">/.test(html) && !html.includes('adsbygoogle') && !html.includes('google-adsense-account'), 'a thin city page: noindex, and no ad code');

// ---- other pages are the plain page; so is a city page when the Find page cannot be read
for (const p of ['/florida/family-lawyers', '/florida/miami/family-lawyers']) {
  html = await (await get(p)).text();
  ok(!html.includes('id="results"') && !html.includes('LAWDB_SCOPE'), `${p} is the plain page`);
}
html = await (await get('/florida/miami', { DB, PUBLIC_CACHE_TTL: '0' })).text();
ok(html.includes('class="hb-band"') && !html.includes('LAWDB_SCOPE'), 'with no Find page to build from, a city page is the plain page');
html = await (await get('/florida/miami', { DB, PUBLIC_CACHE_TTL: '0', ASSETS: { fetch: async () => new Response('', { status: 500 }) } })).text();
ok(html.includes('class="hb-band"'), 'and so it is when the Find page answers with an error');
ok(renderCityMapPage(resolveHub({ state: 'FL', city: 'miami' }, await stateFirms({ DB }, 'FL')), '<html><body>not the Find page</body></html>') === null, 'a page that is not the Find page gives nothing, so the plain page is served');

// ---- a state page: the same map, set to the state, with the news from its firms under it
{
  const post = (n, slug, title, hoursAgo, img) => raw.prepare('INSERT INTO firm_posts (firm_slug, guid, title, url, published_at, excerpt, image_url) VALUES (?,?,?,?,?,?,?)')
    .run(slug, 'g' + n, title, 'https://example.com/p' + n, new Date(Date.now() - hoursAgo * 3600e3).toISOString().slice(0, 19).replace('T', ' '), 'x', img);
  for (const slug of ['a1', 'a2', 'a3', 't1']) raw.prepare('INSERT OR IGNORE INTO firm_feeds (firm_slug, enabled, status) VALUES (?,1,?)').run(slug, 'ok');
  post(1, 'a1', 'What To Do After a Miami Car Crash', 5, 'https://example.com/img/one.jpg');
  post(2, 'a2', 'Divorce Mediation Explained', 30, 'https://example.com/img/two.jpg');
  post(3, 'a3', 'Understanding <b>Probate</b> in Florida', 60, 'https://example.com/img/three.jpg');
  post(4, 't1', 'Tenant Rights in Tampa', 90, 'https://example.com/img/four.jpg');
  res = await get('/florida');
  html = await res.text();
  ok(res.status === 200 && html.includes('id="results"') && html.includes('lawdb-map.js') && html.includes('var LAWDB_SCOPE = "FL"'), 'a state page is the Find page (map, list, search) limited to the state');
  ok(/<title>[^<]*Florida[^<]*<\/title>/.test(html) && (html.match(/<title>/g) || []).length === 1 && html.includes('<link rel="canonical" href="https://lawdb.ai/florida">'), "its title and canonical are the state's");
  ok(html.includes('<h1>Lawyers and law firms in Florida</h1>'), 'the heading is the state\'s, above the map');
  ok(/<details class="hb-fold hb-top"><summary><span>Browse lawyers by city in Florida<\/span><small>\(2 cities\)/.test(html) && html.includes('href="/florida/miami"'), 'a "browse by city" row opens the list of cities');
  ok(/selectedState = ST; selectedRegion = null; selectedCityName = null; showResults\(true\)/.test(html) && html.includes('var NAME = ""'), 'the page script picks the state, not a city');
  // four stories from four firms are not enough for a feed of their own, so it widens; the title says so
  ok(html.includes('<h2 id="lnH">News from lawyers in the United States</h2>') && html.includes('data-key="FL||"'), 'too few stories in the state: the feed widens to the country and says so');
  post(5, 'a1', 'Slip and Fall Claims', 100, 'https://example.com/img/five.jpg');
  html = await (await get('/florida')).text();
  ok(html.includes('<h2 id="lnH">News from lawyers in Florida</h2>') && /id="lnFeed" data-key="FL\|\|" data-next="">/.test(html), "the state's own news, with its first cards in the page");
  const cards = html.match(/<article class="lw-bc">[\s\S]*?<\/article>/g) || [];
  ok(cards.length === 5 && cards.every((c) => /class="lw-bc-img"/.test(c) && /class="lw-teaser"/.test(c) && /class="lw-by"/.test(c)), 'each story is a full card: firm, headline, picture and short description');
  ok(html.includes('Understanding &lt;b&gt;Probate&lt;/b&gt; in Florida') && html.includes('href="/news/a1/what-to-do-after-a-miami-car-crash-1" data-story'), 'headlines are escaped and open the story');
  ok(!html.includes('hb-news') && !html.includes('Practice areas in') && !html.includes('About lawyers in') && !/LawDB lists \d/.test(html), 'no small news box and no basic filler');
  // the news cannot take the page down
  const badNews = { ...env, DB: { prepare: (sql) => (/JOIN firm_posts/.test(sql) ? { all() { throw new Error('boom'); }, bind() { return this; } } : DB.prepare(sql)) } };
  const log = console.error; console.error = () => {};
  res = await get('/florida', badNews);
  console.error = log;
  html = await res.text();
  ok(res.status === 200 && html.includes('id="results"') && html.includes('<div class="lw-feed ln-feed" id="lnFeed"></div>'), 'if the news cannot be read the page is still served, and the browser asks again');
}

// ---- the Find page reads what a city page needs
ok(/firmsP = fetch\('\/firms_data\.json' \+ \(typeof LAWDB_SCOPE !== 'undefined' \? '\?state=' \+ encodeURIComponent\(LAWDB_SCOPE\) : ''\)\)/.test(FIND), "the Find page's script downloads only the state's firms on a city page");
ok(/function findCity\(query\)/.test(FIND) && /const m = q\.match\(\/,\\s\*\(\[a-z\]\{2\}\)\$\/\)/.test(FIND), '"Miami, FL" finds Miami (the state after the comma is read, not only Canadian provinces)');
ok(/typeof LAWDB_SCOPE !== 'undefined'\) return;/.test(FIND), 'the Find page does not open the "nearest firms" view for ?firm= on a city page (the map script selects the firm there)');

// ---- /firms_data.json?state=FL
const dyn = await import('../src/routes/dynamic.js');
const data = (q) => dyn.firmsJson({ request: new Request('https://lawdb.ai/firms_data.json' + q), env: { DB: { prepare: (sql) => ({ bind: (...a) => ({ all: () => ({ results: raw.prepare(sql).all(...a).map((r) => ({ ...r })) }) }), all: () => ({ results: raw.prepare(sql).all().map((r) => ({ ...r })) }) }) }, PUBLIC_CACHE_TTL: '0' }, ctx }).then((r) => r.json());
raw.prepare('INSERT INTO firms (slug, name, city, state, featured, data, status) VALUES (?,?,?,?,0,?,?)').run('o1', 'Oak Law', 'Austin', 'TX', JSON.stringify({ slug: 'o1', name: 'Oak Law', city: 'Austin', state: 'TX' }), 'live');
const all = await data(''), fl = await data('?state=FL'), tx = await data('?state=tx'), bad = await data('?state=ZZ');
ok(all.length === 6 && fl.length === 5 && fl.every((f) => f.state === 'FL') && tx.length === 1 && tx[0].slug === 'o1', '/firms_data.json is every firm; ?state=FL is Florida\'s only (any letter case)');
ok(bad.length === 6, 'an unknown state gives the whole list, not an empty one');

raw.exec(readFileSync(new URL('../migrations/0003_lawyers.sql', import.meta.url), 'utf8'));
// ---- lawyers in the search: f.lp on each firm lists the lawyers its Lawyers tab shows (a live lawyer with an approved photo, or on the Lawyer plan), at most ten, paying ones first
const lawyer = (slug, name, firm, o = {}) => raw.prepare('INSERT INTO lawyers (slug, name, title, city, state, firm_slug, photo_status, status, paid_until) VALUES (?,?,?,?,?,?,?,?,?)')
  .run(slug, name, o.title ?? null, 'Miami', 'FL', firm, o.photo ?? 'approved', o.status ?? 'live', o.paid ?? null);
lawyer('l1', 'Maria Gonzalez', 'a1', { title: 'Partner' });
lawyer('l2', 'Pending Person', 'a1', { photo: 'pending' });
lawyer('l3', 'Paid Person', 'a1', { photo: 'pending', paid: '2099-01-01 00:00:00' });
lawyer('l4', 'Hidden Person', 'a1', { status: 'hidden' });
lawyer('l5', 'Unlinked Person', null);
for (let i = 0; i < 12; i++) lawyer(`m${i}`, `Many Lawyer${i}`, 'a2');
const withLp = await data('?state=FL');
const a1 = withLp.find((f) => f.slug === 'a1'), a2 = withLp.find((f) => f.slug === 'a2'), a3 = withLp.find((f) => f.slug === 'a3');
ok(a1.lp && a1.lp.length === 2 && a1.lp[0].n === 'Paid Person' && a1.lp[0].a === 'lawyers/l3' && a1.lp[1].n === 'Maria Gonzalez' && a1.lp[1].t === 'Partner' && !('a' in a1.lp[1]), 'a firm lists the lawyers its tab shows: the paying one first with the address of their own page, then the others (no page); not a pending, hidden or unlinked one');
ok(a2.lp.length === 10 && !('lp' in a3), 'no more than ten per firm, and a firm with no lawyers has no lp');
ok(!JSON.stringify(withLp).includes('Pending Person') && !JSON.stringify(withLp).includes('Hidden Person') && !JSON.stringify(withLp).includes('Unlinked Person'), 'a lawyer the Lawyers tab does not show is not in the list');
const SUG = readFileSync(new URL('../suggest.js', import.meta.url), 'utf8'), MAP = readFileSync(new URL('../lawdb-map.js', import.meta.url), 'utf8');
ok(/E\.byPerson=function\(p\)/.test(SUG) && /h:page\|\|home\|\|f\.slug\+'\/lawyers'/.test(SUG), "the search box finds a lawyer by name (their own page, else their firm's Lawyers tab)");
ok(/kind: 'lawyer'/.test(MAP) && /if\(t\.href\)\{ location\.href = t\.href; return; \}/.test(MAP) && /t: \{ href: ROOT \+ h\.l\.h \}/.test(MAP), "the map's search box finds a lawyer by name too");

// the SPOTLIGHT (ported from lawdb.ca, 19 December 2026): the first five Basic firms of the list keep their name on the map at every zoom
ok(/var SPOT = 5;/.test(MAP) && /for\(var q = 0; q < view\.length && nSpot < SPOT; q\+\+\)\{ if\(!view\[q\]\.featured\)/.test(MAP), 'the spotlight is the first five Basic (non-Featured) firms of the list, in list order, so it follows the sort');
ok(/\(f\.featured \? ft : spot\[i\] \? tp : b\)\.push/.test(MAP) && /getSource\('firms-top'\)\.setData\(fc\(tp\)\)/.test(MAP) && /addSource\('firms-top', \{ type: 'geojson', data: empty \}\)/.test(MAP), 'a spotlight firm leaves the clustered source, so a bubble never swallows it');
ok(/id: 'firm-top-pin'/.test(MAP) && /labelLayer\('firm-top-label', 'firms-top', false, null, \{ two: true, sub: 'rate', min: 8/.test(MAP) && /'gm-pin-top': \[1\.15, '#c9a050'\]/.test(MAP), 'a spotlight firm has a larger gold circle and a name from zoom 8');
ok(/rate: f\.rating > 0 \? [^;]*: firmArea\(f\)/.test(MAP), "with ratings hidden the spotlight's second line is the firm's area, never a rating");
ok(/'firm-top-pin', 'firm-top-label'/.test(MAP) && /querySourceFeatures\('firms-top'\)/.test(MAP), 'a tap on a spotlight name or pin picks the firm, and a bubble under a spotlight pin is hidden');
ok(/lawdb-map\.js\?v=20/.test(FIND), 'the Find page loads the new map script version');

console.log('\ncity map page checks passed');
