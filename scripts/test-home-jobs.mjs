// The "Legal jobs on LawDB" card in the home page's feed (src/lib/home-jobs.js picks the jobs, src/render/home-jobs.js draws them, src/routes/home-news.js puts the card after the second story).
//   node --no-warnings scripts/test-home-jobs.mjs
import { readFileSync } from 'node:fs';
import { jobPlace, isOver, homeJobs, SHOWN } from '../src/lib/home-jobs.js';
import { homeJobsCard, intoFeed, calmTitle, HOME_JOBS_CSS, HOME_JOBS_JS } from '../src/render/home-jobs.js';

let bad = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) bad++; };
const cities = [{ city: 'Atlanta', state: 'GA' }, { city: 'Orlando', state: 'FL' }, { city: 'Tampa', state: 'FL' }, { city: 'Austin', state: 'TX' }, { city: 'Coeur d\u2019Alene', state: 'ID' }, { city: 'Dallas', state: 'TX' }];
const place = (o) => { const p = jobPlace({ city: 'Miami', state: 'FL', title: 'Law Clerk', description: '', ...o }, cities); return `${p.city} ${p.state}`; };

// ---- where the job is
ok(place({ title: 'Litigation Associate \u2013 Tampa' }) === 'Tampa FL' && place({ title: 'Legal Assistant (Austin, TX)' }) === 'Austin TX' && place({ title: "Receptionist \u2013 Coeur d'Alene, ID" }) === 'Coeur d\u2019Alene ID', 'a city in the title is where the job is, not the city the firm is listed in');
ok(place({ description: 'seeking a full-time Legal Assistant to join our Orlando office to provide support' }) === 'Orlando FL', '"our Orlando office" in the posting says it too');
ok(place({ city: 'Dallas', state: 'TX', description: 'a position in our downtown Dallas office. We also have our Orlando office.' }) === 'Dallas TX', "a posting that names the firm's own city keeps it");
ok(place({ title: 'Associate Lawyer \u2013 Family Law', description: 'Help our legal office run well.' }) === 'Miami FL' && place({ title: 'Tampa Smith Fellowship' }) === 'Miami FL', 'words that are not a place change nothing');

// ---- a posting whose own closing date has passed
const now = new Date('2026-12-28T12:00:00Z');
ok(isOver('We are now accepting applications for Summer 2027 until August 15, 2026.', now) && isOver('Application deadline: November 30, 2026', now), 'a posting that says it closed is left out');
ok(!isOver('Applications are open until January 15, 2027.', now) && !isOver('Founded on May 1, 1990. This position will remain posted until filled.', now) && !isOver('Apply by August 1, 2026 for summer, or no later than February 1, 2027 for fall.', now), 'one that is still open, or gives no closing date, stays');

// ---- which jobs
const row = (id, firm, o = {}) => ({ id, firmSlug: firm, firmName: firm.toUpperCase() + ' Law', title: `Job ${id}`, description: '', role: 'clerk', employment: 'full_time', workplace: 'onsite', city: 'Atlanta', state: 'GA', featured: 0, logo: 'images/logos/x.png', postedAt: '2026-12-10 00:00:00', ...o });
const env = (rows, texts = {}) => ({ DB: {
  prepare: (sql) => ({ sql, args: [], bind(...a) { this.args = a; return this; }, async all() { return { results: rows }; } }),
  batch: async (list) => list.map((s) => ({ results: /SELECT id, description/.test(s.sql) ? s.args.map((id) => ({ id, description: texts[id] || '' })) : /GROUP BY city/.test(s.sql) ? cities : [{ n: rows.length }] })),
} });
const many = Array.from({ length: 14 }, (_, i) => row(100 - i, 'firm' + i)).concat(row(50, 'firm0'), row(49, 'paid', { featured: 1 }));
const got = await homeJobs(env(many, { 99: 'Applications accepted until August 15, 2026.', 98: 'to join our Orlando office' }), { now });
ok(got.jobs.length === SHOWN && got.total === many.length, `${SHOWN} jobs at the most, and the number of all open jobs for the link`);
ok(got.jobs[0].firmSlug === 'paid' && got.jobs[1].id === 100, 'a Featured firm\'s job comes first, then the newest');
ok(new Set(got.jobs.map((j) => j.firmSlug)).size === got.jobs.length, 'one job for each firm');
ok(!got.jobs.some((j) => j.id === 99) && got.jobs.find((j) => j.id === 98).city === 'Orlando', 'the closed posting is not there, and the Orlando job says Orlando');
ok((await homeJobs(env([]), { now })).jobs.length === 0 && homeJobsCard({ jobs: [], total: 0 }) === '', 'with no open job there is no card');

// ---- the card
const html = homeJobsCard({ jobs: [row(7, 'foo', { title: 'LITIGATION LEGAL ASSISTANT', workplace: 'hybrid', salaryMin: 25, salaryUnit: 'hour' }), row(8, 'bar', { title: 'Clerk <b>"x"', logo: '' })], total: 51 });
ok(html.includes('<b>Litigation Legal Assistant</b>') && html.includes('Atlanta, Georgia (Hybrid)') && html.includes('$25'), 'title (not in capitals), firm, place, Hybrid and the pay');
ok(!html.includes('In the office') && html.includes('Clerk &lt;b&gt;') && html.includes('<span class="hj-logo">BL</span>'), 'it does not guess "in the office", a title is never HTML, and a firm with no logo has its initials');
ok(/href="\/jobs\/[a-z-]+-7"/.test(html) && html.includes('href="/jobs">See all 51 legal jobs'), 'each job opens its own page, and the link along the bottom the whole board');
ok(!/<section/.test(html), 'it is not a <section> (the home page gives every section wide padding)');
ok(calmTitle('Senior Associate, Corporate Lawyer') === 'Senior Associate, Corporate Lawyer' && calmTitle('RECEPTIONIST') === 'RECEPTIONIST', 'other titles are left as the firm wrote them');
ok(!/gradient/.test(HOME_JOBS_CSS) && /\.hj\{[^}]*background:#fff;/.test(HOME_JOBS_CSS) && !/#fffdf8|#f7f1e0/.test(HOME_JOBS_CSS), 'plain white, no gradient, no cream');
try { new Function(HOME_JOBS_JS); ok(true, 'the arrows\' script is valid'); } catch (e) { ok(false, 'the arrows\' script is valid: ' + e.message); }

// ---- its place in the feed
const story = (n) => `<article class="lw-bc">${n}</article>`;
ok(intoFeed(story(1) + story(2) + story(3), 'JOBS') === story(1) + story(2) + 'JOBS' + story(3) && intoFeed(story(1), 'JOBS') === story(1) + 'JOBS' && intoFeed(story(1), '') === story(1), 'after the second story, or at the end of a shorter feed');
const index = readFileSync('index.html', 'utf8'), route = readFileSync('src/routes/home-news.js', 'utf8');
ok(/if\(replace&&jobs\)/.test(index) && /try \{ jobs = homeJobsCard\(await homeJobs\(env\)\); \} catch/.test(route), 'it stays when a topic is picked, and a problem with the jobs never takes the news away');

if (bad) { console.error(`${bad} failed`); process.exit(1); }
