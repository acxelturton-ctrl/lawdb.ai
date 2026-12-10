// The AI Firm Intelligence Engine (src/lib/research/): node --no-warnings scripts/test-research.mjs
// A pretend internet (every address answers with a page made here) and a pretend model (answers from a script). No money is spent, nothing leaves this machine.
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { fromSqlite, d1Rest } from '../src/lib/research/db.js';
import { researchStore } from '../src/lib/research/store.js';
import { htmlToText, classifyPage, norm, quoteOnPage, numbersIn } from '../src/lib/research/text.js';
import { parseRobots, robotsAllows, fetchPage, tune, resetRobots, UA } from '../src/lib/research/fetcher.js';
import { supportReason, findConflicts } from '../src/lib/research/claims.js';
import { validateProfile, pruneProfile } from '../src/lib/research/validate.js';
import { scoreResearch, decide, thresholds } from '../src/lib/research/score.js';
import { makeLLM, SpendLimit } from '../src/lib/research/llm.js';
import { researchFirm } from '../src/lib/research/pipeline.js';
import { costMicros, EXTRACT_VERSION } from '../src/lib/research/constants.js';
import { SLUG_TABLES } from '../src/lib/firm-slug.js';
import { MERGE_DROPPED } from '../src/lib/firm-merge.js';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
tune.pause = 0;

// ---- the database: the migration, applied to a real in-memory SQLite
const raw = new DatabaseSync(':memory:');
raw.exec('PRAGMA foreign_keys = ON');
raw.exec("CREATE TABLE firms (slug TEXT PRIMARY KEY, name TEXT NOT NULL, city TEXT NOT NULL, state TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'live', data TEXT NOT NULL DEFAULT '{}'); CREATE TABLE site_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);");
const migration = read('migrations/0009_firm_research.sql');
raw.exec(migration);
const db = fromSqlite(raw), store = researchStore(db);
const addFirm = (slug, name, site) => raw.prepare('INSERT INTO firms (slug, name, city, state, data) VALUES (?,?,?,?,?)').run(slug, name, 'Miami', 'FL', JSON.stringify({ website: site }));
addFirm('smith-jones', 'Smith & Jones Law', 'https://smithjones.example');
addFirm('no-site', 'No Site LLP', null);

// ---- registered everywhere a table with a firm_slug has to be
{
  const tables = [...migration.matchAll(/CREATE TABLE (\w+) \(([\s\S]*?)\n\);/g)].filter((m) => /\bfirm_slug\b/.test(m[2])).map((m) => m[1]);
  ok(tables.length === 6 && tables.every((t) => SLUG_TABLES.includes(t)), 'every research table moves with a firm\'s address');
  ok(tables.every((t) => MERGE_DROPPED.includes(t)), 'every research table is dropped (not moved) when two listings are merged');
}

// ---- text
{
  const html = '<html><head><title>About | Smith &amp; Jones</title></head><body><nav><a href="/x">Menu</a></nav><h1>About us</h1><p>Founded in 1998.</p><ul><li>Personal injury</li><li>Employment</li></ul><script>var a=1</script><footer>Footer text</footer></body></html>';
  const t = htmlToText(html);
  ok(/About us\nFounded in 1998\./.test(t) && /• Personal injury/.test(t) && !/Menu|Footer|var a/.test(t), 'page text keeps headings and lists and drops menus, footers and scripts');
  ok(htmlToText(html, { keepChrome: true }).includes('Footer text'), 'the footer is kept when asked (contact pages)');
  ok(['about', 'team', 'practice', 'contact', 'results', 'locations', 'faq', 'fees'].every((t, i) => classifyPage(['https://x.com/about-us', 'https://x.com/our-attorneys', 'https://x.com/practice-areas', 'https://x.com/contact-us', 'https://x.com/case-results', 'https://x.com/locations', 'https://x.com/faq', 'https://x.com/fees'][i]) === t), 'pages are classified from their address');
  ok(classifyPage('https://x.com/contact-us.html') === 'contact' && classifyPage('https://x.com/index.html') === 'home' && classifyPage('https://x.com/testimonials') === 'skip' && classifyPage('https://x.com/verdicts-settlements.html') === 'results', 'an address ending in .html is read the same; testimonials are skipped (they are not facts about the firm)');
  ok(classifyPage('https://x.com/attorneys/jane-smith') === 'attorney' && classifyPage('https://x.com/wp-admin/x') === 'skip' && classifyPage('https://x.com/') === 'home', 'an attorney page, a page to skip and the home page are told apart');
  ok(quoteOnPage('Founded in “1998” by Jane  Smith', 'Founded in "1998" by Jane Smith, the firm') && !quoteOnPage('Founded in 1999 by Jane Smith', 'Founded in 1998 by Jane Smith') && !quoteOnPage('too short', 'too short text'), 'a quote is found only if it is really on the page (spelling of quotes and spacing aside)');
  ok(quoteOnPage('We represent injured people ... in South Florida', 'We represent injured people and their families in South Florida') && !quoteOnPage('We represent injured people ... in Texas', 'We represent injured people and their families in South Florida'), 'a quote with an ellipsis must have each piece on the page, in order');
  ok(numbersIn('settled for $1,250,000 in 2019 and 3.5 million').join() === '1250000,2019,3.5m', 'amounts and years are read the same way wherever they appear');
}

