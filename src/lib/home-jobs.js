// Which jobs the card in the home page's feed shows (src/render/home-jobs.js draws it): one for each firm that is hiring, Featured firms first, then the newest, at most SHOWN.
import { LIVE, reelJobs } from './jobs.js';

export const SHOWN = 10;

const plain = (s) => String(s || '').replace(/[\u2018\u2019]/g, "'");
const literal = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Where the job is. A firm with several offices is listed in one city, and its job can be in another: when the title names a city LawDB knows ("Litigation Associate - Tampa",
// "Legal Assistant (Austin, TX)"), or the posting says "our Orlando office", that is the place; otherwise it is the firm's own city.
//   cities: [{ city, state }], the most common state first for a name that is in two states
export function jobPlace(job, cities = []) {
  const own = { city: job.city, state: job.state }, title = plain(job.title), text = plain(job.description);
  const known = (name) => cities.find((c) => plain(c.city).toLowerCase() === plain(name).trim().toLowerCase());
  for (const part of title.split(/\s[\u2013\u2014|-]\s|[(),|]/).slice(1)) { const c = known(part); if (c) return { city: c.city, state: c.state }; }
  if (own.city && new RegExp(`\\b${literal(plain(own.city))}\\b`).test(text)) return own; // the posting talks about the firm's own city
  for (const m of text.matchAll(/\b[Oo]ur (?:downtown )?([A-Z][A-Za-z.']*(?:[ -][A-Z][A-Za-z.']*){0,3})(?:, [A-Z]{2})? office\b/g)) { const c = known(m[1]); if (c) return { city: c.city, state: c.state }; }
  return own;
}

// The posting's own closing date has passed ("accepting applications until August 15, 2026"): the firm left it up, but it is not a job to put on the home page.
const CLOSES = /\b(?:until|apply by|no later than|deadline[^.\n]{0,40}?|clos(?:es|ing)(?: date)?[^.\n]{0,20}?)\s*:?\s*((?:january|february|march|april|may|june|july|august|september|october|november|december) \d{1,2},? 20\d\d)/gi;
export function isOver(text, now = new Date()) {
  const ends = [...plain(text).matchAll(CLOSES)].map((m) => Date.parse(m[1].replace(',', '') + ' 23:59:59 UTC')).filter(Number.isFinite);
  return ends.length > 0 && Math.max(...ends) < now.getTime();
}

// { jobs, total } for the card; total is every open job on the board.
export async function homeJobs(env, { limit = SHOWN, now = new Date() } = {}) {
  const firms = await reelJobs(env, 60); // one job for each firm, the newest first
  const picked = [...firms.filter((j) => j.featured), ...firms.filter((j) => !j.featured)].slice(0, limit + 10);
  if (!picked.length) return { jobs: [], total: 0 };
  const [texts, cities, count] = await env.DB.batch([
    env.DB.prepare(`SELECT id, description FROM firm_jobs WHERE id IN (${picked.map(() => '?').join(',')})`).bind(...picked.map((j) => j.id)),
    env.DB.prepare("SELECT city, state FROM firms WHERE status = 'live' AND city <> '' GROUP BY city, state ORDER BY COUNT(*) DESC"),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM firm_jobs j JOIN firms f ON f.slug = j.firm_slug WHERE ${LIVE} AND f.status = 'live'`),
  ]);
  const by = new Map(texts.results.map((r) => [r.id, r.description]));
  const jobs = picked.map((j) => ({ ...j, description: by.get(j.id) || '' })).filter((j) => !isOver(j.description, now)).slice(0, limit)
    .map((j) => ({ ...j, ...jobPlace(j, cities.results) }));
  return { jobs, total: Number(count.results[0]?.n) || jobs.length };
}
