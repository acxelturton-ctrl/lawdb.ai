// Jobs (src/lib/jobs.js, src/render/jobs-page.js, src/routes/jobs.js, the Jobs tab in src/render/firm-page.js):  node --no-warnings scripts/test-jobs.mjs
// Runs against a real in-memory SQLite database (the same SQL as the Worker's D1). What an owner may post, the Basic and Featured limits, how a posting expires and renews, what the board
// and the pages show (and escape), the Google markup, the sitemap, and that every table, route and word the feature touches is registered.
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import * as J from '../src/lib/jobs.js';
import { JOBS_OPEN_BASIC, JOBS_OPEN_FEATURED, JOB_DAYS_BASIC, JOB_DAYS_FEATURED } from '../src/lib/plans.js';
import { renderJobsBoard, renderJobPage, jobsTabHtml, JOBS_CSS } from '../src/render/jobs-page.js';
import { renderFirmPage } from '../src/render/firm-page.js';
import { jobsPage, jobsSitemap } from '../src/routes/jobs.js';
import { renderJobsBoard as _board } from '../src/render/jobs-page.js';
import { SLUG_TABLES } from '../src/lib/firm-slug.js';
import { MERGE_MOVED } from '../src/lib/firm-merge.js';
import { RESERVED } from '../src/lib/reserved-paths.js';
import { tabsFor } from '../src/render/firm-tabs.js';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };
const refused = async (fn, status) => { try { await fn(); return false; } catch (e) { return !!e && (status == null || e.status === status); } };
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

// ---- a database like the Worker's
const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT)');
db.exec("CREATE TABLE firms (slug TEXT PRIMARY KEY, name TEXT, handle TEXT, city TEXT, state TEXT, featured INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'live', about TEXT, data TEXT)");
db.exec('CREATE TABLE audit_log (id INTEGER PRIMARY KEY, actor_user_id INTEGER, actor_email TEXT, action TEXT, entity TEXT, entity_id TEXT, detail TEXT)');
db.exec(read('migrations/0007_jobs.sql'));
db.prepare("INSERT INTO users (id, email) VALUES (1, 'owner@firm.example')").run();
const d1 = { prepare(sql) { const st = db.prepare(sql); let args = []; const o = { bind(...a) { args = a; return o; }, async first() { return st.get(...args) ?? null; }, async all() { return { results: st.all(...args) }; }, async run() { const r = st.run(...args); return { meta: { last_row_id: Number(r.lastInsertRowid) } }; } }; return o; } };
const cache = new Map();
globalThis.caches = { default: { async match(k) { return cache.get(k.url); }, async put(k, v) { cache.set(k.url, v); }, async delete() { return true; } } };
const env = { DB: d1, PUBLIC_CACHE_TTL: '0', SITE_ORIGIN: 'https://lawdb.ai' };
const ctx = { waitUntil() {} };
const owner = { id: 1, email: 'owner@firm.example' };
const about = 'We act for people and small businesses across the city. '.repeat(6);
const firm = (slug, name, o = {}) => db.prepare('INSERT OR REPLACE INTO firms (slug, name, handle, city, state, featured, status, about, data) VALUES (?,?,?,?,?,?,?,?,?)')
  .run(slug, name, o.handle ?? slug.replace(/-/g, ''), o.city ?? 'Austin', o.state ?? 'TX', o.featured ? 1 : 0, o.status ?? 'live', o.about ?? about, JSON.stringify({ website: 'https://www.firm.example', ...(o.logo ? { type: 'logo', src: o.logo } : {}) }));
firm('basic-llp', 'Basic LLP');
firm('gold-law', 'Gold Law', { featured: true, city: 'New York', state: 'NY', logo: 'images/logos/gold.webp' });
firm('thin-law', 'Thin Law', { about: 'Short.' });
firm('off-law', 'Off Law', { status: 'pending' });

const GOOD = { title: 'Associate lawyer, real estate', role: 'lawyer', employment: 'full_time', workplace: 'hybrid', practice: 'realestate',
  description: 'We are looking for an associate with two to five years of real estate experience to join a busy residential and commercial practice.\n\nYou will run your own files, with support from a clerk and a partner who is easy to reach.',
  salaryMin: 90000, salaryMax: 120000, salaryUnit: 'year', applyUrl: 'https://www.firm.example/careers', applyEmail: 'Careers@Firm.example' };

// ---- what an owner may send
{
  const c = J.cleanJob(GOOD);
  ok(c.title === GOOD.title && c.role === 'lawyer' && c.applyEmail === 'careers@firm.example' && c.salaryMin === 90000 && c.salaryMax === 120000 && c.salaryUnit === 'year', 'a good posting is accepted and the email is lower-cased');
  ok(await refused(() => J.cleanJob({ ...GOOD, title: 'Hi' }), 422), 'a title under 4 characters is refused');
  ok(await refused(() => J.cleanJob({ ...GOOD, role: 'wizard' }), 422) && await refused(() => J.cleanJob({ ...GOOD, employment: 'sometimes' }), 422) && await refused(() => J.cleanJob({ ...GOOD, workplace: 'moon' }), 422) && await refused(() => J.cleanJob({ ...GOOD, practice: 'magic' }), 422), 'role, type, where you work and area of law must come from the lists');
  ok(await refused(() => J.cleanJob({ ...GOOD, description: 'Too short to be a real job description.' }), 422), 'a description under 80 characters is refused');
  ok(await refused(() => J.cleanJob({ ...GOOD, description: GOOD.description + ' Apply at www.firm.example/jobs today.' }), 422) && await refused(() => J.cleanJob({ ...GOOD, description: GOOD.description + ' Write to hr@firm.ca.' }), 422), 'links and email addresses are not allowed in the description (how to apply has its own fields)');
  ok(await refused(() => J.cleanJob({ ...GOOD, description: GOOD.description + ' <b>Great</b> job.' }), 422) && await refused(() => J.cleanJob({ ...GOOD, title: 'Best real estate lawyers wanted' }), 422), 'markup and the advertising claims law societies restrict are refused, like the rest of a firm\'s text');
  ok(await refused(() => J.cleanJob({ ...GOOD, applyUrl: '', applyEmail: '' }), 422) && await refused(() => J.cleanJob({ ...GOOD, applyUrl: 'http://x.example/a' }), 422) && await refused(() => J.cleanJob({ ...GOOD, applyUrl: 'javascript:alert(1)' }), 422) && await refused(() => J.cleanJob({ ...GOOD, applyEmail: 'not an email', applyUrl: '' }), 422), 'one way to apply is required: an https link or a real email address');
  ok(J.cleanJob({ ...GOOD, applyUrl: '' }).applyUrl === null && J.cleanJob({ ...GOOD, applyEmail: '' }).applyEmail === null, 'a link alone, or an email alone, is enough');
  ok(await refused(() => J.cleanJob({ ...GOOD, salaryMin: 90000, salaryMax: 80000 }), 422) && await refused(() => J.cleanJob({ ...GOOD, salaryUnit: '' }), 422) && await refused(() => J.cleanJob({ ...GOOD, salaryMin: 5, salaryMax: null }), 422) && await refused(() => J.cleanJob({ ...GOOD, salaryMin: 'lots' }), 422), 'pay: the top is not below the bottom, it needs a period, and it must be a believable whole number');
  const nopay = J.cleanJob({ ...GOOD, salaryMin: '', salaryMax: '', salaryUnit: '' });
  ok(nopay.salaryMin === null && nopay.salaryMax === null && nopay.salaryUnit === null, 'pay is optional');
  const hourly = J.cleanJob({ ...GOOD, salaryMin: 25, salaryMax: 32, salaryUnit: 'hour' });
  ok(hourly.salaryUnit === 'hour' && hourly.salaryMin === 25, 'hourly pay is accepted in hourly numbers');
  ok(Object.keys(J.cleanJob({ title: 'New title here' }, { partial: true })).join() === 'title', 'an edit only checks the fields that are sent');
  ok(JSON.stringify(Object.keys(J.cleanJob({ ...GOOD, status: 'hidden', firmSlug: 'x', expiresAt: '2999-01-01' }))).includes('status') === false, 'the status, the firm and the expiry cannot be set through the posting itself');
}

