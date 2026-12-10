// The AI Firm Intelligence Engine's runner: puts firms in the queue and works through it, a few at a time.
//
//   Where the data lives (pick one):
//     --local FILE.sqlite [--firms firms_data.json]   a local database (made on first use from the firms list: nothing touches the live site)
//     --d1                                            the live database, over Cloudflare's API (CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID, D1_DATABASE_ID)
//   What to do:
//     --enqueue slug,slug,...     or   --enqueue-file list.json   (an array of slugs)     add research jobs (asking twice does nothing twice)
//     --run [--max-jobs N] [--concurrency N]                                              work through the queue
//     --status                                                                            queue, spending, results so far
//     --show SLUG                                                                         print a firm's latest profile and the facts behind it
//   Model: ANTHROPIC_API_KEY (or the credential the environment gives). Spending limits come from site_settings (research.daily_cap_usd / monthly_cap_usd).
import { readFileSync, existsSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { fromSqlite, d1Rest } from '../src/lib/research/db.js';
import { researchStore } from '../src/lib/research/store.js';
import { makeLLM, SpendLimit, ModelRefused } from '../src/lib/research/llm.js';
import { researchFirm, NoWebsite } from '../src/lib/research/pipeline.js';
import { tune } from '../src/lib/research/fetcher.js';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 && !String(process.argv[i + 1]).startsWith('--') ? process.argv[i + 1] : d; };
const flag = (k) => process.argv.includes(k);
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

// ---- the database
let db;
if (flag('--d1')) {
  db = d1Rest({ accountId: process.env.CLOUDFLARE_ACCOUNT_ID, databaseId: process.env.D1_DATABASE_ID || '63fd6523-e1f4-46ea-b4d5-1ea8a59fdc47', token: process.env.CLOUDFLARE_API_TOKEN });
} else {
  const file = arg('--local');
  if (!file) { console.error('give --local FILE.sqlite or --d1'); process.exit(2); }
  const fresh = !existsSync(file);
  const raw = new DatabaseSync(file);
  raw.exec('PRAGMA foreign_keys = ON');
  if (fresh) {
    // a stand-in for the live database: only the parts the engine reads (firms, settings) plus the engine's own tables (migration 0009)
    raw.exec('CREATE TABLE firms (slug TEXT PRIMARY KEY, name TEXT NOT NULL, city TEXT NOT NULL, state TEXT NOT NULL, status TEXT NOT NULL DEFAULT \'live\', data TEXT NOT NULL DEFAULT \'{}\'); CREATE TABLE site_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);');
    const list = JSON.parse(readFileSync(arg('--firms', '/tmp/firms_data.json'), 'utf8'));
    const ins = raw.prepare('INSERT OR IGNORE INTO firms (slug, name, city, state, data) VALUES (?,?,?,?,?)');
    raw.exec('BEGIN');
    for (const f of list) ins.run(f.slug, f.name, f.city, f.state, JSON.stringify({ website: f.website || null }));
    raw.exec('COMMIT');
    raw.exec(read('migrations/0009_firm_research.sql'));
    console.error(`made ${file} with ${list.length} firms`);
  }
  db = fromSqlite(raw);
}
const store = researchStore(db);

// ---- commands
if (flag('--status')) {
  const s = await store.settings();
  const spend = await store.spend();
  console.log('queue:', JSON.stringify(await store.queueCounts()));
  console.log(`spent today $${(spend.day / 1e6).toFixed(3)} of $${s.daily_cap_usd}; this month $${(spend.month / 1e6).toFixed(3)} of $${s.monthly_cap_usd}`);
  const rows = (await db.prepare("SELECT r.firm_slug, r.research_status, r.publication, r.score, r.source_count, r.claim_count FROM firm_research r ORDER BY r.updated_at DESC LIMIT 40").all()).results;
  for (const r of rows) console.log(`${String(r.firm_slug).padEnd(34)} ${String(r.research_status).padEnd(10)} ${String(r.publication).padEnd(13)} score ${r.score ?? '-'}  sources ${r.source_count}  facts ${r.claim_count}`);
  process.exit(0);
}
if (arg('--show')) {
  const slug = arg('--show');
  const p = (await db.prepare('SELECT * FROM firm_profiles WHERE firm_slug = ? ORDER BY version DESC LIMIT 1').bind(slug).first());
  if (!p) { console.log('no profile yet'); process.exit(0); }
  console.log(JSON.stringify({ version: p.version, status: p.status, score: p.score, flags: JSON.parse(p.flags || '{}'), content: JSON.parse(p.content), seo: JSON.parse(p.seo || '{}') }, null, 2));
  process.exit(0);
}
const slugs = [...(arg('--enqueue') ? arg('--enqueue').split(',') : []), ...(arg('--enqueue-file') ? JSON.parse(readFileSync(arg('--enqueue-file'), 'utf8')) : [])].map((s) => s.trim()).filter(Boolean);
if (slugs.length) {
  let made = 0;
  for (const s of slugs) { if (!(await store.firm(s))) { console.error(`no firm "${s}"`); continue; } const r = await store.enqueue(s, 'full', { requestedBy: 'cli' }); if (r.created) made++; }
  console.log(`queued ${made} of ${slugs.length}`);
}

if (flag('--run')) {
  const settings = await store.settings();
  const concurrency = Number(arg('--concurrency', settings.concurrency)) || 1, maxJobs = Number(arg('--max-jobs', 0)) || Infinity;
  tune.pause = settings.host_pause_ms;
  const llm = await makeLLM({ store, caps: { daily: settings.daily_cap_usd, monthly: settings.monthly_cap_usd }, concurrency: settings.llm_concurrency });
  const runner = `cli-${process.pid}`;
  let started = 0, stop = false;
  const tally = { done: 0, failed: 0, auto: 0, review: 0, insufficient: 0 };
  async function worker() {
    while (!stop && started < maxJobs) {
      const job = await store.claimNext(runner);
      if (!job) return;
      started++;
      const t0 = Date.now();
      try {
        const r = await researchFirm({ store, llm, job, log: (m) => console.error(m) });
        await store.finishJob(job.id, { stage: 'done', counters: r.counters });
        tally.done++;
        if (r.decision.action === 'insufficient' || r.decision.action === 'needs_research') tally.insufficient++; else if (r.decision.action === 'auto_publish') tally.auto++; else tally.review++;
        console.log(`${job.firm_slug.padEnd(34)} score ${String(r.score).padStart(3)}  ${r.decision.action.padEnd(14)} $${(r.counters.cost / 1e6).toFixed(3)}  ${((Date.now() - t0) / 1000).toFixed(0)}s`);
      } catch (e) {
        if (e instanceof SpendLimit) { await store.releaseJob(job.id); console.error(`stopping: ${e.message}`); stop = true; return; }
        await store.failJob(job.id, e.message, { retry: !(e instanceof NoWebsite || e instanceof ModelRefused) });
        tally.failed++;
        console.log(`${job.firm_slug.padEnd(34)} FAILED: ${e.message}`);
      }
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));
  const s = llm.session;
  console.log(`\nfinished: ${JSON.stringify(tally)}; ${s.requests} model calls, ${s.tokensIn} tokens in, ${s.tokensOut} out, $${(s.costMicros / 1e6).toFixed(3)}`);
  if (arg('--summary')) writeFileSync(arg('--summary'), JSON.stringify({ tally, session: s }, null, 1));
}
