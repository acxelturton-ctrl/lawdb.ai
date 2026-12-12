// Tests for the admin's Lawyers screen: what may be written on a lawyer's profile (description, title, areas), who may write it, how a lawyer is given or loses a page,
// and that what is saved is what the lawyer's page shows.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { cleanBio, cleanTitle, cleanAreas, claimWarnings, BIO_MAX_PARAS, BIO_MAX_PARA } from '../src/lib/lawyer-admin.js';
import { lawyersList, lawyerGet, lawyerSave } from '../src/routes/admin.js';
import { getPaidLawyer, listLawyers } from '../src/lib/lawyers.js';
import { renderLawyerPage } from '../src/render/lawyer-page.js';
import { createSession } from '../src/lib/auth.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('PASS ', m); };
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const raw = new DatabaseSync(':memory:');
for (const f of readdirSync(new URL('../migrations/', import.meta.url)).filter((x) => x.endsWith('.sql')).sort()) raw.exec(read('migrations/' + f));
const plain = (r) => (r ? { ...r } : r);
class Stmt {
  constructor(sql) { this.sql = sql; this.args = []; }
  bind(...a) { this.args = a.map((x) => (x === undefined ? null : x)); return this; }
  async all() { return { results: raw.prepare(this.sql).all(...this.args).map(plain) }; }
  async first() { return plain(raw.prepare(this.sql).get(...this.args)) ?? null; }
  async run() { const r = raw.prepare(this.sql).run(...this.args); return { meta: { last_row_id: Number(r.lastInsertRowid), changes: r.changes } }; }
}
const env = { DB: { prepare: (s) => new Stmt(s), batch: async (list) => { for (const s of list) await s.run(); return []; } }, ADMIN_EMAILS: 'boss@lawdb.test', SITE_ORIGIN: 'https://lawdb.ai' };

// ---- what may be written
ok(cleanBio('  Jane Roe is a partner.  \r\n\r\n\r\nShe handles   car accidents.  ') === 'Jane Roe is a partner.\n\nShe handles car accidents.', 'a description is tidied: spacing collapsed, paragraphs joined by one blank line');
ok(cleanBio('   ') === '' && cleanBio(null) === '', 'a blank description clears it');
const refused = (fn, code = 422) => { try { fn(); } catch (e) { return e.status === code; } return false; };
ok(refused(() => cleanBio('Hello <b>there</b>')) && refused(() => cleanBio('<script>alert(1)</script>')), 'HTML in a description is refused');
ok(refused(() => cleanBio(Array.from({ length: BIO_MAX_PARAS + 1 }, (_, i) => `Paragraph ${i}.`).join('\n\n'))), `more than ${BIO_MAX_PARAS} paragraphs is refused, not cut off`);
ok(refused(() => cleanBio('x'.repeat(BIO_MAX_PARA + 1))) && cleanBio('x'.repeat(BIO_MAX_PARA)).length === BIO_MAX_PARA, `a paragraph over ${BIO_MAX_PARA} characters is refused, exactly ${BIO_MAX_PARA} is fine`);
ok(cleanTitle('  Of   Counsel ') === 'Of Counsel' && refused(() => cleanTitle('x'.repeat(61))) && refused(() => cleanTitle('A <b>')), 'a title is tidied, and too long or marked-up ones are refused');
ok(JSON.stringify(cleanAreas('Car Accidents, personal injury ,Car accidents')) === '["Car Accidents","personal injury"]' && refused(() => cleanAreas('ab')) && refused(() => cleanAreas('Visit http://spam.example')) && refused(() => cleanAreas(Array.from({ length: 13 }, (_, i) => `Area number ${i}`))), 'practice areas are tidied and de-duplicated, and bad ones refused');
ok(claimWarnings('She is the best personal injury lawyer in Miami').length === 1 && claimWarnings('She handles car accidents.').length === 0, 'wording state bars restrict gets a heads-up, ordinary wording does not');