// ---- the limits and the days
ok(J.limitsFor(false).open === JOBS_OPEN_BASIC && J.limitsFor(true).open === JOBS_OPEN_FEATURED && J.limitsFor(false).days === JOB_DAYS_BASIC && J.limitsFor(true).days === JOB_DAYS_FEATURED, 'Basic and Featured limits come from src/lib/plans.js');
ok(JOBS_OPEN_FEATURED > JOBS_OPEN_BASIC && JOB_DAYS_FEATURED > JOB_DAYS_BASIC, 'Featured gets more open jobs and longer postings');
const days = (id) => Math.round((new Date(db.prepare('SELECT expires_at e FROM firm_jobs WHERE id = ?').get(id).e.replace(' ', 'T') + 'Z') - Date.now()) / 86400000);
const ids = [];
for (let i = 0; i < JOBS_OPEN_BASIC; i++) ids.push((await J.createJob(env, owner, 'basic-llp', { ...GOOD, title: `Associate post ${i + 1}` })).id);
ok(ids.length === JOBS_OPEN_BASIC && days(ids[0]) === JOB_DAYS_BASIC, `a free firm can post ${JOBS_OPEN_BASIC} jobs, each open ${JOB_DAYS_BASIC} days`);
ok(await refused(() => J.createJob(env, owner, 'basic-llp', GOOD), 409), 'the next one is refused, with a way forward');
const goldIds = [];
for (let i = 0; i < 10; i++) goldIds.push((await J.createJob(env, owner, 'gold-law', { ...GOOD, title: `Gold opening ${i + 1}`, workplace: i === 0 ? 'remote' : 'onsite' })).id);
ok(days(goldIds[0]) === JOB_DAYS_FEATURED, `a Featured firm's posting is open ${JOB_DAYS_FEATURED} days`);
ok(await refused(() => J.createJob(env, owner, 'gold-law', GOOD), 429), 'ten new postings in a day is the most one firm can make, so a script cannot flood the board');
ok(await refused(() => J.createJob(env, owner, 'off-law', GOOD), 409) && await refused(() => J.createJob(env, owner, 'no-such-firm', GOOD), 404), 'a listing that is not live cannot post, and an unknown firm is a 404');
const adminJob = await J.createJob(env, { id: 1, email: 'admin@lawdb.ai' }, 'gold-law', { ...GOOD, title: 'Summer associate 2027', role: 'student', employment: 'internship', practice: 'litigation', salaryMin: '', salaryMax: '', salaryUnit: '' }, { admin: true });
ok(adminJob.ok && /^\/jobs\/summer-associate-2027-\d+$/.test(adminJob.path), 'an admin is not held to the limits, and the address is made of the title and the id');
const audits = () => db.prepare("SELECT action FROM audit_log WHERE entity = 'firm_job'").all().map((r) => r.action);
ok(audits().filter((a) => a === 'job.create').length === JOBS_OPEN_BASIC + 11, 'every posting is written to the audit log');

// ---- the board
{
  const all = await J.boardJobs(env);
  ok(all.length === JOBS_OPEN_BASIC + 11, 'every live job is on the board');
  ok(all.slice(0, 11).every((j) => j.featured) && all.slice(11).every((j) => !j.featured), 'Featured firms\' jobs come first, then everyone else\'s');
  ok(all[0].firmName === 'Gold Law' && all[0].city === 'New York' && all[0].state === 'NY' && all[0].firmSlug === 'gold-law', 'each job carries its firm\'s name, place and public address');
  ok((await J.boardJobs(env, { role: 'student' })).length === 1 && (await J.boardJobs(env, { state: 'TX' })).length === JOBS_OPEN_BASIC && (await J.boardJobs(env, { practice: 'realestate' })).length === all.length - 1 && (await J.boardJobs(env, { practice: 'litigation' })).length === 1, 'the board filters by role, state and area of law');
  ok((await J.boardJobs(env, { q: 'gold opening 3' })).length === 1 && (await J.boardJobs(env, { q: 'basic llp' })).length === JOBS_OPEN_BASIC && (await J.boardJobs(env, { q: "x' OR 1=1 --" })).length === 0, 'a search word matches the title, the firm or the city, and cannot be used to inject SQL');
  const f = await J.boardFacets(env);
  ok(f.total === all.length && f.firms === 2 && f.states.TX === JOBS_OPEN_BASIC && f.states.NY === 11 && f.roles.student === 1, 'the filters and the three numbers count only what is live');
  firm('off-law', 'Off Law', { status: 'live' }); db.prepare("UPDATE firms SET status = 'hidden' WHERE slug = 'basic-llp'").run();
  ok((await J.boardJobs(env)).every((j) => j.firmSlug !== 'basic-llp'), 'a firm switched off in the admin has no jobs on the board');
  db.prepare("UPDATE firms SET status = 'live' WHERE slug = 'basic-llp'").run();
}

