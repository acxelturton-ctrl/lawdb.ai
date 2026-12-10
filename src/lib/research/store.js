// Everything the engine reads and writes in the database. One object per database: researchStore(db). `db` has the shape of Cloudflare D1 (see db.js).
import { DEFAULTS } from './constants.js';
import { fingerprint, valueText } from './claims.js';

const monthStart = () => new Date().toISOString().slice(0, 8) + '01';
const today = () => new Date().toISOString().slice(0, 10);
const json = (v) => (v == null ? null : typeof v === 'string' ? v : JSON.stringify(v));

export function researchStore(db) {
  const q = (sql, ...a) => db.prepare(sql).bind(...a);
  const one = (sql, ...a) => q(sql, ...a).first();
  const all = async (sql, ...a) => (await q(sql, ...a).all()).results;
  const run = (sql, ...a) => q(sql, ...a).run();

  return {
    // ---- settings (site_settings, keys research.*) over the defaults
    async settings() {
      const rows = await all("SELECT key, value FROM site_settings WHERE key LIKE 'research.%'");
      const out = { ...DEFAULTS };
      for (const r of rows) { const k = r.key.slice(9); if (k in DEFAULTS && Number.isFinite(Number(r.value))) out[k] = Number(r.value); }
      return out;
    },

    // ---- the queue
    // One open job per firm and kind (a unique index): asking again while one is waiting or running changes nothing and returns that job's id.
    async enqueue(slug, kind = 'full', { priority = 0, requestedBy = 'bulk' } = {}) {
      const r = await run("INSERT OR IGNORE INTO research_jobs (firm_slug, kind, priority, requested_by) VALUES (?, ?, ?, ?)", slug, kind, priority, requestedBy);
      if (r.meta.changes) {
        await run("INSERT INTO firm_research (firm_slug, research_status) VALUES (?, 'queued') ON CONFLICT (firm_slug) DO UPDATE SET research_status = CASE WHEN research_status IN ('none', 'failed') THEN 'queued' ELSE research_status END, updated_at = datetime('now')", slug);
        return { id: r.meta.last_row_id, created: true };
      }
      const open = await one("SELECT id FROM research_jobs WHERE firm_slug = ? AND kind = ? AND status IN ('queued', 'running')", slug, kind);
      return { id: open?.id ?? null, created: false };
    },
    // the next job, taken by `runner` (a crashed runner's job is given back after 30 minutes)
    async claimNext(runner) {
      await run("UPDATE research_jobs SET status = 'queued', locked_by = NULL, locked_at = NULL WHERE status = 'running' AND locked_at < datetime('now', '-30 minutes')");
      return one(`UPDATE research_jobs SET status = 'running', locked_by = ?, locked_at = datetime('now'), attempts = attempts + 1, started_at = COALESCE(started_at, datetime('now')), error = NULL
        WHERE id = (SELECT id FROM research_jobs WHERE status = 'queued' AND (not_before IS NULL OR not_before <= datetime('now')) ORDER BY priority DESC, id LIMIT 1) AND status = 'queued' RETURNING *`, runner);
    },
    async finishJob(id, { stage = null, counters = {} } = {}) {
      await run(`UPDATE research_jobs SET status = 'done', stage = ?, locked_by = NULL, locked_at = NULL, finished_at = datetime('now'), pages_fetched = ?, pages_reused = ?, searches = ?, tokens_in = ?, tokens_out = ?, cost_micros = ? WHERE id = ?`,
        stage, counters.pages || 0, counters.reused || 0, counters.searches || 0, counters.tokensIn || 0, counters.tokensOut || 0, counters.cost || 0, id);
    },
    // a job that failed: tried again later (15 minutes, then 30, ...) until it has used its attempts, then it stays failed for a person to retry
    async failJob(id, message, { retry = true, stage = null, counters = {} } = {}) {
      const j = await one('SELECT attempts, max_attempts, firm_slug FROM research_jobs WHERE id = ?', id);
      const again = retry && j && j.attempts < j.max_attempts;
      await run(`UPDATE research_jobs SET status = ?, error = ?, stage = COALESCE(?, stage), locked_by = NULL, locked_at = NULL, not_before = ${again ? `datetime('now', '+' || (attempts * 15) || ' minutes')` : 'NULL'}, finished_at = ${again ? 'NULL' : "datetime('now')"},
        pages_fetched = ?, pages_reused = ?, tokens_in = ?, tokens_out = ?, cost_micros = ? WHERE id = ?`, again ? 'queued' : 'failed', String(message).slice(0, 500), stage, counters.pages || 0, counters.reused || 0, counters.tokensIn || 0, counters.tokensOut || 0, counters.cost || 0, id);
      if (j && !again) await run("UPDATE firm_research SET research_status = 'failed', last_job_id = ?, updated_at = datetime('now') WHERE firm_slug = ?", id, j.firm_slug);
      return { retrying: !!again };
    },
    // put a job back untouched (a spending limit stopped the runner: nothing is wrong with the job)
    async releaseJob(id) { await run("UPDATE research_jobs SET status = 'queued', locked_by = NULL, locked_at = NULL, attempts = MAX(attempts - 1, 0) WHERE id = ?", id); },
    queueCounts: () => all("SELECT status, COUNT(*) n FROM research_jobs GROUP BY status"),

    // ---- the firm
    async firm(slug) {
      const f = await one("SELECT slug, name, city, state, status, json_extract(data, '$.website') AS website FROM firms WHERE slug = ?", slug);
      return f;
    },
    async research(slug) { return one('SELECT * FROM firm_research WHERE firm_slug = ?', slug); },
    async setResearch(slug, patch) {
      const cols = Object.keys(patch);
      if (!cols.length) return;
      await run("INSERT OR IGNORE INTO firm_research (firm_slug) VALUES (?)", slug);
      await run(`UPDATE firm_research SET ${cols.map((c) => `${c} = ?`).join(', ')}, updated_at = datetime('now') WHERE firm_slug = ?`, ...cols.map((c) => patch[c]), slug);
    },

    // ---- sources and claims
    sourceFor: (slug, url) => one('SELECT * FROM research_sources WHERE firm_slug = ? AND url = ?', slug, url),
    async saveSource(slug, s, jobId) {
      await run(`INSERT INTO research_sources (firm_slug, url, domain, title, category, tier, page_type, http_status, content_hash, job_id, accessed_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
        ON CONFLICT (firm_slug, url) DO UPDATE SET title = excluded.title, page_type = excluded.page_type, http_status = excluded.http_status, content_hash = excluded.content_hash, job_id = excluded.job_id, accessed_at = datetime('now')`,
        slug, s.url, s.domain, s.title || null, s.category || 'firm_site', s.tier || 1, s.type || null, s.status || 200, s.hash, jobId);
      return one('SELECT * FROM research_sources WHERE firm_slug = ? AND url = ?', slug, s.url);
    },
    markExtracted: (id, hash, version) => run('UPDATE research_sources SET extracted_hash = ?, extract_version = ? WHERE id = ?', hash, version, id),
    // replace the claims that came from one page with the ones just extracted from it (the page changed, or the extraction prompt did)
    async replaceClaims(slug, sourceId, jobId, claims) {
      await run('DELETE FROM research_claims WHERE source_id = ?', sourceId);
      for (const c of claims) {
        await run(`INSERT OR IGNORE INTO research_claims (firm_slug, source_id, job_id, kind, subject, value, quote, basis, status, reject_reason, fingerprint) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
          slug, sourceId, jobId, c.kind, c.subject || '', valueText(c.value), c.quote, c.basis, c.status, c.reject_reason || null, c.fingerprint || fingerprint(c));
      }
    },
    claimsFor: (slug, statuses = ['verified']) => all(`SELECT c.*, s.domain, s.url AS source_url, s.tier FROM research_claims c JOIN research_sources s ON s.id = c.source_id WHERE c.firm_slug = ? AND c.status IN (${statuses.map(() => '?').join(',')}) ORDER BY c.id`, slug, ...statuses),
    sourcesFor: (slug) => all('SELECT * FROM research_sources WHERE firm_slug = ? ORDER BY id', slug),
    // recompute which claims disagree: everything is reset first, so running it twice gives the same answer
    async markConflicts(slug, conflicts) {
      await run("UPDATE research_claims SET status = 'verified', conflict_key = NULL WHERE firm_slug = ? AND status = 'conflicting'", slug);
      for (const c of conflicts) for (const id of c.ids) await run("UPDATE research_claims SET status = 'conflicting', conflict_key = ? WHERE id = ? AND firm_slug = ?", c.key, id, slug);
    },

    // ---- profiles. A new version is always a new row; it never replaces the one that is live.
    async saveProfile(slug, p) {
      const v = ((await one('SELECT MAX(version) v FROM firm_profiles WHERE firm_slug = ?', slug))?.v || 0) + 1;
      const r = await run(`INSERT INTO firm_profiles (firm_slug, version, status, content, seo, score, score_detail, flags, model, prompt_version, job_id) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
        slug, v, p.status, json(p.content), json(p.seo), p.score, json(p.scoreDetail), json(p.flags), p.model || null, p.promptVersion || null, p.jobId || null);
      return { id: r.meta.last_row_id, version: v };
    },
    profile: (id) => one('SELECT * FROM firm_profiles WHERE id = ?', id),
    liveProfile: (slug) => one("SELECT p.* FROM firm_research r JOIN firm_profiles p ON p.id = r.live_profile_id WHERE r.firm_slug = ?", slug),
    async approve(id, by) { await run("UPDATE firm_profiles SET status = 'approved', approved_by = ?, approved_at = datetime('now') WHERE id = ? AND status IN ('needs_review', 'draft')", by, id); },
    // The profile shown on the public page. Only an approved profile can go live, and the one it replaces is kept as 'superseded'.
    async publish(id) {
      const p = await one('SELECT id, firm_slug, status, score FROM firm_profiles WHERE id = ?', id);
      if (!p) throw new Error('no such profile');
      if (p.status !== 'approved' && p.status !== 'published') throw new Error('only an approved profile can be published');
      await run("UPDATE firm_profiles SET status = 'superseded' WHERE firm_slug = ? AND status = 'published' AND id != ?", p.firm_slug, id);
      await run("UPDATE firm_profiles SET status = 'published', published_at = datetime('now') WHERE id = ?", id);
      await this.setResearch(p.firm_slug, { live_profile_id: id, publication: 'published' });
    },
    async unpublish(slug) {
      await run("UPDATE firm_profiles SET status = 'approved' WHERE firm_slug = ? AND status = 'published'", slug);
      await this.setResearch(slug, { live_profile_id: null, publication: 'approved' });
    },
    async replaceOffices(slug, offices) {
      await run('DELETE FROM firm_offices WHERE firm_slug = ?', slug);
      for (const o of offices) await run('INSERT INTO firm_offices (firm_slug, label, address, city, state, zip, phone, website, practice_areas, claim_id) VALUES (?,?,?,?,?,?,?,?,?,?)',
        slug, o.label || null, o.address || null, o.city || null, o.state || null, o.zip || null, o.phone || null, o.website || null, json(o.practice_areas), o.claim_id || null);
    },

    // ---- money
    async recordUsage(model, tin, tout, cost) {
      await run(`INSERT INTO research_usage (day, model, requests, tokens_in, tokens_out, cost_micros) VALUES (?, ?, 1, ?, ?, ?)
        ON CONFLICT (day, model) DO UPDATE SET requests = requests + 1, tokens_in = tokens_in + excluded.tokens_in, tokens_out = tokens_out + excluded.tokens_out, cost_micros = cost_micros + excluded.cost_micros`, today(), model, tin, tout, cost);
    },
    async spend() {
      const day = (await one('SELECT COALESCE(SUM(cost_micros), 0) c FROM research_usage WHERE day = ?', today())).c;
      const month = (await one('SELECT COALESCE(SUM(cost_micros), 0) c FROM research_usage WHERE day >= ?', monthStart())).c;
      return { day, month };
    },
  };
}
