// Looks for the job postings that law firms put on their OWN websites, over every firm (a one-off run; the Worker does the same a few firms at a time, all the time: src/lib/jobs-found.js).
//   node scripts/find-jobs.mjs --firms firms.json --out DIR [--limit N] [--offset N] [--concurrency 16]
//   firms.json: the list the Find page loads (https://lawdb.ai/firms_data.json): [{ slug, name, city, state, website }]
//   DIR/jobs-found.json: one entry per firm that has a careers page: { slug, name, careersUrl, noOpenings, postings: [{ title, url, description, source, ... }] }
// The rules it keeps are in src/lib/jobs-finder.js.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { findJobs } from '../src/lib/jobs-finder.js';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const FIRMS = arg('--firms'), OUT = arg('--out', '.');
const LIMIT = Number(arg('--limit', 0)) || 0, OFFSET = Number(arg('--offset', 0)) || 0, CONC = Number(arg('--concurrency', 16)) || 16;

// ---------------------------------------------------------------- run
const firms = JSON.parse(readFileSync(FIRMS, 'utf8'));
const list = (Array.isArray(firms) ? firms : Object.values(firms)).filter((f) => /^https?:\/\//.test(f.website || ''));
// one site once (offices of one firm share a website)
const bySite = new Map();
for (const f of list) { const k = new URL(f.website).hostname.replace(/^www\./, ''); if (!bySite.has(k)) bySite.set(k, f); }
let todo = [...bySite.values()].slice(OFFSET, LIMIT ? OFFSET + LIMIT : undefined);
mkdirSync(OUT, { recursive: true });
const results = [];
const stats = { sites: todo.length, careersPage: 0, withPostings: 0, postings: 0, noOpenings: 0, jsonld: 0, page: 0, noHome: 0 };
let done = 0;
async function worker() {
  while (todo.length) {
    const f = todo.shift();
    let r;
    try { r = await findJobs(f); } catch (e) { r = { status: 'error ' + e.message }; }
    done++;
    if (r.status === 'ok') {
      stats.careersPage++;
      if (r.noOpenings) stats.noOpenings++;
      if (r.postings.length) { stats.withPostings++; stats.postings += r.postings.length; for (const p of r.postings) stats[p.source]++; }
      results.push({ slug: f.slug, name: f.name, city: f.city, state: f.state, website: f.website, careersUrl: r.careersUrl, noOpenings: r.noOpenings, postings: r.postings });
    } else if (/^no home/.test(r.status)) stats.noHome++;
    if (done % 25 === 0) { console.error(`${done}/${stats.sites}`, JSON.stringify(stats)); writeFileSync(join(OUT, 'jobs-found.json'), JSON.stringify(results, null, 1)); }
  }
}
await Promise.all(Array.from({ length: CONC }, worker));
writeFileSync(join(OUT, 'jobs-found.json'), JSON.stringify(results, null, 1));
writeFileSync(join(OUT, 'jobs-stats.json'), JSON.stringify(stats, null, 1));
console.log(JSON.stringify(stats));