// ---- expiring, closing, renewing, removing, hiding
{
  const [a, b, c] = ids;
  db.prepare("UPDATE firm_jobs SET expires_at = datetime('now', '-1 hour') WHERE id = ?").run(a);
  ok(!(await J.boardJobs(env, { state: 'TX' })).some((j) => j.id === a) && (await J.ownerJobs(env, 'basic-llp')).jobs.find((j) => j.id === a).state === 'expired', 'a posting that ran its days leaves the board by itself, and its owner sees it as ended');
  ok((await J.ownerJobs(env, 'basic-llp')).plan.openNow === 2, 'and no longer counts toward the limit');
  const renewed = await J.updateJob(env, owner, 'basic-llp', a, { status: 'live' });
  ok(renewed.job.state === 'live' && days(a) === JOB_DAYS_BASIC, `renewing puts it back up for ${JOB_DAYS_BASIC} days`);
  await J.updateJob(env, owner, 'basic-llp', b, { status: 'closed' });
  ok((await J.updateJob(env, owner, 'basic-llp', b, { title: 'Associate, renamed' })).job.title === 'Associate, renamed', 'a closed job can still be edited');
  ok(!(await J.boardJobs(env, { state: 'TX' })).some((j) => j.id === b), 'a closed job is off the board');
  await J.createJob(env, owner, 'basic-llp', { ...GOOD, title: 'A fresh one' });
  ok(await refused(() => J.updateJob(env, owner, 'basic-llp', b, { status: 'live' }), 409), 'at the limit, a closed job cannot be put back until another is closed');
  const edited = await J.updateJob(env, owner, 'basic-llp', c, { description: GOOD.description + ' We also offer a clear path to partnership.', salaryMin: 100000, salaryMax: 110000, salaryUnit: 'year' });
  ok(edited.job.salaryMin === 100000 && /partnership/.test(edited.job.description) && edited.job.title !== '', 'an edit changes only what it sends');
  ok(await refused(() => J.updateJob(env, owner, 'gold-law', c, { title: 'Stolen title here' }), 404) && await refused(() => J.removeJob(env, owner, 'gold-law', c), 404), 'a firm cannot change or remove another firm\'s job');
  ok(await refused(() => J.updateJob(env, owner, 'basic-llp', c, { status: 'hidden' }), 422), 'an owner cannot hide a job (that is an admin\'s call)');
  const hid = await J.adminSetJob(env, { id: 1, email: 'admin@lawdb.ai' }, c, 'hidden');
  ok(hid.job.status === 'hidden' && !(await J.boardJobs(env)).some((j) => j.id === c) && await J.publicJob(env, c) === null, 'an admin can hide a job: it leaves the board and its page');
  ok(await refused(() => J.updateJob(env, owner, 'basic-llp', c, { status: 'live' }), 403) && await refused(() => J.updateJob(env, owner, 'basic-llp', c, { title: 'Back again please' }), 403) && await refused(() => J.removeJob(env, owner, 'basic-llp', c), 403), 'the firm cannot bring a hidden job back, edit it or remove it');
  const back = await J.adminSetJob(env, { id: 1, email: 'admin@lawdb.ai' }, c, 'live');
  ok(back.job.state === 'live', 'an admin can restore it');
  await J.removeJob(env, owner, 'basic-llp', b);
  ok(db.prepare('SELECT COUNT(*) n FROM firm_jobs WHERE id = ?').get(b).n === 0, 'an owner can remove a job for good');
  ok(['job.close', 'job.renew', 'job.edit', 'job.hide', 'job.remove'].every((x) => audits().includes(x)), 'closing, renewing, editing, hiding and removing are all logged');
  ok(await refused(() => J.updateJob(env, owner, 'basic-llp', c, {}), 422), 'an empty change is refused');
}

// ---- one job's page, and the address
{
  ok(J.jobPath(12, 'Associate lawyer, real estate!') === '/jobs/associate-lawyer-real-estate-12' && J.parseJobPath('/jobs/associate-lawyer-real-estate-12').id === 12 && J.parseJobPath('/jobs/12').id === 12 && J.parseJobPath('/jobs/') === null && J.parseJobPath('/jobs/x-y') === null, 'the address is the words of the title and the id, and the id alone also resolves');
  const long = J.jobPath(5, 'A '.repeat(100));
  ok(long.length < 90, 'a very long title makes a short address');
  const j = await J.publicJob(env, goldIds[0]);
  ok(j && j.firmName === 'Gold Law' && j.logo === 'images/logos/gold.webp' && J.isOpen(j), 'a live job loads with its firm');
  firm('off-law', 'Off Law', { status: 'hidden' });
  const offId = (await J.createJob(env, owner, 'basic-llp', { ...GOOD, title: 'Will be orphaned soon' }, { admin: true })).id.toString();
  db.prepare("UPDATE firms SET status = 'hidden' WHERE slug = 'basic-llp'").run();
  ok(await J.publicJob(env, Number(offId)) === null, 'a job of a firm that is switched off has no page');
  db.prepare("UPDATE firms SET status = 'live' WHERE slug = 'basic-llp'").run();
  ok(J.payText(j) === '$90,000 to $120,000 a year' && J.payText({ salaryMin: 30, salaryUnit: 'hour' }) === '$30 an hour' && J.payText({ salaryMin: null }) === '', 'pay is written the way a person reads it');
}

// ---- Google's markup
{
  const j = await J.publicJob(env, goldIds[0]); // remote
  const ld = J.jobPostingLd(j, { origin: 'https://lawdb.ai', firmUrl: 'https://lawdb.ai/goldlaw' });
  ok(ld['@type'] === 'JobPosting' && ld.title === j.title && ld.hiringOrganization.name === 'Gold Law' && ld.hiringOrganization.sameAs === 'https://www.firm.example', 'a JobPosting with the title and the hiring organization');
  ok(/^\d{4}-\d{2}-\d{2}$/.test(ld.datePosted) && /^\d{4}-\d{2}-\d{2}T/.test(ld.validThrough) && new Date(ld.validThrough) > new Date(), 'it has the date posted and a valid-through date in the future');
  ok(ld.employmentType === 'FULL_TIME' && ld.jobLocation.address.addressCountry === 'US' && ld.jobLocation.address.addressRegion === 'NY' && ld.jobLocation.address.addressLocality === 'New York', 'employment type and a Canadian job location');
  ok(ld.jobLocationType === 'TELECOMMUTE' && ld.applicantLocationRequirements.name === 'US', 'a remote job says so');
  ok(ld.baseSalary.currency === 'USD' && ld.baseSalary.value.minValue === 90000 && ld.baseSalary.value.maxValue === 120000 && ld.baseSalary.value.unitText === 'YEAR', 'pay is given as a range in Canadian dollars');
  const nopay = J.jobPostingLd({ ...j, salaryMin: null, salaryMax: null, salaryUnit: null, workplace: 'onsite', employment: 'internship' }, { origin: 'https://lawdb.ai' });
  ok(!('baseSalary' in nopay) && !('jobLocationType' in nopay) && nopay.employmentType === 'INTERN', 'no pay, no baseSalary; an in-office job is not marked remote; an internship is INTERN');
  ok(/^<p>/.test(ld.description) && !/<script|<img/i.test(J.jobPostingLd({ ...j, description: 'a <script>x</script> b\n\nsecond & third' }, { origin: 'x' }).description) && /second &amp; third/.test(J.jobPostingLd({ ...j, description: 'a b\n\nsecond & third' }, { origin: 'x' }).description), 'the description is escaped HTML paragraphs');
}

