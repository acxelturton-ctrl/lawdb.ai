// One firm, start to finish:  discover pages -> extract claims -> find conflicts -> write -> validate -> score -> save (and publish only if the rules allow).
// Safe to run again at any time: pages whose text did not change are not read by the model again, claims are replaced per page, and a new profile is a new version.
import { discoverPages } from './discover.js';
import { extractClaims } from './extract.js';
import { findConflicts } from './claims.js';
import { writeProfile } from './write.js';
import { validateProfile, pruneProfile, issueLines } from './validate.js';
import { scoreResearch, decide, thresholds } from './score.js';
import { EXTRACT_VERSION, WRITE_VERSION, TIER_OF } from './constants.js';
import { modelFor } from './llm.js';
import { sha1 } from './text.js';

const categoryOf = (type) => (type === 'attorney' || type === 'team' ? 'attorney_page' : type === 'news' ? 'firm_site' : 'firm_site');
const domainOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const MIN_FACTS = 3;   // fewer verified facts than this is not enough to write anything

export class NoWebsite extends Error { constructor() { super('the firm has no website to research'); this.name = 'NoWebsite'; } }

// deps: { store, llm, fetchImpl?, log?, env? }.  Returns { status, profileId?, score, decision, counters }
export async function researchFirm({ store, llm, job, fetchImpl, log = () => {}, env = process.env }) {
  const firm = await store.firm(job.firm_slug);
  if (!firm) throw new Error('the firm no longer exists');
  if (!/^https?:\/\//i.test(firm.website || '')) throw new NoWebsite();
  const settings = await store.settings();
  const counters = { pages: 0, reused: 0, searches: 0, tokensIn: 0, tokensOut: 0, cost: 0 };
  const meter = { json: async (a) => { const r = await llm.json(a); counters.tokensIn += r.usage.in; counters.tokensOut += r.usage.out; counters.cost += r.usage.cost; return r; } };
  await store.setResearch(job.firm_slug, { research_status: 'running', last_job_id: job.id });

  // ---- 1. discover and read the firm's own pages
  const { pages, skipped } = await discoverPages(firm, { budget: settings.max_pages, hardBudget: settings.max_pages_hard, ...(fetchImpl ? { fetchImpl } : {}) });
  if (!pages.length) throw new Error(`could not read the firm's website (${skipped[0]?.why || 'no pages'})`);
  counters.pages = pages.length;
  log(`${firm.slug}: read ${pages.length} pages${skipped.length ? `, ${skipped.length} skipped` : ''}`);

  // ---- 2. extract claims, only from pages that are new or changed
  for (const p of pages) {
    const category = categoryOf(p.type);
    const src = await store.saveSource(firm.slug, { url: p.url, domain: domainOf(p.url), title: p.title, category, tier: TIER_OF[category], type: p.type, status: 200, hash: p.hash }, job.id);
    if (src.extracted_hash === p.hash && src.extract_version === EXTRACT_VERSION) { counters.reused++; continue; }
    if (p.text.length < 200) { await store.replaceClaims(firm.slug, src.id, job.id, []); await store.markExtracted(src.id, p.hash, EXTRACT_VERSION); continue; }
    const { claims } = await extractClaims(meter, firm, p, { category });
    await store.replaceClaims(firm.slug, src.id, job.id, claims);
    await store.markExtracted(src.id, p.hash, EXTRACT_VERSION);
  }

  // ---- 3. verify: do any two verified claims disagree?
  const considered = await store.claimsFor(firm.slug, ['verified', 'conflicting']);
  const conflicts = findConflicts(considered);
  await store.markConflicts(firm.slug, conflicts);
  const claims = (await store.claimsFor(firm.slug, ['verified'])).map((c) => ({ ...c, value: tryJson(c.value) }));
  const sources = await store.sourcesFor(firm.slug);
  const pageTypes = new Set(pages.map((p) => p.type));
  const siteHash = sha1(pages.map((p) => p.hash).sort().join(','));
  const base = { score: 0, source_count: sources.length, claim_count: claims.length, last_researched_at: new Date().toISOString().replace('T', ' ').slice(0, 19), site_hash: siteHash, research_status: 'researched', last_job_id: job.id, next_due_at: new Date(Date.now() + settings.recheck_days * 864e5).toISOString().replace('T', ' ').slice(0, 19) };

  if (claims.length < MIN_FACTS) {
    const sc = scoreResearch({ claims, conflicts, facts: { homeOk: true, pageTypes } });
    await store.setResearch(firm.slug, { ...base, score: sc.score, publication: 'none' });
    log(`${firm.slug}: only ${claims.length} verified facts: nothing written`);
    return { status: 'researched', score: sc.score, decision: { action: 'insufficient', why: 'too few verified facts to write a profile' }, counters, profileId: null };
  }

  // ---- 4-5. write, then check; one rewrite with the reasons, then whatever still fails is cut out
  let { json: draft } = await writeProfile(meter, firm, claims, sources);
  let validation = validateProfile(draft, claims, firm), retried = false;
  if (!validation.ok) {
    retried = true;
    ({ json: draft } = await writeProfile(meter, firm, claims, sources, { issues: issueLines(validation) }));
    validation = validateProfile(draft, claims, firm);
  }
  let removed = 0;
  if (!validation.ok) {
    removed = validation.errors.length;
    ({ profile: draft } = pruneProfile(draft, validation));
    validation = validateProfile(draft, claims, firm);
    validation.pruned = removed;
  }

  // ---- 6. score and decide
  const sc = scoreResearch({ claims, conflicts, validation: validation.pruned ? { ...validation, ok: false } : validation, facts: { homeOk: true, pageTypes } });
  let decision = decide({ score: sc.score, conflicts, validation: validation.pruned ? { ...validation, ok: false } : validation }, thresholds(settings));
  const live = await store.liveProfile(firm.slug);
  if (live && live.score > sc.score && decision.action === 'auto_publish') decision = { action: 'needs_review', why: `scores lower than the published profile (${live.score})` };

  const status = decision.action === 'auto_publish' ? 'approved' : decision.action === 'needs_review' ? 'needs_review' : 'draft';
  const offices = claims.filter((c) => c.kind === 'office' && c.value && typeof c.value === 'object').map((c) => ({ ...c.value, claim_id: c.id }));
  const content = { ...draft, offices, attorneys_listed_as_of: new Date().toISOString().slice(0, 10), sources: sources.map((s) => ({ id: s.id, url: s.url, domain: s.domain, category: s.category, tier: s.tier, accessed_at: s.accessed_at })) };
  const seo = { ...draft.seo, categories: { practice_areas: [...new Set(claims.filter((c) => c.kind === 'practice_area').map((c) => String(c.value)))], places: [firm.city && `${firm.city}, ${firm.state}`].filter(Boolean) } };
  const flags = { decision, conflicts, retried, removed, validation: { errors: validation.errors.map(({ ref, ...e }) => e), warnings: validation.warnings, stats: validation.stats }, missing: sc.missing, negative: sc.negative };
  const { id: profileId, version } = await store.saveProfile(firm.slug, { status, content, seo, score: sc.score, scoreDetail: sc.parts, flags, model: `${modelFor('extract', env)} + ${modelFor('write', env)}`, promptVersion: `${EXTRACT_VERSION}/${WRITE_VERSION}`, jobId: job.id });
  await store.replaceOffices(firm.slug, offices);
  let publication = status === 'draft' ? 'draft' : status;
  if (decision.action === 'auto_publish') { await store.approve(profileId, 'auto'); await store.publish(profileId); publication = 'published'; }
  await store.setResearch(firm.slug, { ...base, score: sc.score, profile_id: profileId, publication: live && publication !== 'published' ? 'published' : publication });
  log(`${firm.slug}: v${version} score ${sc.score} -> ${decision.action}`);
  return { status: 'researched', score: sc.score, decision, counters, profileId, version };
}

function tryJson(v) { if (typeof v !== 'string' || !/^[{[]/.test(v)) return v; try { return JSON.parse(v); } catch { return v; } }