// ---- reading pages politely
{
  const SITE = new Map(); const seen = [];
  const put = (url, body, o = {}) => SITE.set(url, { body, status: o.status || 200, type: o.type || 'text/html' });
  globalThis.fetch = async (url, init = {}) => { url = String(url); seen.push([url, (init.headers || {})['user-agent']]); const h = SITE.get(url); if (!h) return new Response('no', { status: 404, headers: { 'content-type': 'text/html' } }); return new Response(h.body, { status: h.status, headers: { 'content-type': h.type } }); };
  const rb = parseRobots('User-agent: *\nDisallow: /private\nAllow: /private/open\nCrawl-delay: 2\n\nUser-agent: BadBot\nDisallow: /');
  ok(!robotsAllows(rb.rules, '/private/x') && robotsAllows(rb.rules, '/private/open/y') && robotsAllows(rb.rules, '/about') && rb.delay === 2, 'robots.txt: the longest rule wins, Allow beats Disallow, other bots\' groups are ignored');
  ok(!robotsAllows(parseRobots('User-agent: lawdb-research\nDisallow: /').rules, '/x'), 'a group that names the engine applies to it');
  put('https://a.example/robots.txt', 'User-agent: *\nDisallow: /secret', { type: 'text/plain' });
  put('https://a.example/', '<title>A</title><p>' + 'hello world '.repeat(30) + '</p><a href="/about">About us</a>');
  put('https://a.example/secret', '<p>no</p>'); put('https://a.example/file', 'x', { type: 'application/pdf' }); put('https://a.example/blocked', 'x', { status: 403 });
  resetRobots();
  const p = await fetchPage('https://a.example/');
  ok(p.status === 200 && p.title === 'A' && p.links.length === 1 && p.hash.length === 40, 'a page is read: text, title, links and a hash');
  ok((await fetchPage('https://a.example/secret')).status === 'robots' && !seen.some(([u]) => u === 'https://a.example/secret'), 'a page robots.txt forbids is never requested');
  ok((await fetchPage('https://a.example/file')).status === 'not html' && (await fetchPage('https://a.example/blocked')).status === 403, 'a pdf is skipped and a 403 is respected (no way around it)');
  ok(seen.every(([, ua]) => ua === UA) && /LawDB-Research/.test(UA), 'every request names itself');
  put('https://b.example/robots.txt', 'nope', { status: 403 });
  resetRobots();
  ok((await fetchPage('https://b.example/')).status === 'robots', 'a site that refuses even robots.txt is left alone');
}

// ---- the evidence check on a claim
{
  const page = 'Smith & Jones Law was founded in 1998 by Jane Smith.\nJane Smith, Partner. Admitted to the Florida Bar in 1996.\nWe represent employees and individuals.\nIn 2019 the firm settled Garcia v. Acme Corp for $250,000.';
  const c = (o) => ({ kind: 'founded_year', subject: '', value: '1998', quote: 'was founded in 1998 by Jane Smith', ...o });
  ok(supportReason(c(), page) === '', 'a claim whose quote is on the page and whose details are in the quote is supported');
  ok(/not on the page/.test(supportReason(c({ quote: 'was founded in 1985 by Jane Smith' }), page)), 'a made-up quote is rejected');
  ok(/number 1985/.test(supportReason(c({ value: '1985' }), page)), 'a number that is not in the quote is rejected');
  ok(/not in the quote/.test(supportReason(c({ kind: 'founder', value: 'Robert Jones' }), page)), 'a name that is not in the quote is rejected');
  ok(/allowed client/.test(supportReason({ kind: 'client_type', subject: '', value: 'celebrities', quote: 'We represent employees and individuals.' }, page)) && supportReason({ kind: 'client_type', subject: '', value: 'employees', quote: 'We represent employees and individuals.' }, page) === '', 'a client type must be one of the allowed words');
  const cr = (v) => ({ kind: 'case_result', subject: '', quote: 'In 2019 the firm settled Garcia v. Acme Corp for $250,000.', value: JSON.stringify(v) });
  ok(supportReason(cr({ case: 'Garcia v. Acme Corp', outcome_type: 'settlement', amount: '$250,000' }), page) === '' && /not in the quote/.test(supportReason(cr({ case: "Garcia v. Acme Corp", outcome_type: "settlement", amount: "$2,500,000" }), page)) && /outcome type/.test(supportReason(cr({ case: 'x' }), page)), 'a case result needs a case, an outcome type and an amount that is in the quote');
  const A = { id: 1, kind: 'founded_year', subject: '', value: '1998' }, B = { id: 2, kind: 'founded_year', subject: '', value: '1996' };
  ok(findConflicts([A, B]).length === 1 && findConflicts([A, { ...B, id: 3, value: '1998' }]).length === 0, 'two different founding years are a conflict; the same year twice is not');
  const r1 = { id: 4, kind: 'case_result', subject: '', value: JSON.stringify({ case: 'Garcia v. Acme', outcome_type: 'settlement', amount: '$250,000' }) };
  ok(findConflicts([r1, { ...r1, id: 5, value: JSON.stringify({ case: 'garcia v. acme', outcome_type: 'settlement', amount: '$520,000' }) }]).length === 1, 'two different amounts for the same case are a conflict');
  ok(findConflicts([{ id: 6, kind: 'phone', subject: '', value: '305-555-0142' }, { id: 7, kind: 'phone', subject: '', value: '786-555-0100' }]).length === 0, 'a firm may have several phone numbers');
}

