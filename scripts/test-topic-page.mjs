// The pages about one kind of case (src/topics, /truck-accident-lawyers):  node --no-warnings scripts/test-topic-page.mjs
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, existsSync } from 'node:fs';
import worker from '../src/worker.js';
import { TOPICS, parseTopicPath } from '../src/topics/index.js';
import { STATE_RULES, BLAME } from '../src/lib/state-rules.js';
import { LICENCE } from '../src/lib/licence-deadlines.js';
import { STATES } from '../src/lib/us.js';
import { isReserved } from '../src/lib/reserved-paths.js';
import { metaFromAbout, firmTitle } from '../src/render/firm-page.js';
import { sitemapPaths } from '../src/lib/hubs.js';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };
const raw = new DatabaseSync(':memory:');
for (const f of ['0001_schema.sql', '0003_lawyers.sql']) raw.exec(readFileSync(new URL(`../migrations/${f}`, import.meta.url), 'utf8'));
class Stmt { constructor(s) { this.s = s; this.a = []; } bind(...a) { this.a = a; return this; } async all() { return { results: raw.prepare(this.s).all(...this.a).map((r) => ({ ...r })) }; } async first() { return raw.prepare(this.s).get(...this.a) ?? null; } }
const env = { DB: { prepare: (s) => new Stmt(s) }, PUBLIC_CACHE_TTL: '0', ASSETS: { fetch: async () => new Response('', { status: 404 }) } };
globalThis.caches = { default: { match: async () => undefined, put: async () => {} } };
const firm = (slug, name, state, { types = ['injury'], featured = 0, status = 'live', feed = 1 } = {}) => {
  raw.prepare('INSERT INTO firms (slug, name, city, state, featured, data, status) VALUES (?,?,?,?,?,?,?)').run(slug, name, 'Springfield', state, featured, JSON.stringify({ name, city: 'Springfield', state, caseTypes: types, phone: '+12175550100', initials: 'AB' }), status);
  raw.prepare('INSERT INTO firm_feeds (firm_slug, enabled) VALUES (?, ?)').run(slug, feed);
};
let id = 100;
const post = (slug, title, at = '2026-12-01 00:00:00', pid = ++id) => raw.prepare("INSERT INTO firm_posts (id, firm_slug, guid, title, url, published_at, excerpt) VALUES (?,?,?,?,?,?,'')").run(pid, slug, String(pid), title, `https://${slug}.example/${pid}`, at);
firm('one', 'One & <b>Sons</b>', 'TX'); post('one', 'Who Pays When a Truck Jackknifes?');
firm('many', 'Many Law', 'TX'); for (const t of ['Truck Logs Explained', 'Truck Brakes and the Law', 'Truck logs explained', 'What a Tractor-Trailer Weighs']) post('many', t);
firm('gold', 'Gold Law', 'TX', { featured: 1 }); post('gold', 'Semi-Truck Blind Spots', '2026-01-01 00:00:00');
firm('ohio', 'Ohio Law', 'OH'); post('ohio', 'Hit by an 18-Wheeler in Ohio');
firm('food', 'Food Law', 'TX'); post('food', 'Starting a Food Truck');
firm('div', 'Divorce Law', 'TX', { types: ['family'] }); post('div', 'Truck Drivers and Custody');
firm('gone', 'Gone Law', 'TX', { status: 'hidden' }); post('gone', 'Truck Crash Evidence');
firm('off', 'Off Law', 'TX', { feed: 0 }); post('off', 'Truck Crash Evidence');
firm('moved', 'Moved Law', 'AZ'); raw.prepare("UPDATE firms SET data = json_set(data, '$.website', 'https://moved.example') WHERE slug = 'moved'").run(); raw.prepare("UPDATE firms SET data = json_set(data, '$.website', 'https://www.ohio.example/') WHERE slug = 'ohio'").run();
raw.prepare("INSERT INTO firm_posts (id, firm_slug, guid, title, url, published_at, excerpt) VALUES (90,'moved','90','Hit by an 18-Wheeler in Ohio','https://ohio.example/101','2026-12-01 00:00:00','')").run();
post('ohio', 'One Dead After Semi-Truck Crash on I-70 in Columbus');
post('one', 'Something Fell Off a Truck', '2026-12-02 00:00:00', 1333041); post('gone', 'Spoliation in Truck Cases', '2026-12-02 00:00:00', 367712);

