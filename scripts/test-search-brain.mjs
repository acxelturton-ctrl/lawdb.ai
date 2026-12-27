// The search box understands what people type (suggest.js: LawdbSearch, the brain, and LawdbSuggest, the box; the map's box uses the same brain), and shows a firm with several offices once,
// with its offices (officesForSearch in src/lib/locations.js). The lawyers and languages come from /api/search-index (src/lib/search-index.js).
//   node --no-warnings scripts/test-search-brain.mjs
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { officesForSearch } from '../src/lib/locations.js';
import { buildSearchIndex } from '../src/lib/search-index.js';
import { searchIndexJson } from '../src/routes/dynamic.js';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };
const read = (p) => readFileSync(p, 'utf8');
const AT = { 'Miami, FL': [25.77, -80.19], 'Tampa, FL': [27.95, -82.46], 'Atlanta, GA': [33.75, -84.39], 'Dallas, TX': [32.78, -96.8], 'Columbus, OH': [39.96, -83], 'Columbus, GA': [32.46, -84.99], 'Birmingham, AL': [33.52, -86.8], 'Denver, CO': [39.74, -104.99], 'Cheyenne, WY': [41.14, -104.82] };
const f = (slug, name, city, state, extra = {}) => ({ slug, name, city, state, lat: (AT[`${city}, ${state}`] || [])[0], lng: (AT[`${city}, ${state}`] || [])[1], address: `${slug.length} Main St, ${city}, ${state} 30000`, website: `https://${slug.replace(/-[a-z]{2}$/, '')}.test`, featured: false, rating: 0, count: 0, tags: ['Family law'], caseTypes: ['family'], ...extra });

// ---- which listings are one firm
const maple = [f('maplelaw-al', 'Maple & Maple', 'Birmingham', 'AL'), f('maplelaw', 'Maple & Maple', 'Atlanta', 'GA'), f('maplelaw-fl', 'Maple & Maple', 'Miami', 'FL')];
const rivals = [f('birchlaw', 'Birch Law', 'Tampa', 'FL', { website: 'https://birch-a.test' }), f('birchlaw-ga', 'Birch Law', 'Atlanta', 'GA', { website: 'https://birch-b.test' })];
const off = officesForSearch([...maple, ...rivals]);
ok(off.get('maplelaw').of.map((o) => `${o.c}, ${o.p}`).join(' | ') === 'Atlanta, GA | Birmingham, AL | Miami, FL' && off.get('maplelaw-al').om === 'maplelaw', 'the page with the plain address carries every office, the others point at it');
ok(!off.has('birchlaw') && !off.has('birchlaw-ga'), 'the same name and handle with different websites are two firms');
ok(officesForSearch(rivals, [{ main: 'birchlaw-ga', location: 'birchlaw' }]).get('birchlaw').om === 'birchlaw-ga', 'listings linked by hand are one firm, the main one first');
const typed = officesForSearch([f('oak', 'Oak Law', 'Tampa', 'FL', { offices: [{ address: '9 Bay St, Naples, FL 34102' }, { address: '3 Main St, Tampa, FL 33602' }] })]).get('oak');
ok(typed.of.length === 2 && typed.of[1].c === 'Naples' && typed.of[1].a === 'oak#locations', "an office typed by the owner counts and opens the firm's Locations card; the same door twice does not");

// ---- the index
const RECORDS = [
  { slug: 'pine', details: { founded: 1999, languages: ['English', 'Spanish'], lawyers: [{ name: 'DANA M. WHITLOCK', title: 'Attorney' }, { name: 'Dana Whitlock', title: 'Attorney' }] } },
  { slug: 'elm', details: { lawyers: [{ name: 'Robin Castellan' }, { name: 'Ann Lee' }], languages: ['Persian'] } }, { slug: 'thin', details: { lawyers: [{ name: 'Unshown Person' }] } }, { slug: 'none', details: null },
];
const ix = buildSearchIndex(RECORDS);
ok(JSON.stringify(ix.people.map((p) => [p[0], ix.firms[p[1]]])) === '[["Dana M. Whitlock","pine"],["Robin Castellan","elm"],["Ann Lee","elm"]]', 'a lawyer named twice counts once, and capitals are calmed');
ok(!JSON.stringify(ix).includes('Unshown'), "a name the firm's page does not show is not in the index");
ok(ix.langs.Spanish.length === 1 && ix.langs.Farsi.length === 1 && !ix.langs.English && !ix.langs.Persian, 'Persian and Farsi are one, English is not listed');
{
  const kept = [], waits = [], had = globalThis.caches;
  globalThis.caches = { default: { match: async () => undefined, put: async (k) => { kept.push(k.url); } } };
  const env = { PUBLIC_CACHE_TTL: '60', DB: { prepare: () => ({ all: async () => ({ results: RECORDS.map((r) => ({ slug: r.slug, details: JSON.stringify(r.details) })) }) }) } };
  const res = await searchIndexJson({ request: new Request('https://lawdb.ai/api/search-index'), env, params: {}, exec: (p) => waits.push(p) });
  await Promise.all(waits); globalThis.caches = had;
  ok(res.status === 200 && (await res.json()).people.length === 3 && kept.length === 1, 'the index is served and kept, called the way the Worker calls an /api route');
}