// ---- the writer's output, checked
const CL = [
  { id: 1, kind: 'firm_name', subject: '', value: 'Smith & Jones Law', quote: 'Smith & Jones Law is a Miami firm', basis: 'firm' },
  { id: 2, kind: 'founded_year', subject: '', value: '1998', quote: 'was founded in 1998 by Jane Smith', basis: 'firm' },
  { id: 3, kind: 'attorney', subject: '', value: 'Jane Smith', quote: 'Jane Smith, Partner.', basis: 'firm' },
  { id: 4, kind: 'practice_area', subject: '', value: 'Employment law', quote: 'Employment law: wrongful termination, unpaid wages', basis: 'firm' },
  { id: 5, kind: 'case_result', subject: '', value: { case: 'Garcia v. Acme Corp', outcome_type: 'settlement', amount: '$250,000', class_action: false }, quote: 'In 2019 the firm settled Garcia v. Acme Corp for $250,000.', basis: 'firm' },
  { id: 6, kind: 'case_result', subject: '', value: { case: 'Lopez v. Big Co', outcome_type: 'settlement', amount: '$4 million', class_action: true }, quote: 'Lopez v. Big Co class action settled for $4 million', basis: 'firm' },
  { id: 7, kind: 'geography', subject: '', value: 'South Florida', quote: 'clients throughout South Florida', basis: 'firm' },
];
const FIRM = { name: 'Smith & Jones Law', city: 'Miami', state: 'FL', website: 'https://smithjones.example' };
const S = (text, claims = [], explainer = false) => ({ text, claims, explainer });
const goodProfile = () => ({
  overview: [S('Smith & Jones Law was founded in 1998 in Miami.', [1, 2])],
  what_it_does: [S('The firm handles employment disputes such as wrongful termination and unpaid wages.', [4]), S('Wrongful termination claims can involve a dispute over why a job ended.', [], true)],
  practice_areas: [{ name: 'Employment law', sentences: [S('The firm lists employment law, including wrongful termination and unpaid wages.', [4])] }],
  clients: [], attorneys: [{ name: 'Jane Smith', sentences: [S('Jane Smith is listed on the firm\'s website as a partner.', [3])] }],
  history: [S('The firm\'s website says it was founded in 1998.', [2])],
  cases: [S('In 2019 the firm settled Garcia v. Acme Corp for $250,000, according to its website.', [5])],
  working_with_clients: [], faqs: [{ question: 'Where does the firm work?', answer: [S('The firm says it serves clients throughout South Florida.', [7])] }],
  seo: { title: S('Smith & Jones Law, Miami', [1]), meta_description: S('Smith & Jones Law in Miami handles employment law matters.', [1, 4]), short_description: S('A Miami firm that lists employment law.', [1, 4]) },
});
const vErr = (p) => validateProfile(p, CL, FIRM).errors.map((e) => e.rule);
{
  ok(validateProfile(goodProfile(), CL, FIRM).ok, 'a profile that cites its facts and stays inside them passes');
  const with_ = (fn) => { const p = goodProfile(); fn(p); return vErr(p); };
  ok(with_((p) => p.overview.push(S('The firm won an Excellence Award in 2005.', [1]))).includes('unsupported_number'), 'a year that is not in the cited facts is caught');
  ok(with_((p) => p.overview.push(S('The firm was founded by Robert Jones.', [2]))).includes('unsupported_name'), 'a name that is not in the cited facts is caught');
  ok(with_((p) => p.overview.push(S('The firm helps people.', []))).includes('uncited'), 'a sentence with no facts is caught');
  ok(with_((p) => p.overview.push(S('The firm helps people.', [99]))).includes('bad_citation'), 'a citation of a fact that does not exist is caught');
  ok(with_((p) => p.attorneys.push({ name: 'Mark Fake', sentences: [S('Mark Fake is listed on the firm\'s website.', [3])] })).includes('invented_attorney'), 'an invented attorney is caught');
  ok(with_((p) => p.practice_areas.push({ name: 'Maritime law', sentences: [S('The firm lists maritime law.', [4])] })).includes('unsupported_practice_area'), 'a practice area with no fact is caught');
  ok(with_((p) => p.overview.push(S('The firm serves clients nationwide.', [7]))).includes('nationwide'), '"nationwide" without a fact that says so is caught');
  ok(with_((p) => { p.cases = [S('The firm won a $250,000 judgment in Garcia v. Acme Corp.', [5])]; }).includes('outcome_type'), 'a settlement called a judgment is caught');
  ok(with_((p) => { p.cases = [S('Jane Smith recovered $4 million in Lopez v. Big Co.', [3, 6])]; }).includes('class_action'), 'a class action recovery credited to one attorney is caught');
  ok(with_((p) => p.overview.push(S('The firm is a leading Miami employment firm.', [1, 4]))).includes('banned_wording') && with_((p) => p.overview.push(S('The firm is the best employment law firm in Miami.', [1, 4]))).includes('restricted'), 'promotional and bar-restricted wording is caught');
  ok(with_((p) => { p.attorneys[0].sentences = [S('Jane Smith currently practices employment law.', [3, 4])]; }).includes('attorney_current'), 'saying an attorney currently works at the firm is caught');
  ok(with_((p) => { p.attorneys[0].sentences = [S('Jane Smith is a partner.', [3])]; }).includes('attorney_attribution'), 'an attorney not shown as "listed on the firm\'s website" is caught');
  ok(with_((p) => p.what_it_does.push(S('The firm helps with 3 kinds of cases.', [], true))).includes('explainer_specific') && with_((p) => p.what_it_does.push(S('Smith & Jones Law explains wrongful termination.', [], true))).includes('explainer_firm') && with_((p) => p.what_it_does.push(S('Employees in Texas may sue.', [], true))).includes('explainer_names'), 'an explainer sentence cannot carry numbers, the firm or names');
  ok(with_((p) => p.what_it_does.push(S('The firm handles employment disputes such as wrongful termination and unpaid wages.', [4]))).includes('duplicate'), 'a repeated sentence is caught');
  const dirty = goodProfile(); dirty.overview.push(S('The firm won an Excellence Award in 2005.', [1])); dirty.attorneys.push({ name: 'Mark Fake', sentences: [S('Mark Fake is listed on the firm\'s website.', [3])] });
  const v = validateProfile(dirty, CL, FIRM), pruned = pruneProfile(dirty, v).profile;
  ok(!v.ok && validateProfile(pruned, CL, FIRM).ok && pruned.attorneys.length === 1 && pruned.overview.length === 1, 'what fails the checks can be cut out, leaving a clean profile');
}