const get = async (p) => { const r = await worker.fetch(new Request(`https://lawdb.ai${p}`), env, { waitUntil() {} }); return { r, t: await r.text() }; };
const names = (h) => [...h.matchAll(/class="tp-name" href="\/([a-z]+)"/g)].map((m) => m[1]).join();
const page = await get('/truck-accident-lawyers');
ok(page.r.status === 200 && /<h1>Truck accident lawyers<\/h1>/.test(page.t) && page.t.includes('<link rel="canonical" href="https://lawdb.ai/truck-accident-lawyers">') && page.t.includes('<svg viewBox'), 'the page is served at its address, with its drawing');
ok(names(page.t) === 'gold,many,ohio' && page.t.includes('4 firms in 2 states'), `the first look: Featured first, then one firm from each state (${names(page.t)})`);
const go = await get('/truck-accident-lawyers/texas');
ok(go.r.status === 301 && go.r.headers.get('location') === 'https://lawdb.ai/truck-accident-lawyers?in=TX#firms', 'a state’s old page leads to the one page, opened at that state');
const tx = await get('/truck-accident-lawyers?in=tx');
ok(names(tx.t) === 'gold,many,one' && tx.t.includes('<span id="tp-in"> in Texas</span>') && tx.t.includes('canonical" href="https://lawdb.ai/truck-accident-lawyers"') && tx.t.includes('id="clock"'), `one state: its injury firms that wrote about trucks; no food trucks, divorce firms, hidden firms or firms whose articles are switched off; search engines are given the one address (${names(tx.t)})`);
ok((await get('/truck-accident-lawyers?state=TX')).r.status === 200, 'an old link with ?state= opens and is never sent round in a circle');
ok(JSON.parse((await get('/truck-accident-lawyers?in=AZ&partial=1')).t).html === '' && !JSON.parse((await get('/truck-accident-lawyers?in=OH&partial=1')).t).html.includes('One Dead'), 'a listing that forwards to another firm’s site is left out, and a local crash report does not count');
ok(tx.t.includes('3 articles on truck crashes') && tx.t.includes('One &amp; &lt;b&gt;Sons') && !tx.t.includes('<b>Sons'), 'the same headline twice counts once, and a name is escaped');
ok(tx.t.includes('<b>2 years</b>') && tx.t.includes('§ 16.003'), 'the state’s own rules are on the page without JavaScript');
const part = JSON.parse((await get('/truck-accident-lawyers?in=VT&partial=1')).t);
ok(part.html === '' && part.line.includes('/vermont/personal-injury-lawyers'), 'a state with none says so and points to its injury firms');
ok(names((await get('/truck-accident-lawyers?in=%3Cscript%3E')).t) === names(page.t), 'a state that is not one is ignored');
const map = await sitemapPaths(env);
ok(!map.some((p) => /-lawyers\/[a-z-]+$/.test(p) && Object.keys(TOPICS).includes(p.split('/')[1])) && Object.keys(TOPICS).every((k) => map.includes(`/${k}`)), 'the sitemap has one address for each topic, none for its states');
ok([page, tx].every(({ t }) => (t.match(/<h1[ >]/g) || []).length === 1 && /<title>[^<]{20,65}<\/title>/.test(t) && /name="description" content="[^"]{70,175}"/.test(t) && [...t.matchAll(/ld\+json">([\s\S]*?)<\/script>/g)].every((m) => JSON.parse(m[1])['@type'])), 'one h1, a title and a description that fit, and structured data that parses');
ok((await get('/texas/personal-injury-lawyers')).t.includes('href="/truck-accident-lawyers?in=TX#firms"') && (await get('/news/many/what-a-tractor-trailer-weighs-105')).t.includes('href="/truck-accident-lawyers?in=TX#firms"'), 'the state’s injury page and truck stories link to it');
ok(!parseTopicPath('/truck-accident-lawyers/narnia') && !parseTopicPath('/truck-accident-lawyers/texas/x') && !parseTopicPath('/toString'), 'nothing else under the address is a page');
ok(page.t.includes('/news/one/something-fell-off-a-truck-1333041') && !page.t.includes('spoliation-in-truck-cases'), 'chosen articles show while they and their firm are live');
ok((await sitemapPaths(env)).includes('/truck-accident-lawyers') && readFileSync(new URL('../personal-injury-lawyers.html', import.meta.url), 'utf8').includes('href="/truck-accident-lawyers"'), 'it is in the sitemap and linked from Personal injury');