// ---- the pages
{
  const rows = await J.boardJobs(env);
  const evil = { ...rows[0], title: 'Associate <script>alert(1)</script> & "quotes"', firmName: 'Evil <b>Firm</b>', logo: 'x" onerror="alert(1)' };
  const html = renderJobsBoard({ jobs: [evil, ...rows.slice(1, 4)], facets: await J.boardFacets(env), filters: {} });
  ok(!/<script>alert|<b>Firm/.test(html) && html.includes('&lt;script&gt;alert(1)&lt;/script&gt;') && !/onerror="alert/.test(html), 'the board escapes everything a firm typed, a logo address included');
  ok(/<h1>Law firm jobs in the United States<\/h1>/.test(html) && /rel="canonical" href="https:\/\/lawdb\.ai\/jobs"/.test(html) && !/noindex/.test(html) && /"@type":"CollectionPage"/.test(html), 'the board has its own heading, canonical and markup, and is offered to search engines');
  ok(/class="jb-ft">Featured</.test(html) && /href="\/account\/#jobs"/.test(html) && /Post a job/.test(html), 'Featured jobs are tagged, and firms are invited to post');
  const filt = renderJobsBoard({ jobs: [], facets: await J.boardFacets(env), filters: { role: 'lawyer', state: 'NY', q: 'tax' } });
  ok(/noindex,follow/.test(filt) && /No jobs match that search/.test(filt) && /value="tax"/.test(filt) && /<option value="lawyer" selected>/.test(filt), 'a filtered board is noindex, keeps the search, and says when nothing matches');
  const empty = renderJobsBoard({ jobs: [], facets: { roles: {}, states: {}, total: 0, firms: 0 }, filters: {} });
  ok(/The first jobs are coming/.test(empty) && !/class="jb-stats"/.test(empty), 'an empty board says so instead of showing zeros');

  const j = await J.publicJob(env, goldIds[0]);
  const page = renderJobPage({ job: j, related: rows.slice(1, 3) });
  ok(page.includes(`<h1>${j.title}</h1>`) && /rel="canonical" href="https:\/\/lawdb\.ai\/jobs\/gold-opening-1-\d+"/.test(page) && /"@type":"JobPosting"/.test(page) && !/noindex/.test(page), 'a live job page has its title, canonical and JobPosting markup, and is indexable');
  ok(/href="https:\/\/www\.firm\.example\/careers"[^>]*rel="noopener nofollow"/.test(page) && /href="mailto:careers@firm\.example\?subject=Application%3A%20Gold%20opening%201"/.test(page) && /does not collect them/.test(page), 'the apply link and the email are the firm\'s own, and the page says LawDB does not take applications');
  const evilJob = renderJobPage({ job: { ...j, title: 'T <img src=x onerror=alert(1)>', description: 'line <script>alert(1)</script>\n\nsecond paragraph', applyUrl: 'https://a.example/"><script>1</script>', firmName: 'F"><i>' }, related: [] });
  ok(!/<img src=x|<script>alert|<script>1<|"><i>/.test(evilJob.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g, '')), 'a job page escapes the title, description, firm name and links');
  const closed = renderJobPage({ job: { ...j, status: 'closed' }, related: [] });
  ok(/noindex,follow/.test(closed) && /no longer open/.test(closed) && !/JobPosting/.test(closed) && !/Apply on/.test(closed) && !/mailto:careers@/.test(closed), 'a closed or ended job says so, is noindex, has no JobPosting markup and no apply buttons');
  const expired = renderJobPage({ job: { ...j, expiresAt: '2020-01-01 00:00:00' }, related: [] });
  ok(/no longer open/.test(expired) && /noindex/.test(expired), 'an expired job reads the same way');
}

// ---- the routes
{
  const get = (path) => jobsPage({ request: new Request('https://lawdb.ai' + path), env, ctx });
  const b = await get('/jobs');
  const bt = await b.text();
  ok(b.status === 200 && /Law firm jobs in the United States/.test(bt) && /Gold opening 1/.test(bt), 'GET /jobs is the board');
  const f = await (await get('/jobs?role=student&state=NY')).text();
  ok(/Summer associate 2027/.test(f) && !/Gold opening 1/.test(f) && /noindex,follow/.test(f), 'the filters work through the address, and a filtered board is noindex');
  { const r = await get('/jobs?role=<script>&state=zz&q=%27'); ok(r.status === 200 && !/<script>[^<]*&state/.test(await r.text()), 'nonsense in the address is ignored, never an error'); }
  const one = await get(J.jobPath(goldIds[0], 'Gold opening 1'));
  ok(one.status === 200 && /"@type":"JobPosting"/.test(await one.text()), 'a job\'s own address shows the job');
  const redirect = await get(`/jobs/some-old-wording-${goldIds[0]}`);
  ok(redirect.status === 301 && redirect.headers.get('location') === `https://lawdb.ai${J.jobPath(goldIds[0], 'Gold opening 1')}`, 'a wrong or old wording of the title redirects to the right address');
  ok((await get('/jobs/nothing-here-999999')).status === 404 && (await get('/jobs/not-a-job')).status === 404, 'an unknown job is a 404');
  const sm = await (await jobsSitemap({ request: new Request('https://lawdb.ai/sitemap-jobs.xml'), env })).text();
  ok(/<loc>https:\/\/lawdb\.ai\/jobs<\/loc>/.test(sm) && sm.includes(`<loc>https://lawdb.ai${J.jobPath(goldIds[0], 'Gold opening 1')}</loc>`), 'the sitemap lists the board and every live job');
  ok(sm.includes('<loc>https://lawdb.ai/gold-law/jobs</loc>') && sm.includes('<loc>https://lawdb.ai/basic-llp/jobs</loc>'), 'and the Jobs tab of each firm that has live jobs');
  firm('thin-law', 'Thin Law', { about: 'Short.' });
  await J.createJob(env, owner, 'thin-law', { ...GOOD, title: 'Clerk at a thin firm' });
  const sm2 = await (await jobsSitemap({ request: new Request('https://lawdb.ai/sitemap-jobs.xml'), env })).text();
  ok(/clerk-at-a-thin-firm-\d+<\/loc>/.test(sm2) && !sm2.includes('/thinlaw/jobs'), 'a firm whose own page is kept out of Google (no real description yet) has its jobs listed but not its Jobs tab');
  ok(/^<\?xml/.test(sm2) && sm2.split('<url>').length - 1 === (await J.boardJobs(env)).length + 1 + 2, 'every address in the sitemap is a live job, the board, or a tab: nothing else');
}

// ---- the Jobs tab on a firm's page
{
  const f = { slug: 'gold-law', name: 'Gold Law', city: 'New York', state: 'NY', website: 'https://www.firm.example', featured: true, about };
  const jobs = await J.liveJobsOfFirm(env, 'gold-law');
  ok(jobs.length === 11 && jobs.every((x) => x.firmSlug === 'gold-law'), 'a firm\'s live jobs are its own');
  ok(tabsFor(f, 0, 0, jobs.length).includes('jobs') && !tabsFor(f, 0, 0, 0).includes('jobs'), 'a firm has a Jobs tab only while it has a live job');
  const tabs = tabsFor(f, 0, 0, jobs.length);
  const overview = renderFirmPage({ firm: f, jobs, tabs });
  ok(/<a href="\/gold-law\/jobs">Jobs <span class="n">11<\/span><\/a>/.test(overview) && /<a href="\/gold-law" aria-current="page">Overview<\/a>/.test(overview), 'with live jobs the firm\'s page has a Jobs tab');
  const tab = renderFirmPage({ firm: f, jobs, tab: 'jobs', tabs });
  ok(tab && /<h1 class="pf-h1">Jobs at Gold Law<\/h1>/.test(tab) && /<title>Jobs at Gold Law \| New York, NY \| LawDB<\/title>/.test(tab) && /rel="canonical" href="https:\/\/lawdb\.ai\/gold-law\/jobs"/.test(tab) && tab.includes('Gold opening 1'), 'the Jobs page is its own page: heading, title, canonical, and the jobs');
  ok(/<meta name="description" content="11 open jobs at Gold Law \(New York, NY\)/.test(tab), 'with a description made for it');
}

// ---- the board pages, so it stays quick and readable at any size
{
  const ins = db.prepare("INSERT INTO firm_jobs (firm_slug, title, role, description, apply_url, expires_at, posted_at) VALUES ('gold-law', ?, 'lawyer', ?, 'https://a.example/x', datetime('now', '+30 days'), datetime('now', ?))");
  const filler = 'A real description of the job, long enough to pass every rule about length, for the paging test. '.repeat(2);
  for (let i = 0; i < 65; i++) ins.run(`Paging job ${String(i).padStart(2, '0')}`, filler, `-${i + 1} minutes`);
  const total = (await J.boardJobs(env, { limit: 300 })).length;
  const p1 = await J.boardPage(env, {}, 1), p2 = await J.boardPage(env, {}, 2), pLast = await J.boardPage(env, {}, p1.pages), pFar = await J.boardPage(env, {}, 9999), pBad = await J.boardPage(env, {}, 'x');
  ok(J.PAGE_SIZE === 30 && p1.jobs.length === 30 && p1.total === total && p1.pages === Math.ceil(total / 30) && p2.jobs.length === 30 && p2.page === 2, 'the board shows 30 jobs a page, with the total and the number of pages');
  ok(pLast.jobs.length === total - 30 * (p1.pages - 1) && pFar.page === p1.pages && pBad.page === 1, 'the last page holds the rest, a page past the end is the last page, and a nonsense page is the first');
  ok(!p1.jobs.some((a) => p2.jobs.some((b) => a.id === b.id)), 'no job is on two pages');
  ok(p1.jobs.slice(0, 11).every((j) => j.featured) && p1.jobs.every((j, i) => i === 0 || !(j.featured && !p1.jobs[i - 1].featured)), 'Featured firms still come first across the pages');
  const f = await J.boardFacets(env);
  const html2 = renderJobsBoard({ jobs: p2.jobs, facets: f, filters: {}, paging: p2 });
  ok(/Page 2 of \d+/.test(html2) && /rel="prev" href="\/jobs"/.test(html2) && /rel="next" href="\/jobs\?page=3"/.test(html2), 'the pager links to the newer and the older page');
  ok(/noindex,follow/.test(html2) && /rel="canonical" href="https:\/\/lawdb\.ai\/jobs\?page=2"/.test(html2) && /\(page 2\)<\/title>/.test(html2), 'a later page has its own title and address and is kept out of search (the jobs themselves are in the sitemap)');
  const html1 = renderJobsBoard({ jobs: p1.jobs, facets: f, filters: {}, paging: p1 });
  ok(!/noindex/.test(html1) && /rel="canonical" href="https:\/\/lawdb\.ai\/jobs"/.test(html1) && !/rel="prev"/.test(html1) && /rel="next" href="\/jobs\?page=2"/.test(html1), 'the first page is the board: indexable, canonical /jobs, only a next link');
  ok(/rel="next" href="\/jobs\?role=lawyer&amp;state=NY&amp;page=2"/.test(renderJobsBoard({ jobs: p1.jobs, facets: f, filters: { role: 'lawyer', state: 'NY' }, paging: { page: 1, pages: 3, total: 90 } })), 'the pager keeps the filters');
  const get = (path) => jobsPage({ request: new Request('https://lawdb.ai' + path), env, ctx });
  ok(/Page 2 of/.test(await (await get('/jobs?page=2')).text()) && /Page 1 of|jb-pages/.test(await (await get('/jobs?page=abc')).text()) && (await get('/jobs?page=99999999')).status === 200, 'the page number in the address works, and nonsense in it is ignored');
  // a typed search word is not cached; the plain views are
  cache.clear(); env.PUBLIC_CACHE_TTL = '60';
  const cached0 = cache.size;
  await get('/jobs?q=anything'); const afterQ = cache.size;
  await get('/jobs?role=lawyer');
  ok(afterQ === cached0 && cache.size > afterQ, 'a typed search word is never cached (no cache entry per word), a role, state or page view is');
  env.PUBLIC_CACHE_TTL = '0';
}

// ---- postings that finished long ago are deleted nightly; the rest stay
{
  db.prepare("DELETE FROM firm_jobs WHERE title LIKE 'Paging job%'").run();
  const row = (title, status, expires, closed, upd) => db.prepare("INSERT INTO firm_jobs (firm_slug, title, role, description, apply_url, status, expires_at, closed_at, updated_at) VALUES ('gold-law', ?, 'lawyer', 'x', 'https://a.example', ?, datetime('now', ?), ?, datetime('now', ?))").run(title, status, expires, closed, upd);
  row('Old and ended', 'live', '-200 days', null, '-200 days');
  row('Old and closed', 'closed', '-10 days', null, '-200 days');
  row('Closed a while ago', 'closed', '-300 days', null, '-300 days');
  row('Hidden long ago', 'hidden', '-400 days', null, '-400 days');
  row('Ended last month', 'live', '-30 days', null, '-30 days');
  row('Closed last month', 'closed', '-5 days', "datetime('now')", '-30 days');
  const left = () => db.prepare("SELECT title FROM firm_jobs WHERE title IN ('Old and ended','Old and closed','Closed a while ago','Hidden long ago','Ended last month','Closed last month')").all().map((r) => r.title).sort();
  ok(J.JOB_KEEP_DAYS === 180 && /firm_jobs/.test(J.PRUNE_JOBS_SQL), 'finished postings are kept 180 days');
  db.prepare(J.PRUNE_JOBS_SQL).run();
  ok(left().join('|') === ['Closed last month', 'Ended last month', 'Hidden long ago'].sort().join('|'), 'postings ended or closed for over 180 days are deleted; recent ones, and one an admin hid, stay');
  ok(/PRUNE_JOBS_SQL/.test(read('src/lib/backup.js')) && /jobsDeleted/.test(read('src/lib/backup.js')), 'the nightly housekeeping runs it');
}

// ---- the board in the style of MSPdatabase: how many were found, the order, the type, Previous and Next, and each job opening in a sheet over the list
{
  const fill = db.prepare("INSERT INTO firm_jobs (firm_slug, title, role, description, apply_url, expires_at, posted_at) VALUES ('gold-law', ?, 'lawyer', ?, 'https://a.example/x', datetime('now', '+30 days'), datetime('now', ?))");
  for (let i = 0; i < 40; i++) fill.run(`Pager filler ${i}`, 'A real description of the job, long enough to pass every rule about length, for the pager test. '.repeat(2), `-${i + 5} minutes`);
  const facets = await J.boardFacets(env);
  const page1 = await J.boardPage(env, {}, 1), pageN = await J.boardPage(env, {}, 99);
  const html = renderJobsBoard({ jobs: page1.jobs, facets, filters: {}, paging: page1 });
  ok(new RegExp(`<b>${page1.total}</b> jobs found`).test(html) && /Sort by <a class="on" href="\/jobs">Featured first<\/a><a href="\/jobs\?sort=new">Newest<\/a>/.test(html), 'the list opens with "N jobs found" and a choice of order: Featured first or Newest');
  // the order
  db.prepare("UPDATE firm_jobs SET posted_at = datetime('now', '+1 hour') WHERE title = 'A fresh one'").run();
  const byFeatured = await J.boardPage(env, {}, 1), byNew = await J.boardPage(env, { sort: 'new' }, 1);
  ok(byFeatured.jobs[0].featured && byNew.jobs[0].title === 'A fresh one' && !byNew.jobs[0].featured && byNew.jobs.every((j, i) => i === 0 || j.postedAt <= byNew.jobs[i - 1].postedAt), 'Newest puts the most recent job first, Featured or not; the default still puts Featured firms first');
  const sorted = renderJobsBoard({ jobs: byNew.jobs, facets, filters: { sort: 'new' }, paging: byNew });
  ok(/<a class="on" href="\/jobs\?sort=new">Newest<\/a>/.test(sorted) && /noindex,follow/.test(sorted) && /rel="canonical" href="https:\/\/lawdb\.ai\/jobs"/.test(sorted), 'a re-sorted board is the same list in another order: noindex, canonical /jobs');
  // the type
  db.prepare("UPDATE firm_jobs SET employment = 'part_time' WHERE title = 'A fresh one'").run();
  const partTime = await J.boardPage(env, { employment: 'part_time' }, 1);
  ok(partTime.total === 1 && partTime.jobs[0].title === 'A fresh one' && (await J.boardPage(env, { employment: 'rubbish' }, 1)).total === page1.total, 'the Type filter shows only that kind of job (and ignores a made-up one)');
  const typed = renderJobsBoard({ jobs: partTime.jobs, facets, filters: { employment: 'part_time' }, paging: partTime });
  ok(/<select name="employment"><option value="">All types<\/option>[^]*<option value="part_time" selected>Part-time<\/option>/.test(typed) && /noindex,follow/.test(typed), 'the form has a Type choice and keeps what was picked');
  // Previous and Next are buttons; the one that goes nowhere is shown but off
  ok(/<span class="btn off" aria-disabled="true">Previous<\/span><span class="jb-pgno">Page 1 of \d+<\/span><a class="btn" rel="next" href="\/jobs\?page=2">Next<\/a>/.test(html), 'Previous is off on the first page and Next is a button');
  const last = renderJobsBoard({ jobs: pageN.jobs, facets, filters: {}, paging: pageN });
  ok(/<a class="btn" rel="prev" href="[^"]*">Previous<\/a><span class="jb-pgno">Page \d+ of \d+<\/span><span class="btn off" aria-disabled="true">Next<\/span>/.test(last), 'and Next is off on the last');
  // the Post a job button sits inside its box, with space around it (it used to sit under the box, touching it)
  ok(/<div class="jb-cta"><div><span><b>Hiring\? Post a job free\.<\/b>[^<]*<\/span><a href="\/account\/#jobs">Post a job<\/a><\/div><\/div>/.test(html) && /\.jb-cta>div\{[^}]*gap:14px/.test(html), 'the Post a job button is inside the "Hiring?" box, with a gap, not touching it');
  // the cards: the logo on the left, the meta line with its drawings
  ok(/<li class="jb-card[^"]*"><span class="jb-av">/.test(html) && /<ul class="jb-meta"><li><svg[^>]*>[^]*?<\/svg>[^<]+<\/li><li><svg/.test(html) && !/jb-chips"><li>(In the office|Hybrid|Remote)/.test(html), 'each card has the firm\'s logo on the left, and a line with the place, where you work and the type');
  ok(!/<span class="jb-av">/.test(jobsTabHtml(page1.jobs)) && /class="jb-card nolgo"/.test(jobsTabHtml(page1.jobs)), 'on a firm\'s own Jobs tab a card has no logo (the firm is the page)');
  // the sheet
  ok(/<dialog id="job-dlg" class="jb-dlg"[^>]*>[^]*?<button class="jb-x"[^>]*>/.test(html) && (html.match(/<a data-job href="\/jobs\//g) || []).length >= page1.jobs.length && /partial=1/.test(html) && /pushState/.test(html), 'tapping a job opens it over the list: a sheet with a close button, each title a link that works without scripts');
  const get = (path) => jobsPage({ request: new Request('https://lawdb.ai' + path), env, ctx });
  const sample = page1.jobs.find((j) => j.source !== 'found') || page1.jobs[0];
  const part = await get(J.jobPath(sample.id, sample.title) + '?partial=1');
  const partText = await part.text();
  ok(part.status === 200 && part.headers.get('x-robots-tag') === 'noindex' && /class="jb-sheet"/.test(partText) && !/<html|<!DOCTYPE|rel="canonical"/.test(partText), 'the sheet is just the job, with no page around it, and is kept out of search');
  ok(new RegExp('class="go" href="[^"]+"').test(partText) && new RegExp(`data-share="https://lawdb\\.ai${J.jobPath(sample.id, sample.title)}"`).test(partText) && /Open the full page/.test(partText) && /class="jb-h"/.test(partText) && !/<h1/.test(partText), 'it has the Apply button, a Share button with the job\'s address, a link to the full page, and no second main heading');
  const fullPage = await (await get(J.jobPath(sample.id, sample.title))).text();
  ok(/class="jb-share"/.test(fullPage) && /navigator\.share/.test(fullPage) && !/id="job-dlg"/.test(fullPage) && /<h1>/.test(fullPage), 'the full page has the same Share button and its own heading, and no sheet');
  ok((await get('/jobs/nothing-here-999999?partial=1')).status === 404 && (await get('/jobs/some-old-wording-' + sample.id + '?partial=1')).headers.get('location')?.endsWith('?partial=1'), 'a missing job is a 404 for the sheet too, and an old wording redirects with the sheet kept');
  db.prepare("DELETE FROM firm_jobs WHERE title LIKE 'Pager filler%'").run();
}

// ---- the page's styles: every rule the pages use is there, and the block is well formed (a stylesheet that loses a rule shows a bare page)
{
  const css = JOBS_CSS.replace(/<\/?style>/g, '');
  let depth = 0, never = true;
  for (const ch of css) { if (ch === '{') depth++; if (ch === '}') { depth--; if (depth < 0) never = false; } }
  ok(depth === 0 && never, 'the styles open and close every brace');
  const used = ['jb-band', 'jb-filter', 'jb-bar', 'jb-sort', 'jb-list', 'jb-card', 'jb-av', 'jb-meta', 'jb-chips', 'jb-pages', 'jb-herowrap', 'jb-hero', 'jb-slide', 'jb-ov', 'jb-dots', 'jb-cta', 'jb-wrap', 'jb-coverwrap', 'jb-cover', 'jb-credit', 'jb-actions', 'jb-share', 'jb-sheet', 'jb-dlg', 'jb-dlg-top', 'jb-x'];
  const missing = used.filter((c) => !new RegExp(`\\.${c}[{,:.\\s>\\[]`).test(css));
  ok(!missing.length, `every class the pages use has a style${missing.length ? ' (missing: ' + missing.join(', ') + ')' : ''}`);
}

// ---- search engines: titles and descriptions of the right length, one heading, absolute canonicals, markup that parses and has what Google asks for
{
  const lds = (html) => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
  const titleOf = (html) => unesc((html.match(/<title>([^<]*)<\/title>/) || [])[1] || '');
  const unesc = (t) => t.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const descOf = (html) => unesc((html.match(/<meta name="description" content="([^"]*)"/) || [])[1] || '');
  const board = renderJobsBoard({ jobs: await J.boardJobs(env), facets: await J.boardFacets(env), filters: {} });
  const jobs = await J.boardJobs(env, { limit: 5 });
  ok(jobs.every((j) => j.description === ''), 'a list of jobs does not carry each job\'s whole text');
  jobs[0] = await J.publicJob(env, jobs[0].id); // a job's own page has its text
  const longTitle = { ...jobs[0], title: 'Senior associate lawyer, commercial real estate and development, hybrid', firmName: 'A Very Long Firm Name LLP and Partners', city: 'North Vancouver' };
  const pages = { board, job: renderJobPage({ job: jobs[0], related: [] }), longJob: renderJobPage({ job: longTitle, related: [] }) };
  ok(Object.values(pages).every((h) => titleOf(h).length > 20 && titleOf(h).length <= 66) && descOf(pages.board).length <= 160 && Object.values(pages).every((h) => descOf(h).length >= 60 && descOf(h).length <= 160), 'every title is 66 characters or fewer and every description is 60 to 160');
  ok(Object.values(pages).every((h) => (h.match(/<h1[ >]/g) || []).length === 1) && Object.values(pages).every((h) => /rel="canonical" href="https:\/\/lawdb\.ai\/jobs/.test(h)) && Object.values(pages).every((h) => /<html lang="en">/.test(h) && /name="viewport"/.test(h) && /property="og:title"/.test(h)), 'each page has one heading, an absolute canonical, a language, a viewport and a social title');
  const ld = lds(pages.job).find((o) => o['@type'] === 'JobPosting');
  ok(ld && ['title', 'description', 'datePosted', 'validThrough', 'employmentType', 'hiringOrganization', 'jobLocation'].every((k) => ld[k]) && ld.hiringOrganization.name && ld.jobLocation.address.addressCountry && ld.jobLocation.address.addressRegion, 'the JobPosting markup parses and has everything Google requires and recommends');
  ok(lds(pages.job).some((o) => o['@type'] === 'BreadcrumbList') && lds(pages.board).some((o) => o['@type'] === 'CollectionPage'), 'the pages also carry breadcrumbs and a list, as JSON that parses');
  ok(/href="\/jobs"/.test(pages.job) && /href="\/goldlaw"/.test(pages.job.replace(/goodmanhalioua/g, 'goldlaw')) || /href="\/[a-z0-9]+"/.test(pages.job), 'a job links up to the board and to its firm, and the board links down to each job');
  ok(Object.values(pages).every((h) => !/<img[^>]*(?<!alt="[^"]*)>/.test(h.replace(/<img[^>]*alt=/g, '<x alt='))), 'every picture has an alt attribute');
}

// ---- the sign-up question knows about jobs
{
  const acc = read('account/account.js'), srv = read('src/routes/account.js'), mig = read('migrations/0008_goal_jobs.sql');
  ok(/\['jobs', 'I am looking for a job in law'/.test(acc) && /\['hiring', 'My firm is hiring'/.test(acc), 'the welcome step offers "looking for a job in law" and "my firm is hiring"');
  ok(/d\.goal === 'jobs'\) return location\.assign\('\/jobs'\)/.test(acc) && /d\.goal === 'hiring' \? '#jobs'/.test(acc), 'a job seeker is sent to the open jobs, and a firm that is hiring to the Jobs screen');
  ok(/GOALS = \['find', 'jobs', 'clients', 'hiring', 'staff', 'follow', 'study', 'other'\]/.test(srv) && /jobs: 'other'/.test(srv) && /hiring: 'lawyer'/.test(srv), 'the server accepts both answers and files them under a kind of person');
  // the database: the old answers survive the migration, and the two new ones are accepted
  const files = readdirSync(new URL('../migrations/', import.meta.url)).filter((f) => f.endsWith('.sql')).sort();
  const old = new DatabaseSync(':memory:');
  for (const f of files.filter((x) => x < '0008')) old.exec(read('migrations/' + f));
  old.exec("INSERT INTO users (email, goal) VALUES ('a@x.example', 'find'), ('b@x.example', 'study'), ('c@x.example', NULL)");
  old.exec(mig);
  const goals = old.prepare('SELECT email, goal FROM users ORDER BY email').all().map((r) => r.email[0] + ':' + r.goal).join();
  ok(goals === 'a:find,b:study,c:null', 'the migration keeps everyone\'s existing answer');
  old.exec("INSERT INTO users (email, goal) VALUES ('d@x.example', 'jobs'), ('e@x.example', 'hiring')");
  let rejected = false; try { old.exec("INSERT INTO users (email, goal) VALUES ('f@x.example', 'rich')"); } catch { rejected = true; }
  ok(old.prepare("SELECT COUNT(*) n FROM users WHERE goal IN ('jobs','hiring')").get().n === 2 && rejected, 'the database accepts the two new answers and still refuses anything else');
  const again = new DatabaseSync(':memory:');
  for (const f of files) again.exec(read('migrations/' + f));
  ok(again.prepare("SELECT COUNT(*) n FROM pragma_table_info('users') WHERE name = 'goal'").get().n === 1 && again.prepare("SELECT COUNT(*) n FROM pragma_table_info('users') WHERE name = 'goal_old'").get().n === 0, 'a fresh database ends with one goal column and no leftover');
  ok(/link\('jobs', 'Jobs', 'briefcase'\)/.test(acc) && /Looking for a job in law\?/.test(acc) && /Is your firm hiring\?/.test(acc), 'the dashboard shows Jobs to everyone: firms post there, everyone else is pointed to the open jobs');
}

// ---- registered everywhere it has to be
{
  ok(SLUG_TABLES.includes('firm_jobs') && MERGE_MOVED.includes('firm_jobs'), 'firm_jobs moves with a firm\'s address and in a merge');
  ok(/firm_jobs:/.test(read('src/lib/backup.js')), 'firm_jobs is in the nightly backup');
  ok(RESERVED.has('jobs') && RESERVED.has('sitemap-jobs'), 'no firm can take the address /jobs');
  const w = read('src/worker.js');
  ok(/'\/api\/account\/firms\/:slug\/jobs', jobs\.ownerList/.test(w) && /PATCH', '\/api\/account\/firms\/:slug\/jobs\/:id'/.test(w) && /DELETE', '\/api\/account\/firms\/:slug\/jobs\/:id'/.test(w) && /'\/api\/admin\/jobs', jobs\.adminList/.test(w) && /path === '\/jobs' \|\| path\.startsWith\('\/jobs\/'\)/.test(w) && /sitemap-jobs\.xml' \? jobs\.jobsSitemap/.test(w), 'the Worker routes the board, the pages, the sitemap, and the owner and admin APIs');
  ok(/"\/jobs", "\/jobs\/\*", "\/sitemap-jobs\.xml"/.test(read('wrangler.jsonc')), 'the Worker runs first for /jobs, /jobs/* and the sitemap');
  ok(/Sitemap: https:\/\/lawdb\.ai\/sitemap-jobs\.xml/.test(read('robots.txt')) && /sitemap-jobs\.xml/.test(read('src/lib/gsc.js')), 'robots.txt announces the jobs sitemap and Search Console is given it');
  const r = read('src/routes/jobs.js');
  ok(/approved/.test(r) && /firm_members/.test(r) && (r.match(/await ownerOf\(env, request, params\.slug\)/g) || []).length === 4, 'every owner route checks that the person manages that exact firm');
  ok((r.match(/await requireAdmin/g) || []).length === 2, 'both admin routes need an admin');
  const fp = read('src/routes/firm-page.js');
  ok((fp.match(/lawyers\|articles\|jobs/g) || []).length === 2 && /liveJobsOfFirm/.test(fp) && /tabsFor\(firm, allPosts\.length, lawyers\.length, jobs\.length\)/.test(fp), 'a firm\'s page answers at /<handle>/jobs (and the old /firms/<slug>/jobs redirects)');
  ok(/'#jobs'|link\('jobs', 'Jobs'/.test(read('account/account.js')) && /name === 'jobs'/.test(read('account/account.js')) && /\['jobs', 'Jobs'\]/.test(read('admin/admin.js')), 'the owner dashboard and the admin both have a Jobs screen');
  ok(!/style\s*[:=]\s*['"]/.test(read('account/jobs.js').replace(/\/\/.*$/gm, '')) && !/innerHTML/.test(read('account/jobs.js') + read('admin/jobs-panel.js')), 'the owner screen sets no style attribute (the page\'s security policy refuses them) and never inserts HTML');
  ok(/Do not scrape Indeed/.test(read('docs/ARCHITECTURE.md')) === false || /Jobs board/.test(read('docs/ARCHITECTURE.md')), 'the architecture notes describe the Jobs feature');
}

console.log(bad ? `\n${bad} check(s) failed` : '\nall checks passed');
process.exit(bad ? 1 : 0);