// ---- the box, run the way a browser runs it with a pretend page
const el = () => { const a = {}; return { value: '', innerHTML: '', id: 'box', classList: { s: new Set(), add(c) { this.s.add(c); }, remove(c) { this.s.delete(c); }, contains(c) { return this.s.has(c); }, toggle() {} }, setAttribute(k, v) { a[k] = v; }, getAttribute: (k) => (k in a ? a[k] : null), removeAttribute(k) { delete a[k]; }, addEventListener() {}, closest: () => null, contains: () => false, querySelectorAll: () => [], querySelector: () => null, focus() {} }; };
const store = {}, win = { addEventListener() {}, location: { href: '' }, innerWidth: 1200 };
const box = { window: win, document: { addEventListener() {}, createElement: () => el(), head: { appendChild() {} } }, sessionStorage: { getItem: (k) => (k in store ? store[k] : null), setItem(k, v) { store[k] = v; }, removeItem(k) { delete store[k]; } }, fetch: async () => ({ ok: true, json: async () => JSON.parse(read('places.json')) }), setTimeout, console };
vm.createContext(box); vm.runInContext(read('lawdb-places.js'), box); vm.runInContext(read('suggest.js'), box);
const FIRMS = [...maple.map((x) => ({ ...x, caseTypes: ['injury'], tags: ['Personal injury'], ...off.get(x.slug) })),
  f('pine', 'Pine & Partners', 'Miami', 'FL'), f('elm', 'Elm Law', 'Dallas', 'TX', { caseTypes: ['employment'], tags: ['Employment'], featured: true }),
  f('tampabk', 'Harbor Legal', 'Tampa', 'FL', { caseTypes: ['business'], tags: ['Bankruptcy', 'Workers’ Compensation'] }), f('denverbk', 'Summit Counsel', 'Denver', 'CO', { caseTypes: ['business'], tags: ['Bankruptcy'] }),
  f('cheyenne', 'Prairie Law', 'Cheyenne', 'WY'), f('col-oh', 'Buckeye Law', 'Columbus', 'OH'), f('col-oh2', 'Scioto Law', 'Columbus', 'OH'), f('col-ga', 'Chattahoochee Law', 'Columbus', 'GA'),
  f('levine', 'Levine Law', 'Miami', 'FL'), f('levin', 'Levin Law', 'Miami', 'FL'), f('1818legal', '1818', 'Atlanta', 'GA', { lp: [{ n: 'Mike Maple', t: 'Partner' }] }), f('rated', 'Rated Firm', 'Dallas', 'TX', { rating: 0 })];
