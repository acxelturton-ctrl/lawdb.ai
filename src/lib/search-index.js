// The search box's index (GET /api/search-index): what a visitor may type that the firm list cannot answer. It is a file of its own so that the firm list stays small:
// suggest.js fetches it with the first letters typed. Everything in it is on a public page already, under "At a glance" or on the firm's Lawyers tab:
//   { firms: [slug], people: [[name, firm]], langs: { Spanish: [firm, ...] } }   (firm: a place in `firms`)
// Practice areas are not here: they are the tags of the firm list itself.
import { cleanDetails } from './details.js';

const TOP = 10; // the profile names the first ten (glanceHtml in src/render/firm-page.js, MAX_LAWYERS in src/lib/lawyers.js)
// "PAUL M. DOMINGUEZ" -> "Paul M. Dominguez"
const calm = (name) => (name === name.toUpperCase() ? name.toLowerCase().replace(/(^|[\s.'’-])([a-zà-ÿ])/g, (m, a, b) => a + b.toUpperCase()) : name);
// "Mark T. Phillips" and "Mark Phillips" at one firm are one lawyer
const samePerson = (name) => { const w = name.toLowerCase().split(/\s+/); return `${w[0]} ${w.at(-1)}`; };

// rows: [{ slug, details }]
export function buildSearchIndex(rows) {
  const firms = [], people = [], langs = {};
  for (const r of rows) {
    const d = cleanDetails(r.details);
    if (!d) continue;
    // what the page does not show is not here either: "At a glance" needs two facts, and the Lawyers tab two lawyers
    const glance = Object.keys(d).length >= 2, names = glance || (d.lawyers || []).length > 1 ? (d.lawyers || []).slice(0, TOP) : [];
    const spoken = glance ? (d.languages || []).map((l) => (l === 'Persian' ? 'Farsi' : l)).filter((l, i, a) => l !== 'English' && a.indexOf(l) === i) : [];
    if (!names.length && !spoken.length) continue;
    const i = firms.push(r.slug) - 1, got = new Set();
    for (const l of names) { const k = samePerson(l.name); if (got.has(k)) continue; got.add(k); people.push([calm(l.name), i]); }
    for (const l of spoken) (langs[l] = langs[l] || []).push(i);
  }
  return { firms, people, langs };
}

export async function searchIndexBody(env) {
  const { results } = await env.DB.prepare("SELECT slug, json_extract(data, '$.details') AS details FROM firms WHERE status = 'live' AND json_extract(data, '$.details') IS NOT NULL ORDER BY rowid").all();
  return JSON.stringify(buildSearchIndex(results.map((r) => ({ slug: r.slug, details: JSON.parse(r.details) }))));
}
