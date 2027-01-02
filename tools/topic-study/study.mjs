// Reads what law firms have written about one subject, so a topic page (src/topics) is built on it. Free: it only opens the firms' own public articles.
//   node --no-warnings tools/topic-study/study.mjs <posts.json> <out folder> "<subject regex>"
// posts.json: [[id, firm slug, state, url, title, date], ...] (the query is in README.md). Writes texts.json, a list of the most useful articles to read in full, and counts.
import fs from 'node:fs';
import path from 'node:path';
import { safeGet } from '../../src/lib/feeds.js';
import { judge } from '../../src/lib/news-picks.js';

const [, , file, out, subject] = process.argv;
if (!file || !out || !subject) { console.error('usage: study.mjs <posts.json> <out folder> "<subject regex>"'); process.exit(1); }
const is = new RegExp(subject, 'i'), PER_FIRM = 3, AT_ONCE = 24;
const filler = 'A preview long enough for the headline to be judged by itself: what happened, who decides, what it costs and how long it takes in an ordinary case like this one.';
const taken = {};
const todo = JSON.parse(fs.readFileSync(file)).filter((r) => is.test(r[4]) && !['crash', 'language', 'firm'].includes(judge({ title: r[4], excerpt: filler, publishedAt: r[5] || '2026-06-01' }).out))
  .filter((r) => (taken[r[1]] = (taken[r[1]] || 0) + 1) <= PER_FIRM);

const plain = (s) => s.replace(/<[^<>]*>/g, ' ').replace(/&#8217;|&rsquo;/g, "'").replace(/&#822[01];|&[lr]dquo;/g, '"').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const parts = (h) => [...h.matchAll(/<(p|li|h2|h3)\b[^<>]*>([\s\S]*?)<\/\1>/gi)].map((m) => plain(m[2])).filter((t) => t.length > 20).join('\n');
function textOf(html) {
  const h = html.replace(/<(script|style|noscript|svg|nav|header|footer|aside|form)\b[\s\S]*?<\/\1>/gi, ' ');
  const main = /<article\b[\s\S]*<\/article>/i.exec(h) || /<main\b[\s\S]*<\/main>/i.exec(h), inMain = main ? parts(main[0]) : '';
  return inMain.length > 1200 ? inMain : parts(h);
}

const got = []; let next = 0;
await Promise.all(Array.from({ length: AT_ONCE }, async () => {
  while (next < todo.length) {
    const [id, firm, state, url, title, date] = todo[next++];
    try { const text = textOf((await safeGet({}, url, { maxBytes: 900000, accept: 'text/html' })).text); if (text.length > 1500) got.push({ id, firm, state, url, title, date, text }); } catch { /* the site would not open it */ }
  }
}));

// worth reading first: long, names its sources, little selling
const score = ({ text, title }) => {
  const words = text.split(/\s+/).length;
  return Math.min(words, 2200) / 200 + 3 * new Set(text.match(/\d+ (?:C\.?F\.?R|U\.S\.C)\.?|§+ ?[\d.]+|\bv\. [A-Z][a-z]+/g) || []).size - 4 * (text.match(/free consultation|(?:call|contact) us/gi) || []).length / (words / 500 + 1) - (/lawyer|attorney|law firm|hire/i.test(title) ? 7 : 0);
};
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'texts.json'), JSON.stringify(got));
const firms = new Set(), list = [];
for (const a of [...got].sort((a, b) => score(b) - score(a))) { if (firms.has(a.firm)) continue; firms.add(a.firm); list.push(`${a.id}\t${a.state}\t${a.firm}\t${a.title}\t${a.url}`); if (list.length >= 80) break; }
fs.writeFileSync(path.join(out, 'read-first.tsv'), list.join('\n') + '\n');
console.log(`${got.length} articles by ${new Set(got.map((a) => a.firm)).size} firms in ${new Set(got.map((a) => a.state)).size} states, ${got.reduce((n, a) => n + a.text.split(/\s+/).length, 0).toLocaleString('en-US')} words`);
process.exit(0);
