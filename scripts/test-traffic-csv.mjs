// The admin Traffic tab as one CSV file: the real report is run on a real SQLite table, turned into the file, and the file is read back. Plus the wiring: the admin-only route and the card on the Traffic tab.
//   node --no-warnings scripts/test-traffic-csv.mjs
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { trafficReport, trafficCsv, easternDay } from '../src/lib/stats.js';

let bad = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) bad++; };
const read = (p) => readFileSync(p, 'utf8');

// a D1-shaped wrapper round a real in-memory SQLite database
const db = new DatabaseSync(':memory:');
db.exec("CREATE TABLE stats_daily (day TEXT NOT NULL, kind TEXT NOT NULL, k1 TEXT NOT NULL DEFAULT '', k2 TEXT NOT NULL DEFAULT '', n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, kind, k1, k2)) WITHOUT ROWID");
db.exec('CREATE TABLE firms (slug TEXT PRIMARY KEY, name TEXT, state TEXT, status TEXT)');
db.prepare('INSERT INTO firms VALUES (?,?,?,?)').run('1818legal', '1818 Legal', 'IL', 'live');
db.prepare('INSERT INTO firms VALUES (?,?,?,?)').run('ginarosatolaw', 'Gina Rosato Law Firm, P.A.', 'FL', 'live');
const stmt = (sql, args = []) => ({ bind: (...a) => stmt(sql, a), all: async () => ({ results: db.prepare(sql).all(...args).map((r) => ({ ...r })) }), first: async () => { const r = db.prepare(sql).get(...args); return r ? { ...r } : null; } });
const env = { DB: { prepare: (sql) => stmt(sql), batch: async (list) => Promise.all(list.map((s) => s.all())) } };

// 100 days of numbers (the report takes the last 90): 10 visits and 25 page views a day, a search and 2 clicks every other day
const put = db.prepare('INSERT INTO stats_daily VALUES (?,?,?,?,?)');
const dayAgo = (i) => easternDay(new Date(new Date(`${easternDay()}T17:00:00Z`).getTime() - i * 86400000)); // from midday, so a clock change never gives the same day twice
for (let i = 0; i < 100; i++) {
  const d = dayAgo(i);
  put.run(d, 'visit', '', '', 10); put.run(d, 'pv', '/', '', 15); put.run(d, 'pv', '/1818legal', '', 10);
  if (i % 2 === 0) { put.run(d, 'search', 'injury', 'miami|FL', 1); put.run(d, 'ev', 'call', '/1818legal', 2); }
}
const today = dayAgo(0);
put.run(today, 'ref', 'google.com', '', 40); put.run(today, 'dev', 'mobile', '', 30); put.run(today, 'geo', 'US', 'FL', 25);
put.run(today, 'entry', '/find-lawyers', '', 12); put.run(today, 'utm', 'newsletter', '', 5); put.run(today, 'noparse', '=cmd|calc', '', 2);
put.run(today, 'town', 'Key Largo', 'family', 4);
for (let i = 0; i < 30; i++) put.run(today, 'pv', `/page-${i}`, '', 30 - i); // 30 more pages, to see the longer list

// a small CSV reader (quoted cells, "" for a quote)
const parse = (text) => {
  const rows = []; let row = [], cur = '', q = false;
  const t = text.replace(/^\ufeff/, '');
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"' && t[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows;
};

const short = await trafficReport(env, 90);
const wide = await trafficReport(env, 90, { wide: true });
ok(short.pages.length === 15 && wide.pages.length >= 30, `the Traffic tab keeps its top 15 pages, and the export's list is longer (${short.pages.length} and ${wide.pages.length})`);
ok(wide.series.length === 90 && wide.series[0].day === dayAgo(89) && wide.series[89].day === today, 'the report covers 90 days, oldest first, ending today');
ok(wide.series.every((d) => typeof d.searches === 'number' && typeof d.clicks === 'number') && wide.series[89].searches === 1 && wide.series[88].searches === 0 && wide.series[89].clicks === 2, 'each day also carries its searches and clicks');

