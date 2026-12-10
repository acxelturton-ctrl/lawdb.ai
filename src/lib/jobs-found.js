// Jobs found on law firms' own websites. The finder (src/lib/jobs-finder.js) reads a firm's careers page; this file turns what it found into rows on the Jobs board, and runs the finder
// a few firms at a time on a schedule (jobsFinderTick, from the Worker's cron), so the board fills up and stays fresh without anyone typing a job in.
//
// What a "found" job is, and is not:
//   - source = 'found' (migration 0059). It does not count toward the firm's own limits (src/lib/plans.js); the firm can still take it down from its dashboard (that closes it, it is never
//     deleted, so the finder does not put it back), and an admin can hide it.
//   - LawDB keeps the title and the whole posting as plain text (headings and bullet lists kept; no emails, links or phone numbers): the duties, the experience asked for, the pay and the benefits,
//     so a job page holds what the firm's own page does. Its apply link is the firm's own posting, and the page says it was found on the firm's own website and that LawDB is not the employer.
//   - It stays up FOUND_DAYS after the last time the firm's site still showed it; every look that finds it again renews that. A posting the firm removes from its site fades out by itself.
//   - A firm that posts the same job itself (same title) is left to do so: the found copy is skipped.
import { findJobs, usableImage } from './jobs-finder.js';
import { audit } from './audit.js';
import { salaryFromText, experienceOf } from './job-facts.js';

export const FOUND_DAYS = 21;          // a found job stays up this long after the last look that still found it
export const RESCAN_DAYS = 14;         // a firm's site is looked at again after this long (about 3,500 firms, one every five minutes: a lap takes about 12 days)
export const RESCAN_NONE_DAYS = 45;    // a firm with no careers page is looked at again after this long
export const MIN_TEXT = 150;           // characters of real description a found job needs
export const STALE_DAYS = 365;         // a posting the firm dated longer ago than this is probably filled
// A run looks at ONE firm, with room to read all of it: a Worker run may make about 50 requests, and one firm now takes up to about 30 (its home page, robots.txt, up to 3 careers pages, up to 8 postings
// on each, up to 3 fuller pages). Before (2 firms, 2 careers pages, 4 postings) a firm with more than 4 postings never had the others seen again, and they faded out 21 days after they were first found.
export const TICK_FIRMS = 1;
export const TICK_LIMITS = { maxCareerPages: 3, maxPostingPages: 8, maxImagePages: 2, maxDetailPages: 3 };
// Pictures are curated, not scraped: a firm's own website pictures are mostly stock photos, banners and city views, so the finder only attaches
// one when JOBS_AUTO_PICTURES is '1'. A picture someone chose (it is in image_url already) stays; the finder never adds or changes one otherwise.
export const autoPictures = (env) => env && env.JOBS_AUTO_PICTURES === '1';

