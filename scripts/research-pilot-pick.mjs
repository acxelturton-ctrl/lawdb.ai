// Picks the firms for a research pilot: a spread of practice areas, states and amounts of information, the same ones every time.
//   node scripts/research-pilot-pick.mjs --firms firms_data.json [--n 30] > pilot.json        (a list of slugs; the reasons go to the screen)
// It can only see what the firms list holds (case types, tags, a website, a score for how complete the listing is). Size (solo or large) and "conflicting information" are
// not in that list, so they are found by reading a few more candidates and choosing by hand from the report.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const N = Number(arg('--n', 30));
const firms = JSON.parse(readFileSync(arg('--firms', '/tmp/firms_data.json'), 'utf8')).filter((f) => /^https?:\/\//.test(f.website || ''));
const h = (s) => createHash('sha1').update(s).digest('hex');
const strata = [
  ['personal injury', (f) => f.caseTypes?.includes('injury'), 5], ['criminal defense', (f) => f.caseTypes?.includes('criminal'), 4], ['employment', (f) => f.caseTypes?.includes('employment'), 4],
  ['business / corporate', (f) => f.caseTypes?.includes('business'), 4], ['class action or mass tort', (f) => f.tags?.some((t) => /class action|mass tort/i.test(t)), 3],
  ['family', (f) => f.caseTypes?.includes('family'), 2], ['immigration', (f) => f.caseTypes?.includes('immigration'), 2],
  ['thin listing (little published information)', (f) => (f.seo ?? 100) < 40, 4], ['complete listing', (f) => (f.seo ?? 0) >= 80, 2],
];
const picked = new Map();
for (const [label, test, want] of strata) {
  const pool = firms.filter((f) => test(f) && !picked.has(f.slug)).sort((a, b) => h(a.slug).localeCompare(h(b.slug)));
  const seenStates = new Set(); let n = 0;
  for (const f of pool) { if (n >= want) break; if (seenStates.has(f.state) && pool.length > want * 4) continue; seenStates.add(f.state); picked.set(f.slug, `${label}`); n++; }
}
const out = [...picked.keys()].slice(0, N);
for (const s of out) { const f = firms.find((x) => x.slug === s); console.error(`${s.padEnd(34)} ${f.state}  ${f.name}  [${picked.get(s)}]`); }
console.log(JSON.stringify(out));
