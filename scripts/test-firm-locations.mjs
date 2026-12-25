// The Locations card on a firm's page: which pages count as offices of the same firm, and how they are shown by state.
//   node --no-warnings scripts/test-firm-locations.mjs
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { siblingsOf, sameFirm, handleBase } from '../src/lib/locations.js';
import { renderFirmPage } from '../src/render/firm-page.js';
import { FIRM_FIELDS } from '../src/lib/firm-edit.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('PASS ', m); };
const raw = new DatabaseSync(':memory:');
const dir = new URL('../migrations/', import.meta.url);
for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) raw.exec(readFileSync(new URL(f, dir), 'utf8'));
class Stmt {
  constructor(sql) { this.sql = sql; this.args = []; }
  bind(...a) { this.args = a; return this; }
  async all() { return { results: raw.prepare(this.sql).all(...this.args).map((r) => ({ ...r })) }; }
  async first() { const r = raw.prepare(this.sql).get(...this.args); return r ? { ...r } : null; }
}
const env = { DB: { prepare: (s) => new Stmt(s) } };
const cols = raw.prepare("SELECT name, type, \"notnull\" AS nn, dflt_value AS d FROM pragma_table_info('firms')").all();
function add(f, status = 'live') {
  const v = { slug: f.slug, name: f.name, city: f.city, state: f.state, status, data: JSON.stringify(f) };
  for (const c of cols) if (c.nn && c.d === null && !(c.name in v)) v[c.name] = /INT|REAL/.test(c.type) ? 0 : '';
  const k = Object.keys(v); raw.prepare(`INSERT INTO firms (${k.join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...Object.values(v));
  return f;
}
const F = (slug, name, city, state, address, website, social, more = {}) => ({ slug, name, city, state, address, website, phone: '+12055176900', tags: [], caseTypes: [], ...(social ? { social } : {}), ...more });

// ---- the same firm, or only the same handle?
const fb = (x) => ({ facebook: `https://facebook.com/${x}` });
const A = (name, state, website, social) => ({ name, state, website, social });
ok(sameFirm(A('Nelson Mullins', 'NC', 'https://nelsonmullins.com'), A('Nelson Mullins Riley LLP', 'VA', 'https://www.nelsonmullins.com/va')), 'the same website is the same firm');
ok(sameFirm(A('Harris Sliwoski LLP', 'OR', 'https://a.com', fb('hs')), A('Harris Sliwoski, LLP', 'UT', 'https://b.com', fb('hs/'))), 'the same profile and the same name is the same firm, in any state');
ok(sameFirm(A('Payer Law', 'FL', 'https://a.com', fb('p')), A('Payer Law', 'FL', 'https://b.com', fb('p'))), 'a one-word name counts within one state');
ok(!sameFirm(A('Payne Law Firm', 'NC', 'https://a.com', fb('p')), A('Payne Law Firm', 'TX', 'https://b.com', fb('p'))), 'and not across states');
ok(!sameFirm(A('Bendit Weinstock', 'NJ', 'https://a.com', fb('b')), A('The Law Office of Jeffery Bendit', 'TX', 'https://b.com', fb('b'))), 'a shared profile with another name is not enough');
ok(!sameFirm(A('Smith Law', 'KY', 'https://a.com'), A('Smith Law', 'KY', 'https://b.com')), 'the same name alone is not enough');
ok(!sameFirm(A('Al Law', 'KY', 'https://facebook.com/a'), A('Bo Law', 'KY', 'https://facebook.com/b')) && !sameFirm(A('Al', 'KY', ''), A('Bo', 'KY', '')), 'a Facebook address or no website proves nothing');
ok(handleBase('morganmorgan-al') === 'morganmorgan' && handleBase('mcconathylaw-tx-2') === 'mcconathylaw' && handleBase('smith-and-co-zz') === 'smith-and-co-zz' && handleBase('acme') === 'acme', 'a state ending is taken off a handle');

// ---- the pages of one firm
const web = 'https://forthepeople.com';
const al = add(F('morganmorgan-al', 'Morgan & Morgan', 'Birmingham', 'AL', '2317 3rd Avenue North, Birmingham, AL 35203', web));
add(F('morganmorgan', 'Morgan & Morgan', 'Bedford', 'NH', '15 Constitution Drive, Bedford, NH 03110', web));
add(F('morganmorgan-me', 'Morgan & Morgan', 'Portland', 'ME', '254 Commercial Street, Portland, ME 04101', web));
add(F('morganmorgan-al-2', 'Morgan & Morgan', 'Mobile', 'AL', '63 S Royal St, Mobile, AL 36602', web));
add(F('morganmorgan-al-3', 'Morgan & Morgan P.A.', 'Birmingham', 'AL', '2317 3rd Ave N Ste 102, Birmingham, AL 35203', web));
add(F('morganmorgan-mt', 'Morgan & Morgan', 'Bozeman', 'MT', '5 W Mendenhall St, Bozeman, MT 59715', web), 'hidden');
add(F('morganmorgan-tx', 'Morgan Morgan Smith', 'Waco', 'TX', '1 Elm St, Waco, TX 76701', 'https://other.com'));
add(F('morganmorganlaw', 'Morgan & Morgan', 'Tampa', 'FL', '1 Bay St, Tampa, FL 33602', web));
const sib = await siblingsOf(env, 'morganmorgan-al');
assert.deepEqual(sib.map((s) => s.slug), ['morganmorgan-al-2', 'morganmorgan-me', 'morganmorgan']); n++;
ok(!sib.some((s) => 'social' in s || s.main), 'every live office page is found; a hidden page, another firm and a second page at the same address are not');
ok((await siblingsOf(env, 'morganmorgan-tx')).length === 0, 'the other firm with the handle has no locations');
const plan = raw.prepare("EXPLAIN QUERY PLAN SELECT slug FROM firms WHERE slug >= ?1 AND slug < ?1 || '.' AND +status = 'live'").all('morganmorgan').map((r) => r.detail).join();
ok(/SEARCH firms USING (COVERING )?INDEX sqlite_autoindex|PRIMARY KEY/.test(plan), 'the lookup reads only that handle, not every firm: ' + plan);
raw.exec("INSERT INTO firm_locations (location_slug, main_slug) VALUES ('morganmorganlaw', 'morganmorgan-al')");
const linked = await siblingsOf(env, 'morganmorganlaw');
ok(linked[0].slug === 'morganmorgan-al' && linked[0].main === true, 'a page linked by hand has its main listing first');

// ---- the card
const page = (firm, locations = []) => renderFirmPage({ firm, hours: null, locations });
const card = (html) => (html.match(/<section class="locs[\s\S]*?<\/section>/) || [''])[0];
const c = card(page(al, sib));
ok((c.match(/<details/g) || []).length === 3 && (c.match(/<details open/g) || []).length === 1 && c.indexOf('Alabama (2)') > 0 && c.indexOf('Alabama (2)') < c.indexOf('Maine (1)') && c.indexOf('Maine (1)') < c.indexOf('New Hampshire (1)'), 'one row per state, this page\'s state first and open');
ok(c.includes('3 states') && c.includes('Morgan &amp; Morgan locations') && c.includes('Find a Morgan &amp; Morgan office near you.') && c.includes('>This page</span>') && !c.includes('Main office'), 'the title, the number of states and the page you are on');
ok(c.includes('href="/morganmorgan-me"') && !c.includes('href="/morganmorgan-al"') && c.includes('href="tel:+12055176900"') && c.includes('destination=254+Commercial+Street') && c.includes('<p class="locs-a">254 Commercial Street</p>'), 'each office has its page, phone and directions');
ok(!/class="[^"]*\boffices\b/.test(c), 'the owner\'s editor still offers to add offices when none are saved on the record');
ok(card(page(al)) === '' && card(page({ ...al, offices: [{ address: al.address }] })) === '', 'a firm with one address has no card');

const own = card(page({ ...al, name: 'Acme', appointmentOnly: true, offices: [{ name: 'Downtown', address: '12 Main St, Suite 2, Kansas City MO 64101', phone: '(816) 555-0100', website: 'https://kc.acme.com' }, { address: '9 High St, Charleston, West Virginia 25301' }, { address: 'By the old mill' }, { name: 'X', address: '1 <b>Rd</b>', website: 'javascript:alert(1)', phone: '"><script>' }] }));
ok(own.includes('Missouri (1)') && own.includes('<b>Downtown</b>') && own.includes('tel:+18165550100') && own.includes('https://kc.acme.com') && own.includes('West Virginia (1)') && own.includes('<b>Charleston</b>') && own.includes('>Main office</span>'), 'offices saved on the record are sorted by state, with their own phone and website');
ok(own.includes('Other locations (2)') && own.lastIndexOf('<details') === own.indexOf('<details><summary>Other locations'), 'an address with no state comes last');
ok(!/javascript:|<script|<b>Rd/.test(own) && own.includes('by appointment only') && own.includes('class="locs offices"') && own.includes('Find an Acme office'), 'what a firm typed is escaped');

const saved = FIRM_FIELDS.offices([{ name: '', address: '1 A St', phone: '816-555-0100', website: 'https://a.com' }, { address: '' }, { name: 'B', address: '2 B St' }]);
assert.deepEqual(saved, [{ address: '1 A St', phone: '816-555-0100', website: 'https://a.com' }, { name: 'B', address: '2 B St' }]); n++;
ok((() => { try { FIRM_FIELDS.offices([{ address: '1 A St', website: 'javascript:x' }]); } catch (e) { return e.status === 422; } return false; })(), 'an office website must be a web address');
console.log(`\nfirm locations: all ${n} checks passed`);