// ---------------------------------------------------------------- reading what was found
const strip = (s) => String(s || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

// "Associate Lawyer - Smith LLP" -> "Associate Lawyer"
export function tidyTitle(title, firmName = '') {
  let t = strip(title).replace(/\s*[|–—-]\s*(careers?|jobs?|employment|join us)\b.*$/i, '');
  const name = String(firmName || '').trim();
  if (name) {
    const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    t = t.replace(new RegExp(`\\s*(?:[|\\u2013\\u2014-]|\\bat\\b)\\s*${esc}\\s*$`, 'i'), '');
  }
  return t.replace(/\s+/g, ' ').slice(0, 100).trim();
}

export function roleOf(title) {
  const t = String(title || '').toLowerCase();
  if (/articling|law student|law school|summer (associate|student|intern)|student[- ]at[- ]law|\bstudents?\b|\bextern(ship)?\b|co-?op\b|\bintern(ship)?\b/.test(t)) return 'student';
  if (/paralegal/.test(t)) return 'paralegal';
  if (/law clerk|judicial clerk|conveyanc|\bclerk\b/.test(t)) return 'clerk';
  if (/assistant|secretary|receptionist|intake|administrator|office manager|coordinator|accounting|bookkeep/.test(t)) return 'assistant';
  if (/lawyer|associate|counsel|attorney|partner|litigator|solicitor|barrister|conveyancer/.test(t)) return t.includes('conveyancer') ? 'clerk' : 'lawyer';
  return 'other';
}
export function employmentOf(title, text, role) {
  const t = `${title} ${String(text || '').slice(0, 600)}`.toLowerCase();
  if (role === 'student') return 'internship';
  if (/part[- ]time/.test(t)) return 'part_time';
  if (/\b(contract|temporary|maternity|term position|fixed[- ]term)\b/.test(t)) return 'contract';
  return 'full_time';
}
export function workplaceOf(text) {
  const t = String(text || '').slice(0, 2500).toLowerCase();
  if (/\bhybrid\b/.test(t)) return 'hybrid';
  const no = /\b(no|not|without|cannot|can't|unable)\b[^.]{0,40}(remote|from home)/.test(t); // "no option to work remotely", "this is not a remote role"
  if (!no && /fully remote|100% remote|remote position|remote role|remote[- ]first/.test(t)) return 'remote';
  if (!no && /work(ing)? remotely|work from home|remote work/.test(t)) return 'hybrid'; // a posting that mentions working from home usually means some days, not all
  return 'onsite';
}
// Only from the title, which is the firm's own short statement (the body of a posting says "employment", "litigation" and the like about everything).
export function practiceOf(title) {
  const t = String(title || '').toLowerCase();
  const table = [['immigration', /immigration/], ['realestate', /real estate|conveyanc/], ['family', /family|divorce/], ['criminal', /criminal/], ['wills', /wills|estates?\b|probate/], ['injury', /personal injury|injury|accident/],
    ['employment', /employment|labour|labor/], ['litigation', /litigation|litigator/], ['traffic', /traffic/], ['business', /corporate|commercial|business|securities|financial|tax\b|m&a/]];
  for (const [k, re] of table) if (re.test(t)) return k;
  return null;
}

// The posting's text, cleaned for the board: plain text, no emails, links or phone numbers (a line that was only an address, like "email your resume to ...", goes; the page's own Apply button covers it),
// the page's furniture taken off the top (title again, labels, dates, menus) and what follows the job off the bottom (share buttons, other openings, the footer), headings and bullet lists kept.
// Paragraphs are separated by a blank line, bullet lines start "• " (src/lib/job-facts.js lays it out). '' when there is not enough to say.
// `max` 900 is the short excerpt; JOB_TEXT_MAX is the whole posting.
const BOILER = /^(share( this)?|categories?|tags?|date posted|posted( on)?|published|back to\b.*|print|apply( now| here)?|related( posts)?|previous|next|current (job )?opportunities|job (id|type|category)|location|department|reference( number)?|home|careers|menu|skip to content)\s*:?\s*$/i;
const END_MARK = /^(share( this| on)?( job| post| page)?|related (jobs|posts|articles|positions|opportunities)|other (open |current )?(positions|jobs|openings|opportunities)|current (job )?(openings|opportunities)|you may also (like|be interested)|back to (careers|jobs|all)\b.*|view all (jobs|openings|positions)|follow us|connect with us|stay (connected|in touch)|our offices?|copyright\b.*|©.*|this (article|post|page) is for (general )?information.*|content written by.*|written by\b.*|not sure where you stand.*|(schedule|book) a (free )?consultation.*)\s*:?\s*$/i;
const BULLET_LINE = /^[•·▪●◦]\s*|^[-–*]\s+/;
// lines of the page's furniture at the top that are still facts a person wants (pay, hours, experience, benefits): kept
const FACT_LINE = /\b(salary|compensation|wages?|pay|hourly|per hour|an hour|per year|annual(ly)?|full[- ]time|part[- ]time|contract|temporary|permanent|years?|experience|call to the bar|licen[cs]ed|benefits?)\b|\$\s?\d/i;
export const JOB_TEXT_MAX = 12000;
export function excerptOf(text, max = 900) {
  const CONTACT = /https?:\/\/\S+|www\.\S+|[\w.+-]+@[\w-]+(\.[\w-]+)+|\[email(?:\u00a0| )protected\]|(\+?1[ .-]?)?\(?\b\d{3}\)?[ .-]\d{3}[ .-]\d{4}\b/;
  let lines = String(text || '').replace(/\r/g, '').split('\n').map((l) => l.replace(/[ \t]+/g, ' ').trim())
    // a sentence that gives an address ("Email your resume to hr@firm.com.", "contact us at 604-555-0100") goes whole: nothing readable is left of it once the address is taken out
    .map((l) => (CONTACT.test(l) ? l.split(/(?<=[.!?])\s+/).filter((x) => !CONTACT.test(x)).join(' ') : l))
    .map((l) => l.replace(/https?:\/\/\S+|www\.\S+/gi, ' ').replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, ' ').replace(/(\+?1[ .-]?)?\(?\b\d{3}\)?[ .-]\d{3}[ .-]\d{4}\b/g, ' ').replace(/[<>]/g, ' ').replace(/[ \t]+/g, ' ').trim())
    .map((l) => (BULLET_LINE.test(l) ? '• ' + l.replace(BULLET_LINE, '').trim() : l))
    .filter((l) => l.length > 2 && l !== '•' && !BOILER.test(l) && !/^(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{1,2},? \d{4}|\d{4}-\d{2}-\d{2})$/i.test(l));
  // a menu is a run of short lines with no sentence in them ("About", "Practice Areas", "Lawyers", "News" ...): four or more in a row are not part of a job (a bullet list is not a menu)
  { const keep = []; let run = [];
    const flush = () => { if (run.length < 4) keep.push(...run); run = []; };
    for (const l of lines) { if (l.length < 30 && !/[.!?:,;]$/.test(l) && !l.startsWith('• ')) run.push(l); else { flush(); keep.push(l); } }
    flush(); lines = keep; }
  lines = lines.filter((l) => !(l.length < 100 && /^(business )?(address|phone|fax|tel|telephone|email|e-mail|website)\b/i.test(l)));
  // and lines that are the page's own chrome (newsletter, client login, "designed by"), wherever they fall
  lines = lines.filter((l) => !(l.length < 160 && /\b(subscribe|newsletter|client login|pay online|privacy policy|terms of service|cookies?|all rights reserved|designed (in|by)|skip to|legal disclaimer|sitemap)\b/i.test(l)));
  // what follows the job (share buttons, other openings, the footer) is cut once there is a posting above it
  { let n = 0; const end = lines.findIndex((l) => { n += l.length; return n > 300 && END_MARK.test(l); }); if (end > 0) lines = lines.slice(0, end); }
  // start at the first real sentence: a line of 60 characters or more with a full stop, question or exclamation mark inside it; the lines before it are furniture, except the ones that state a fact
  const firstSentence = lines.findIndex((l) => l.length >= 60 && /[.!?](\s|$)/.test(l));
  if (firstSentence > 0 && firstSentence < 250) lines = [...lines.slice(0, firstSentence).filter((l) => l.length < 200 && FACT_LINE.test(l)), ...lines.slice(firstSentence)];
  // a heading that introduced the address or the form ("How to Apply") and has nothing left under it
  while (lines.length > 1 && /^(how to apply|to apply|apply( now| today)?|application( process| instructions)?|next steps|contact( us)?)\s*:?\s*$/i.test(lines[lines.length - 1])) lines.pop();
  let t = lines.map((l, i) => (i === 0 ? '' : l.startsWith('• ') && lines[i - 1].startsWith('• ') ? '\n' : '\n\n') + l).join('').trim();
  if (t.length > max) {
    const cut = t.slice(0, max);
    const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('.\n'), cut.lastIndexOf('? '), cut.lastIndexOf('! '));
    t = (end > max * 0.5 ? cut.slice(0, end + 1) : cut.replace(/\s+\S*$/, '') + '…').trim();
  }
  return t.length >= 80 ? t : '';
}
export const jobText = (t) => excerptOf(t, JOB_TEXT_MAX);

