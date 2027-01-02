// The news under the map (src/routes/home-news.js localNews, /local-news.js) and the map bubbles that must not blink (/lawdb-map.js):  node --no-warnings scripts/test-local-news.mjs
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { localNews, localNewsApi, newsCardsCss, newsCardsJs } from '../src/routes/home-news.js';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };
const raw = new DatabaseSync(':memory:');
raw.exec(readFileSync('migrations/0001_schema.sql', 'utf8'));
raw.exec(readFileSync('migrations/0011_news_picks.sql', 'utf8'));
raw.exec("CREATE TRIGGER all_picked AFTER INSERT ON firm_posts BEGIN INSERT OR IGNORE INTO news_picks (post_id, points, topic, picked) VALUES (NEW.id, 60, 'court', 1); END"); // here every article is on LawDB News; which ones are is tested in test-news-picks.mjs
class Stmt { constructor(s) { this.s = s; this.a = []; } bind(...a) { this.a = a; return this; } all() { return { results: raw.prepare(this.s).all(...this.a).map((r) => ({ ...r })) }; } }
const env = { DB: { prepare: (s) => new Stmt(s) }, PUBLIC_CACHE_TTL: '0' };
let n = 0;
const firm = (slug, city, state, ct, posts) => {
  raw.prepare("INSERT INTO firms (slug, name, city, state, featured, data, status) VALUES (?,?,?,?,0,?,'live')").run(slug, slug, city, state, JSON.stringify({ name: `Firm ${slug}`, website: `https://${slug}.example`, caseTypes: ct }));
  raw.prepare("INSERT INTO firm_feeds (firm_slug, enabled, status) VALUES (?,1,'ok')").run(slug);
  for (let i = 0; i < posts; i++) { n++; raw.prepare("INSERT INTO firm_posts (firm_slug, guid, title, url, published_at, excerpt, image_url) VALUES (?,?,?,?,datetime('now', ?),?,?)").run(slug, 'g' + n, `Story ${n}`, `https://${slug}.example/${n}`, `-${n} hours`, 'A short description of the story.', `https://${slug}.example/${n}.jpg`); }
};
for (const s of ['m1', 'm2', 'm3', 'm4']) firm(s, 'Miami', 'FL', s === 'm4' ? ['family'] : ['injury'], 8);
firm('t1', 'Tampa', 'FL', ['injury'], 8);
firm('x1', 'Austin', 'TX', ['injury'], 8); firm('x2', 'Dallas', 'TX', ['family'], 8);

const firmsOf = (html) => [...html.matchAll(/<span class="lw-by"><a href="\/([^"]+)"/g)].map((m) => m[1]);
const all = async (q) => { let out = [], offset = 0, r; do { r = await localNews(env, { ...q, offset }); out = out.concat(firmsOf(r.html)); offset = r.next; } while (offset !== null); return { ...r, firms: out }; };

let r = await all({ state: 'FL', city: 'Miami' });
ok(r.title === 'News from lawyers in Miami, FL' && r.firms.length === 24 && r.firms.every((f) => f[0] === 'm'), 'a city: only its firms, up to six stories each');
r = await all({ state: 'FL', type: 'injury' });
ok(r.title === 'News from personal injury lawyers in Florida' && r.firms.length === 24 && !r.firms.includes('m4') && r.firms.includes('t1'), 'a state and a practice area: only personal injury firms in Florida');
for (const q of [{ state: 'FL' }, { state: 'FL', city: 'Miami' }, { state: 'FL', type: 'injury' }, {}, { state: 'TX' }]) {
  r = await all(q);
  ok(r.firms.length > 0 && r.firms.length === r.total && r.firms.every((f, i) => !i || f !== r.firms[i - 1]), `no firm twice in a row, and paging gives every story once: ${JSON.stringify(q)} (${r.total})`);
}
r = await all({ state: 'FL', city: 'Tampa' });
ok(r.title === 'News from lawyers in Florida', 'a city with one firm widens to its state, and the title says so');
r = await all({ state: 'TX' });
ok(r.title === 'News from lawyers in the United States', 'a state with two firms widens to the country');
r = await localNews(env, { state: 'ZZ', type: 'nonsense' });
ok(r.title === 'News from lawyers in the United States' && r.next === 15, 'an unknown state or area is ignored; 15 stories at a time');
const api = async (q) => (await localNewsApi({ request: new Request('https://lawdb.ai/api/local-news' + q), env, exec() {} })).json();
ok((await api('?state=fl&city=MIAMI&offset=15')).html.length > 0 && (await api('?offset=-5')).next === 15 && (await api('?offset=99999')).html === '', 'the API takes any letter case and survives odd offsets');
const css = await newsCardsCss().text(), cardJs = await newsCardsJs().text();
ok(css.includes('.lw-feed .lw-bc') && css.includes('.st-dlg') && !css.includes('<'), 'the card styles are served as plain CSS');
new vm.Script(cardJs);
ok(cardJs.includes('story-dlg'), 'the story window script parses');

