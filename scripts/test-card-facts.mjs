// A client's words and the languages on a firm's card in the results (src/lib/card-facts.js, lawdb-map.js), and the "What's going on?" row on the home page:
//   node --no-warnings scripts/test-card-facts.mjs
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { QUOTE_MAX, cardFacts, knowOf, quoteOf } from '../src/lib/card-facts.js';
import { testimonialsHtml } from '../src/render/firm-page.js';

function makeDb() {
  const raw = new DatabaseSync(':memory:');
  raw.exec('PRAGMA foreign_keys = ON');
  for (const f of readdirSync(new URL('../migrations/', import.meta.url)).filter((x) => x.endsWith('.sql')).sort()) raw.exec(readFileSync(new URL(`../migrations/${f}`, import.meta.url), 'utf8'));
  const plain = (r) => (r ? { ...r } : r);
  class Stmt {
    constructor(sql) { this.sql = sql; this.args = []; }
    bind(...a) { this.args = a.map((x) => (x === undefined ? null : x)); return this; }
    async all() { return { results: raw.prepare(this.sql).all(...this.args).map(plain) }; }
    async first() { return plain(raw.prepare(this.sql).get(...this.args)) ?? null; }
    async run() { const r = raw.prepare(this.sql).run(...this.args); return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }; }
    sync() { const r = raw.prepare(this.sql); return /returning|^\s*select/i.test(this.sql) ? { results: r.all(...this.args).map(plain), meta: {} } : { meta: { changes: Number(r.run(...this.args).changes) } }; }
  }
  return { raw, d1: { prepare: (sql) => new Stmt(sql), batch: async (list) => { raw.exec('BEGIN'); try { const out = list.map((x) => x.sync()); raw.exec('COMMIT'); return out; } catch (e) { raw.exec('ROLLBACK'); throw e; } } } };
}

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const firmWith = (...t) => ({ featured: true, testimonials: t.map((x) => (typeof x === 'string' ? { text: x, author: 'Sam Woods', url: 'https://a.example/x' } : x)) });
const says = (...t) => quoteOf(firmWith(...t))?.t ?? null;

const long = 'They explained every step to us and called back the same day. Then they went on to help with the rest of the file, which took many more months than any of us had expected at the start of it.';
const q = quoteOf(firmWith(long));
ok(q.t === 'They explained every step to us and called back the same day.' && q.a === 'Sam W.', 'whole sentences only, with the first name and an initial');
ok(says('My team was always very easy to reach and made the entire process go smoothly. I felt like they truly care about their clients. They fought hard to get me every dollar I deserved.') === 'My team was always very easy to reach and made the entire process go smoothly. I felt like they truly care about their clients.', 'the sentence about the service, not the one about money');
ok(says('He got me the best possible outcome and a settlement I was happy with. We won everything that we had asked them for, 10/10.') === null, 'a testimonial that only speaks of results gives none');
ok(says('&quot;Very responsive lawyer, and the explanations were clear to me and my family.&quot;') === null, 'nor one with leftover code in it');
ok(says('\u2026he was always easy to reach and we felt that we were in good hands from beginning to end of it', 'He thoroughly explained to me each and every one of the papers that we had to sign...') === null, 'nor half a sentence');
ok(says('What stood out the most to me was how he answered. Whenever I had a question or concern, he replied promptly, no matter the day it was.').length <= QUOTE_MAX, 'and it is never long');
const by = (author) => quoteOf(firmWith({ text: long, author })).a;
ok(by('M Milagro Gonzalez') === 'Milagro G.' && by('Maumita') === 'Maumita' && by('O') === '' && by('') === '', 'names: an avatar\u2019s initial is dropped, and a lone letter is no name');
ok(quoteOf({ ...firmWith(long), featured: false }) === null && quoteOf({ featured: true }) === null && quoteOf({ featured: true, testimonials: 'x' }) === null, 'only a Featured firm that has some shows one');
ok(testimonialsHtml(firmWith(long)).includes('They explained every step') && testimonialsHtml({}) === '', 'the profile still shows them in full');

ok(knowOf({ founded: 1999, languages: ['English', 'Spanish'] }).join() === 'Speaks Spanish' && knowOf({ founded: 1999, languages: ['Spanish', 'Persian', 'Farsi'] }).join() === 'Speaks Spanish and Farsi' && knowOf({ founded: 1999, languages: ['French', 'Hindi', 'Urdu', 'Tamil'] })[0] === 'Speaks French and 3 more', 'languages: not English, and never a long list');
ok(!knowOf({ languages: ['Spanish'] }).length && !knowOf(null).length && !knowOf({ founded: 1999, languages: ['Elvish'] }).length, 'and no more than the profile says');

const { raw, d1 } = makeDb();
const cols = raw.prepare('PRAGMA table_info(firms)').all().map((c) => c.name);
const put = (slug, featured, data, status = 'live') => { const v = { slug, handle: slug, name: slug, city: 'Miami', state: 'FL', region: 'x', featured, data: JSON.stringify(data), status }, k = Object.keys(v).filter((c) => cols.includes(c)); raw.prepare(`INSERT INTO firms (${k}) VALUES (${k.map(() => '?')})`).run(...k.map((c) => v[c])); };
put('paid', 1, firmWith(long)); put('basic', 0, firmWith(long)); put('talks', 0, { details: { founded: 2001, languages: ['Spanish'] } }); put('odd', 1, { testimonials: 'x', details: 7 }); put('gone', 1, firmWith(long), 'hidden');
const f = await cardFacts({ DB: d1 });
ok(Object.keys(f.say).join() === 'paid' && Object.keys(f.know).join() === 'talks', 'the list for the Find page has each firm\u2019s own words only, and odd data breaks nothing');
const map = read('lawdb-map.js');
ok(/cardFacts\(env\)/.test(read('src/routes/calls.js')) && /esc\(say\.t\)/.test(map) && /esc\(say\.a\)/.test(map) && /on the firm\\u2019s website/.test(map), 'the card shows it as text, and says where it is from');

const home = read('index.html'), row = home.slice(home.indexOf('id="wgRow"'), home.indexOf('</ul>', home.indexOf('id="wgRow"')));
const cases = [...row.matchAll(/href="\/find-lawyers\?case=([a-z]+)" data-say="([^"]+)"/g)];
ok(cases.length === 8 && new Set(cases.map((c) => c[1])).size === 8 && cases.every((c) => read('suggest.js').includes(`{id:'${c[1]}'`)), 'the home row has eight problems, each a kind of case we list');
ok(!/defence|permit|province/i.test(row) && home.indexOf('id="heroForm"') < home.indexOf('id="wgRow"') && home.indexOf('id="wgRow"') < home.indexOf('class="h5-stats"'), 'in American words, under the search bar');

console.log(bad ? `\n${bad} check(s) failed` : '\nCard facts checks passed');
process.exit(bad ? 1 : 0);