const isoDay = (d) => { const t = d ? new Date(d) : null; return t && !Number.isNaN(t.getTime()) ? t : null; };
function salaryOf(p) {
  const v = p && p.salary;
  if (!v || typeof v !== 'object') return { min: null, max: null, unit: null };
  const unit = /hour/i.test(v.unitText || '') ? 'hour' : /year|annual/i.test(v.unitText || '') ? 'year' : null;
  const lo = Number(v.minValue ?? v.value), hi = Number(v.maxValue ?? NaN);
  const [a, b] = unit === 'hour' ? [10, 500] : [20000, 1000000];
  if (!unit || !(lo >= a && lo <= b)) return { min: null, max: null, unit: null };
  return { min: Math.round(lo), max: hi >= lo && hi <= b ? Math.round(hi) : null, unit };
}

// One finder posting -> the row for the board, or null when it is not good enough to show. firm: { name }.
export function foundRow(p, firm, now = new Date()) {
  const title = tidyTitle(p.title, firm && firm.name);
  if (title.length < 4) return null;
  let url = String(p.url || '');
  if (/^http:\/\//i.test(url)) url = 'https://' + url.slice(7); // the firm's site answers on https (the finder followed its redirects), so an http address is the same page
  if (!/^https:\/\/[^\s"'<>]+$/.test(url) || url.length > 300) return null;
  const description = jobText(p.description);
  if (description.length < MIN_TEXT) return null; // a one-line listing ("we are recruiting for: Legal Assistant") is not a job page worth showing
  const role = roleOf(title);
  // the firm's own dates: a posting it says has ended, or dated more than STALE_DAYS ago, is probably filled: it is left out. A date in the future or that cannot be read means "now".
  const ends = isoDay(p.validThrough);
  if (ends && ends < now) return null;
  const posted = isoDay(p.datePosted);
  if (posted && posted <= now && now - posted > STALE_DAYS * 86400000) return null;
  const postedAt = posted && posted <= now ? posted.toISOString().slice(0, 10) + ' 00:00:00' : null; // else: now
  let sal = salaryOf(p);
  if (sal.min == null) sal = salaryFromText(description); // the firm's markup did not say; the posting's own words might ("$85,000 - $110,000 per year")
  return { title, role, employment: employmentOf(title, p.description, role), workplace: workplaceOf(p.description), practice: practiceOf(title), description, experience: (experienceOf(description) || {}).label || null, applyUrl: url, postedAt, salaryMin: sal.min, salaryMax: sal.max, salaryUnit: sal.unit, imageUrl: usableImage(p.image) ? p.image : null };
}

// ---------------------------------------------------------------- saving
// Adds the new, renews the ones still there. Returns { added, renewed, skipped }.
export async function saveFound(env, firm, postings, now = new Date()) {
  const out = { added: 0, renewed: 0, skipped: 0 };
  for (const p of postings || []) {
    const row = foundRow(p, firm, now);
    if (!row) { out.skipped++; continue; }
    if (!autoPictures(env)) row.imageUrl = null;
    // already on the board? (the same posting address and title, at any firm: a firm with several offices shares one website)
    const same = await env.DB.prepare('SELECT id, firm_slug AS firmSlug, status, source FROM firm_jobs WHERE apply_url = ? AND lower(title) = lower(?) LIMIT 1').bind(row.applyUrl, row.title).first();
    if (same) {
      if (same.firmSlug === firm.slug && same.source === 'found' && same.status === 'live') {
        // renewing also brings the text and the pay up to date with what the firm's page says now (the firm's posting is the source of truth for a found job);
        // a picture is only added to a job that has none, and a picture that was switched off ('') stays off
        await env.DB.prepare(`UPDATE firm_jobs SET expires_at = datetime('now', '+${FOUND_DAYS} days'), updated_at = datetime('now'), image_url = COALESCE(image_url, ?), description = ?, experience = ?, salary_min = ?, salary_max = ?, salary_unit = ? WHERE id = ?`)
          .bind(row.imageUrl, row.description, row.experience, row.salaryMin, row.salaryMax, row.salaryUnit, same.id).run();
        out.renewed++;
      } else out.skipped++; // closed or hidden (the firm or an admin took it down: it stays down), or another firm's copy
      continue;
    }
    // the firm posts this job itself: its own is the one to show
    const own = await env.DB.prepare("SELECT 1 FROM firm_jobs WHERE firm_slug = ? AND source = 'firm' AND status = 'live' AND lower(title) = lower(?) LIMIT 1").bind(firm.slug, row.title).first();
    if (own) { out.skipped++; continue; }
    await env.DB.prepare(
      `INSERT INTO firm_jobs (firm_slug, title, role, employment, workplace, practice, description, experience, salary_min, salary_max, salary_unit, apply_url, apply_email, image_url, status, source, created_by, posted_at, expires_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,NULL,?,'live','found',NULL, COALESCE(?, datetime('now')), datetime('now', '+${FOUND_DAYS} days'))`
    ).bind(firm.slug, row.title, row.role, row.employment, row.workplace, row.practice, row.description, row.experience, row.salaryMin, row.salaryMax, row.salaryUnit, row.applyUrl, row.imageUrl, row.postedAt).run();
    out.added++;
  }
  return out;
}

// ---------------------------------------------------------------- the schedule
export async function scanFirm(env, firm, find = findJobs, now = new Date()) {
  let r;
  try { r = await find(firm, autoPictures(env) ? TICK_LIMITS : { ...TICK_LIMITS, maxImagePages: 0 }); } catch (err) { r = { status: 'error ' + (err && err.message) }; }
  const status = r.status === 'ok' ? 'ok' : /robots/.test(r.status || '') ? 'blocked' : /no careers page/.test(r.status || '') ? 'none' : 'error';
  let saved = { added: 0, renewed: 0, skipped: 0 };
  if (status === 'ok' && r.postings && r.postings.length) saved = await saveFound(env, firm, r.postings, now);
  await env.DB.prepare(
    `INSERT INTO job_scans (firm_slug, checked_at, status, careers_url, found) VALUES (?, datetime('now'), ?, ?, ?)
     ON CONFLICT (firm_slug) DO UPDATE SET checked_at = datetime('now'), status = excluded.status, careers_url = excluded.careers_url, found = excluded.found`
  ).bind(firm.slug, status, r.careersUrl || null, r.postings ? r.postings.length : 0).run();
  return { status, ...saved };
}

// Runs every five minutes (its own cron, so its requests are its own: src/worker.js): takes the firms whose website has never been looked at, or not for RESCAN_DAYS, oldest first.
// About 3,500 firms are covered in about twelve days, then each is looked at again every two weeks.
// Which firms: those due for a look (never looked at, or last looked at over RESCAN_DAYS ago, or over RESCAN_NONE_DAYS for a firm with no careers page). A firm that has live found jobs comes first:
// its jobs fade out 21 days after the last look that still saw them, so those looks matter more than the first look at a firm that may have no careers page at all.
export async function jobsFinderTick(env, find = findJobs) {
  if (env.DEV_ECHO_LINK === '1') return { skipped: 'local development' };
  const { results } = await env.DB.prepare(
    `SELECT f.slug, f.name, f.city, f.state, json_extract(f.data, '$.website') AS website FROM firms f LEFT JOIN job_scans s ON s.firm_slug = f.slug
     WHERE f.status = 'live' AND json_extract(f.data, '$.website') LIKE 'http%'
       AND (s.checked_at IS NULL OR (s.status = 'none' AND s.checked_at < datetime('now', '-${RESCAN_NONE_DAYS} days')) OR (s.status != 'none' AND s.checked_at < datetime('now', '-${RESCAN_DAYS} days')))
     ORDER BY EXISTS (SELECT 1 FROM firm_jobs j WHERE j.firm_slug = f.slug AND j.source = 'found' AND j.status = 'live') DESC, s.checked_at IS NOT NULL, s.checked_at, f.slug LIMIT ${TICK_FIRMS}`
  ).all();
  const out = { scanned: 0, added: 0, renewed: 0 };
  for (const firm of results) {
    const r = await scanFirm(env, firm, find);
    out.scanned++; out.added += r.added; out.renewed += r.renewed;
  }
  if (out.added) await audit(env, null, 'jobs.found', 'system', 'finder', out);
  return out;
}
