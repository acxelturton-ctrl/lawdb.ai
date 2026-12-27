// "injury lawyer in Los Angeles" must not open Indiana: the one place reader of the three search boxes (LawdbWhere in suggest.js), and the Find page's use of it:
//   node --no-warnings scripts/test-place-search.mjs
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { STATES } from '../src/lib/us.js';

let bad = 0;
const ok = (c, label) => { if (!c) bad++; console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); };
const src = readFileSync('suggest.js', 'utf8'), FIND = readFileSync('find-lawyers.html', 'utf8'), MAP = readFileSync('lawdb-map.js', 'utf8'), HOME = readFileSync('index.html', 'utf8');
const win = {}; vm.runInContext(src, vm.createContext({ window: win }));
const cities = [['Los Angeles', 'CA', 27], ['Miami', 'FL', 45], ['Atlanta', 'GA', 51], ['Columbus', 'GA', 5], ['Columbus', 'OH', 23], ['New York', 'NY', 68], ['Kansas City', 'MO', 14], ['Kansas City', 'KS', 3], ['Virginia Beach', 'VA', 9],
  ['Portland', 'OR', 12], ['Portland', 'ME', 6], ['Indianapolis', 'IN', 15], ['Washington', 'DC', 30], ['Charleston', 'WV', 7], ['Charleston', 'SC', 20], ['Philadelphia', 'PA', 33], ['Nevada', 'MO', 1], ['Oklahoma City', 'OK', 20], ['St Louis', 'MO', 12], ['La Mesa', 'CA', 2], ['Gary', 'IN', 1]]
  .map(([c, p, k]) => ({ c, p, k, n: c.toLowerCase() }));
const at = (q) => { const r = win.LawdbWhere(q, cities); return r.city ? `${r.city.c}, ${r.city.p}` : r.prov; };
for (const [q, want] of [
  ['injury lawyer in Los Angeles', 'Los Angeles, CA'], ['family lawyer in Atlanta, GA', 'Atlanta, GA'], ['lawyer in Miami', 'Miami, FL'], ['miami fl', 'Miami, FL'], ['divorce attorney Miami FL near me', 'Miami, FL'],
  ['lawyer in Ohio', 'OH'], ['lawyer in OH', 'OH'], ['lawyer in oh', 'OH'], ['lawyers in florida', 'FL'], ['lawyer in West Virginia', 'WV'], ['charleston west virginia', 'Charleston, WV'], ['lawyer in Charleston', 'Charleston, SC'],
  ['lawyer in Columbus', 'Columbus, OH'], ['lawyer in Columbus, GA', 'Columbus, GA'], ['columbus georgia', 'Columbus, GA'], ['columbus oh', 'Columbus, OH'],
  ['lawyer in New York', 'New York, NY'], ['nyc divorce lawyer', 'New York, NY'], ['lawyer in New York state', 'NY'], ['lawyer in LA', 'Los Angeles, CA'], ['lawyer, LA', 'LA'], ['lawyer in la mesa', 'La Mesa, CA'],
  ['lawyer in Kansas City', 'Kansas City, MO'], ['lawyer in Kansas City, Kansas', 'Kansas City, KS'], ['lawyer in Kansas', 'KS'], ['lawyer in Virginia Beach', 'Virginia Beach, VA'], ['lawyer in Oklahoma City', 'Oklahoma City, OK'],
  ['lawyer in Nevada', 'NV'], ['lawyer in Nevada, MO', 'Nevada, MO'], ['portland or', 'Portland, OR'], ['portland, me', 'Portland, ME'], ['Gary IN', 'Gary, IN'], ['lawyer in IN', 'IN'], ['lawyer in Washington', 'WA'], ['lawyer in Washington DC', 'Washington, DC'], ['washington, d.c.', 'Washington, DC'],
  ['help me sue or settle', null], ['lawyer near me', null], ['hi I need a lawyer ok', null], ['I was hit in a car', null], ['family lawyer in', null], ['', null], ['hurt at work, in pain', null],
]) ok(at(q) === want, `"${q}" -> ${want}${at(q) === want ? '' : `, got ${at(q)}`}`);

const list = JSON.parse(FIND.match(/const STATES = (\[.*?\]);/)[1]);
ok(list.length === 51 && list.every((s) => STATES[s.code] === s.label), 'the Find page knows all 50 states and D.C.');
ok(/function parseSearch[\s\S]{0,700}whereIn\(raw\)/.test(FIND) && /window\.LawdbWhere\(q, cities\(\)\)/.test(MAP) && /var w=where\(raw,E\.cities\)/.test(src), 'all three search boxes use the one reader');
ok(!/cityFiltering/.test(FIND) && /let areaFiltering = !!selectedCase;/.test(FIND), 'a practice area shows only the firms tagged for it, in a state as in a city');
const pages = [FIND, HOME, src, MAP, readFileSync('about.html', 'utf8'), readFileSync('contact.html', 'utf8'), readFileSync('src/render/firm-chunks.generated.js', 'utf8'), readFileSync('src/lib/ai-match.js', 'utf8')].join('\n');
ok(!/Florida and Texas|more states coming|starting with Florida|Ottawa/i.test(pages), 'nothing says only Florida and Texas are covered');
ok((HOME.match(/data-live="state:[A-Z]{2}"/g) || []).length === 57 && HOME.includes('href="/ohio"') && HOME.includes('href="/district-of-columbia"'), 'the home page links every state');
console.log(bad ? `\n${bad} check(s) FAILED` : '\nplace search: all checks passed');
process.exit(bad ? 1 : 0);