// ---- the score
{
  const vc = (kind, n = 1, extra = {}) => Array.from({ length: n }, (_, i) => ({ id: Math.random(), kind, subject: '', value: kind + i, basis: 'firm', ...extra }));
  const rich = [...vc('firm_name'), ...vc('phone'), ...vc('office'), ...vc('practice_area', 5), ...vc('service', 8), ...vc('attorney', 3), ...vc('attorney_role'), ...vc('attorney_bar'), ...vc('geography'), ...vc('founded_year'), ...vc('history'), ...vc('case_result', 3, { basis: 'independent' }), ...vc('award', 6, { basis: 'independent' })];
  const full = scoreResearch({ claims: rich, validation: { ok: true, errors: [], stats: { overviewWords: 250, faqs: 6 } }, facts: { homeOk: true, pageTypes: new Set(['results']) } });
  ok(full.score >= 95 && Object.values(full.parts).reduce((a, p) => a + p.max, 0) === 100, 'a fully researched firm scores near 100 and the parts add up to 100');
  const noCases = rich.filter((c) => c.kind !== 'case_result');
  const nc = scoreResearch({ claims: noCases, validation: { ok: true, errors: [], stats: { overviewWords: 250, faqs: 6 } }, facts: { homeOk: true, pageTypes: new Set(['about']) } });
  ok(nc.casesApplicable === false && nc.score >= 90 && nc.missing.some((m) => /not counted against/.test(m)), 'a firm that publishes no case results is not marked down for it');
  const thin = scoreResearch({ claims: vc('firm_name'), facts: { homeOk: true, pageTypes: new Set() } });
  ok(thin.score < 25 && thin.missing.length >= 5 && thin.negative.length === 0, 'missing information is listed as missing, not as a negative finding');
  const t = thresholds({});
  ok(decide({ score: 95, conflicts: [{ kind: 'founded_year' }], validation: { ok: true } }, t).action === 'needs_review', 'a high score never overrides a critical conflict');
  ok(decide({ score: 95, validation: { ok: true } }, t).action === 'needs_review' && decide({ score: 95, validation: { ok: true } }, thresholds({ autopublish: 1 })).action === 'auto_publish', 'automatic publishing is off until it is switched on');
  ok(decide({ score: 80 }, t).action === 'needs_review' && decide({ score: 60 }, t).action === 'needs_research' && decide({ score: 30 }, t).action === 'insufficient' && decide({ score: 60 }, thresholds({ score_review: 55 })).action === 'needs_review', 'the thresholds decide review, more research or too little, and can be changed');
  ok(decide({ score: 95, validation: { ok: false } }, thresholds({ autopublish: 1 })).action === 'needs_review', 'a draft that broke the evidence rules is never published on its own');
}

