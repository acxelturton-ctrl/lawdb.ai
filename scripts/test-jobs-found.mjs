// Jobs found on firms' own websites (src/lib/jobs-finder.js, src/lib/jobs-found.js, the finder's schedule):  node --no-warnings scripts/test-jobs-found.mjs
// The finder runs against a pretend internet (every address answers with a page made here); what it saves runs against a real in-memory SQLite database (the same SQL as the Worker's D1).
import { readFileSync, existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { findJobs, tune, UA, looksLikeJob, pickImage, usableImage, postedDateOf } from '../src/lib/jobs-finder.js';
import * as F from '../src/lib/jobs-found.js';
import { ownerJobs, createJob, removeJob, updateJob, boardJobs, publicJob, reelJobs, jobPostingLd, JOB_KEEP_DAYS } from '../src/lib/jobs.js';
import { coverOf, HOUSE } from '../src/lib/job-covers.js';
import { renderJobPage, renderJobPartial, renderJobsBoard, jobCard, jobsTabHtml, JOBS_CSS } from '../src/render/jobs-page.js';
import { experienceOf, salaryFromText, jobHtml as laidOut } from '../src/lib/job-facts.js';
import { SLUG_TABLES } from '../src/lib/firm-slug.js';
import { MERGE_DROPPED } from '../src/lib/firm-merge.js';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
tune.pause = 0;

// ---- a pretend internet
const seenBy = []; // every request: [url, user agent]
const SITES = new Map();
const put = (url, body, { status = 200, type = 'text/html' } = {}) => SITES.set(url, { body, status, type });
globalThis.fetch = async (url, init = {}) => {
  url = String(url);
  seenBy.push([url, (init.headers || {})['user-agent']]);
  const hit = SITES.get(url);
  if (!hit) return new Response('not found', { status: 404, headers: { 'content-type': 'text/html' } });
  return new Response(hit.body, { status: hit.status, headers: { 'content-type': hit.type } });
};
const JOBTEXT = 'Responsibilities: you will run your own files with support from a clerk and a partner who is easy to reach. Qualifications: called to the bar in the last five years, with real experience in the area. We offer a collaborative team and a modern office. To apply, send your resume and a cover letter. ';
const jobHtml = (h1, head = '') => `<html><head>${head}</head><body><nav><a href="/">Home</a></nav><main><h1>${h1}</h1><p>${JOBTEXT}</p><p>${JOBTEXT}</p></main><footer>Footer text</footer></body></html>`;
const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`;

put('https://firm.example/', '<html><head><meta property="og:image" content="https://firm.example/uploads/share-card.jpg"></head><body><a href="/about">About</a><a href="/careers">Careers</a><a href="/immigration-lawyers-calgary">Immigration</a><a href="/employment-law">Employment Law</a></body></html>');
put('https://firm.example/careers', `<html><head>${ld({ '@context': 'https://schema.org', '@type': 'JobPosting', title: 'Real Estate Law Clerk', description: `<p>${JOBTEXT}</p>`, datePosted: '2026-12-01', employmentType: 'FULL_TIME', url: 'https://firm.example/job/real-estate-law-clerk', baseSalary: { '@type': 'MonetaryAmount', currency: 'USD', value: { '@type': 'QuantitativeValue', minValue: 55000, maxValue: 65000, unitText: 'YEAR' } } })}${ld({ '@type': 'JobPosting', title: 'Careers - Firm LLP', description: 'x '.repeat(100) })}</head><body>
  <a href="/careers/associate-lawyer-litigation">Associate Lawyer, Litigation</a>
  <a href="/immigration-lawyer-calgary">Immigration Lawyer Austin</a>
  <a href="/careers/lawyer-opportunities">Lawyer Opportunities</a>
  <a href="/lawyer-as-executor">Lawyer as Executor</a>
  <a href="/associate-lawyer-tax">Associate Lawyer, Tax</a>
  <a href="/our-lawyers">Lawyer profiles</a>
  <a href="mailto:hr@firm.example">Email us</a><a href="/files/posting.pdf">Associate Lawyer posting (PDF)</a></body></html>`);
put('https://firm.example/careers/associate-lawyer-litigation', jobHtml('Associate Lawyer, Litigation', '<meta property="og:image" content="https://firm.example/uploads/team-photo.jpg">'));                // its own share picture
put('https://firm.example/immigration-lawyer-calgary', jobHtml('Immigration Lawyer Austin'));   // a practice page that happens to use the words of a job
put('https://firm.example/careers/lawyer-opportunities', jobHtml('Lawyer Opportunities'));        // a page about hiring in general
put('https://firm.example/lawyer-as-executor', jobHtml('Lawyer as Executor'));                      // a service page that says "we are looking" and "apply"
put('https://firm.example/associate-lawyer-tax', jobHtml('Associate Lawyer, Tax', '<meta property="og:image" content="https://firm.example/uploads/share-card.jpg">').replace('<main>', '<main><img src="/uploads/logo.png" width="900"><img src="/uploads/tiny.jpg" width="120"><img src="/uploads/office-big.jpg" width="900" alt="The office">'));                 // a real posting at an ordinary address: its title says which job it is
put('https://firm.example/job/real-estate-law-clerk', jobHtml('Real Estate Law Clerk', '<meta property="og:image" content="https://firm.example/uploads/clerk.jpg">'));
const FIRM = { slug: 'firm-llp', name: 'Firm LLP', city: 'Austin', state: 'TX', website: 'https://firm.example' };

{
  const r = await findJobs(FIRM);
  ok(r.status === 'ok' && r.careersUrl === 'https://firm.example/careers', 'it finds the careers page from a link on the home page');
  const titles = r.postings.map((p) => p.title).sort();
  ok(titles.join('|') === 'Associate Lawyer, Litigation|Associate Lawyer, Tax|Real Estate Law Clerk', `it finds the three real postings and nothing else: ${titles.join(' | ')}`);
  const ldp = r.postings.find((p) => p.source === 'jsonld');
  ok(ldp.url === 'https://firm.example/job/real-estate-law-clerk' && ldp.datePosted === '2026-12-01' && ldp.salary.minValue === 55000 && !/<p>/.test(ldp.description) && ldp.description.length > 200, 'a posting the firm marked up itself keeps its address, date, pay and a plain-text description');
  const pg = r.postings.find((p) => p.source === 'page');
  ok(pg.url === 'https://firm.example/careers/associate-lawyer-litigation' && /Responsibilities/.test(pg.description) && !/Footer text/.test(pg.description), 'a posting read from its own page has the page\'s address and the job text, without the page furniture');
  ok(!r.postings.some((p) => /Immigration/.test(p.title)) && !r.postings.some((p) => /Opportunities|Careers/.test(p.title)), 'a practice page named after the city, a page about hiring in general and a "Careers" page are not postings');
  ok(seenBy.length > 0 && seenBy.every(([, ua]) => ua === UA) && /LawDB-JobsFinder/.test(UA), 'it names itself on every request');
  ok(!seenBy.some(([u]) => /mailto|\.pdf/.test(u)), 'it does not open mail links or PDFs');
  const img = Object.fromEntries(r.postings.map((p) => [p.title, p.image]));
  ok(img['Associate Lawyer, Litigation'] === 'https://firm.example/uploads/team-photo.jpg', 'a posting\'s own share picture is its picture');
  ok(img['Associate Lawyer, Tax'] === 'https://firm.example/uploads/office-big.jpg', 'the picture the whole site shares is not a picture of one job; a large picture in the page is, and a logo or a small one is not');
  ok(img['Real Estate Law Clerk'] === 'https://firm.example/uploads/clerk.jpg', 'a posting the firm marked up on its list page gets its picture from its own page');
  ok(!seenBy.some(([u]) => /employment-law|our-lawyers/.test(u)), 'it does not mistake the employment-law practice page, or a page of lawyer profiles, for a careers page');
}
ok(postedDateOf('Date Posted: November 22, 2024\nShare') === '2024-11-22' && postedDateOf('Posted on 2026-12-03') === '2026-12-03' && postedDateOf('Posted Dec. 3rd, 2026') === '2026-12-03' && postedDateOf('Real Estate Paralegal Ritika Nanda 2024-04-22T14:58:39+00:00 Now hiring') === '2024-04-22' && postedDateOf('We posted nothing') === '' && postedDateOf('') === '', 'the date a page says it was posted is read');
ok(looksLikeJob('Associate Lawyer', 'https://x.example/associate-lawyer/') && looksLikeJob('Lawyer', 'https://x.example/careers/lawyer') && looksLikeJob('Family Lawyer', 'https://boards.greenhouse.io/x/jobs/1') && !looksLikeJob('Employment Lawyer', 'https://x.example/employment-law-edmonton') && !looksLikeJob('Wills Lawyer Surrey', 'https://x.example/locations/wills-lawyer-surrey/') && !looksLikeJob('Lawyer as Executor', 'https://x.example/lawyer-as-executor/'), 'a service page is told from a posting by its title and its address');
// no link on the home page: the usual addresses are tried
put('https://plain.example/', '<html><body><a href="/about">About</a></body></html>');
put('https://plain.example/join-us', `<html><head>${ld({ '@type': 'JobPosting', title: 'Conveyancer', description: JOBTEXT + JOBTEXT })}</head><body>Join us</body></html>`);
{
  const r = await findJobs({ slug: 'plain', name: 'Plain', city: 'Hamilton', website: 'https://plain.example' });
  ok(r.status === 'ok' && r.careersUrl === 'https://plain.example/join-us' && r.postings.length === 1 && r.postings[0].title === 'Conveyancer', 'with no link on the home page it tries /careers, /join-us and /jobs');
  const none = await findJobs({ slug: 'nothing', name: 'Nothing', city: 'X', website: 'https://nothing.example' });
  ok(none.status === 'no home: 404', 'a site that does not answer has nothing to read');
}
// robots.txt
put('https://closed.example/', '<html><body><a href="/careers">Careers</a></body></html>');
put('https://closed.example/careers', jobHtml('Paralegal'));
put('https://closed.example/robots.txt', 'User-agent: *\nDisallow: /careers\n', { type: 'text/plain' });
put('https://shut.example/', '<html><body>x</body></html>');
put('https://shut.example/robots.txt', 'User-agent: *\nDisallow: /\n', { type: 'text/plain' });
put('https://open.example/', '<html><body><a href="/careers/">Careers</a></body></html>');
put('https://open.example/careers/', `<html><head>${ld({ '@type': 'JobPosting', title: 'Law Clerk', description: JOBTEXT + JOBTEXT })}</head><body></body></html>`);
put('https://open.example/robots.txt', 'User-agent: googlebot\nDisallow: /\n\nUser-agent: *\nDisallow: /private\nAllow: /careers\n', { type: 'text/plain' });
{
  const c = await findJobs({ slug: 'c', name: 'C', city: 'X', website: 'https://closed.example' });
  ok(c.status === 'no careers page' && !seenBy.some(([u]) => u === 'https://closed.example/careers'), 'a page the site\'s robots.txt forbids is never opened');
  const s = await findJobs({ slug: 's', name: 'S', city: 'X', website: 'https://shut.example' });
  ok(/^no home: robots/.test(s.status), 'a site that forbids everyone is left alone entirely');
  const o = await findJobs({ slug: 'o', name: 'O', city: 'X', website: 'https://open.example' });
  ok(o.status === 'ok' && o.postings.length === 1, 'rules for other robots do not stop LawDB, and an Allow beats a shorter Disallow');
}

// ---- which picture
{
  const base = 'https://x.example/job/1';
  const pg = (head, body = '') => `<html><head>${head}</head><body><main>${body}</main></body></html>`;
  ok(pickImage(pg('<meta property="og:image" content="/img/a.jpg">'), base) === 'https://x.example/img/a.jpg', 'a share picture is made into a full address');
  ok(pickImage(pg('<meta property="og:image" content="https://x.example/img/a.jpg">'), base, 'https://x.example/img/a.jpg') === '', 'the site-wide share picture is not used');
  ok(pickImage(pg('<meta property="og:image" content="https://x.example/img/site-logo.png">'), base) === '' && pickImage(pg('<meta property="og:image" content="https://x.example/img/36-anniversary-seal.png">'), base) === '' && pickImage(pg('<meta property="og:image" content="https://x.example/img/a.svg">'), base) === '', 'a logo, a seal and a vector drawing are not pictures of a job');
  ok(pickImage(pg('<meta property="og:image" content="http://x.example/img/a.jpg">'), base) === '' && pickImage(pg('<meta property="og:image" content="javascript:alert(1)">'), base) === '', 'only https');
  ok(pickImage(pg('', '<img src="/a.jpg" width="300"><img src="/b.jpg" width="640" srcset="/b-300.jpg 300w, /b-1200.jpg 1200w">'), base) === 'https://x.example/b.jpg' && pickImage(pg('', '<img src="/a.jpg" width="300">'), base) === '', 'a picture in the body counts only when it is large');
  ok(!usableImage('https://x.example/a"onerror="x') && !usableImage('https://x.example/' + 'a'.repeat(600)) && usableImage('https://x.example/a.jpg') && !usableImage('') && !usableImage(null), 'an address that could break out of a page, or is too long, is never used');
  const ldHtml = `<html><head><script type="application/ld+json">${JSON.stringify({ '@type': 'JobPosting', title: 'Paralegal', description: 'x', image: { '@type': 'ImageObject', url: 'https://x.example/ld.jpg' } })}</script></head></html>`;
  ok(pickImage(ldHtml, base) === '', 'a page with only markup and no picture has none');
}

// ---- turning a finding into a row
const NOW = new Date('2026-12-10T12:00:00Z');
{
  const row = (p, firm = { name: 'Firm LLP' }) => F.foundRow({ url: 'https://firm.example/job/1', description: JOBTEXT, ...p }, firm, NOW);
  ok(F.tidyTitle('Associate Lawyer - Firm LLP', 'Firm LLP') === 'Associate Lawyer' && F.tidyTitle('Legal Assistant at Firm LLP', 'Firm LLP') === 'Legal Assistant' && F.tidyTitle('Paralegal | Careers', 'X') === 'Paralegal' && F.tidyTitle('<b>Law   Clerk</b>') === 'Law Clerk', 'the firm\'s name and "Careers" are taken off a title, and markup and spacing are cleaned');
  ok(F.roleOf('Articling Student 2027') === 'student' && F.roleOf('Summer Associate 2027') === 'student' && F.roleOf('Law Clerk Intern') === 'student' && F.roleOf('Summer Law Student') === 'student' && F.roleOf('Licensed Paralegal') === 'paralegal' && F.roleOf('Real Estate Law Clerk') === 'clerk' && F.roleOf('Legal Assistant, Tax') === 'assistant' && F.roleOf('Senior Associate, Corporate') === 'lawyer' && F.roleOf('Receptionist') === 'assistant' && F.roleOf('Janitor') === 'other', 'the role is read from the title');
  ok(F.employmentOf('Law Clerk', 'part-time role', 'clerk') === 'part_time' && F.employmentOf('Legal Assistant (temporary contract)', '', 'assistant') === 'contract' && F.employmentOf('Summer Associate', '', 'student') === 'internship' && F.employmentOf('Associate', '', 'lawyer') === 'full_time', 'part-time, contract and internship are recognised, full-time is the default');
  ok(F.workplaceOf('This is a hybrid position') === 'hybrid' && F.workplaceOf('This is a fully remote position') === 'remote' && F.workplaceOf('You may work from home on Fridays') === 'hybrid' && F.workplaceOf('In-office position. There is no option to work remotely.') === 'onsite' && F.workplaceOf('Our office is remote-friendly downtown') === 'onsite', 'hybrid and remote are recognised only when the posting says so, and "no option to work remotely" is not remote');
  ok(F.practiceOf('Associate, Labour & Employment') === 'employment' && F.practiceOf('Immigration Lawyer') === 'immigration' && F.practiceOf('Real Estate Law Clerk') === 'realestate' && F.practiceOf('Corporate Associate') === 'business' && F.practiceOf('Lawyer') === null, 'the area of law is read from the title only');
  const r = row({ title: 'Associate Lawyer - Firm LLP', description: `Write to hr@firm.example or call 403-555-0142, see https://firm.example/apply or www.firm.example/x.\n\n${JOBTEXT}`, datePosted: '2026-12-01', salary: { minValue: 90000, maxValue: 110000, unitText: 'YEAR' } });
  ok(r.title === 'Associate Lawyer' && r.role === 'lawyer' && r.applyUrl === 'https://firm.example/job/1' && r.postedAt === '2026-12-01 00:00:00' && r.salaryMin === 90000 && r.salaryMax === 110000 && r.salaryUnit === 'year', 'a finding becomes a row: tidy title, role, the firm\'s own posting as the apply link, its date and pay');
  ok(!/@|https?:|www\.|403-555/.test(r.description) && r.description.length >= 80 && r.description.length <= 1000, 'the excerpt has no email, link or phone number and is short');
  ok(row({ title: 'Clerk', description: 'Too short.' }) === null && row({ title: 'Hi' }) === null && row({ title: 'Paralegal', url: 'javascript:alert(1)' }) === null && row({ title: 'Paralegal', url: '/relative' }) === null, 'a posting with no real text, no title or no https address is not shown');
  ok(row({ title: 'Paralegal', url: 'http://firm.example/job/2' }).applyUrl === 'https://firm.example/job/2', 'an http address is the same page on https');
  ok(row({ title: 'Paralegal', datePosted: '2027-06-01' }).postedAt === null && row({ title: 'Paralegal', salary: { value: 5, unitText: 'YEAR' } }).salaryMin === null && row({ title: 'Paralegal', datePosted: '2026-09-15' }).postedAt === '2026-09-15 00:00:00', 'a date in the future and an unbelievable pay are ignored; the firm\'s own recent date is kept');
  ok(F.STALE_DAYS === 365 && row({ title: 'Paralegal', datePosted: '2024-11-22' }) === null && row({ title: 'Paralegal', datePosted: '2026-03-01' }) !== null && row({ title: 'Paralegal', validThrough: '2026-11-30' }) === null && row({ title: 'Paralegal', validThrough: '2027-03-01' }) !== null, 'a posting the firm dated more than a year ago, or says has ended, is probably filled and is left out');
  ok(F.MIN_TEXT === 150 && row({ title: 'Paralegal', description: 'We are currently recruiting for the following role in our Austin office: Paralegal. Apply on our site.' }) === null, 'a one-line listing with no description is not shown');
  const messy = F.excerptOf('Articling Student\nCategories:\nCurrent Job Opportunities\nDate Posted:\nNovember 22, 2024\nShare This:\nWe are looking for an articling student to join our busy litigation group, working with partners on real files from the first week. You will research, draft and attend court.\nBack to Careers');
  const chrome = F.excerptOf('Legal Assistant - Firm LLP\nAbout\nPractice Areas\nLawyers\nNews\nStudent Program\nContact\nSubscribe\nClient Login\nHungry for more? Subscribe to our newsletter for tasty morsels.\nFirm LLP is seeking a legal assistant to join our growing litigation group in downtown Edmonton. You will work with three lawyers on busy files from the first week.');
  ok(/^Firm LLP is seeking a legal assistant/.test(chrome) && !/Subscribe|Practice Areas|Client Login/.test(chrome), 'a menu and a newsletter box are not part of the excerpt, which starts at the first real sentence');
  ok(/^We are looking for an articling student/.test(messy) && !/Categories|Date Posted|Share This|Back to|November 22/.test(messy), 'the page\'s furniture (labels, dates, "Share this") is not part of the excerpt');
  ok(row({ title: 'Paralegal', image: 'https://firm.example/uploads/a.jpg' }).imageUrl === 'https://firm.example/uploads/a.jpg' && row({ title: 'Paralegal', image: 'http://firm.example/a.jpg' }).imageUrl === null && row({ title: 'Paralegal', image: 'https://firm.example/uploads/logo.png' }).imageUrl === null && row({ title: 'Paralegal' }).imageUrl === null, 'the picture goes on the row only when it is a usable https address');
  const long = F.excerptOf('First sentence of the job is here. '.repeat(60));
  ok(long.length <= 905 && /\.$/.test(long), 'a long posting is cut at the end of a sentence');

  // ---- the whole posting is kept: duties, requirements, pay, benefits (the owner: "all those details need to be included")
  const FULL = [
    'Apply today to join our Austin litigation group.', 'Share this job', 'Job Type: Full-time', 'Salary: $85,000 - $110,000 per year',
    'Firm LLP is looking for an associate lawyer with 3 to 5 years of experience in civil litigation to join our growing team in downtown Austin. You will run your own files with real support from partners.',
    'Responsibilities', '• Draft pleadings, affidavits and briefs', '• Appear in Court of King\'s Bench chambers', '• Manage your own files from intake to trial',
    'Qualifications', '• Member in good standing with the Law Society of Alberta', '• Three or more years of litigation experience', '• Strong writing and advocacy skills',
    'Benefits', '• Extended health and dental from day one', '• RRSP matching', '• Four weeks of vacation', '• Hybrid work',
    'To apply, email your resume to hr@firm.example or call 403-555-0142. Visit https://firm.example/apply.', 'We thank all applicants; only those selected will be contacted. [email protected]',
    'How to Apply', 'Share this job', 'Other open positions', '• Receptionist', '• Law Clerk', 'Copyright Firm LLP',
  ].join('\n');
  const fr = row({ title: 'Associate Lawyer', description: FULL });
  ok(fr.description.length > 700 && /^Job Type: Full-time/m.test(fr.description) && /Salary: \$85,000/.test(fr.description), 'the facts at the top of a page (type, salary) are kept');
  ok(/\n\nResponsibilities\n\n• Draft pleadings, affidavits and briefs\n• Appear in Court of King's Bench chambers\n• Manage your own files from intake to trial\n\nQualifications\n\n• Member in good standing/.test(fr.description), 'headings and bullet lists keep their shape: a blank line between paragraphs, one line for each bullet');
  ok(/Benefits\n\n• Extended health and dental from day one\n• RRSP matching\n• Four weeks of vacation\n• Hybrid work/.test(fr.description), 'the benefits are kept');
  ok(!/@|https?:|www\.|403-555|\[email|Other open positions|Receptionist|Copyright|Share this|How to Apply/.test(fr.description), 'addresses, the apply line, "How to Apply" with nothing under it, other openings and the footer are left off');
  ok(fr.salaryMin === 85000 && fr.salaryMax === 110000 && fr.salaryUnit === 'year', 'the pay the posting states in words is read (the firm\'s markup did not carry it)');
  ok(row({ title: 'Associate Lawyer', description: FULL, salary: { minValue: 70000, maxValue: 80000, unitText: 'YEAR' } }).salaryMin === 70000, 'pay in the firm\'s markup wins over pay in the text');
  const bigText = Array.from({ length: 60 }, (_, i) => `Paragraph ${i + 1}: the associate will take on a varied litigation docket and work closely with a partner on files of every size, from intake to trial.`).join('\n');
  ok(row({ title: 'Associate Lawyer', description: bigText }).description.length > 5000 && row({ title: 'Associate Lawyer', description: bigText.repeat(4) }).description.length <= F.JOB_TEXT_MAX + 1, 'a long posting is kept whole, up to 12,000 characters');
  const bulletOnly = F.excerptOf('Perks of the job include this list that is long enough to say something about the firm.\n• Dental\n• Vision\n• Gym\n• Parking\n• RRSP', 5000);
  ok(/• Dental\n• Vision\n• Gym\n• Parking\n• RRSP/.test(bulletOnly), 'a list of short items is a list of benefits, not a menu');
  ok(experienceOf('Litigation Associate with 3 – 6 years of experience to join our group').label === '3–6 years' && experienceOf('Eight or more years of experience in this field').label === '8+ years' && experienceOf("5+ years' experience in civil litigation").years === 5 && experienceOf('A minimum of two years legal experience').label === '2+ years' && experienceOf('Entry-level role, no experience required').label === 'Entry level', 'the experience a posting asks for is read ("3 – 6 years", "eight or more", "5+", "minimum of two")');
  ok(experienceOf('For over 40 years Firm LLP has served clients, and our lawyers have 12 years of experience helping families.') === null && experienceOf('Our team has 10 years of experience combined.') === null && experienceOf('A role for a paralegal.') === null, 'the firm\'s own years are not the experience asked of a person');
  const pay = (s) => salaryFromText(s);
  ok(pay('Salary range: $85,000 - $110,000 per year').max === 110000 && pay('Compensation is $28 to $34 an hour').unit === 'hour' && pay('The base salary is $70K to $90K.').min === 70000 && pay('Wage: $22.34 per hour').min === 22.34, 'pay in words is read: a range, an hourly wage with its cents, "70K"');
  ok(pay('We offer a $5,000 signing bonus and a competitive salary').min === null && pay('Office rent $2,000 per month').min === null && pay('Paid at $25/hr for 8 hours for the assessment').min === null && pay('Our fees start at $300').min === null, 'a bonus, an amount per month, a paid test task or a fee is not the job\'s pay');
  const html = laidOut('Intro line that is a full sentence about the job.\n\nResponsibilities\n\n• Draft <script>alert(1)</script>\n• Manage files\n\nApply today.');
  ok(html === '<p>Intro line that is a full sentence about the job.</p><h3>Responsibilities</h3><ul><li>Draft &lt;script&gt;alert(1)&lt;/script&gt;</li><li>Manage files</li></ul><p>Apply today.</p>', 'the text is laid out as paragraphs, headings and bullet lists, and everything in it is escaped');
}

// ---- saving, on a real database
const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT)');
db.exec("CREATE TABLE firms (slug TEXT PRIMARY KEY, name TEXT, handle TEXT, city TEXT, state TEXT, featured INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'live', about TEXT, data TEXT)");
db.exec('CREATE TABLE audit_log (id INTEGER PRIMARY KEY, actor_user_id INTEGER, actor_email TEXT, action TEXT, entity TEXT, entity_id TEXT, detail TEXT)');
db.exec(read('migrations/0007_jobs.sql'));
db.prepare("INSERT INTO users (id, email) VALUES (1, 'owner@firm.example')").run();
const d1 = { prepare(sql) { const st = db.prepare(sql); let args = []; const o = { bind(...a) { args = a; return o; }, async first() { return st.get(...args) ?? null; }, async all() { return { results: st.all(...args) }; }, async run() { const r = st.run(...args); return { meta: { last_row_id: Number(r.lastInsertRowid), changes: Number(r.changes) } }; } }; return o; } };
const env = { DB: d1, JOBS_AUTO_PICTURES: '1' }; // pictures on, to test them; the default (off) is tested at the end
const firm = (slug, name, site, o = {}) => db.prepare('INSERT OR REPLACE INTO firms (slug, name, handle, city, state, featured, status, about, data) VALUES (?,?,?,?,?,?,?,?,?)').run(slug, name, slug.replace(/-/g, ''), o.city ?? 'Austin', 'TX', o.featured ? 1 : 0, o.status ?? 'live', 'We act for people. '.repeat(20), JSON.stringify({ website: site }));
firm('firm-llp', 'Firm LLP', 'https://firm.example');
firm('firm-llp-edmonton', 'Firm LLP (Edmonton)', 'https://firm.example', { city: 'Edmonton' });
const owner = { id: 1, email: 'owner@firm.example' };
const jobsOf = (slug) => db.prepare('SELECT * FROM firm_jobs WHERE firm_slug = ? ORDER BY id').all(slug);
const finding = (title, o = {}) => ({ title, url: `https://firm.example/job/${title.toLowerCase().replace(/\W+/g, '-')}`, description: JOBTEXT + title, source: 'page', ...o });
{
  const a = await F.saveFound(env, FIRM, [finding('Associate Lawyer'), finding('Law Clerk'), { title: 'X', url: 'https://x.example/a', description: 'short' }], NOW);
  const rows = jobsOf('firm-llp');
  ok(a.added === 2 && a.skipped === 1 && rows.length === 2 && rows.every((r) => r.source === 'found' && r.status === 'live' && r.created_by === null && r.apply_email === null), 'new postings are added as found jobs; one that is not good enough is skipped');
  const days = Math.round((new Date(rows[0].expires_at.replace(' ', 'T') + 'Z') - Date.now()) / 86400000);
  ok(days === F.FOUND_DAYS, `a found job stays up ${F.FOUND_DAYS} days`);
  db.prepare("UPDATE firm_jobs SET expires_at = datetime('now', '+2 days')").run();
  const b = await F.saveFound(env, FIRM, [finding('Associate Lawyer')], NOW);
  const d2 = Math.round((new Date(jobsOf('firm-llp')[0].expires_at.replace(' ', 'T') + 'Z') - Date.now()) / 86400000);
  ok(b.renewed === 1 && b.added === 0 && jobsOf('firm-llp').length === 2 && d2 === F.FOUND_DAYS, 'a look that finds the same posting again renews it and adds nothing');
  // a posting the firm's site stops showing fades out by itself
  db.prepare("UPDATE firm_jobs SET expires_at = datetime('now', '-1 hour') WHERE title = 'Law Clerk'").run();
  ok((await boardJobs(env)).map((j) => j.title).join() === 'Associate Lawyer', 'a posting the site stops showing is off the board once its days run out');
  const other = await F.saveFound(env, { slug: 'firm-llp-edmonton', name: 'Firm LLP (Edmonton)' }, [finding('Associate Lawyer')], NOW);
  ok(other.added === 0 && other.skipped === 1 && jobsOf('firm-llp-edmonton').length === 0, 'two offices that share a website do not both get the same job');
  const mine = await createJob(env, owner, 'firm-llp', { title: 'Paralegal wanted', role: 'paralegal', employment: 'full_time', workplace: 'onsite', description: 'Our own words about the job, long enough to pass every rule we have about the length of a description.', applyUrl: 'https://firm.example/apply' });
  const dup = await F.saveFound(env, FIRM, [finding('Paralegal Wanted')], NOW);
  ok(mine.ok && dup.added === 0 && dup.skipped === 1, 'a job the firm posted itself is not posted a second time from its website');
}
{
  // found jobs do not use up the firm's own limits
  const lim = (await ownerJobs(env, 'firm-llp')).plan;
  ok(lim.openNow === 1 && lim.open === 3, 'what the finder found does not count toward the firm\'s open-job limit');
  await createJob(env, owner, 'firm-llp', { title: 'Second own job', role: 'clerk', description: 'Our own words about the second job, long enough to pass every rule we have about the length of a description.', applyEmail: 'a@firm.example' });
  await createJob(env, owner, 'firm-llp', { title: 'Third own job', role: 'clerk', description: 'Our own words about the third job, long enough to pass every rule we have about the length of a description.', applyEmail: 'a@firm.example' });
  let blocked = false; try { await createJob(env, owner, 'firm-llp', { title: 'Fourth own job', role: 'clerk', description: 'Our own words about the fourth job, long enough to pass every rule we have about the length of a description.', applyEmail: 'a@firm.example' }); } catch (e) { blocked = e.status === 409; }
  ok(blocked, 'and the firm\'s own limit still holds');
  // taking a found job down closes it, and it stays closed
  const foundId = jobsOf('firm-llp').find((r) => r.source === 'found' && r.status === 'live').id;
  await removeJob(env, owner, 'firm-llp', foundId);
  const gone = db.prepare('SELECT status FROM firm_jobs WHERE id = ?').get(foundId);
  ok(gone && gone.status === 'closed', 'a firm that takes a found job down closes it (it is not deleted)');
  const again = await F.saveFound(env, FIRM, [finding('Associate Lawyer')], NOW);
  ok(again.added === 0 && again.renewed === 0 && db.prepare('SELECT status FROM firm_jobs WHERE id = ?').get(foundId).status === 'closed', 'and the next look does not put it back');
  db.prepare("UPDATE firm_jobs SET status = 'hidden' WHERE title = 'Law Clerk'").run();
  const hid = await F.saveFound(env, FIRM, [finding('Law Clerk')], NOW);
  ok(hid.added === 0 && db.prepare("SELECT status FROM firm_jobs WHERE title = 'Law Clerk'").get().status === 'hidden', 'nor one an admin hid');
  const own = (await ownerJobs(env, 'firm-llp')).jobs.find((j) => j.id === foundId);
  ok(own.source === 'found', 'the owner\'s list says which jobs were found on the firm\'s website');
}
{
  // the page of a found job says whose posting it is
  db.prepare("UPDATE firm_jobs SET status = 'live', expires_at = datetime('now', '+10 days') WHERE title = 'Law Clerk'").run();
  const j = await publicJob(env, db.prepare("SELECT id FROM firm_jobs WHERE title = 'Law Clerk'").get().id);
  const html = renderJobPage({ job: j, related: [] });
  ok(j.source === 'found' && /See the full posting on Firm LLP's site/.test(html) && /found on Firm LLP's own website/.test(html) && /not the employer/.test(html) && /href="https:\/\/firm\.example\/job\/law-clerk"/.test(html), 'a found job\'s page links to the firm\'s own posting and says it is not LawDB\'s');
  const mineHtml = renderJobPage({ job: { ...j, source: 'firm' }, related: [] });
  ok(/Apply on Firm LLP/.test(mineHtml) && !/found on Firm LLP/.test(mineHtml), 'a job the firm posted itself reads as before');
}

// ---- the firm's own picture on a found job
{
  db.exec('DELETE FROM firm_jobs');
  firm('firm-llp-edmonton', 'Firm LLP (Edmonton)', 'https://edmonton.example', { city: 'Edmonton' });
  const PIC = 'https://firm.example/uploads/team-photo.jpg';
  await F.saveFound(env, FIRM, [finding('Associate Lawyer', { image: PIC }), finding('Law Clerk', { image: '' }), finding('Paralegal', { image: 'https://firm.example/uploads/logo.png' })], NOW);
  const img = () => Object.fromEntries(db.prepare('SELECT title, image_url FROM firm_jobs ORDER BY id').all().map((r) => [r.title, r.image_url]));
  ok(img()['Associate Lawyer'] === PIC && img()['Law Clerk'] === null && img().Paralegal === null, 'a found job keeps its picture; a posting with no usable picture has none');
  await F.saveFound(env, FIRM, [finding('Law Clerk', { image: 'https://firm.example/uploads/clerk.jpg' })], NOW);
  ok(img()['Law Clerk'] === 'https://firm.example/uploads/clerk.jpg', 'a later look gives a job that had no picture the one it has found since');
  const jobId = db.prepare("SELECT id FROM firm_jobs WHERE title = 'Associate Lawyer'").get().id;
  ok((await ownerJobs(env, 'firm-llp')).jobs.find((j) => j.id === jobId).imageUrl === PIC, 'the owner\'s list knows which jobs have a picture');
  const off = await updateJob(env, owner, 'firm-llp', jobId, { image: '' });
  ok(off.ok && off.job.imageUrl === '' && db.prepare("SELECT COUNT(*) n FROM audit_log WHERE action = 'job.picture'").get().n === 1, 'a firm can switch a picture off, and it is logged');
  await F.saveFound(env, FIRM, [finding('Associate Lawyer', { image: PIC })], NOW);
  ok(img()['Associate Lawyer'] === '', 'a picture that was switched off is never put back by the finder');
  let refused422 = false; try { await updateJob(env, owner, 'firm-llp', jobId, { image: 'https://evil.example/x.jpg' }); } catch (e) { refused422 = e.status === 422; }
  ok(refused422, 'a firm cannot set a picture of its own address through this: it can only switch one off');
  // the banner: one slide for each firm that is hiring (its newest job, "and N more" for the rest), never an ended one; a picture is shown only if one was chosen
  const E = { slug: 'firm-llp-edmonton', name: 'Firm LLP (Edmonton)' };
  await F.saveFound(env, E, [finding('Litigation Associate', { url: 'https://edmonton.example/job/1', image: 'https://edmonton.example/p/1.jpg' }), finding('Real Estate Clerk', { url: 'https://edmonton.example/job/2', image: 'https://edmonton.example/p/1.jpg' }), finding('Law Clerk Trainee', { url: 'https://edmonton.example/job/3', image: 'https://edmonton.example/p/2.jpg' })], NOW);
  db.prepare("UPDATE firm_jobs SET image_url = ? WHERE title = 'Associate Lawyer'").run(PIC);
  const reel = await reelJobs(env);
  const openBy = Object.fromEntries(db.prepare("SELECT firm_slug s, COUNT(*) n FROM firm_jobs WHERE status = 'live' AND expires_at > datetime('now') GROUP BY firm_slug").all().map((r) => [r.s, r.n]));
  ok(reel.length === Object.keys(openBy).length && new Set(reel.map((j) => j.firmSlug)).size === reel.length, 'the "Hiring now" banner has one slide for each firm that is hiring, not one for each job');
  ok(reel.every((j) => j.more === openBy[j.firmSlug] - 1) && reel.find((j) => j.firmSlug === 'firm-llp-edmonton').more === 2, 'a slide says how many more openings the firm has');
  ok(reel.find((j) => j.firmSlug === 'firm-llp-edmonton').imageUrl.endsWith('/p/2.jpg'), 'a slide shows the picture of the firm\'s newest job');
  db.prepare("UPDATE firm_jobs SET expires_at = datetime('now', '-1 day') WHERE firm_slug = 'firm-llp-edmonton'").run();
  const afterEnd = await reelJobs(env);
  ok(afterEnd.length === reel.length - 1 && !afterEnd.some((j) => j.firmSlug === 'firm-llp-edmonton'), 'and no ended job');
  db.prepare("UPDATE firm_jobs SET expires_at = datetime('now', '+9 days') WHERE firm_slug = 'firm-llp-edmonton'").run();
  // how it looks
  const jobs = await boardJobs(env);
  const withPic = jobs.find((j) => j.imageUrl), noPic = jobs.find((j) => !j.imageUrl);
  ok(!/<img|has-pic/.test(jobCard(withPic)) && !/<img|has-pic/.test(jobCard(noPic)) && !/<img/.test(jobCard(withPic, { withFirm: false })), 'a card in the list never carries a picture: the picture is on the banner and on the job\'s own page, never twice on one page');
  const facets = { roles: { lawyer: 3 }, states: { TX: 3 }, total: 3, firms: 2 };
  const board = (o = {}) => renderJobsBoard({ jobs, facets, filters: o.filters || {}, paging: o.paging, reel: o.reel ?? reel });
  const html = board();
  const countSlides = (h) => (h.match(/class="jb-slide(?: on)?"/g) || []).length;
  const slides = countSlides(html);
  ok(/id="jb-hero"/.test(html) && slides === reel.length && /class="jb-slide on"/.test(html) && (html.match(/class="jb-slide on"/g) || []).length === 1 && /<span class="jb-tag">Hiring now<\/span>/.test(html), 'the board opens with a sliding banner, one slide for each firm hiring, the first showing');
  ok(/<small>Austin, Texas[^<]*<\/small>/.test(html) && /and \d+ more openings?</.test(html), 'each slide names the firm and the place, and says when the firm has more openings');
  const srcs = (h) => [...h.matchAll(/<img class="jb-img" src="([^"]+)"/g)].map((m) => m[1]);
  ok(srcs(html).length === reel.length && new Set(srcs(html)).size === reel.length && (html.match(/class="jb-img"[^>]*fetchpriority="high"/g) || []).length === 1, 'every slide has a photo behind its words, a different one each, and only the first is hurried');
  ok(reel.filter((j) => j.imageUrl).length >= 1 && reel.every((j, n) => (j.imageUrl ? srcs(html)[n] === j.imageUrl : srcs(html)[n].startsWith('/images/'))), 'a picture chosen for the job comes first; a firm with none gets one of LawDB\'s');
  ok(/\.jb-t\{[^}]*color:#fff/.test(JOBS_CSS) && /\.jb-ov\{[^}]*linear-gradient\(0deg,rgba\(28,28,28,\.9/.test(JOBS_CSS) && /\.jb-cta>div\{[^}]*background:#fff/.test(JOBS_CSS), 'white words on a dark shade, so they read on any photo; the Post a job box stays white');
  ok(/onerror="[^"]*data-spare/.test(html) && /getAttribute\('data-spare'\);if\(x\)/.test(html), 'a photo that does not load is swapped for one of LawDB\'s');
  { // which photo (src/lib/job-covers.js)
    const J = (o) => ({ id: 1, firmSlug: 'nobody', practice: 'family', imageUrl: null, cover: 'https://f.example/team.jpg', ...o }), up = 'img/' + 'a'.repeat(24);
    ok(!coverOf(J()).own && coverOf(J()).src === HOUSE[1], 'a cover read from a firm\'s website that nobody has looked at is not used: it may be a logo or a billboard');
    ok(coverOf(J({ firmSlug: 'gavvllaw' })).src === 'https://f.example/team.jpg' && coverOf(J({ cover: up })).src === '/' + up && coverOf(J({ cover: up })).own, 'one that was looked at is, and so is one the firm uploaded');
    ok(!coverOf(J({ firmSlug: 'gavvllaw', imageUrl: '' })).own, 'a firm that switched its picture off gets LawDB\'s');
    ok(['http://f.example/a.jpg', 'https://f.example/a" onerror="x', 'javascript:alert(1)', null].every((cover) => !coverOf(J({ firmSlug: 'gavvllaw', cover })).own), 'only a plain https address is ever used');
    ok(HOUSE.every((h) => existsSync('.' + h)), 'LawDB\'s own photos exist');
  }
  ok(/getElementById\('jb-hero'\)/.test(html) && /prefers-reduced-motion/.test(html) && /class="jb-dots"/.test(html), 'it slides by itself, stops for people who ask for less motion, and has a dot for each slide');
  const evilHtml = board({ reel: [...reel, { ...reel[0], id: 999, imageUrl: 'https://x.example/a" onerror="alert(1)' }] });
  ok(!/alert\(1\)/.test(evilHtml) && countSlides(evilHtml) === reel.length + 1, 'a picture address that could break out of the page is never written into it: that slide shows one of LawDB\'s photos instead');
  const noHero = (h) => !/id="jb-hero"/.test(h) && !/getElementById\('jb-hero'\)/.test(h);
  ok(noHero(board({ reel: reel.slice(0, 1) })) && noHero(board({ filters: { role: 'lawyer' } })) && noHero(board({ paging: { page: 2, pages: 3, total: 90 } })) && noHero(board({ reel: [] })), 'the banner is only on the first, unfiltered page, and only when there are at least two firms to slide through');
  const job = await publicJob(env, withPic.id);
  const page = renderJobPage({ job, related: [] });
  ok(/class="jb-coverwrap"/.test(page) && /Photo from [^<]+<\/span>/.test(page) && /<meta property="og:image" content="https:\/\/[^"]+\.jpg">/.test(page) && !/og-lawdb\.jpg/.test(page), 'a job page has the firm\'s picture as a cover with a credit, and as its share picture');
  const noImgJob = await publicJob(env, noPic.id);
  const plainPage = renderJobPage({ job: noImgJob, related: [] });
  ok(/jb-cover"><img src="\/images\//.test(plainPage) && !/jb-credit">/.test(plainPage) && /og-lawdb\.jpg/.test(plainPage), 'a job with no picture has one of LawDB\'s across the top, with no credit to the firm, and the site\'s share picture');
  ok(jobPostingLd(job, { origin: 'https://lawdb.ai' }).image === job.imageUrl && !('image' in jobPostingLd(noImgJob, { origin: 'https://lawdb.ai' })), 'Google\'s markup carries the picture when there is one');
  ok(!/<img src="https:|jb-credit">/.test(renderJobPage({ job: { ...job, imageUrl: '' }, related: [] }).split('class="jb-firm')[0].split('jb-coverwrap">')[1]), 'a switched-off picture is not drawn');
}

// ---- the schedule
{
  db.exec("DELETE FROM firm_jobs; DELETE FROM job_scans; DELETE FROM firms WHERE slug LIKE 'firm-llp%';");
  for (let i = 1; i <= 5; i++) firm(`sched-${i}`, `Sched ${i}`, `https://sched${i}.example`);
  firm('no-site', 'No Site', '');
  firm('hidden-firm', 'Hidden', 'https://h.example', { status: 'hidden' });
  const asked = [];
  const stub = async (f) => { asked.push(f.slug); return f.slug === 'sched-1' ? { status: 'ok', careersUrl: 'https://sched1.example/careers', postings: [finding('Associate Lawyer', { url: 'https://sched1.example/job/a' })] } : f.slug === 'sched-2' ? { status: 'no careers page' } : { status: 'no home: 500' }; };
  const t1 = await F.jobsFinderTick(env, stub);
  ok(F.TICK_FIRMS === 1 && t1.scanned === 1 && asked.length === 1 && F.TICK_LIMITS.maxCareerPages >= 3 && F.TICK_LIMITS.maxPostingPages >= 8, 'a run looks at one firm, with room to read all of its postings, so it stays within what a Worker run may ask of the internet');
  await F.jobsFinderTick(env, stub);
  const scans = db.prepare('SELECT firm_slug, status, found FROM job_scans ORDER BY firm_slug').all().map((r) => `${r.firm_slug}:${r.status}:${r.found}`);
  ok(scans.length === 2 && scans.some((s) => /:ok:1$/.test(s)) && scans.some((s) => /:none:0$/.test(s)), 'what each look found is recorded: a careers page read, or none');
  ok(t1.added === 1 && db.prepare("SELECT COUNT(*) n FROM firm_jobs WHERE source = 'found'").get().n === 1 && db.prepare("SELECT COUNT(*) n FROM audit_log WHERE action = 'jobs.found'").get().n === 1, 'a found job is added and the run is logged');
  await F.jobsFinderTick(env, stub); await F.jobsFinderTick(env, stub);
  const t5a = await F.jobsFinderTick(env, stub);
  ok(new Set(asked).size === 5 && asked.length === 5 && t5a.scanned === 1, 'each firm is looked at once, in turn, never the same one twice in a cycle');
  ok(!asked.includes('no-site') && !asked.includes('hidden-firm'), 'a firm with no website, or one that is switched off, is never looked at');
  const t4 = await F.jobsFinderTick(env, stub);
  ok(t4.scanned === 0, 'when every firm has been looked at lately, a run does nothing');
  db.prepare("UPDATE job_scans SET checked_at = datetime('now', '-15 days') WHERE firm_slug = 'sched-1'").run();
  db.prepare("UPDATE job_scans SET checked_at = datetime('now', '-9 days') WHERE status = 'none'").run();
  asked.length = 0;
  firm('sched-6', 'Sched 6', 'https://sched6.example'); // never looked at, and sorts after sched-1
  firm('aaa-new', 'Aaa New', 'https://aaa.example');       // never looked at, and sorts BEFORE sched-1
  const t5 = await F.jobsFinderTick(env, stub);
  ok(t5.scanned === 1 && asked[0] === 'sched-1', 'a firm is looked at again after two weeks, and one that has live found jobs goes before firms never looked at (even one that sorts first), so its jobs do not fade out; one with no careers page waits 45 days');
  asked.length = 0; await F.jobsFinderTick(env, stub); await F.jobsFinderTick(env, stub);
  ok(asked.includes('aaa-new') && asked.includes('sched-6'), 'then the firms never looked at get their turn');
  db.prepare("UPDATE job_scans SET checked_at = datetime('now', '-46 days') WHERE status = 'none'").run();
  asked.length = 0;
  ok((await F.jobsFinderTick(env, stub)).scanned >= 1, 'and after 45 days those are looked at again too');
  ok((await F.jobsFinderTick({ ...env, DEV_ECHO_LINK: '1' }, stub)).skipped === 'local development', 'it does nothing on a development machine (no real internet to read)');
  const crash = await F.scanFirm(env, { slug: 'sched-3', name: 'S', city: 'X', website: 'https://sched3.example' }, async () => { throw new Error('boom'); });
  ok(crash.status === 'error' && db.prepare("SELECT status FROM job_scans WHERE firm_slug = 'sched-3'").get().status === 'error', 'a site that breaks the finder is recorded as an error, and the run goes on');
}

// ---- everything it touches is registered
{
  ok(!/2-59\/5/.test(read('wrangler.jsonc')) && /getUTCMinutes\(\) % 5 === 2 \? jobsFinderTick/.test(read('src/worker.js')), 'the finder shares the every-minute trigger (the account allows only so many), running two minutes past every fifth minute, one firm a run');
  ok(SLUG_TABLES.includes('job_scans') && MERGE_DROPPED.includes('job_scans'), 'job_scans follows a firm\'s rename and is dropped in a merge');
  ok(JOB_KEEP_DAYS === 180 && /expires_at/.test(read('src/lib/jobs.js')), 'a found job that ended is cleaned up with the rest');
  ok(!/indeed|linkedin|glassdoor/i.test(read('src/lib/jobs-finder.js').replace(/\/\/.*$/gm, '')), 'the finder reads no job board: only firms\' own websites and the hosted job pages they link to');
  const fnd = read('src/lib/jobs-finder.js');
  ok(/robots\.txt/.test(fnd) && /AbortSignal\.timeout/.test(fnd) && /MAX_BYTES/.test(fnd) && /tune\.pause/.test(fnd), 'it obeys robots.txt, times out, caps what it reads and pauses between requests to one site');
}


// ---- pictures are curated: with the switch off (the default) the finder never adds one, and never asks for the extra picture pages
{
  const off = { DB: d1 };
  firm('pic-off', 'Pic Off LLP', 'https://picoff.example');
  await F.saveFound(off, { slug: 'pic-off', name: 'Pic Off LLP', city: 'X', website: 'https://picoff.example' }, [finding('Legal Assistant', { url: 'https://picoff.example/job/la', image: 'https://picoff.example/uploads/team.jpg' })], NOW);
  ok(db.prepare("SELECT image_url FROM firm_jobs WHERE firm_slug = 'pic-off'").get().image_url === null, 'by default a found job gets no picture from the finder');
  db.prepare("UPDATE firm_jobs SET image_url = 'https://picoff.example/chosen.jpg' WHERE firm_slug = 'pic-off'").run();
  await F.saveFound(off, { slug: 'pic-off', name: 'Pic Off LLP', city: 'X', website: 'https://picoff.example' }, [finding('Legal Assistant', { url: 'https://picoff.example/job/la', image: 'https://picoff.example/other.jpg' })], NOW);
  ok(db.prepare("SELECT image_url FROM firm_jobs WHERE firm_slug = 'pic-off'").get().image_url === 'https://picoff.example/chosen.jpg', 'a picture someone chose stays when the job is renewed');
  let asked = null;
  await F.scanFirm(off, { slug: 'pic-off', name: 'Pic Off LLP', city: 'X', website: 'https://picoff.example' }, async (f, lim) => { asked = lim; return { status: 'ok', postings: [] }; });
  ok(asked && asked.maxImagePages === 0, 'with pictures off the finder is told not to fetch picture pages');
}


// ---- the whole posting on the job's page, in the sheet, in Google's markup and on the firm's Jobs tab
{
  firm('detail-llp', 'Detail LLP', 'https://detail.example');
  const DF = { slug: 'detail-llp', name: 'Detail LLP', city: 'Austin', website: 'https://detail.example' };
  const TEXT = ['Detail LLP is looking for an associate lawyer with 3 to 5 years of experience in civil litigation to join our growing team in downtown Austin.', 'Salary: $85,000 - $110,000 per year',
    'Responsibilities', '• Draft pleadings, affidavits and briefs', '• Manage your own files from intake to trial', 'Benefits', '• Extended health and dental from day one', '• RRSP matching'].join('\n');
  await F.saveFound(env, DF, [finding('Associate Lawyer', { url: 'https://detail.example/job/a', description: TEXT })], NOW);
  const row1 = db.prepare("SELECT id, salary_min, salary_max FROM firm_jobs WHERE firm_slug = 'detail-llp'").get();
  ok(row1.salary_min === 85000 && row1.salary_max === 110000, 'the pay in the posting\'s words is saved with the job');
  const job = await publicJob(env, row1.id);
  const page = renderJobPage({ job, related: [] });
  ok(/<h3>Responsibilities<\/h3><ul><li>Draft pleadings, affidavits and briefs<\/li><li>Manage your own files from intake to trial<\/li><\/ul><h3>Benefits<\/h3><ul><li>Extended health and dental from day one<\/li><li>RRSP matching<\/li><\/ul>/.test(page), 'the job page shows the whole posting: headings and bullet lists, benefits included');
  ok(/<li class="pay">\$85,000 to \$110,000 a year<\/li>/.test(page) && /<li class="exp">3–5 years experience<\/li>/.test(page), 'the pay and the experience asked for are chips on the job page');
  const sheet = renderJobPartial({ job });
  ok(/<h3>Benefits<\/h3><ul><li>Extended health/.test(sheet) && /class="exp"/.test(sheet), 'the sheet over the board has the same details');
  const ldJob = [...page.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].map((m) => JSON.parse(m[1].replace(/\\u003c/g, '<'))).find((o) => o['@type'] === 'JobPosting');
  ok(ldJob && /<ul><li>Draft pleadings/.test(ldJob.description) && ldJob.baseSalary.value.minValue === 85000 && ldJob.experienceRequirements.monthsOfExperience === 36, 'Google\'s markup carries the laid-out text, the pay and the experience asked for');
  const one = jobsTabHtml([job], NOW);
  ok(/<details class="jb-more" open>/.test(one) && /<h3>Benefits<\/h3>/.test(one) && /RRSP matching/.test(one) && /class="exp"/.test(one) && /See the full posting on the firm's site/.test(one), 'the firm\'s Jobs tab shows each job\'s pay, experience, duties and benefits, open when there is one job');
  const two = jobsTabHtml([job, { ...job, id: job.id + 1000 }], NOW);
  ok((two.match(/<details class="jb-more">/g) || []).length === 2 && !/ open>/.test(two) && (two.match(/Extended health/g) || []).length === 2, 'with several jobs each is folded away, but its text is in the page for search engines');
  // when the firm changes its posting, the next look brings the text and the pay up to date
  await F.saveFound(env, DF, [finding('Associate Lawyer', { url: 'https://detail.example/job/a', description: TEXT.replace('$85,000 - $110,000', '$90,000 - $120,000') + '\nVacation\n• Four weeks of paid vacation' })], NOW);
  const after = db.prepare("SELECT description, salary_min, salary_max FROM firm_jobs WHERE firm_slug = 'detail-llp'").get();
  ok(after.salary_min === 90000 && after.salary_max === 120000 && /Four weeks of paid vacation/.test(after.description) && db.prepare("SELECT COUNT(*) n FROM firm_jobs WHERE firm_slug = 'detail-llp'").get().n === 1, 'a renewed job takes the firm\'s newer text and pay');
}

console.log(bad ? `\n${bad} check(s) failed` : '\nall checks passed');
process.exit(bad ? 1 : 0);
