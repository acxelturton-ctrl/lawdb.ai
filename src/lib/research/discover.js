// Stage 1: find the firm's own pages worth reading, within a page budget.
// It reads the home page, ranks the links on it by what kind of page they look like (about, attorneys, practice areas, contact, results ...) and reads the best of each
// kind first. Attorney biography pages are sampled, not all read. If an important kind is still missing after that (no practice page, no team page), it looks one level
// deeper from the pages it already has before it gives up, as long as the budget allows. The budget is a number of pages, never "all of them".
import { fetchPage } from './fetcher.js';
import { classifyPage, PAGE_PLAN } from './text.js';

const sameSite = (a, b) => a.replace(/^www\./, '') === b.replace(/^www\./, '');
const MUST = ['about', 'team', 'practice', 'contact'];   // if these are still missing, look deeper

// firm: { website }; opts: { budget, hardBudget (pages), fetchImpl (the tests give a pretend one) }. Returns { pages, skipped, counts }.
export async function discoverPages(firm, { budget = 14, hardBudget = 24, fetchImpl = fetchPage } = {}) {
  const pages = [], skipped = [], seen = new Set(), hashes = new Set();
  let home;
  try { home = new URL(firm.website); } catch { return { pages, skipped: [{ url: String(firm.website), why: 'no website' }] }; }
  const first = await fetchImpl(home.href);
  if (first.status !== 200) return { pages, skipped: [{ url: home.href, why: String(first.status) }] };
  const host = new URL(first.url).hostname;
  seen.add(first.url); seen.add(home.href);
  pages.push({ url: first.url, type: 'home', anchor: '', ...first });
  hashes.add(first.hash);
  const counts = { home: 1 };
  const candidates = new Map();   // url -> { url, type, anchor, rank }
  const consider = (links) => {
    for (const l of links) {
      if (!sameSite(l.host, host) || seen.has(l.url)) continue;
      const type = classifyPage(l.url, l.text);
      if (type === 'skip' || type === 'home') continue;
      const rank = (PAGE_PLAN[type]?.rank ?? 10) - Math.min(l.path.split('/').length, 6);   // shallower addresses first
      const old = candidates.get(l.url);
      if (!old || rank > old.rank) candidates.set(l.url, { url: l.url, type, anchor: l.text, rank });
    }
  };
  consider(first.links);

  async function readBest(limit) {
    while (pages.length < limit && candidates.size) {
      const open = [...candidates.values()].filter((c) => (counts[c.type] || 0) < (PAGE_PLAN[c.type]?.max ?? 1)).sort((a, b) => b.rank - a.rank);
      const c = open[0];
      if (!c) break;
      candidates.delete(c.url);
      if (seen.has(c.url)) continue;
      seen.add(c.url);
      const r = await fetchImpl(c.url);
      if (r.status !== 200) { skipped.push({ url: c.url, why: String(r.status) }); continue; }
      if (seen.has(r.url) && r.url !== c.url) continue;   // a redirect to a page already read
      seen.add(r.url);
      if (hashes.has(r.hash)) { skipped.push({ url: c.url, why: 'same text as a page already read' }); continue; }   // /index.html and / are one page
      hashes.add(r.hash);
      counts[c.type] = (counts[c.type] || 0) + 1;
      pages.push({ url: r.url, type: c.type, anchor: c.anchor, ...r });
      consider(r.links);
    }
  }
  await readBest(budget);
  // important kinds still missing: look a level deeper, within the hard limit
  const missing = () => MUST.filter((t) => !counts[t] && !(t === 'team' && counts.attorney));
  if (missing().length && pages.length < hardBudget) {
    for (const c of [...candidates.values()]) if (!MUST.includes(c.type) && c.type !== 'attorney') candidates.delete(c.url);   // only the missing kinds
    await readBest(Math.min(hardBudget, pages.length + missing().length * 2));
  }
  return { pages, skipped, counts };
}