// ---- who may write it
raw.prepare("INSERT INTO users (email, role) VALUES ('boss@lawdb.test', 'admin'), ('member@lawdb.test', 'member')").run();
const cookieFor = async (id) => { const h = await createSession(env, new Request('https://lawdb.ai/'), id); return h.split(';')[0]; };
const adminCookie = await cookieFor(1), memberCookie = await cookieFor(2);
const req = (cookie, method = 'GET', body, path = '/api/admin/lawyers') => new Request('https://lawdb.ai' + path, { method, headers: { ...(cookie ? { cookie } : {}), 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
const status = async (fn) => { try { await fn(); return 200; } catch (e) { return e.status; } };
raw.prepare("INSERT INTO firms (slug, name, city, state, data, status) VALUES ('acme-law', 'Acme Law', 'Miami', 'FL', '{}', 'live')").run();
const addL = (slug, name, extra = {}) => raw.prepare("INSERT INTO lawyers (slug, name, title, city, state, firm_slug, photo_status, photo_id, bio, paid_until) VALUES (?,?,?,?,?,?,?,?,?,?)").run(slug, name, extra.title ?? 'Partner', 'Miami', 'FL', 'firm' in extra ? extra.firm : 'acme-law', 'approved', String(raw.prepare('SELECT COUNT(*) + 1 AS n FROM lawyers').get().n).padStart(24, 'a'), extra.bio ?? null, extra.paid ?? null);
addL('jane-roe-miami-fl', 'Jane Roe'); addL('sam-poe-miami-fl', 'Sam Poe', { bio: 'Sam handles contracts.' }); addL('ann-lee-miami-fl', 'Ann Lee', { firm: null, title: 'Associate' });
const saveReq = (cookie, slug, body) => lawyerSave({ request: req(cookie, 'PATCH', body, `/api/admin/lawyers/${slug}`), env, params: { slug } });
ok(await status(() => lawyersList({ request: req(null), env, url: new URL('https://lawdb.ai/api/admin/lawyers') })) === 401 && await status(() => lawyersList({ request: req(memberCookie), env, url: new URL('https://lawdb.ai/api/admin/lawyers') })) === 403, 'the list needs an admin: nobody signed in is refused, and so is an ordinary member');
ok(await status(() => lawyerGet({ request: req(memberCookie), env, params: { slug: 'jane-roe-miami-fl' } })) === 403 && await status(() => saveReq(memberCookie, 'jane-roe-miami-fl', { bio: 'Hacked.' })) === 403 && await status(() => saveReq(null, 'jane-roe-miami-fl', { bio: 'Hacked.' })) === 401, 'only an admin can read one lawyer or save a description');
ok(raw.prepare("SELECT bio FROM lawyers WHERE slug = 'jane-roe-miami-fl'").get().bio === null, 'a refused save changed nothing');

// ---- saving
const jane = 'jane-roe-miami-fl';
const saved = await (await saveReq(adminCookie, jane, { bio: 'Jane Roe is a partner at Acme Law in Miami.\n\n\nShe represents people hurt in car accidents.', title: 'Managing Partner', areas: 'Car Accidents, Wrongful Death' })).json();
ok(saved.lawyer.bio === 'Jane Roe is a partner at Acme Law in Miami.\n\nShe represents people hurt in car accidents.' && saved.lawyer.title === 'Managing Partner' && saved.lawyer.areas.join('|') === 'Car Accidents|Wrongful Death', 'saving stores the tidied description, title and practice areas');
ok(await status(() => saveReq(adminCookie, jane, { bio: 'Hello <i>x</i>' })) === 422 && raw.prepare('SELECT bio FROM lawyers WHERE slug = ?').get(jane).bio.startsWith('Jane Roe is a partner'), 'a refused edit leaves the saved description alone');
ok(await status(() => saveReq(adminCookie, jane, {})) === 422 && await status(() => saveReq(adminCookie, 'nobody-here', { bio: 'x' })) === 404, 'an empty save and an unknown lawyer are refused');
const warned = await (await saveReq(adminCookie, 'sam-poe-miami-fl', { bio: 'Sam is the best contract lawyer in Florida.' })).json();
ok(warned.warnings.length === 1 && warned.lawyer.bio.includes('best'), 'restricted wording is saved but flagged for the admin');
await saveReq(adminCookie, 'sam-poe-miami-fl', { bio: 'Sam handles contracts for small businesses.' });
const audit = raw.prepare("SELECT actor_email, entity_id, detail FROM audit_log WHERE action = 'lawyer.update' ORDER BY id").all();
ok(audit.length >= 3 && audit[0].actor_email === 'boss@lawdb.test' && audit[0].entity_id === jane && !audit[0].detail.includes('car accidents'), 'every save is in the audit log (who and which lawyer, not the text)');

// ---- the page
ok(await getPaidLawyer(env, jane) === null, 'with the page off, the lawyer has no page of their own (the plan rule is unchanged)');
const on = await (await saveReq(adminCookie, jane, { page: true })).json();
ok(on.lawyer.pageOn === true && on.lawyer.pageUntil, 'turning the page on gives the lawyer a page');
const l = await getPaidLawyer(env, jane);
ok(l && l.bio.length === 2 && l.bio[0].startsWith('Jane Roe is a partner') && l.title === 'Managing Partner' && l.areas.length === 2, 'the page reads exactly what was saved');
const html = renderLawyerPage(l, { origin: 'https://lawdb.ai' });
ok(html.includes('<p class="lp-p">Jane Roe is a partner at Acme Law in Miami.</p>') && html.includes('She represents people hurt in car accidents.'), 'the page shows the description, paragraph by paragraph');
const until = raw.prepare('SELECT paid_until FROM lawyers WHERE slug = ?').get(jane).paid_until;
raw.prepare("UPDATE lawyers SET paid_until = datetime('now', '+900 days') WHERE slug = ?").run(jane);
await saveReq(adminCookie, jane, { page: true });
ok(raw.prepare("SELECT paid_until > datetime('now', '+800 days') AS long FROM lawyers WHERE slug = ?").get(jane).long === 1 && until, 'giving a page never shortens one that is already paid for');
await saveReq(adminCookie, jane, { page: false });
ok(await getPaidLawyer(env, jane) === null && raw.prepare('SELECT bio FROM lawyers WHERE slug = ?').get(jane).bio.length > 0, 'taking the page away removes it and keeps the description');
ok(await status(() => saveReq(adminCookie, jane, { page: 'yes' })) === 422, 'the page switch must be true or false');

// ---- finding lawyers
const list = async (qs) => (await (await lawyersList({ request: req(adminCookie), env, url: new URL('https://lawdb.ai/api/admin/lawyers?' + qs) })).json());
const all = await list('');
ok(all.lawyers.length === 3 && all.counts.total === 3 && all.counts.written === 2 && all.counts.pages === 0, 'the list shows every live lawyer with the counts');
ok((await list('q=jane')).lawyers.map((x) => x.slug).join() === jane && (await list('q=acme')).lawyers.length === 2 && (await list('q=zzz')).lawyers.length === 0, 'search finds a lawyer by name or firm');
ok((await list('q=%25')).lawyers.length === 0 && (await list('q=_')).lawyers.length === 0, 'search characters like % and _ are taken literally, not as wildcards');
ok((await list('show=none')).lawyers.map((x) => x.slug).join() === 'ann-lee-miami-fl' && (await list('show=written')).lawyers.length === 2, 'filters show who has no description yet and who has one');
await saveReq(adminCookie, 'ann-lee-miami-fl', { page: true });
ok((await list('show=page')).lawyers.map((x) => x.slug).join() === 'ann-lee-miami-fl' && (await list('')).counts.pages === 1, 'the filter for lawyers with a page works');
const pg = await list('limit=2');
ok(pg.lawyers.length === 2 && pg.next && (await list(`limit=2&after=${pg.next}`)).lawyers.length === 1, 'the list pages through');
raw.prepare("UPDATE lawyers SET status = 'hidden' WHERE slug = 'sam-poe-miami-fl'").run();
ok((await list('')).lawyers.length === 2, 'a lawyer switched off is not in the list');

// ---- the screen and the wiring
const worker = read('src/worker.js'), panel = read('admin/lawyers-panel.js'), adminJs = read('admin/admin.js');
ok(/route\('GET', '\/api\/admin\/lawyers', admin\.lawyersList\)/.test(worker) && /route\('GET', '\/api\/admin\/lawyers\/:slug', admin\.lawyerGet\)/.test(worker) && /route\('PATCH', '\/api\/admin\/lawyers\/:slug', admin\.lawyerSave\)/.test(worker), 'the Worker routes the three admin Lawyers endpoints');
ok(/\['lawyers', 'Lawyers'\]/.test(adminJs) && /lawyers: viewLawyersAdmin/.test(adminJs), 'the admin has a Lawyers tab');
const strip = (s) => s.replace(/\/\/.*$/gm, '');
ok(!/innerHTML|insertAdjacentHTML|outerHTML/.test(strip(panel)) && !/setAttribute\('style'|\bstyle\s*:\s*['"]/.test(strip(panel)), 'the screen inserts no HTML and sets no style attribute');
console.log(`lawyer admin: ${n} checks passed`);