// ---- the queue, the money
{
  const a = await store.enqueue('smith-jones', 'full'), b = await store.enqueue('smith-jones', 'full');
  ok(a.created && !b.created && a.id === b.id, 'asking twice puts one job in the queue');
  ok((await store.enqueue('smith-jones', 'refresh')).created, 'a different kind of job for the same firm is allowed');
  const j = await store.claimNext('r1');
  ok(j.status === 'running' && j.locked_by === 'r1' && j.attempts === 1, 'a runner takes the next job');
  ok((await store.enqueue('smith-jones', 'full')).created === false, 'a running job also blocks a duplicate');
  raw.prepare("UPDATE research_jobs SET locked_at = datetime('now', '-45 minutes') WHERE id = ?").run(j.id);
  const again = await store.claimNext('r2');
  ok(again.id === j.id && again.locked_by === 'r2', 'a crashed runner\'s job is given back after 30 minutes');
  const r = await store.failJob(j.id, 'boom');
  const row = raw.prepare('SELECT status, not_before FROM research_jobs WHERE id = ?').get(j.id);
  ok(r.retrying && row.status === 'queued' && row.not_before, 'a failed job waits and is tried again');
  ok((await store.claimNext('r3'))?.kind === 'refresh', 'a job that is waiting to be retried is skipped until its time');
  raw.prepare("UPDATE research_jobs SET attempts = max_attempts WHERE id = ?").run(j.id);
  ok(!(await store.failJob(j.id, 'boom again')).retrying && raw.prepare('SELECT status FROM research_jobs WHERE id = ?').get(j.id).status === 'failed', 'a job that used all its attempts stays failed for a person to retry');
  ok(costMicros('claude-haiku-5-5', 1_000_000, 1_000_000) === 600000 && costMicros('claude-sonnet-5-5', 1000, 1000) === 12000, 'the cost is worked out from the token prices, in millionths of a dollar');
  const llm = await makeLLM({ store, caps: { daily: 0.0005 }, complete: async () => ({ text: '{}', usage: { in: 4000, out: 1000 } }) });
  await llm.json({ stage: 'extract', system: '', user: '', schema: {} });
  const err = await llm.json({ stage: 'write', system: '', user: '', schema: {} }).then(() => null, (e) => e);
  ok(err instanceof SpendLimit && (await store.spend()).day > 0, 'the engine stops by itself at the daily spending limit');
}