const input = el(), out = el(), api = win.LawdbSuggest(input, out, { firms: FIRMS, root: '/', index: ix });
const show = async (q) => { input.value = q; api.render(); await new Promise((r) => setTimeout(r, 5)); return out.innerHTML.replace(/<\/?mark>/g, ''); };
const hrefs = (h) => [...h.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
await api.answer('warm up');

const m = await show('maple');
ok((m.match(/Maple &amp; Maple<\/span>/g) || []).length === 1 && /3 offices/.test(m) && /href="\/maplelaw-al"[^>]*>Birmingham, AL/.test(m), 'a firm with three offices is one row, with a button per office');
ok(/1 of 3 offices/.test(await show('maple miami')) && hrefs(await show('maple miami'))[0] === '/maplelaw-fl', 'the name and a city: that office');
ok(!/ls-rate|&#9733;/.test(m), 'no rating is shown while ratings are hidden');
ok(/closest to Naples/.test(await show('bankruptcy lawyer in Marco Island')) || /closest to Marco Island/.test(await show('bankruptcy lawyer in Marco Island')), 'a town with no firm: the closest firms for that practice area');
ok(/none in Wyoming yet/.test(await show('bankruptcy lawyer in Wyoming')) && hrefs(await show('bankruptcy lawyer in Wyoming'))[0] === '/denverbk', 'a state with none: says so, and the closest come first');
const bk = await show('bankruptcy lawyer in Tampa');
ok(hrefs(bk).join() === '/tampabk' && /Bankruptcy lawyers in Tampa/.test(bk), 'a practice area the results page cannot filter by is listed in the box');
ok(/personal injury lawyer in Tampa|Workers/.test(await show('hurt at work in Tampa')) && hrefs(await show('hurt at work in Tampa'))[0] === '/tampabk', '"hurt at work" is workers\' compensation, not just an injury');
ok(/Speaks Spanish/.test(await show('spanish speaking family lawyer in Miami')) && hrefs(await show('spanish speaking family lawyer in Miami'))[0] === '/pine', 'a language: the firms that say they speak it');
ok(/Showing results for <b>divorce lawyer atlanta/.test(await show('divorse lawyer atlnta')), 'a misspelled search is corrected, and the box says so');
const lead = (h) => hrefs(h)[0];
ok(lead(await show('levin')) === '/levin' && lead(await show('levine')) === '/levine', 'the whole word comes before a longer name that begins with it');
ok(/Robin Castellan/.test(await show('robin castelan')) && lead(await show('robin castelan')) === '/elm/lawyers', "a lawyer by name, a letter wrong, opens the firm's Lawyers tab");

const say = async (q) => { const a = await api.answer(q); return !a ? null : a.go ? `go ${a.go}` : a.stay ? 'stay' : a.near ? `near ${a.kase}` : a.q; };
for (const [q, want] of [
  ['car accident lawyer in Miami', 'personal injury lawyer in Miami, FL'], ['I got fired in dallas', 'employment lawyer in Dallas, TX'], ['divorse lawyer atlnta', 'family lawyer in Atlanta, GA'], ['divorce lawyer in Columbus', 'family lawyer in Columbus, OH'],
  ['divorce lawyer in Columbus, GA', 'family lawyer in Columbus, GA'], ['abogado de divorcio en Miami', 'family lawyer in Miami, FL'], ['abogado de inmigracion cerca de mi', 'near immigration'], ['dui lawyer near me', 'near criminal'],
  ['my husband left me and took the kids', 'family lawyer'], ['family lawyer in Marco Island, FL', 'family lawyer in Marco Island, FL'], ['lawyer floirda', 'lawyer florida'], ['green card lawyer in Dallas', 'immigration lawyer in Dallas, TX'],
  ['maple and maple birmingham', 'go maplelaw-al'], ['maplemaple', 'go maplelaw'], ['1818 legal', 'go 1818legal'], ['dana whitlock', 'go pine'], ['mike maple', 'go 1818legal/lawyers'], ['bankruptcy', 'stay'], ['workers comp', 'stay'], ['how much does a lawyer cost', null], ['', null],
]) { const got = await say(q); ok(got === want, `Enter on "${q}" -> ${want}${got === want ? '' : `, got ${got}`}`); }
ok(api.live('maple').total >= 1 && api.live('').idle && api.live('car accident lawyer in Miami').title === 'Personal Injury in Miami', 'the live preview on the home page still answers');

// ---- the pages use it
const FIND = read('find-lawyers.html'), HOME = read('index.html'), MAP = read('lawdb-map.js');
ok(/fySearch\.ask\(/.test(FIND) && /suggest\.js\?v=11/.test(FIND) && /suggest\.js\?v=11/.test(HOME), 'the home page and the Find page load the new box, and the Find page asks it');
ok(/brain = window\.LawdbSearch\(firms\)/.test(MAP) && /kind: 'office'/.test(MAP), "the map's box uses the same brain");
console.log(bad ? `\n${bad} check(s) FAILED` : '\nsearch brain: all checks passed');
process.exit(bad ? 1 : 0);