const csv = trafficCsv(wide, { generatedAt: '2026-12-19T12:00:00.000Z' });
const rows = parse(csv);
ok(csv.startsWith('\ufeff"section","name","detail","metric","value"\r\n'), 'the file starts with the five column names (and a mark that makes a spreadsheet read it as UTF-8)');
ok(rows.length > 400 && rows.every((r) => r.length === 5), `every one of the ${rows.length} rows has exactly five cells`);
const by = (s) => rows.filter((r) => r[0] === s);
ok(by('about').length >= 9 && by('about').every((r) => r[3] === 'note' && r[4].length > 0), 'the notes at the top explain the numbers');
ok(by('about').some((r) => r[1] === 'site' && /lawdb\.ai/.test(r[4])) && by('about').some((r) => r[1] === 'period' && r[4].startsWith(`${dayAgo(89)} to ${today}`)) && by('about').some((r) => r[1] === 'generated_at' && r[4] === '2026-12-19T12:00:00.000Z'), 'the notes name the site, the period and when the file was made');
ok(by('totals').length === 4 && by('totals').find((r) => r[1] === 'visits')[4] === '900' && by('totals').find((r) => r[1] === 'page_views')[4] === String(90 * 25 + (30 * 31) / 2), 'the totals match the numbers put in, for the 90 days');
ok(by('daily').length === 90 * 4 && by('daily').filter((r) => r[3] === 'visits').every((r) => r[4] === '10') && by('daily').filter((r) => r[3] === 'searches').reduce((n, r) => n + Number(r[4]), 0) === 45, 'every day has four rows (visits, page views, searches, clicks)');
ok(by('daily')[0][1] === dayAgo(89), 'the daily rows run from the oldest day');
ok(by('top_pages').length >= 30 && by('top_pages')[0][3] === 'page_views', 'the longer list of top pages is in the file');
ok(by('referrers')[0].slice(1).join('|') === 'google.com||visits|40' && by('devices')[0][1] === 'mobile' && by('location_country_region')[0][1] === 'US FL' && by('first_page')[0][1] === '/find-lawyers' && by('campaigns')[0][1] === 'newsletter', 'referrers, devices, location, first pages and campaigns are there');
ok(by('searches').some((r) => r[1] === 'injury' && r[2] === 'miami, FL' && r[3] === 'searches' && r[4] === '45'), 'what people search for is there, with the place written out');
ok(by('towns_without_a_page').some((r) => r[1] === 'Key Largo' && r[2] === 'family'), 'the towns without a page are there');
ok(by('firm_pages').some((r) => r[1] === '1818 Legal' && r[2] === '/1818legal' && r[3] === 'page_views') && by('firm_clicks').some((r) => r[1] === '1818 Legal' && r[2] === 'call' && r[4] === '90'), 'firm pages and firm clicks are there, with the firm names');
ok(by('state_coverage').length === 2 && by('state_coverage').every((r) => r[3] === 'firms_listed'), 'the firms listed in each state are there');
ok(by('searches_matched_nothing')[0][1] === "'=cmd|calc", 'a label that a spreadsheet would read as a formula is defused');
ok(!/@|\bip\b address:|visitor id:/i.test(csv.replace(/Do Not Track[^"]*|IP addresses or visitor ids[^"]*/g, '')), 'no e-mail address or personal identifier is in the file');

// the wiring
const routes = read('src/routes/stats.js'), worker = read('src/worker.js'), admin = read('admin/admin.js');
ok(/\.traffic \.row \+ \.card \{ margin-top: 14px; \}/.test(read('admin/admin.css')), 'the card keeps a gap under the range buttons, which wrap on a phone');
ok(/route\('GET', '\/api\/admin\/traffic\.csv', stats\.adminCsv\)/.test(worker) && /export async function adminCsv[\s\S]*?requireAdmin\(env, request\)[\s\S]*?trafficReport\(env, days, \{ wide: true \}\)/.test(routes), 'the route is admin-only and asks for the longer lists');
ok(/clampInt\(url\.searchParams\.get\('days'\), 90, 1, 90\)/.test(routes) && /text\/csv; charset=utf-8/.test(routes) && /attachment; filename="lawdb-traffic-/.test(routes) && /\.\.\.NO_STORE/.test(routes.slice(routes.indexOf('adminCsv'))), 'the file is up to 90 days, sent as a download, and never stored by a browser or the edge');
ok(/Send this to a chat assistant or a spreadsheet/.test(admin) && /href: '\/api\/admin\/traffic\.csv\?days=90', download: ''/.test(admin) && /Copy as text/.test(admin) && /navigator\.clipboard\.writeText/.test(admin) && /\n    exportCard\(\),/.test(admin), 'the Traffic tab has the card with Download and Copy');

if (bad) { console.log(`\n${bad} FAILED`); process.exit(1); }
console.log('\ntraffic CSV checks passed');