// ---- the whole thing, on a pretend firm
const PAGES = {
  '/': ['<title>Smith &amp; Jones Law</title><h1>Smith &amp; Jones Law</h1><p>Smith &amp; Jones Law is a Miami firm that represents employees and individuals.</p><a href="/about">About us</a><a href="/attorneys">Our attorneys</a><a href="/practice-areas">Practice areas</a><a href="/contact">Contact</a><a href="/results">Case results</a>' + '<p>Welcome. </p>'.repeat(20)],
  '/about': ['<title>About</title><nav>menu</nav><p>Smith &amp; Jones Law was founded in 1998 by Jane Smith. The firm represents employees and individuals in disputes with employers and insurers across South Florida.</p>' + '<p>More about the firm. </p>'.repeat(20)],
  '/attorneys': ['<title>Attorneys</title><ul><li>Jane Smith, Partner. Admitted to the Florida Bar in 1996.</li><li>Bob Jones, Partner.</li></ul>' + '<p>Our team. </p>'.repeat(20)],
  '/practice-areas': ['<title>Practice areas</title><ul><li>Employment law: wrongful termination, unpaid wages and retaliation</li><li>Personal injury: car accidents</li></ul>' + '<p>What we do. </p>'.repeat(20)],
  '/contact': ['<title>Contact</title><p>Smith &amp; Jones Law, 100 Biscayne Blvd, Suite 400, Miami, FL 33132. Phone (305) 555-0142.</p>' + '<p>Call us. </p>'.repeat(20)],
  '/results': ['<title>Results</title><p>In 2019 the firm settled Garcia v. Acme Corp for $250,000.</p>' + '<p>Results vary. </p>'.repeat(20)],
};
let liveSite = { ...PAGES };
const net = [];
globalThis.fetch = async (url) => {
  url = String(url); net.push(url);
  const u = new URL(url);
  if (u.pathname === '/robots.txt') return new Response('', { status: 404 });
  const hit = liveSite[u.pathname];
  return hit ? new Response(`<html><body>${hit[0]}</body></html>`, { status: 200, headers: { 'content-type': 'text/html' } }) : new Response('nf', { status: 404, headers: { 'content-type': 'text/html' } });
};
// the pretend model: extraction copies the facts a script lists for the page it is given; writing builds sentences from the numbered facts it is given
const SCRIPT = {
  '/': [['firm_name', '', 'Smith & Jones Law', 'Smith & Jones Law is a Miami firm that represents employees and individuals.'], ['client_type', '', 'employees', 'represents employees and individuals']],
  '/about': [['founded_year', '', '1998', 'was founded in 1998 by Jane Smith'], ['geography', '', 'South Florida', 'in disputes with employers and insurers across South Florida'], ['founder', '', 'Jane Smith', 'founded in 1998 by Jane Smith']],
  '/attorneys': [['attorney', '', 'Jane Smith', 'Jane Smith, Partner.'], ['attorney_bar', 'Jane Smith', 'Florida Bar, 1996', 'Admitted to the Florida Bar in 1996'], ['attorney', '', 'Bob Jones', 'Bob Jones, Partner.'], ['award', '', 'Excellence Award 2005', 'Winner of the 2005 Excellence Award']],
  '/practice-areas': [['practice_area', '', 'Employment law', 'Employment law: wrongful termination, unpaid wages and retaliation'], ['service', 'Employment law', 'wrongful termination', 'wrongful termination, unpaid wages and retaliation'], ['practice_area', '', 'Personal injury', 'Personal injury: car accidents']],
  '/contact': [['office', '', JSON.stringify({ label: 'Miami', address: '100 Biscayne Blvd, Suite 400', city: 'Miami', state: 'FL', zip: '33132' }), 'Smith & Jones Law, 100 Biscayne Blvd, Suite 400, Miami, FL 33132.'], ['phone', '', '(305) 555-0142', 'Phone (305) 555-0142']],
  '/results': [['case_result', '', JSON.stringify({ case: 'Garcia v. Acme Corp', outcome_type: 'settlement', amount: '$250,000', class_action: false }), 'In 2019 the firm settled Garcia v. Acme Corp for $250,000.']],
};
const calls = { extract: 0, write: 0 }; let writeMode = 'clean';
const fake = async ({ system, user }) => {
  if (/copy facts out of it/.test(system)) {
    calls.extract++;
    const path = new URL(/Page: (\S+)/.exec(user)[1]).pathname;
    return { text: JSON.stringify({ claims: (SCRIPT[path] || []).map(([kind, subject, value, quote]) => ({ kind, subject, value, quote })) }), usage: { in: 3000, out: 400 } };
  }
  calls.write++;
  const facts = [...user.matchAll(/^\[(\d+)\] (\w+)(?: \| ([^|\n]*))? \| ([^|\n]*?) \|/gm)].map((m) => ({ id: Number(m[1]), kind: m[2], v: m[4] }));
  const id = (kind, v) => facts.find((f) => f.kind === kind && (!v || f.v.includes(v)))?.id;
  const p = {
    overview: [S('Smith & Jones Law was founded in 1998 in Miami.', [id('firm_name'), id('founded_year')])],
    what_it_does: [S('The firm handles employment disputes such as wrongful termination.', [id('service')])],
    practice_areas: [{ name: 'Employment law', sentences: [S('The firm lists employment law, including wrongful termination and unpaid wages.', [id('practice_area', 'Employment')])] }],
    clients: [S('The firm says it represents employees.', [id('client_type')])],
    attorneys: [{ name: 'Jane Smith', sentences: [S('Jane Smith is listed on the firm\'s website as a partner.', [id('attorney', 'Jane')])] }],
    history: [S('The firm\'s website says it was founded in 1998.', [id('founded_year')])],
    cases: [S('In 2019 the firm settled Garcia v. Acme Corp for $250,000, according to its website.', [id('case_result')])],
    working_with_clients: [], faqs: [{ question: 'Where does the firm work?', answer: [S('The firm says it serves clients across South Florida.', [id('geography')])] }],
    seo: { title: S('Smith & Jones Law, Miami', [id('firm_name')]), meta_description: S('Smith & Jones Law in Miami lists employment law.', [id('firm_name'), id('practice_area', 'Employment')]), short_description: S('A Miami firm that lists employment law.', [id('firm_name'), id('practice_area', 'Employment')]) },
  };
  if (writeMode === 'bad_once') { p.overview.push(S('The firm won a state award in 2007.', [id('firm_name')])); writeMode = 'clean'; }
  if (writeMode === 'bad_always') p.overview.push(S('The firm won a state award in 2007.', [id('firm_name')]));
  return { text: JSON.stringify(p), usage: { in: 2500, out: 1800 } };
};
const llm2 = await makeLLM({ store, caps: { daily: 50, monthly: 500 }, complete: fake });
const jobFor = async (slug) => { await store.enqueue(slug, 'full'); raw.prepare("UPDATE research_jobs SET status='queued', not_before=NULL, attempts=0 WHERE firm_slug=? AND kind='full'").run(slug); return raw.prepare("SELECT * FROM research_jobs WHERE firm_slug=? AND kind='full'").get(slug); };
raw.prepare("DELETE FROM research_jobs").run();
raw.exec("INSERT INTO site_settings (key, value) VALUES ('research.score_review', '55')");   // a one-site pretend firm has no independent sources, so it scores in the 60s: the bar for 'ready for review' is set to match
{
  writeMode = 'bad_once';
  const r1 = await researchFirm({ store, llm: llm2, job: await jobFor('smith-jones') });
  const claims = raw.prepare("SELECT kind, value, status, reject_reason FROM research_claims WHERE firm_slug = 'smith-jones'").all();
  ok(claims.some((c) => c.kind === 'founded_year' && c.status === 'verified') && claims.filter((c) => c.status === 'verified').length >= 14, 'the firm\'s pages were read and their facts stored with their quotes');
  const award = claims.find((c) => c.kind === 'award');
  ok(award && award.status === 'rejected' && /not on the page/.test(award.reject_reason), 'a fact the page does not contain (the model\'s invention) was rejected at extraction');
  ok(calls.write === 2, 'a draft that broke the rules was sent back once with the reasons');
  const prof = raw.prepare("SELECT * FROM firm_profiles WHERE firm_slug = 'smith-jones'").all();
  if (process.env.DEBUG_RESEARCH) console.log(JSON.stringify({ r1: { decision: r1.decision, score: r1.score }, prof: prof.map((p) => ({ v: p.version, status: p.status, score: p.score, flags: JSON.parse(p.flags) })), fr: raw.prepare("SELECT * FROM firm_research WHERE firm_slug='smith-jones'").get() }, null, 1));
  ok(prof.length === 1 && prof[0].version === 1 && prof[0].status === 'needs_review' && prof[0].score > 40 && JSON.parse(prof[0].flags).validation.errors.length === 0, 'the profile was saved as version 1, waiting for a person');
  ok(JSON.parse(prof[0].content).offices.length === 1 && raw.prepare("SELECT COUNT(*) n FROM firm_offices WHERE firm_slug = 'smith-jones' AND zip = '33132'").get().n === 1, 'the verified office became an office record');
  ok(prof[0].prompt_version.includes(EXTRACT_VERSION) && /haiku.*sonnet/.test(prof[0].model), 'the model and prompt versions are stored with the profile');
  const fr = raw.prepare("SELECT * FROM firm_research WHERE firm_slug = 'smith-jones'").get();
  ok(fr.research_status === 'researched' && fr.publication === 'needs_review' && fr.live_profile_id === null && fr.source_count === 6 && fr.next_due_at, 'the firm\'s research summary is up to date and nothing is public');
  ok(r1.counters.cost > 0 && r1.counters.pages === 6 && raw.prepare('SELECT SUM(cost_micros) c FROM research_usage').get().c > 0, 'cost, pages and tokens are counted');

  // run it again: nothing changed, so no page is read by the model again
  const before = calls.extract;
  writeMode = 'clean';
  const r2 = await researchFirm({ store, llm: llm2, job: await jobFor('smith-jones') });
  ok(calls.extract === before && r2.counters.reused === 6, 'a second run on unchanged pages does not pay for them again');
  ok(raw.prepare("SELECT COUNT(*) n FROM firm_profiles WHERE firm_slug = 'smith-jones'").get().n === 2 && raw.prepare("SELECT COUNT(*) n FROM research_claims WHERE firm_slug='smith-jones'").get().n === claims.length, 'the new profile is a new version and the facts were not duplicated');

  // a page changes: only that page is read again
  liveSite['/about'] = ['<title>About</title><p>Smith &amp; Jones Law was founded in 1996 by Jane Smith. The firm represents employees and individuals in disputes with employers and insurers across South Florida.</p>' + '<p>More about the firm. </p>'.repeat(20)];
  SCRIPT['/about'] = [['founded_year', '', '1996', 'was founded in 1996 by Jane Smith'], ['geography', '', 'South Florida', 'in disputes with employers and insurers across South Florida']];
  SCRIPT['/'] = [...SCRIPT['/'], ['founded_year', '', '1998', 'Smith & Jones Law is a Miami firm']];   // (a wrong quote: rejected)
  const e0 = calls.extract;
  await researchFirm({ store, llm: llm2, job: await jobFor('smith-jones') });
  ok(calls.extract === e0 + 1, 'when one page changes, only that page is read again');
  ok(raw.prepare("SELECT COUNT(*) n FROM research_claims WHERE firm_slug='smith-jones' AND kind='founded_year' AND status='verified'").get().n === 1, 'the old claims from a changed page were replaced');

  // two sources that disagree: both are held back from the profile and the firm goes to a person
  const src = raw.prepare("SELECT id FROM research_sources WHERE firm_slug='smith-jones' AND url LIKE '%/contact'").get();
  raw.prepare("INSERT INTO research_claims (firm_slug, source_id, kind, subject, value, quote, basis, status, fingerprint) VALUES ('smith-jones', ?, 'founded_year', '', '1998', 'est. 1998', 'firm', 'verified', 'x1')").run(src.id);
  raw.prepare("UPDATE research_sources SET extracted_hash = NULL WHERE firm_slug='smith-jones' AND url NOT LIKE '%/contact'").run();   // (re-extract the others, keep the planted claim on /contact)
  raw.prepare("UPDATE research_sources SET extracted_hash = content_hash, extract_version = ? WHERE firm_slug='smith-jones' AND url LIKE '%/contact'").run(EXTRACT_VERSION);
  const r4 = await researchFirm({ store, llm: llm2, job: await jobFor('smith-jones') });
  const conf = raw.prepare("SELECT value, status FROM research_claims WHERE firm_slug='smith-jones' AND kind='founded_year' AND status='conflicting'").all();
  if (process.env.DEBUG_RESEARCH) console.log(JSON.stringify({ conf, decision: r4.decision, all: raw.prepare("SELECT kind, value, status, source_id FROM research_claims WHERE firm_slug='smith-jones' AND kind='founded_year'").all() }));
  ok(conf.length === 2 && r4.decision.action === 'needs_review' && /critical conflict/.test(r4.decision.why), 'two sources that give different founding years are flagged, and a person decides');
  const latest = raw.prepare("SELECT flags FROM firm_profiles WHERE firm_slug='smith-jones' ORDER BY version DESC").get();
  ok(JSON.parse(latest.flags).conflicts.length === 1, 'the conflict is recorded with the profile');

  // a profile that stays broken is cut down rather than shown
  writeMode = 'bad_always';
  const r5 = await researchFirm({ store, llm: llm2, job: await jobFor('smith-jones') });
  const f5 = JSON.parse(raw.prepare("SELECT flags FROM firm_profiles WHERE id = ?").get(r5.profileId).flags);
  ok(f5.removed >= 1 && f5.retried && !JSON.parse(raw.prepare("SELECT content FROM firm_profiles WHERE id = ?").get(r5.profileId).content).overview.some((s) => /2007/.test(s.text)), 'a sentence that still breaks the rules after a rewrite is removed from the profile');
  writeMode = 'clean';

  // publishing: only an approved profile goes live; a later, lower-scoring one never replaces it on its own
  const id1 = raw.prepare("SELECT id FROM firm_profiles WHERE firm_slug='smith-jones' ORDER BY version LIMIT 1").get().id;
  let refused = false; try { await store.publish(id1); } catch { refused = true; }
  await store.approve(id1, 'admin@example.com'); await store.publish(id1);
  const live = await store.liveProfile('smith-jones');
  ok(refused && live.id === id1 && live.status === 'published' && live.approved_by === 'admin@example.com', 'a profile cannot go live until a person approves it');
  await researchFirm({ store, llm: llm2, job: await jobFor('smith-jones') });
  ok((await store.liveProfile('smith-jones')).id === id1, 'a newer draft does not replace the live profile');
  await store.unpublish('smith-jones');
  ok((await store.liveProfile('smith-jones')) === null && raw.prepare('SELECT status FROM firm_profiles WHERE id = ?').get(id1).status === 'approved', 'a profile can be taken down again');
}
{
  // a firm with no website, and the same firm asked about by two runners at once
  let err; try { await researchFirm({ store, llm: llm2, job: await jobFor('no-site') }); } catch (e) { err = e; }
  ok(err?.name === 'NoWebsite', 'a firm without a website is reported, not guessed at');
  liveSite = { '/': ['<p>tiny</p>'] };
  addFirm('thin', 'Thin Law', 'https://thin.example');
  const r = await researchFirm({ store, llm: llm2, job: await jobFor('thin') });
  ok(r.decision.action === 'insufficient' && r.profileId === null && raw.prepare("SELECT COUNT(*) n FROM firm_profiles WHERE firm_slug='thin'").get().n === 0, 'a firm with too little on its site gets no profile written');
}