// what a firm's page says in search results
ok(metaFromAbout('Keller Law is a personal injury law firm in Albuquerque, New Mexico, founded by George S. Keller in 1990. It is small.') === 'Keller Law is a personal injury law firm in Albuquerque, New Mexico, founded by George S. Keller in 1990. It is small.', 'an initial does not end the sentence');
const long = metaFromAbout(`Based in Ocala, Florida, Dean Law is a law firm ${'that helps owners, buyers and '.repeat(8)}sellers.`);
ok(long.length <= 155 && /[a-z]…$/.test(long) && !/ (?:and|that)…$/.test(long) && metaFromAbout('Short.') === '', 'a long opening is cut at a word');
ok(firmTitle({ name: 'Dean Law | Best Lawyers', city: 'Ocala', state: 'FL', caseTypes: ['injury', 'family'], about: 'Dean Law is a real estate law firm in Ocala.' }) === 'Dean Law | Real Estate Lawyers in Ocala, FL | LawDB' && firmTitle({ name: 'Dean Law', city: 'Ocala', state: 'FL', caseTypes: ['family'] }) === 'Dean Law | Family Lawyers in Ocala, FL | LawDB', 'the title names the kind of lawyer');

// every topic
ok(Object.keys(STATES).every((s) => { const r = STATE_RULES[s]; return r && r[0] >= 1 && r[0] <= 6 && r[1].length > 5 && BLAME[r[2]]; }) && Object.keys(STATE_RULES).length === 51, 'all 50 states and D.C. have a deadline, its statute and a blame rule');
for (const t of Object.values(TOPICS)) {
  ok(isReserved(t.slug) && existsSync(new URL(`..${t.image}`, import.meta.url)) && t.description.length <= 158 && t.title.length <= 70, `${t.slug}: reserved, has a share picture, title and description fit`);
  const words = JSON.stringify({ ...t, art: '' });
  const hit = /—|navigat\w+ the|it is important to|it’s important to|crucial|comprehensive|compassionate|experienced (?:attorney|lawyer)|look no further|maximum compensation|\bbest (?:lawyer|attorney|law)|guarantee|don't hesitate|in today's/i.exec(words);
  ok(!hit, `${t.slug}: no stock phrases and nothing a state bar would stop${hit ? ` (found "${hit[0]}")` : ''}`);
  ok(t.points.every((p) => p.x > 0 && p.x < 100 && p.y > 0 && p.y < 100) && [...t.points.flatMap((p) => p.src), ...(t.clock || []).map((c) => c.src).filter(Boolean), t.aside.src, ...(t.lookup ? [t.lookup.fact[2]] : []), ...(t.facts ? t.facts.items.map((f) => f[2]).filter(Boolean) : [])].every((s) => /^https:\/\//.test(s[1])) && (t.clock || []).every((c) => !c.n || c.src), `${t.slug}: every time limit names its rule`);
}
// car accidents and DUI
firm('crim', 'Crim Law', 'TX', { types: ['criminal'] }); post('crim', 'What a First DWI Costs in Texas'); post('crim', 'Hit by a Drunk Driver? Your DWI Claim');
post('one', 'Who Pays After a Car Accident?'); post('food', 'Car Accident With a Semi Truck');
const carPage = await get('/car-accident-lawyers'), dui = await get('/dui-lawyers?in=TX'), va = await get('/dui-lawyers?in=VA');
ok(names(carPage.t) === 'one' && !/id="(?:clock|lookup)"/.test(carPage.t) && carPage.t.includes('id="ol-left">$9,510<'), 'car accidents: its own firms and sections; $30,000 less a 33.3% fee, $1,500 and $9,000 leaves $9,510');
ok(names(dui.t) === 'crim' && dui.t.includes('1 firm in Texas') && dui.t.includes('<b>15 days</b>') && dui.t.includes('data-n="15"'), 'DUI: criminal defense firms only, and the state’s deadline without JavaScript');
ok(va.t.includes('have not confirmed Virginia') && !/class="tp-rule tp-due"/.test(va.t.split('id="tp-rules"')[1].split('</details>')[0]), 'a state whose deadline is not confirmed says so and shows no number');
ok(Object.entries(LICENCE).every(([k, [n, from, name, href, note]]) => STATES[k] && (n ? n >= 7 && n <= 90 && from : note) && name && /^https:\/\//.test(href)) && TOPICS['dui-lawyers'].method.includes(`${Object.keys(LICENCE).length} states`), 'every license deadline names an official source, and the page counts them right');
ok([carPage, dui].every(({ t }) => (t.match(/<h1[ >]/g) || []).length === 1 && !/undefined|\[object|NaN/.test(t.replace(/<script[\s\S]*?<\/script>/g, ''))), 'nothing is left blank on either page');
console.log(bad ? `\n${bad} failed` : '\ntopic pages: all passed');
process.exit(bad ? 1 : 0);
