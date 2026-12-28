// Jobs: a firm's open positions. They show on the Jobs board (/jobs), on a page of their own (/jobs/<title>-<id>, with schema.org JobPosting markup so Google for Jobs can
// show them) and on a Jobs tab on the firm's page (/<slug>/jobs, only while the firm has a live job). All legal jobs: lawyers, law students and interns, paralegals,
// law clerks, legal assistants and other staff.
//
// Rules, in one place:
//   - Any listed firm may post, free (src/lib/plans.js has the numbers). Featured (paid, or in the free week) makes a job easier to find: it shows above everyone else's, the firm may have
//     more open at once, and each posting stays up longer.
//   - A posting is live while status = 'live' and expires_at is in the future. It closes by itself; the firm can renew it (back to live for the days its plan allows) or close it.
//     An admin can hide a posting; the firm cannot bring a hidden one back.
//   - What an owner writes is checked like the rest of a firm's text (src/lib/content-rules.js): plain text, no links or addresses in the title or the description (how to apply has
//     its own two fields), none of the advertising claims law societies restrict. A job posting is an advertisement for a position, never a promise of pay or a result.
//   - Applications go to the firm's own website or inbox. LawDB never collects them.
//   - Nothing about a person is stored: a posting is about a position at a firm.
import { jobHtml, experienceOf } from './job-facts.js';
import { HttpError } from './http.js';
import { checkOwnerText } from './content-rules.js';
import { audit } from './audit.js';
// A firm's page is lawdb.ai/<slug>; a tab of it is lawdb.ai/<slug>/<tab>.
export const firmHref = (slug, tab = '') => `/${slug}${tab ? `/${tab}` : ''}`;
export const slugify = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, ' and ').replace(/['’`]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
import { JOBS_OPEN_BASIC, JOBS_OPEN_FEATURED, JOB_DAYS_BASIC, JOB_DAYS_FEATURED } from './plans.js';

export const ROLES = { lawyer: 'Lawyer', student: 'Law student or intern', paralegal: 'Paralegal', clerk: 'Law clerk', assistant: 'Legal assistant', other: 'Other role' };
export const EMPLOYMENT = { full_time: 'Full-time', part_time: 'Part-time', contract: 'Contract', internship: 'Internship' };
export const WORKPLACE = { onsite: 'In the office', hybrid: 'Hybrid', remote: 'Remote' };
// The case types the rest of the site uses (src/lib/firm-edit.js CASE_TYPES), by name.
export const PRACTICE = { traffic: 'Traffic', criminal: 'Criminal', family: 'Family', injury: 'Personal injury', realestate: 'Real estate', wills: 'Wills and estates', business: 'Business', employment: 'Employment', immigration: 'Immigration', litigation: 'Litigation' };
// schema.org employmentType for each of ours.
const LD_EMPLOYMENT = { full_time: 'FULL_TIME', part_time: 'PART_TIME', contract: 'CONTRACTOR', internship: 'INTERN' };

export const TITLE_MIN = 4, TITLE_MAX = 100;
export const DESC_MIN = 80, DESC_MAX = 5000;
export const NEW_PER_DAY = 10; // postings one firm can create in a day, so a script or a mistake cannot flood the board

export const limitsFor = (featured) => ({ open: featured ? JOBS_OPEN_FEATURED : JOBS_OPEN_BASIC, days: featured ? JOB_DAYS_FEATURED : JOB_DAYS_BASIC });

export const jobSlug = (title) => slugify(title).slice(0, 70).replace(/-+$/, '') || 'job';
export const jobPath = (id, title) => `/jobs/${jobSlug(title)}-${id}`;
export function parseJobPath(pathname) {
  const m = /^\/jobs\/([a-z0-9-]*?)-?(\d{1,12})\/?$/.exec(pathname);
  return m ? { id: Number(m[2]), slug: m[1] } : null;
}

// ---------------------------------------------------------------- what an owner may send
const text = (v, label, min, max) => {
  if (typeof v !== 'string') throw new HttpError(422, `${label}: expected text`);
  const s = v.replace(/\r\n?/g, '\n').trim();
  if (s.length < min) throw new HttpError(422, min <= 1 ? `${label}: required` : `${label}: at least ${min} characters, please`);
  if (s.length > max) throw new HttpError(422, `${label}: at most ${max} characters`);
  return s;
};
const oneOf = (v, set, label) => {
  if (typeof v !== 'string' || !Object.prototype.hasOwnProperty.call(set, v)) throw new HttpError(422, `${label}: pick one from the list`);
  return v;
};
const money = (v, label, lo, hi) => {
  if (v === '' || v == null) return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n !== Math.round(n) || n < lo || n > hi) throw new HttpError(422, `${label}: a whole number between ${lo.toLocaleString('en-US')} and ${hi.toLocaleString('en-US')}`);
  return n;
};

// Checks and cleans everything an owner can send for a posting. `partial` (an edit) only checks the fields that are present; a new posting needs them all.
export function cleanJob(input, { partial = false } = {}) {
  if (!input || typeof input !== 'object') throw new HttpError(422, 'Send the job as an object');
  const has = (k) => input[k] !== undefined;
  const out = {};
  if (!partial || has('title')) {
    out.title = text(input.title, 'Title', TITLE_MIN, TITLE_MAX).replace(/\s+/g, ' ');
    checkOwnerText('Title', out.title);
  }
  if (!partial || has('role')) out.role = oneOf(input.role, ROLES, 'Role');
  if (!partial || has('employment')) out.employment = oneOf(input.employment ?? 'full_time', EMPLOYMENT, 'Type');
  if (!partial || has('workplace')) out.workplace = oneOf(input.workplace ?? 'onsite', WORKPLACE, 'Where you work');
  if (!partial || has('practice')) {
    const p = input.practice == null || input.practice === '' ? '' : oneOf(input.practice, PRACTICE, 'Area of law');
    out.practice = p || null;
  }
  if (!partial || has('description')) {
    out.description = text(input.description, 'Description', DESC_MIN, DESC_MAX);
    checkOwnerText('Description', out.description);
  }
  if (!partial || has('salaryMin') || has('salaryMax') || has('salaryUnit')) {
    const unit = input.salaryUnit == null || input.salaryUnit === '' ? null : oneOf(input.salaryUnit, { year: 1, hour: 1 }, 'Pay period');
    const lo = unit === 'hour' ? 10 : 20000, hi = unit === 'hour' ? 500 : 1000000;
    const min = money(input.salaryMin, 'Pay from', lo, hi), max = money(input.salaryMax, 'Pay to', lo, hi);
    if ((min != null || max != null) && !unit) throw new HttpError(422, 'Pay: say whether it is per year or per hour');
    if (min != null && max != null && max < min) throw new HttpError(422, 'Pay: the top of the range is below the bottom');
    out.salaryMin = min; out.salaryMax = max ?? null; out.salaryUnit = min == null && max == null ? null : unit;
    if (min == null && max != null) { out.salaryMin = max; out.salaryMax = null; } // only a top figure: shown as a single figure
  }
  if (!partial || has('applyUrl') || has('applyEmail')) {
    const url = text(input.applyUrl ?? '', 'Apply link', 0, 300);
    if (url && !/^https:\/\/[^\s"'<>]+$/i.test(url)) throw new HttpError(422, 'Apply link: must start with https://');
    const mail = text(input.applyEmail ?? '', 'Apply email', 0, 120).toLowerCase();
    if (mail && !/^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(mail)) throw new HttpError(422, 'Apply email: that does not look like an email address');
    if (!url && !mail) throw new HttpError(422, 'How to apply: give a link to your application page, an email address, or both');
    out.applyUrl = url || null; out.applyEmail = mail || null;
  }
  return out;
}

// ---------------------------------------------------------------- reading
export const LIVE = "j.status = 'live' AND j.expires_at > datetime('now')";
const COLS = `j.id, j.firm_slug AS firmSlug, j.title, j.role, j.employment, j.workplace, j.practice, j.description, j.salary_min AS salaryMin, j.salary_max AS salaryMax, j.salary_unit AS salaryUnit,
  j.experience AS experience, j.apply_url AS applyUrl, j.apply_email AS applyEmail, j.source AS source, j.image_url AS imageUrl, j.status, j.posted_at AS postedAt, j.updated_at AS updatedAt, j.expires_at AS expiresAt`;
// a list of jobs (the board, the banner, the related jobs) does not need each job's whole text: it can be 12,000 characters, and a page lists thirty
const CARD_COLS = COLS.replace('j.description', "'' AS description");
export const experienceLabel = (text) => { const e = experienceOf(text); return e ? e.label : null; };
const FIRM_COLS = `f.name AS firmName, f.city, f.state, f.featured AS featured, json_extract(f.data, '$.heroImage') AS cover, json_extract(f.data, '$.website') AS website,
  CASE WHEN json_extract(f.data, '$.type') = 'logo' THEN json_extract(f.data, '$.src') END AS logo`;

const shape = (r) => ({ ...r, featured: !!r.featured });
// The state an owner sees: live, expired (it ran its days), closed (the firm took it down) or hidden (an admin did).
export const stateOf = (j, now = new Date()) => (j.status === 'live' ? (new Date(String(j.expiresAt).replace(' ', 'T') + 'Z') > now ? 'live' : 'expired') : j.status);

// The WHERE of the board for these filters: role, state (a code like ON), practice, and a word of the title, firm name or city. Always parameters, never the person's text in the SQL.
function boardWhere({ role = '', state = '', employment = '', practice = '', q = '' } = {}) {
  const where = [LIVE, "f.status = 'live'"];
  const bind = [];
  if (role && ROLES[role]) { where.push('j.role = ?'); bind.push(role); }
  if (state && /^[A-Z]{2}$/.test(state)) { where.push('f.state = ?'); bind.push(state); }
  if (employment && EMPLOYMENT[employment]) { where.push('j.employment = ?'); bind.push(employment); }
  if (practice && PRACTICE[practice]) { where.push('j.practice = ?'); bind.push(practice); }
  const word = String(q || '').trim().slice(0, 60).replace(/[%_\\]/g, ' ');
  if (word.length >= 2) { where.push("(j.title LIKE ? OR f.name LIKE ? OR f.city LIKE ?)"); bind.push(`%${word}%`, `%${word}%`, `%${word}%`); }
  return { sql: where.join(' AND '), bind };
}
const BOARD_ORDER = 'ORDER BY f.featured DESC, j.posted_at DESC, j.id DESC';
const NEWEST_ORDER = 'ORDER BY j.posted_at DESC, j.id DESC'; // sort=new: Featured firms are not put first

// Jobs on the board, Featured firms first, then newest (the first `limit`, 100 by default; the board itself pages with boardPage).
export async function boardJobs(env, filters = {}) {
  const { sql, bind } = boardWhere(filters);
  const { results } = await env.DB.prepare(`SELECT ${CARD_COLS}, ${FIRM_COLS} FROM firm_jobs j JOIN firms f ON f.slug = j.firm_slug WHERE ${sql} ${BOARD_ORDER} LIMIT ${Math.min(Math.max((filters.limit ?? 100) | 0, 1), 300)}`).bind(...bind).all();
  return results.map(shape);
}

// One page of the board: PAGE_SIZE jobs, and how many there are in all, so the board stays quick and readable at any size. A page past the end is the last page.
export const PAGE_SIZE = 30;
export async function boardPage(env, filters = {}, page = 1) {
  const { sql, bind } = boardWhere(filters);
  const total = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM firm_jobs j JOIN firms f ON f.slug = j.firm_slug WHERE ${sql}`).bind(...bind).first())?.n || 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const at = Math.min(Math.max(Number(page) | 0 || 1, 1), pages);
  const { results } = await env.DB.prepare(`SELECT ${CARD_COLS}, ${FIRM_COLS} FROM firm_jobs j JOIN firms f ON f.slug = j.firm_slug WHERE ${sql} ${filters.sort === 'new' ? NEWEST_ORDER : BOARD_ORDER} LIMIT ${PAGE_SIZE} OFFSET ${(at - 1) * PAGE_SIZE}`).bind(...bind).all();
  return { jobs: results.map(shape), total, page: at, pages };
}

// What the board's filters can offer: only roles and states that have a live job.
export async function boardFacets(env) {
  const { results } = await env.DB.prepare(`SELECT j.role AS role, f.state AS state, COUNT(*) AS n FROM firm_jobs j JOIN firms f ON f.slug = j.firm_slug WHERE ${LIVE} AND f.status = 'live' GROUP BY j.role, f.state`).all();
  const roles = {}, states = {};
  let total = 0;
  for (const r of results) { roles[r.role] = (roles[r.role] || 0) + r.n; states[r.state] = (states[r.state] || 0) + r.n; total += r.n; }
  const firms = await env.DB.prepare(`SELECT COUNT(DISTINCT j.firm_slug) AS n FROM firm_jobs j JOIN firms f ON f.slug = j.firm_slug WHERE ${LIVE} AND f.status = 'live'`).first();
  return { roles, states, total, firms: firms?.n || 0 };
}

// One firm's live jobs (the Jobs tab and the Overview teaser): Featured or not, newest first.
export async function liveJobsOfFirm(env, firmSlug) {
  const { results } = await env.DB.prepare(`SELECT ${COLS}, ${FIRM_COLS} FROM firm_jobs j JOIN firms f ON f.slug = j.firm_slug WHERE j.firm_slug = ? AND ${LIVE} ORDER BY j.posted_at DESC, j.id DESC LIMIT 50`).bind(firmSlug).all();
  return results.map(shape);
}
export const jobsTabOn = (jobs) => Array.isArray(jobs) && jobs.length >= 1;

// The slides of the "Hiring now" banner: the newest job for each different picture (jobs at one firm that share a picture are one slide; `more` counts the others), at most `limit`.
export async function reelJobs(env, limit = 8) {
  // one slide for each firm that is hiring (its newest job, with "and N more" for the others), so no firm and no picture comes up twice
  const { results } = await env.DB.prepare(
    `SELECT ${CARD_COLS}, ${FIRM_COLS} FROM firm_jobs j JOIN firms f ON f.slug = j.firm_slug WHERE ${LIVE} AND f.status = 'live' ORDER BY j.posted_at DESC, j.id DESC LIMIT 150`
  ).all();
  const by = new Map();
  for (const r of results) {
    const j = shape(r), at = by.get(j.firmSlug);
    if (!at) by.set(j.firmSlug, { ...j, more: 0 });
    else { at.more++; if (!at.imageUrl && j.imageUrl) at.imageUrl = j.imageUrl; } // a chosen picture at any of the firm's jobs dresses the slide
  }
  return [...by.values()].slice(0, limit);
}

// One job for its public page: only while the firm is live. Returns the row even when it has expired or closed (the page says so, and is kept out of search), or null.
export async function publicJob(env, id) {
  const r = await env.DB.prepare(`SELECT ${COLS}, ${FIRM_COLS}, f.status AS firmStatus FROM firm_jobs j JOIN firms f ON f.slug = j.firm_slug WHERE j.id = ?`).bind(id).first();
  if (!r || r.firmStatus !== 'live' || r.status === 'hidden') return null;
  return shape(r);
}
export const isOpen = (j, now = new Date()) => stateOf(j, now) === 'live';

// A few more open jobs at the same firm, then in the same city, for the foot of a job page.
export async function relatedJobs(env, job, limit = 4) {
  const { results } = await env.DB.prepare(
    `SELECT ${CARD_COLS}, ${FIRM_COLS} FROM firm_jobs j JOIN firms f ON f.slug = j.firm_slug WHERE ${LIVE} AND f.status = 'live' AND j.id != ? AND (j.firm_slug = ? OR (f.city = ? AND f.state = ?))
     ORDER BY (j.firm_slug = ?) DESC, f.featured DESC, j.posted_at DESC LIMIT ${limit}`
  ).bind(job.id, job.firmSlug, job.city, job.state, job.firmSlug).all();
  return results.map(shape);
}

// For the sitemap: every live job (the address and the day it was last changed), and the firms whose Jobs tab is on.
export const JOB_SITEMAP_LIMIT = 20000;
export async function sitemapJobs(env) {
  const { results } = await env.DB.prepare(
    `SELECT j.id, j.title, j.updated_at AS updatedAt, j.firm_slug AS firmSlug FROM firm_jobs j JOIN firms f ON f.slug = j.firm_slug WHERE ${LIVE} AND f.status = 'live' ORDER BY j.posted_at DESC, j.id DESC LIMIT ${JOB_SITEMAP_LIMIT}`
  ).all();
  return results;
}
// The firms that have a Jobs tab, one row each (the firm's description is read once per firm, not once per job): the sitemap lists a tab only for a firm whose own page is offered to search engines.
export async function sitemapTabs(env) {
  const { results } = await env.DB.prepare(
    `SELECT f.slug AS firmSlug, f.about AS about, MAX(j.updated_at) AS updatedAt FROM firm_jobs j JOIN firms f ON f.slug = j.firm_slug WHERE ${LIVE} AND f.status = 'live' GROUP BY f.slug`
  ).all();
  return results;
}

// ---------------------------------------------------------------- an owner's own list and changes
async function firmOf(env, slug) {
  const f = await env.DB.prepare('SELECT slug, status, featured FROM firms WHERE slug = ?').bind(slug).first();
  if (!f) throw new HttpError(404, 'Firm not found');
  return f;
}
// The firm's limit counts what the firm posted itself; jobs the finder found on its website (source = 'found', src/lib/jobs-found.js) do not use it up.
const openCount = async (env, slug) => (await env.DB.prepare(`SELECT COUNT(*) AS n FROM firm_jobs j WHERE j.firm_slug = ? AND j.source = 'firm' AND ${LIVE}`).bind(slug).first())?.n || 0;
const dayFrom = (days) => `datetime('now', '+${Number(days) | 0} days')`;

// Everything a firm has posted (a hidden one is listed so the owner sees it was taken down), and what the plan allows.
export async function ownerJobs(env, slug) {
  const f = await firmOf(env, slug);
  const { results } = await env.DB.prepare(`SELECT ${COLS} FROM firm_jobs j WHERE j.firm_slug = ? ORDER BY j.posted_at DESC, j.id DESC LIMIT 200`).bind(slug).all();
  const jobs = results.map((j) => ({ ...j, state: stateOf(j), path: jobPath(j.id, j.title) }));
  return { jobs, plan: { featured: !!f.featured, ...limitsFor(!!f.featured), openNow: jobs.filter((j) => j.state === 'live' && j.source === 'firm').length } };
}

export async function createJob(env, user, slug, input, { admin = false } = {}) {
  const f = await firmOf(env, slug);
  if (f.status !== 'live') throw new HttpError(409, 'Your listing has to be live before you can post a job');
  const data = cleanJob(input);
  const lim = limitsFor(!!f.featured);
  if (!admin) {
    if ((await openCount(env, slug)) >= lim.open) throw new HttpError(409, f.featured ? `You have ${lim.open} open jobs, the most one firm can have. Close one first.` : `A free listing can have ${lim.open} open jobs. Close one, or try Featured for up to ${JOBS_OPEN_FEATURED}.`);
    const recent = (await env.DB.prepare("SELECT COUNT(*) AS n FROM firm_jobs WHERE firm_slug = ? AND source = 'firm' AND posted_at > datetime('now', '-1 day')").bind(slug).first())?.n || 0;
    if (recent >= NEW_PER_DAY) throw new HttpError(429, 'That is a lot of new jobs for one day. Try again tomorrow.');
  }
  const r = await env.DB.prepare(
    `INSERT INTO firm_jobs (firm_slug, title, role, employment, workplace, practice, description, experience, salary_min, salary_max, salary_unit, apply_url, apply_email, created_by, expires_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?, ${dayFrom(lim.days)})`
  ).bind(slug, data.title, data.role, data.employment, data.workplace, data.practice, data.description, experienceLabel(data.description), data.salaryMin, data.salaryMax, data.salaryUnit, data.applyUrl, data.applyEmail, user?.id ?? null).run();
  const id = r.meta?.last_row_id;
  await audit(env, user, 'job.create', 'firm_job', id, { firm: slug, title: data.title });
  return { ok: true, id, path: jobPath(id, data.title) };
}

async function ownedJob(env, slug, id) {
  const j = await env.DB.prepare(`SELECT ${COLS} FROM firm_jobs j WHERE j.id = ? AND j.firm_slug = ?`).bind(Number(id) || 0, slug).first();
  if (!j) throw new HttpError(404, 'Job not found');
  return j;
}

// Edit what the owner can edit; or { status: 'closed' } to take it down; or { status: 'live' } to renew it (back up for the days the plan allows). A hidden job is an admin's call.
export async function updateJob(env, user, slug, id, input, { admin = false } = {}) {
  const j = await ownedJob(env, slug, id);
  if (j.status === 'hidden' && !admin) throw new HttpError(403, 'LawDB took this job down. Email info@lawdb.ai if you think that was a mistake.');
  const f = await firmOf(env, slug);
  const sets = [], bind = [];
  const body = input && typeof input === 'object' ? input : {};
  const fields = Object.keys(body).filter((k) => k !== 'status' && k !== 'image');
  if (fields.length) {
    const data = cleanJob(body, { partial: true });
    const col = { title: 'title', role: 'role', employment: 'employment', workplace: 'workplace', practice: 'practice', description: 'description', salaryMin: 'salary_min', salaryMax: 'salary_max', salaryUnit: 'salary_unit', applyUrl: 'apply_url', applyEmail: 'apply_email' };
    for (const [k, v] of Object.entries(data)) { sets.push(`${col[k]} = ?`); bind.push(v); }
    if ('description' in data) { sets.push('experience = ?'); bind.push(experienceLabel(data.description)); }
  }
  let action = fields.length ? 'job.edit' : '';
  // { image: '' } switches the picture off (the firm's own picture a found job shows, src/lib/jobs-found.js). '' and not NULL, so the finder does not put it back.
  if (body.image !== undefined) {
    if (body.image !== '') throw new HttpError(422, 'image: send an empty value to switch the picture off');
    sets.push("image_url = ''"); if (!action) action = 'job.picture';
  }
  if (body.status !== undefined) {
    if (body.status === 'closed') { sets.push("status = 'closed'", "closed_at = datetime('now')"); action = 'job.close'; }
    else if (body.status === 'live') {
      const wasOpen = stateOf(j) === 'live';
      if (!admin && !wasOpen && j.source === 'firm' && (await openCount(env, slug)) >= limitsFor(!!f.featured).open) throw new HttpError(409, 'You already have the most open jobs your plan allows. Close one first.');
      sets.push("status = 'live'", 'closed_at = NULL', `expires_at = ${dayFrom(limitsFor(!!f.featured).days)}`); action = 'job.renew';
    } else if (body.status === 'hidden' && admin) { sets.push("status = 'hidden'", "closed_at = datetime('now')"); action = 'job.hide'; }
    else throw new HttpError(422, 'status: closed or live');
  }
  if (!sets.length) throw new HttpError(422, 'Nothing to change');
  sets.push("updated_at = datetime('now')");
  await env.DB.prepare(`UPDATE firm_jobs SET ${sets.join(', ')} WHERE id = ? AND firm_slug = ?`).bind(...bind, j.id, slug).run();
  await audit(env, user, action, 'firm_job', j.id, { firm: slug });
  const now = await ownedJob(env, slug, j.id);
  return { ok: true, job: { ...now, state: stateOf(now), path: jobPath(now.id, now.title) } };
}

export async function removeJob(env, user, slug, id) {
  const j = await ownedJob(env, slug, id);
  if (j.status === 'hidden') throw new HttpError(403, 'LawDB took this job down, so it stays on record. Email info@lawdb.ai if you think that was a mistake.');
  // a job the finder read on the firm's own website is never deleted (the finder would put it back on its next look): taking it down closes it, and it stays closed
  if (j.source === 'found') await env.DB.prepare("UPDATE firm_jobs SET status = 'closed', closed_at = datetime('now'), updated_at = datetime('now') WHERE id = ? AND firm_slug = ?").bind(j.id, slug).run();
  else await env.DB.prepare('DELETE FROM firm_jobs WHERE id = ? AND firm_slug = ?').bind(j.id, slug).run();
  await audit(env, user, 'job.remove', 'firm_job', j.id, { firm: slug, title: j.title, ...(j.source === 'found' ? { closed: true } : {}) });
  return { ok: true };
}

// ---------------------------------------------------------------- housekeeping
// A posting that has been closed, or past its days, for JOB_KEEP_DAYS is deleted by the nightly housekeeping (src/lib/backup.js), so the table stays the size of what is open. Until then its page
// says it is no longer open (better for someone with the link than a 404). A posting an admin hid is kept: it is the record of what was taken down.
export const JOB_KEEP_DAYS = 180;
// (The retention clock for a found job runs from the last look that still found it: its expires_at.)
export const PRUNE_JOBS_SQL = `DELETE FROM firm_jobs WHERE (status = 'live' AND expires_at < datetime('now', '-${JOB_KEEP_DAYS} days')) OR (status = 'closed' AND COALESCE(closed_at, updated_at) < datetime('now', '-${JOB_KEEP_DAYS} days'))`;

// ---------------------------------------------------------------- the admin's list
export async function adminJobs(env, { status = '', limit = 200 } = {}) {
  const where = status === 'live' ? [LIVE] : status && ['closed', 'hidden'].includes(status) ? [`j.status = '${status}'`] : ['1=1'];
  const { results } = await env.DB.prepare(`SELECT ${COLS}, f.name AS firmName, f.featured AS featured FROM firm_jobs j JOIN firms f ON f.slug = j.firm_slug WHERE ${where.join(' AND ')} ORDER BY j.posted_at DESC, j.id DESC LIMIT ${Math.min(Math.max(limit | 0, 1), 500)}`).all();
  return results.map((j) => ({ ...shape(j), state: stateOf(j), path: jobPath(j.id, j.title) }));
}
export async function adminSetJob(env, user, id, status, extra = {}) {
  const j = await env.DB.prepare('SELECT id, firm_slug AS firmSlug, status FROM firm_jobs WHERE id = ?').bind(Number(id) || 0).first();
  if (!j) throw new HttpError(404, 'Job not found');
  return updateJob(env, user, j.firmSlug, j.id, { ...(status ? { status } : {}), ...extra }, { admin: true });
}

// ---------------------------------------------------------------- how a job reads to people and to Google
export const money$ = (n) => '$' + (Number.isInteger(Number(n)) ? Number(n).toLocaleString('en-US') : Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
export function payText(j) {
  if (j.salaryMin == null) return '';
  const per = j.salaryUnit === 'hour' ? ' an hour' : ' a year';
  return j.salaryMax != null && j.salaryMax !== j.salaryMin ? `${money$(j.salaryMin)} to ${money$(j.salaryMax)}${per}` : `${money$(j.salaryMin)}${per}`;
}
const isoDay = (d) => { const t = d ? new Date(String(d).replace(' ', 'T') + 'Z') : null; return t && !Number.isNaN(t.getTime()) ? t.toISOString().slice(0, 10) : ''; };

// schema.org JobPosting (Google for Jobs). `origin` is https://lawdb.ai; `firmUrl` is the firm's LawDB page.
export function jobPostingLd(j, { origin, firmUrl }) {
  const ld = {
    '@context': 'https://schema.org', '@type': 'JobPosting',
    title: j.title,
    description: jobHtml(j.description),
    datePosted: isoDay(j.postedAt),
    validThrough: new Date(String(j.expiresAt).replace(' ', 'T') + 'Z').toISOString(),
    employmentType: LD_EMPLOYMENT[j.employment] || 'FULL_TIME',
    hiringOrganization: { '@type': 'Organization', name: j.firmName, ...(j.website && /^https?:\/\//.test(j.website) ? { sameAs: j.website } : {}), ...(firmUrl ? { url: firmUrl } : {}) },
    jobLocation: { '@type': 'Place', address: { '@type': 'PostalAddress', addressLocality: j.city, addressRegion: j.state, addressCountry: 'US' } },
    url: `${origin}${jobPath(j.id, j.title)}`,
    directApply: false,
    identifier: { '@type': 'PropertyValue', name: 'LawDB', value: String(j.id) },
    ...(j.imageUrl ? { image: j.imageUrl } : {}),
  };
  const exp = j.experience !== undefined ? (j.experience ? { years: Number((/^\d+/.exec(j.experience) || [0])[0]) } : null) : experienceOf(j.description);
  if (exp) ld.experienceRequirements = { '@type': 'OccupationalExperienceRequirements', monthsOfExperience: exp.years * 12 };
  if (j.workplace === 'remote') { ld.jobLocationType = 'TELECOMMUTE'; ld.applicantLocationRequirements = { '@type': 'Country', name: 'US' }; }
  if (j.salaryMin != null) {
    ld.baseSalary = { '@type': 'MonetaryAmount', currency: 'USD', value: { '@type': 'QuantitativeValue', ...(j.salaryMax != null && j.salaryMax !== j.salaryMin ? { minValue: j.salaryMin, maxValue: j.salaryMax } : { value: j.salaryMin }), unitText: j.salaryUnit === 'hour' ? 'HOUR' : 'YEAR' } };
  }
  return ld;
}