// ---- the live database over HTTP
{
  const sent = [];
  const d1 = d1Rest({ accountId: 'acct', databaseId: 'db', token: 't', fetchImpl: async (u, init) => { sent.push([u, JSON.parse(init.body)]); return new Response(JSON.stringify({ success: true, result: [{ results: [{ n: 1 }], meta: { changes: 1, last_row_id: 7 } }] }), { status: 200 }); } });
  const row = await d1.prepare('SELECT ? AS n').bind(1).first(), run = await d1.prepare('INSERT INTO x VALUES (?)').bind(undefined).run();
  ok(row.n === 1 && run.meta.last_row_id === 7 && /accounts\/acct\/d1\/database\/db\/query$/.test(sent[0][0]) && sent[1][1].params[0] === null, 'the live database is reached with the same calls (queries, parameters, row ids)');
}
{
  const r = read('scripts/research-run.mjs');
  ok(/claimNext/.test(r) && /SpendLimit/.test(r) && /releaseJob/.test(r), 'the runner takes jobs one at a time and stops cleanly at the spending limit');
  ok(!/src\/lib\/research/.test(read('src/worker.js')), 'nothing in the Worker uses the research code yet (the public pages are unchanged)');
}
console.log(bad ? `\n${bad} FAILED` : '\nall research checks passed');
process.exit(bad ? 1 : 0);