// ---- the page
const find = readFileSync('find-lawyers.html', 'utf8');
ok(!/usmap|us-map\.svg|home-map|browseH|Browse lawyers by state/.test(find) && find.includes('id="localNews"'), 'the Find page has the news where the US logo map and the "Lawyers in Florida" lists were');
const feedCss = readFileSync('local-news.css', 'utf8');
ok(!/#(fffdf8|f4ecd8|fbf3dc|fffaf0|f7f1e0)\b/i.test(feedCss) && /aspect-ratio:4\/3/.test(feedCss), 'big pictures, and no cream');

// ---- the browser script, against a small fake page
const el = (id) => ({ id, attrs: {}, html: '', hidden: false, textContent: '', on: {}, classList: { add() {}, remove() {} }, getAttribute(k) { return this.attrs[k] ?? null; }, addEventListener(t, f) { this.on[t] = f; },
  set innerHTML(v) { this.html = v; }, get innerHTML() { return this.html; }, insertAdjacentHTML(_, v) { this.html += v; }, get firstChild() { return this.html ? {} : null; } });
const els = Object.fromEntries(['localNews', 'lnH', 'lnFeed', 'lnMore', 'lnMsg', 'lnEnd'].map((id) => [id, el(id)]));
const calls = []; let io;
const win = {}; const ctx = vm.createContext({ window: win, URLSearchParams, Promise, selectedState: 'FL', selectedCityName: null, selectedCase: null, selectedNear: null,
  document: { getElementById: (id) => els[id] }, IntersectionObserver: class { constructor(f) { io = f; } observe() {} },
  fetch: (u) => new Promise((res) => calls.push({ u, done: (d) => { res({ ok: true, json: async () => d }); return new Promise((r2) => setTimeout(r2, 5)); } })) });
win.IntersectionObserver = ctx.IntersectionObserver;
vm.runInContext(readFileSync('local-news.js', 'utf8'), ctx);
ok(calls.length === 0, 'nothing is fetched before the reader is near the feed');
io([{ isIntersecting: true }]);
ok(calls.length === 1 && calls[0].u.includes('state=FL') && calls[0].u.includes('offset=0'), 'near the feed: the first stories of the place that is picked');
ctx.selectedCase = 'injury'; win.lawdbLocalNews.sync();
ok(calls.length === 2 && calls[1].u.includes('type=injury'), 'picking a practice area starts the feed again for it');
io([{ isIntersecting: false }]);
await calls[1].done({ html: '<article>new</article>', next: 15, title: 'News from personal injury lawyers in Florida' });
await calls[0].done({ html: '<article>old</article>', next: 15, title: 'News from lawyers in Florida' });
ok(els.lnFeed.html === '<article>new</article>' && els.lnH.textContent === 'News from personal injury lawyers in Florida', 'a late answer for the earlier choice is thrown away');
win.lawdbLocalNews.sync(); win.lawdbLocalNews.sync();
ok(calls.length === 2, 'sorting or filtering the list does not fetch the news again');
io([{ isIntersecting: true }]);
ok(calls.length === 3 && calls[2].u.includes('offset=15'), 'scrolling on brings the next stories');
await calls[2].done({ html: '<article>more</article>', next: null, title: 'x' });
ok(els.lnFeed.html === '<article>new</article><article>more</article>' && els.lnMore.hidden && /caught up/.test(els.lnMsg.textContent), 'they are added below, and the end says so');

// ---- the numbered bubbles on the map: hiding one must not make it come back (it blinked for ever)
const mapJs = readFileSync('lawdb-map.js', 'utf8');
const fnSrc = mapJs.slice(mapJs.indexOf("var CL_LAYERS = ['firm-cluster-halo'"), mapJs.indexOf("map.on('idle', hideOverlaps)"));
const runMap = (feat, tops, clusters) => {
  const filters = {}; let sets = 0;
  const f = (x, y, properties) => ({ geometry: { coordinates: [x, y] }, properties });
  const src = { firms: clusters.map(([id, x, y]) => f(x, y, { cluster_id: id, point_count: 9 })), 'firms-feat': feat.map(([x, y]) => f(x, y, {})), 'firms-top': tops.map(([i, x, y]) => f(x, y, { idx: i })) };
  const c = vm.createContext({ LABELS: {}, hideSelLabel() {}, map: { project: ([x, y]) => ({ x, y }), querySourceFeatures: (s) => src[s], setFilter(id, v) { filters[id] = JSON.stringify(v); sets++; } } });
  vm.runInContext(fnSrc + 'this.go = hideOverlaps;', c);
  c.go(); const after = sets; for (let i = 0; i < 20; i++) c.go();
  return { filters, again: sets - after };
};
let m = runMap([[100, 100]], [[7, 300, 300], [8, 900, 900]], [[1, 105, 95], [2, 310, 290], [3, 600, 600]]);
ok(m.again === 0, 'the map settles: checking again changes nothing');
ok(/\[1\]/.test(m.filters['firm-cluster']) && /\[7\]/.test(m.filters['firm-top-pin']), 'a bubble under a Featured pin is hidden; a named pin on a bubble gives way to the bubble');
ok(!/queryRenderedFeatures\(\{ layers: \['firm-cluster'\]/.test(mapJs), 'the bubbles are read from the data, not from what is drawn');

console.log(bad ? `\n${bad} check(s) FAILED` : '\nlocal news and map bubbles: all checks passed');
process.exit(bad ? 1 : 0);
