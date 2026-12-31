import { mailBroken } from '../lib/mail-health.js';
import { emailMatch } from '../lib/email-match.js';
import { inUS } from '../lib/us.js';
import { json, readJson, clampInt, NO_STORE, HttpError, isEmail } from '../lib/http.js';
import { requireAdmin, adminEmails, savedAlertEmails } from '../lib/auth.js';
import { runBackup } from '../lib/backup.js';
import { getFeedInfo, updateFeedSettings, checkFeedNow } from '../lib/feeds.js';
import { listPayments, assignPayment, dismissPayment } from '../lib/stripe.js';
import { addImage, removeImage, listImages } from '../lib/images.js';
import { audit } from '../lib/audit.js';
import { searchSummary, runSearchConsole, inspectUrl, gscKey } from '../lib/gsc.js';
import { profileStrength } from '../lib/profile-strength.js';
import { getVerification, fullView, markVerified, removeVerification, pendingRequests } from '../lib/verification.js';
import { ownerEmails } from '../lib/stripe.js';
import { renameFirmSlug } from '../lib/firm-slug.js';
import { mergeFirms } from '../lib/firm-merge.js';
import { linkLocation, unlinkLocation, mainOf, locationsOf } from '../lib/locations.js';
import { mailInBackground, decisionEmail, verifiedEmail } from '../lib/email.js';
import { callsByEmail } from '../lib/setup-call.js';
import { startCalls } from '../lib/calls.js';
import { applyFirmEdit, prepareNewFirm, insertFirm, CASE_TYPES, FIRM_STATUSES } from '../lib/firm-edit.js';
import { placeFor } from '../lib/geocode.js';
import { signinCheck } from '../lib/oauth.js';
import { findLogos, fetchPicture } from '../lib/logo-finder.js';
import { firmAnalytics, RANGES } from '../lib/firm-analytics.js';
import { parseCollectInput, parseLawyersInput, recentRuns, lawyerRuns, startCollect, startLawyers, loadedByState } from '../lib/collect.js';
import { cleanBio, cleanTitle, cleanAreas, claimWarnings } from '../lib/lawyer-admin.js';
import { PAID_SQL } from '../lib/lawyers.js';
import { startTrial, endTrial, getTrial, trialFunnel, trialAdminChanged } from '../lib/trial.js';

export { CASE_TYPES };

const reply = (body, status = 200) => json(body, status, NO_STORE);

export const LEAD_STATUSES = ['new', 'contacted', 'closed', 'spam'];

export async function stats({ request, env }) {
  await requireAdmin(env, request);
  const [firms, posts, leads, week, pending, mailFail, backup, reports, payReview, payLive, comments] = await env.DB.batch([
    env.DB.prepare("SELECT COUNT(*) AS n, SUM(featured) FILTER (WHERE status = 'live') AS featured, COUNT(*) FILTER (WHERE status = 'live') AS live, COUNT(*) FILTER (WHERE status = 'hidden') AS hidden, COUNT(*) FILTER (WHERE status = 'pending') AS pendingFirms FROM firms"),
    env.DB.prepare('SELECT COUNT(*) AS n FROM blog_posts'),
    env.DB.prepare('SELECT status, COUNT(*) AS n FROM leads GROUP BY status'),
    env.DB.prepare("SELECT COUNT(*) AS n FROM leads WHERE created_at > datetime('now','-7 days')"),
    env.DB.prepare("SELECT COUNT(*) AS n FROM firm_members WHERE status = 'pending'"),
    env.DB.prepare("SELECT COUNT(*) AS n, MAX(at) AS last FROM audit_log WHERE action IN ('mail.failed','login.email_failed') AND at > datetime('now','-1 day')"),
    env.DB.prepare("SELECT MAX(at) AS last FROM audit_log WHERE action = 'backup.ok'"),
    env.DB.prepare("SELECT COUNT(*) AS n FROM leads WHERE form = 'report-listing' AND status = 'new'"),
    env.DB.prepare("SELECT COUNT(*) AS n FROM firm_subscriptions WHERE status = 'needs_review'"),
    env.DB.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(amount_cents), 0) AS cents FROM firm_subscriptions WHERE status IN ('active','past_due')"),
    env.DB.prepare("SELECT COUNT(*) AS n FROM firm_ratings WHERE comment_status = 'pending'"),
  ]);
  const byStatus = Object.fromEntries(LEAD_STATUSES.map((s) => [s, 0]));
  for (const r of leads.results) byStatus[r.status] = r.n;
  return reply({
    firms: firms.results[0].live,
    firmsAll: firms.results[0].n,
    firmsHidden: firms.results[0].hidden,
    firmsPending: firms.results[0].pendingFirms,
    featured: firms.results[0].featured || 0,
    blogPosts: posts.results[0].n,
    leads: byStatus,
    leadsLast7Days: week.results[0].n,
    pendingApprovals: pending.results[0].n,
    pendingComments: comments.results[0].n,
    trials: await trialFunnel(env),
    verifications: await pendingRequests(env),
    mailFailures24h: mailFail.results[0].n,
    mailBroken: await mailBroken(env),
    lastBackupAt: backup.results[0].last,
    openReports: reports.results[0].n,
    paymentsToReview: payReview.results[0].n,
    featuredSubscriptions: payLive.results[0].n,
    featuredMonthlyCents: payLive.results[0].cents,
  });
}

// Keyset pagination (stable while new leads arrive): pass the previous page's `next` as `before`.
export async function listLeads({ request, env, url }) {
  await requireAdmin(env, request);
  const status = url.searchParams.get('status');
  if (status && !LEAD_STATUSES.includes(status)) throw new HttpError(422, 'Unknown status');
  const limit = clampInt(url.searchParams.get('limit'), 30, 1, 100);
  const before = clampInt(url.searchParams.get('before'), 0, 0, Number.MAX_SAFE_INTEGER);

  // A message to a firm nobody can be told about (the same rule as createLead): no approved owner other than the admin, and no inquiry address on a Featured page.
  const admins = [...adminEmails(env)];
  const passOn = `(l.form NOT IN ('report-listing', 'marketplace-waitlist') AND f.slug IS NOT NULL AND NOT (f.featured = 1 AND COALESCE(f.inquiry_email, '') != '') AND NOT EXISTS (SELECT 1 FROM firm_members m JOIN users u ON u.id = m.user_id
     WHERE m.firm_slug = f.slug AND m.status = 'approved' AND u.disabled = 0 AND lower(u.email) NOT IN (${admins.map(() => '?').join(',')})))`;
  const where = [];
  const args = [...admins];
  if (status) { where.push('l.status = ?'); args.push(status); }
  if (before) { where.push('l.id < ?'); args.push(before); }
  if (url.searchParams.get('passOn') === '1') { where.push(`l.status = 'new' AND ${passOn}`); args.push(...admins); }
  const { results } = await env.DB.prepare(
    `SELECT l.id, l.form, l.name, l.email, l.phone, l.message, l.payload, l.page, l.status, l.created_at, f.name AS firmName, json_extract(f.data, '$.phone') AS firmPhone, ${passOn} AS passOn
     FROM leads l LEFT JOIN firms f ON f.slug = l.firm_slug
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY l.id DESC LIMIT ?`
  )
    .bind(...args, limit + 1)
    .all();
  const page = results.slice(0, limit).map((r) => ({ ...r, passOn: !!r.passOn, payload: JSON.parse(r.payload || '{}') }));
  return reply({ leads: page, next: results.length > limit ? page[page.length - 1].id : null });
}

export async function updateLead({ request, env, params }) {
  const admin = await requireAdmin(env, request);
  const body = await readJson(request, 1000);
  if (!LEAD_STATUSES.includes(body.status)) throw new HttpError(422, `status must be one of: ${LEAD_STATUSES.join(', ')}`);
  const id = Number.parseInt(params.id, 10);
  const before = await env.DB.prepare('SELECT status FROM leads WHERE id = ?').bind(id).first();
  if (!before) throw new HttpError(404, 'Lead not found');
  await env.DB.prepare('UPDATE leads SET status = ? WHERE id = ?').bind(body.status, id).run();
  await audit(env, admin, 'lead.status', 'lead', id, { from: before.status, to: body.status });
  return reply({ ok: true });
}

export async function listFirms({ request, env, url }) {
  await requireAdmin(env, request);
  const q = (url.searchParams.get('q') || '').trim();
  const limit = clampInt(url.searchParams.get('limit'), 25, 1, 100);
  const offset = clampInt(url.searchParams.get('offset'), 0, 0, 100000);
  const like = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
  // Filters, as on the firms table of the admin: status (live, hidden, pending), plan (featured or basic), state.
  const where = [];
  const args = [];
  if (q) { where.push("(name LIKE ? ESCAPE '\\' OR city LIKE ? ESCAPE '\\' OR slug LIKE ? ESCAPE '\\')"); args.push(like, like, like); }
  const status = url.searchParams.get('status') || '';
  if (status) { if (!['live', 'hidden', 'pending'].includes(status)) throw new HttpError(422, 'Unknown status'); where.push('status = ?'); args.push(status); }
  const plan = url.searchParams.get('plan') || '';
  if (plan) { if (plan !== 'featured' && plan !== 'basic') throw new HttpError(422, 'plan must be featured or basic'); where.push('featured = ?'); args.push(plan === 'featured' ? 1 : 0); }
  const state = (url.searchParams.get('state') || '').toUpperCase();
  if (state) { where.push('state = ?'); args.push(state); }
  const ORDER = { name: 'name COLLATE NOCASE ASC', city: 'city COLLATE NOCASE ASC, name COLLATE NOCASE ASC', updated: 'updated_at DESC', rating: 'rating DESC, review_count DESC', id: 'rowid DESC' };
  const sort = url.searchParams.get('sort') || 'name';
  if (!ORDER[sort]) throw new HttpError(422, `sort must be one of: ${Object.keys(ORDER).join(', ')}`);
  const clause = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const [list, total] = await env.DB.batch([
    env.DB.prepare(`SELECT rowid AS id, slug, name, city, state, featured, rating, review_count, status, updated_at, data, hours, about, EXISTS (SELECT 1 FROM firm_verifications v WHERE v.firm_slug = firms.slug AND v.status = 'verified') AS verified FROM firms ${clause} ORDER BY ${ORDER[sort]} LIMIT ? OFFSET ?`).bind(...args, limit, offset),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM firms ${clause}`).bind(...args),
  ]);
  // `strength` is the profile strength out of 100 (see src/lib/profile-strength.js); the firm record itself is not sent.
  return reply({ total: total.results[0].n, firms: list.results.map(({ data, hours, about, verified, ...r }) => ({ ...r, featured: !!r.featured, verified: !!verified, strength: profileStrength(JSON.parse(data), { about, hours, verified: !!verified }).score })) });
}

export async function getFirm({ request, env, params }) {
  await requireAdmin(env, request);
  const row = await env.DB.prepare('SELECT rowid AS id, data, hours, about, status, updated_at, inquiry_email FROM firms WHERE slug = ?').bind(params.slug).first();
  if (!row) throw new HttpError(404, 'Firm not found');
  const firm = { ...JSON.parse(row.data), about: row.about || '' };
  const verified = (await getVerification(env, params.slug))?.status === 'verified';
  const location = await mainOf(env, params.slug), locations = location ? [] : await locationsOf(env, params.slug); // office pages of a firm: which firm this page belongs to, or which pages belong to it
  return reply({ id: row.id, slug: params.slug, status: row.status, firm, location, locations, hours: row.hours ? JSON.parse(row.hours) : null, updatedAt: row.updated_at, inquiryEmail: row.inquiry_email || '', strength: profileStrength(firm, { about: row.about, hours: row.hours, verified }) });
}

// Any firm's analytics, whatever its plan (the same report the firm sees), plus its free-month record.
export async function firmAnalyticsReport({ request, env, params, url }) {
  await requireAdmin(env, request);
  const firm = await env.DB.prepare('SELECT name, featured FROM firms WHERE slug = ?').bind(params.slug).first();
  if (!firm) throw new HttpError(404, 'Firm not found');
  const days = clampInt(url.searchParams.get('days'), 30, 1, 90);
  return reply({ locked: false, name: firm.name, admin: true, report: await firmAnalytics(env, params.slug, RANGES.includes(days) ? days : 30), plan: { featured: !!firm.featured, trial: await getTrial(env, params.slug) } });
}

// Give a firm a free month by hand (any length up to 90 days), or restart one.
export async function trialGrant({ request, env, params, url, exec }) {
  const admin = await requireAdmin(env, request);
  const body = await readJson(request, 200).catch(() => ({}));
  if (body.keep === true) {
    // "Keep Featured for good": the free month stops being a free month; the firm stays Featured with no end date (the admin can switch it off like any hand-set plan).
    const t = await getTrial(env, params.slug);
    if (!t || t.status !== 'active') throw new HttpError(409, 'There is no free month running for this firm.');
    await trialAdminChanged(env, params.slug, true);
    await audit(env, admin, 'trial.keep', 'firm', params.slug, {});
    return reply({ ok: true, trial: await getTrial(env, params.slug) });
  }
  const trial = await startTrial(env, { slug: params.slug, actor: admin, source: 'admin', days: body.days, minutes: body.minutes, origin: env.SITE_ORIGIN || url.origin, exec });
  return reply({ ok: true, trial }, 201);
}

export async function trialEnd({ request, env, params, url, exec }) {
  const admin = await requireAdmin(env, request);
  const trial = await endTrial(env, { slug: params.slug, actor: admin, why: 'ended by the admin', origin: env.SITE_ORIGIN || url.origin, exec });
  return reply({ ok: true, trial });
}

// The funnel (running, ending this week, ended, subscribed, conversion) and the latest trials.
export async function trialsList({ request, env }) {
  await requireAdmin(env, request);
  const { results } = await env.DB.prepare(
    `SELECT t.firm_slug AS slug, f.name, f.city, f.state, t.source, t.started_at AS startedAt, t.ends_at AS endsAt, t.status, t.views, t.actions, t.inquiries
     FROM firm_trials t JOIN firms f ON f.slug = t.firm_slug ORDER BY t.started_at DESC LIMIT 200`
  ).all();
  return reply({ funnel: await trialFunnel(env), trials: results });
}

export async function updateFirm({ request, env, params }) {
  const admin = await requireAdmin(env, request);
  const body = await readJson(request, 20000);
  const { changed, firm, status } = await applyFirmEdit(env, admin, params.slug, body, { admin: true });
  return reply({ ok: true, changed, ...(changed.length ? { firm, status } : {}) });
}

export async function listAudit({ request, env, url }) {
  await requireAdmin(env, request);
  const limit = clampInt(url.searchParams.get('limit'), 50, 1, 200);
  // Optional filters (an exact action name, an exact entity id), so a busy log can still be searched for one kind of entry.
  const action = (url.searchParams.get('action') || '').slice(0, 60), entityId = (url.searchParams.get('entity_id') || '').slice(0, 200);
  const where = [action && 'action = ?', entityId && 'entity_id = ?'].filter(Boolean);
  const { results } = await env.DB.prepare(`SELECT id, at, actor_email, action, entity, entity_id, detail FROM audit_log ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY id DESC LIMIT ?`)
    .bind(...[action, entityId].filter(Boolean), limit)
    .all();
  return reply({ entries: results.map((r) => ({ ...r, detail: r.detail ? JSON.parse(r.detail) : null })) });
}


// ---------------------------------------------------------------- create a firm
// One new listing. `status` is 'live' (shown at once, the default) or 'hidden' (saved, shown nowhere until it is switched on).
async function createOne(env, admin, body, status) {
  // Coordinates are optional: without them the pin goes to the address, or the middle of the city.
  const coords = body.lat == null && body.lng == null ? await placeFor(env, { address: typeof body.address === 'string' ? body.address : '', city: String(body.city || ''), state: String(body.state || '').toUpperCase() }) : undefined;
  const built = await prepareNewFirm(env, body, { coords });
  await insertFirm(env, built, { status, createdBy: admin.id });
  await audit(env, admin, 'firm.create', 'firm', built.firm.slug, { name: built.firm.name, city: built.firm.city, state: built.firm.state, status });
  return built.firm.slug;
}

export async function createFirm({ request, env }) {
  const admin = await requireAdmin(env, request);
  const body = await readJson(request, 20000);
  const status = body.status === undefined ? 'live' : body.status;
  if (!FIRM_STATUSES.includes(status)) throw new HttpError(422, `status must be one of: ${FIRM_STATUSES.join(', ')}`);
  const slug = await createOne(env, admin, body, status);
  return reply({ ok: true, slug, url: `/${slug}` }, 201);
}

// Add many firms at once (the admin reads a spreadsheet file in the browser and sends it in small batches). Each row is checked like a single
// new firm; a bad row never stops the others. A row that matches a firm already listed (same name in the same city) is skipped, not doubled.
export const IMPORT_BATCH = 15;
export async function importFirms({ request, env }) {
  const admin = await requireAdmin(env, request);
  const body = await readJson(request, 200000);
  if (!Array.isArray(body.rows) || !body.rows.length) throw new HttpError(422, 'rows must be a list of firms');
  if (body.rows.length > IMPORT_BATCH) throw new HttpError(422, `Send at most ${IMPORT_BATCH} firms at a time`);
  const status = body.status === undefined ? 'live' : body.status;
  if (!FIRM_STATUSES.includes(status)) throw new HttpError(422, `status must be one of: ${FIRM_STATUSES.join(', ')}`);
  const results = [];
  for (const [i, row] of body.rows.entries()) {
    try {
      if (!row || typeof row !== 'object') throw new HttpError(422, 'Not a firm row');
      const dupe = await env.DB.prepare('SELECT slug FROM firms WHERE name = ? COLLATE NOCASE AND city = ? COLLATE NOCASE AND state = ?').bind(String(row.name || '').trim(), String(row.city || '').trim(), String(row.state || '').toUpperCase()).first();
      if (dupe) { results.push({ row: i, ok: false, skipped: true, slug: dupe.slug, error: 'Already listed' }); continue; }
      results.push({ row: i, ok: true, slug: await createOne(env, admin, row, status) });
    } catch (err) {
      if (!(err instanceof HttpError)) throw err;
      results.push({ row: i, ok: false, error: err.message });
    }
  }
  return reply({ ok: true, created: results.filter((r) => r.ok).length, results });
}

// Look up the map position of an address (admin editor: "Find on map"). `approx` means only the city, or the middle of the state, was found.
export async function geocodeAddress({ request, env, url }) {
  await requireAdmin(env, request);
  const address = (url.searchParams.get('address') || '').trim().slice(0, 300);
  const city = (url.searchParams.get('city') || '').trim().slice(0, 80);
  const state = (url.searchParams.get('state') || '').trim().toUpperCase().slice(0, 2);
  if (!address && !city) throw new HttpError(422, 'Give an address or a city');
  const place = await placeFor(env, { address, city, state });
  return reply({ found: !!place, ...(place ? { lat: place.lat, lng: place.lng, approx: !!place.approx } : {}) });
}


// ---------------------------------------------------------------- owner approvals
// A person asked to manage a firm (claim) or to list a new one. Nothing they request takes effect until approved here.
export async function listMembers({ request, env, url }) {
  await requireAdmin(env, request);
  const decided = url.searchParams.get('decided') === '1';
  const { results } = await env.DB.prepare(
    `SELECT m.id, m.status, m.contact_name AS contactName, m.job_title AS jobTitle, m.message, m.created_at AS requestedAt, m.decided_at AS decidedAt,
            u.email, f.slug, f.name AS firmName, f.city, f.state, f.status AS firmStatus, f.featured, f.lat, f.lng, f.created_by AS createdBy, f.data,
            (SELECT l.main_slug FROM firm_locations l WHERE l.location_slug = f.slug) AS mainSlug,
            (SELECT f3.name FROM firm_locations l JOIN firms f3 ON f3.slug = l.main_slug WHERE l.location_slug = f.slug) AS mainName,
            (SELECT GROUP_CONCAT(u2.email, ', ') FROM firm_members m2 JOIN users u2 ON u2.id = m2.user_id
              WHERE m2.firm_slug = f.slug AND m2.status = 'approved' AND m2.id != m.id) AS otherOwners
     FROM firm_members m JOIN users u ON u.id = m.user_id JOIN firms f ON f.slug = m.firm_slug
     WHERE ${decided ? "m.status != 'pending'" : "m.status = 'pending'"}
     ORDER BY ${decided ? 'COALESCE(m.decided_at, m.created_at) DESC LIMIT 50' : 'm.id ASC LIMIT 100'}`
  ).all();
  const calls = await callsByEmail(env);
  return reply({
    members: results.map(({ data, createdBy, lat, lng, featured, ...r }) => {
      const firm = JSON.parse(data);
      return { ...r, callAt: calls.get(r.email) || '', emailMatch: emailMatch(r.email, firm.website), featured: !!featured, isNewListing: r.firmStatus === 'pending' && createdBy != null, hasCoordinates: lat != null && lng != null, firm: { address: firm.address, phone: firm.phone, website: firm.website, tags: firm.tags } };
    }),
  });
}

export async function decideMember({ request, env, url, params, exec }) {
  const admin = await requireAdmin(env, request);
  const body = await readJson(request, 1000);
  if (body.status !== 'approved' && body.status !== 'rejected') throw new HttpError(422, "status must be 'approved' or 'rejected'");
  const m = await env.DB.prepare(
    `SELECT m.id, m.status, m.call_setup AS callSetup, m.firm_slug AS slug, u.email, f.name, f.city, f.status AS firmStatus, f.lat, f.lng, f.data
     FROM firm_members m JOIN users u ON u.id = m.user_id JOIN firms f ON f.slug = m.firm_slug WHERE m.id = ?`
  ).bind(Number.parseInt(params.id, 10)).first();
  if (!m) throw new HttpError(404, 'Request not found');
  if (m.status === body.status) return reply({ ok: true, unchanged: true });

  const writes = [];
  const detail = { firm: m.slug, owner: m.email, from: m.status, to: body.status };
  if (body.status === 'approved') {
    if (m.firmStatus === 'pending') {
      // A brand-new listing gets a map position when it goes public: the admin's own numbers if typed, else what was found for the address,
      // else the address looked up now, else the middle of the city. Nobody has to find coordinates by hand.
      let lat = m.lat, lng = m.lng, approx = false;
      if (body.lat != null || body.lng != null) { lat = Number(body.lat); lng = Number(body.lng); }
      else if (!(lat >= 41 && lat <= 84 && lng >= -142 && lng <= -52)) {
        const f0 = JSON.parse(m.data);
        const place = await placeFor(env, { address: f0.address, city: f0.city, state: f0.state });
        if (place) ({ lat, lng, approx } = place);
      }
      if (!inUS(lat, lng)) throw new HttpError(422, 'Those coordinates are not inside the United States. Clear them to let LawDB place the pin, or check the numbers.');
      const firm = { ...JSON.parse(m.data), lat, lng, ...(approx ? { approxCoords: true } : {}) };
      if (!approx) delete firm.approxCoords;
      writes.push(env.DB.prepare("UPDATE firms SET status = 'live', lat = ?, lng = ?, data = ?, updated_at = datetime('now') WHERE slug = ?").bind(lat, lng, JSON.stringify(firm), m.slug));
      detail.wentLive = true;
      if (approx) detail.approxCoords = true;
    }
  }
  writes.push(env.DB.prepare("UPDATE firm_members SET status = ?, decided_at = datetime('now'), decided_by = ? WHERE id = ?").bind(body.status, admin.id, m.id));
  await env.DB.batch(writes);
  await audit(env, admin, body.status === 'approved' ? 'member.approve' : 'member.reject', 'firm', m.slug, detail);
  const calls = body.status === 'approved' && await startCalls(env, admin, m.slug, m.callSetup); // the call hours and payment options they chose while signing up
  if (m.status === 'pending' || body.status === 'approved') mailInBackground(env, exec, { to: m.email, ...decisionEmail(env.SITE_ORIGIN || url.origin, { firmName: m.name, approved: body.status === 'approved', offerCall: !(await callsByEmail(env)).get(m.email), calls }) });
  return reply({ ok: true });
}


// ---------------------------------------------------------------- undo an edit
// Restores the values an edit replaced (taken from the activity log). Featured and page style are never touched.
export async function revertEdit({ request, env, params }) {
  const admin = await requireAdmin(env, request);
  const id = Number.parseInt(params.id, 10);
  const entry = await env.DB.prepare("SELECT entity_id, detail FROM audit_log WHERE id = ? AND action = 'firm.update'").bind(id).first();
  if (!entry) throw new HttpError(404, 'Edit not found');
  const body = {};
  for (const [k, v] of Object.entries(JSON.parse(entry.detail || '{}'))) {
    // Switching a firm on or off, moving it, and the plan are not undone from the list of edits.
    if (['featured', 'pageMode', 'status', 'city', 'state', 'lat', 'lng'].includes(k)) continue; // (pageMode: old entries only)
    if (k === 'hours') body.hours = v.from ?? null;
    else if (k === 'tags' || k === 'caseTypes' || k === 'offices') body[k] = v.from ?? [];
    else if (k === 'social') body.social = v.from ?? {};
    else if (k === 'appointmentOnly') body.appointmentOnly = !!v.from;
    else body[k] = v.from ?? '';
  }
  if (!Object.keys(body).length) throw new HttpError(422, 'There is nothing to undo in this entry');
  const { changed } = await applyFirmEdit(env, admin, entry.entity_id, body, { admin: true });
  await audit(env, admin, 'firm.revert', 'firm', entry.entity_id, { undoes: id, restored: Object.keys(body) });
  return reply({ ok: true, changed });
}

// ---------------------------------------------------------------- people (owner accounts)
export async function listUsers({ request, env, url }) {
  await requireAdmin(env, request);
  const q = (url.searchParams.get('q') || '').trim();
  const like = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
  const { results } = await env.DB.prepare(
    `SELECT u.id, u.email, u.disabled, u.created_at AS createdAt, u.last_login_at AS lastLoginAt,
            (SELECT COUNT(*) FROM firm_members m WHERE m.user_id = u.id AND m.status = 'approved') AS firms
     FROM users u WHERE u.role = 'member' AND (? = '' OR u.email LIKE ? ESCAPE '\\') ORDER BY u.id DESC LIMIT 50`
  ).bind(q, like).all();
  return reply({ users: results.map((r) => ({ ...r, disabled: !!r.disabled })) });
}

// Disabling signs the person out everywhere at once and blocks every later sign-in.
export async function setUserDisabled({ request, env, params }) {
  const admin = await requireAdmin(env, request);
  const body = await readJson(request, 200);
  if (typeof body.disabled !== 'boolean') throw new HttpError(422, 'disabled must be true or false');
  const user = await env.DB.prepare("SELECT id, email FROM users WHERE id = ? AND role = 'member'").bind(Number.parseInt(params.id, 10)).first();
  if (!user) throw new HttpError(404, 'Person not found');
  await env.DB.batch([
    env.DB.prepare('UPDATE users SET disabled = ? WHERE id = ?').bind(body.disabled ? 1 : 0, user.id),
    ...(body.disabled ? [env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id)] : []),
  ]);
  await audit(env, admin, body.disabled ? 'user.disable' : 'user.enable', 'user', user.id, { email: user.email });
  return reply({ ok: true });
}

export async function backupNow({ request, env }) {
  const admin = await requireAdmin(env, request);
  try {
    const r = await runBackup(env, admin);
    return reply({ ok: true, ...r });
  } catch (err) {
    console.error('backup failed', err);
    throw new HttpError(500, 'Backup failed: ' + String(err.message || err).slice(0, 200));
  }
}


// ---------------------------------------------------------------- blog cards (any firm)
export async function feedGet({ request, env, params }) {
  await requireAdmin(env, request);
  return reply(await getFeedInfo(env, params.slug));
}

export async function feedUpdate({ request, env, params, exec }) {
  const admin = await requireAdmin(env, request);
  await updateFeedSettings(env, admin, params.slug, await readJson(request, 1000), exec);
  return reply({ ok: true, ...(await getFeedInfo(env, params.slug)) });
}

export async function feedRefresh({ request, env, params, exec }) {
  const admin = await requireAdmin(env, request);
  const result = await checkFeedNow(env, admin, params.slug, { admin: true }, exec);
  return reply({ ok: true, result, ...(await getFeedInfo(env, params.slug)) });
}

// ---------------------------------------------------------------- pictures (any firm)
export async function imagesList({ request, env, params }) {
  await requireAdmin(env, request);
  return reply({ images: await listImages(env, params.slug) });
}

export async function imagesAdd({ request, env, params }) {
  const admin = await requireAdmin(env, request);
  return reply({ ok: true, image: await addImage(env, admin, params.slug, request, { admin: true }) }, 201);
}

export async function imagesRemove({ request, env, params }) {
  const admin = await requireAdmin(env, request);
  await removeImage(env, admin, params.slug, params.id);
  return reply({ ok: true });
}


// ---------------------------------------------------------------- Featured payments
export async function paymentsList({ request, env }) {
  await requireAdmin(env, request);
  return reply(await listPayments(env));
}

export async function paymentsAssign({ request, env, params, url, exec }) {
  const admin = await requireAdmin(env, request);
  const body = await readJson(request, 500);
  const r = await assignPayment(env, admin, params.id, body.slug, exec, env.SITE_ORIGIN || url.origin);
  if (r.error) throw new HttpError(r.status, r.error);
  return reply({ ok: true });
}

export async function paymentsDismiss({ request, env, params }) {
  const admin = await requireAdmin(env, request);
  const r = await dismissPayment(env, admin, params.id);
  if (r.error) throw new HttpError(r.status, r.error);
  return reply({ ok: true });
}

// ---------------------------------------------------------------- LawDB News (which blogs appear, and for whom)
export async function newsGet({ request, env }) {
  await requireAdmin(env, request);
  const [{ results }, setting] = await Promise.all([
    env.DB.prepare(
      `SELECT ff.firm_slug AS slug, json_extract(f.data, '$.name') AS name, f.city, f.state, f.featured, ff.enabled, ff.status, ff.kind, ff.feed_url AS feedUrl,
              ff.last_checked_at AS lastCheckedAt, ff.last_error AS lastError, (SELECT COUNT(*) FROM firm_posts p WHERE p.firm_slug = ff.firm_slug) AS posts
       FROM firm_feeds ff JOIN firms f ON f.slug = ff.firm_slug WHERE f.featured = 1 OR (ff.page_only = 0 AND (ff.status IN ('ok', 'error') OR ff.source = 'manual')) ORDER BY f.featured DESC, name`
    ).all(),
    env.DB.prepare("SELECT value FROM site_settings WHERE key = 'news_featured_only'").first(),
  ]);
  return reply({ featuredOnly: setting?.value === '1', firms: results.map((r) => ({ ...r, featured: !!r.featured, enabled: !!r.enabled })) });
}

export async function newsSettings({ request, env }) {
  const admin = await requireAdmin(env, request);
  const body = await readJson(request, 200);
  if (typeof body.featuredOnly !== 'boolean') throw new HttpError(422, 'featuredOnly must be true or false');
  await env.DB.prepare("INSERT INTO site_settings (key, value) VALUES ('news_featured_only', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value").bind(body.featuredOnly ? '1' : '0').run();
  await audit(env, admin, 'news.setting', 'site', 'news_featured_only', { featuredOnly: body.featuredOnly });
  return reply({ ok: true, featuredOnly: body.featuredOnly });
}

// ---------------------------------------------------------------- Google Search Console (sitemap and page checks)
export async function searchGet({ request, env }) {
  await requireAdmin(env, request);
  return reply(await searchSummary(env));
}

export async function searchRun({ request, env }) {
  const admin = await requireAdmin(env, request);
  const body = await readJson(request, 200);
  const part = body.part ?? 'all';
  if (!['all', 'sitemap', 'inspect'].includes(part)) throw new HttpError(422, 'part must be all, sitemap or inspect');
  const r = await runSearchConsole(env, { parts: part === 'all' ? ['sitemap', 'inspect'] : [part], actor: admin });
  return reply({ ...r, summary: await searchSummary(env) });
}

export async function searchInspect({ request, env }) {
  await requireAdmin(env, request);
  const body = await readJson(request, 600);
  const site = new URL(env.SITE_ORIGIN || 'https://lawdb.ai').origin;
  let u;
  try { u = new URL(String(body.url || '').trim(), site + '/'); } catch { throw new HttpError(422, 'That is not a web address.'); }
  if (u.origin !== site) throw new HttpError(422, `Only pages on ${site} can be checked.`);
  if (!gscKey(env)) throw new HttpError(409, 'Google Search Console is not connected yet.');
  try {
    return reply({ page: await inspectUrl(env, u.toString()) });
  } catch (err) {
    throw new HttpError(502, String(err.message || err).slice(0, 300));
  }
}

// What LawDB sends to Google and LinkedIn when someone signs in, so it can be compared with the settings in each app.
export async function signinInfo({ request, env, url }) {
  await requireAdmin(env, request);
  return json({ providers: signinCheck(env, url) }, 200, NO_STORE);
}

// ---------------------------------------------------------------- logo finder
// Firms with a website but no logo yet, a few at a time. The admin looks at what the site offers and picks one (or skips).
export async function logoQueue({ request, env, url }) {
  await requireAdmin(env, request);
  const after = (url.searchParams.get('after') || '').slice(0, 200);
  const limit = clampInt(url.searchParams.get('limit'), 5, 1, 10);
  const base = `FROM firms WHERE status = 'live' AND COALESCE(json_extract(data, '$.type'), '') != 'logo'
                AND COALESCE(json_extract(data, '$.website'), '') != ''`;
  const [{ results }, rest] = await Promise.all([
    env.DB.prepare(`SELECT slug, json_extract(data, '$.name') AS name, city, state, json_extract(data, '$.website') AS website ${base} AND slug > ? ORDER BY slug LIMIT ?`).bind(after, limit).all(),
    env.DB.prepare(`SELECT COUNT(*) AS n ${base} AND slug > ?`).bind(after).first(),
  ]);
  return reply({ firms: results, remaining: rest.n });
}

export async function logoCandidates({ request, env, params }) {
  await requireAdmin(env, request);
  const row = await env.DB.prepare("SELECT json_extract(data, '$.website') AS website FROM firms WHERE slug = ?").bind(params.slug).first();
  if (!row) throw new HttpError(404, 'Firm not found');
  if (!row.website) return reply({ candidates: [], note: 'This firm has no website on file.' });
  try {
    return reply({ candidates: await findLogos(env, row.website) });
  } catch (err) {
    const msg = String(err.message || err);
    return reply({ candidates: [], note: /^(The website answered|Use the website|That address)/.test(msg) ? msg.slice(0, 160) : 'the website could not be read' });
  }
}

// Shows a candidate picture inside the admin (the admin pages may not load pictures from other sites directly).
export async function logoPreview({ request, env, url }) {
  await requireAdmin(env, request);
  const { bytes, info } = await fetchPicture(env, url.searchParams.get('url') || '');
  return new Response(bytes, { headers: { 'content-type': { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }[info.format], 'cache-control': 'private, max-age=600', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox" } });
}

export async function logoAccept({ request, env, params }) {
  const admin = await requireAdmin(env, request);
  const body = await readJson(request, 2000);
  const src = typeof body.url === 'string' ? body.url.trim() : '';
  const firm = await env.DB.prepare("SELECT json_extract(data, '$.name') AS name FROM firms WHERE slug = ?").bind(params.slug).first();
  if (!firm) throw new HttpError(404, 'Firm not found');
  const { bytes } = await fetchPicture(env, src);
  const alt = encodeURIComponent(`${firm.name} logo`.slice(0, 120));
  const image = await addImage(env, admin, params.slug, new Request(`https://lawdb.invalid/?kind=logo&alt=${alt}`, { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: bytes }), { admin: true });
  await audit(env, admin, 'logo.from_site', 'firm', params.slug, { from: src.slice(0, 200) });
  return reply({ ok: true, image }, 201);
}

// Verified by LawDB (see src/lib/verification.js): the admin looks the lawyer up in the state's public directory and records what was checked.
export async function verificationGet({ request, env, params }) {
  await requireAdmin(env, request);
  const firm = await env.DB.prepare('SELECT state FROM firms WHERE slug = ?').bind(params.slug).first();
  if (!firm) throw new HttpError(404, 'Firm not found');
  return reply(fullView(await getVerification(env, params.slug), firm.state));
}

export async function verificationSet({ request, env, params, url, exec }) {
  const admin = await requireAdmin(env, request);
  const body = await readJson(request, 2000);
  const firm = await env.DB.prepare('SELECT name, state FROM firms WHERE slug = ?').bind(params.slug).first();
  if (!firm) throw new HttpError(404, 'Firm not found');
  const was = await getVerification(env, params.slug);
  await markVerified(env, admin, params.slug, body);
  if (!was || was.status !== 'verified') {
    const to = await ownerEmails(env, params.slug);
    if (to.length) mailInBackground(env, exec, { to, ...verifiedEmail(env.SITE_ORIGIN || url.origin, { firmName: firm.name, slug: params.slug }) });
  }
  return reply(fullView(await getVerification(env, params.slug), firm.state));
}

export async function verificationRemove({ request, env, params, url }) {
  const admin = await requireAdmin(env, request);
  await removeVerification(env, admin, params.slug, url.searchParams.get('reason') || '');
  return reply({ ok: true });
}

// Change a firm's page address (admin only): moves everything that belongs to the firm and leaves a permanent redirect from the old address.
export async function firmRename({ request, env, params }) {
  const admin = await requireAdmin(env, request);
  const body = await readJson(request, 500);
  const r = await renameFirmSlug(env, admin, params.slug, body.slug);
  return reply({ ok: true, ...r });
}

// Merge a duplicate listing into the one to keep (admin only): the owners, leads and counters move across, the duplicate is deleted, and its
// address redirects to the kept page. The owners are told they can now manage the kept listing.
export async function firmMerge({ request, env, url, params, exec }) {
  const admin = await requireAdmin(env, request);
  const body = await readJson(request, 500);
  const r = await mergeFirms(env, admin, params.slug, body.into);
  if (r.owners.length) mailInBackground(env, exec, { to: r.owners, ...decisionEmail(env.SITE_ORIGIN || url.origin, { firmName: r.name, approved: true }) });
  return reply({ ok: true, slug: r.slug, name: r.name, from: r.from, owners: r.owners.length });
}

// Office pages (admin only): make a listing an office of another firm, so the firm has one Featured plan for all its pages, or take it out again.
export async function firmLocationLink({ request, env, params }) {
  const admin = await requireAdmin(env, request);
  const body = await readJson(request, 500);
  return reply({ ok: true, ...(await linkLocation(env, admin, params.slug, body.main)) });
}

export async function firmLocationUnlink({ request, env, params }) {
  const admin = await requireAdmin(env, request);
  return reply({ ok: true, ...(await unlinkLocation(env, admin, params.slug)) });
}

// ---------------------------------------------------------------- Collect firms (starts the US firm workflow on GitHub)
export async function collectGet({ request, env }) {
  await requireAdmin(env, request);
  const connected = !!env.GITHUB_TOKEN;
  const [loaded, runs, lawyers, photos] = await Promise.all([loadedByState(env), connected ? recentRuns(env).catch((err) => ({ error: err.message })) : [], connected ? lawyerRuns(env).catch(() => []) : [],
    env.DB.prepare("SELECT photo_status AS s, COUNT(*) AS n FROM lawyers WHERE photo_url IS NOT NULL AND status = 'live' GROUP BY photo_status").all().catch(() => ({ results: [] }))]);
  const lawyerPhotos = { pending: 0, approved: 0, rejected: 0 }; for (const r of photos.results) lawyerPhotos[r.s] = r.n;
  return reply({ connected, loaded, runs: Array.isArray(runs) ? runs : [], runsError: Array.isArray(runs) ? '' : runs.error, lawyerRuns: lawyers, lawyerPhotos });
}

export async function collectLawyers({ request, env }) {
  const admin = await requireAdmin(env, request);
  const input = parseLawyersInput(await readJson(request, 500).catch(() => ({})));
  await startLawyers(env, input);
  await audit(env, admin, 'collect.lawyers', 'site', 'lawyers', input);
  return reply({ ok: true, ...input });
}

export async function collectRun({ request, env }) {
  const admin = await requireAdmin(env, request);
  const input = parseCollectInput(await readJson(request, 2000));
  await startCollect(env, input);
  await audit(env, admin, 'collect.start', 'site', 'us-states', input);
  return reply({ ok: true, ...input });
}

// ---------------------------------------------------------------- lawyer photos
// The crawler (tools/us-data/lawyers.py) finds a profile photo for each lawyer a firm names on its own website. None of them is shown until it is approved here:
// approving copies the picture to LawDB's own storage (shown at /img/<id>, never hotlinked from the firm's site); rejecting keeps the lawyer off the site.
const PHOTO_STATUS = ['pending', 'approved', 'rejected'];
const hex24 = () => [...crypto.getRandomValues(new Uint8Array(12))].map((x) => x.toString(16).padStart(2, '0')).join('');

export async function lawyerPhotos({ request, env, url }) {
  await requireAdmin(env, request);
  const status = PHOTO_STATUS.includes(url.searchParams.get('status')) ? url.searchParams.get('status') : 'pending';
  const after = clampInt(url.searchParams.get('after'), 0, 0, 1e9);
  const limit = clampInt(url.searchParams.get('limit'), 24, 1, 48);
  const [{ results }, counts] = await Promise.all([
    env.DB.prepare(`SELECT l.id, l.slug, l.name, l.title, l.city, l.state, l.source_url AS sourceUrl, l.firm_slug AS firmSlug, f.name AS firmName
      FROM lawyers l LEFT JOIN firms f ON f.slug = l.firm_slug
      WHERE l.photo_status = ? AND l.photo_url IS NOT NULL AND l.status = 'live' AND l.id > ? ORDER BY l.id LIMIT ?`).bind(status, after, limit).all(),
    env.DB.prepare("SELECT photo_status AS s, COUNT(*) AS n FROM lawyers WHERE photo_url IS NOT NULL AND status = 'live' GROUP BY photo_status").all(),
  ]);
  const c = { pending: 0, approved: 0, rejected: 0 };
  for (const r of counts.results) c[r.s] = r.n;
  return reply({ lawyers: results, counts: c, next: results.length === limit ? results[results.length - 1].id : null });
}

// ---------------------------------------------------------------- lawyer profiles
// The admin writes each lawyer's description (the bio), title and practice areas here. Saving puts them on the lawyer's own page (/lawyers/<slug>) at once; that page
// exists only while the lawyer is on the Lawyer plan, so "Profile page" gives the lawyer a page for a year (or takes it away). Nobody else can edit a lawyer.
const likeOf = (q) => '%' + String(q).replace(/[\\%_]/g, (c) => '\\' + c) + '%';
const PAGE_DAYS = 365;

async function lawyerRecord(env, slug) {
  const r = await env.DB.prepare(`SELECT l.slug, l.name, l.title, l.city, l.state, l.firm_slug AS firmSlug, f.name AS firmName, l.bio, l.areas, l.status, l.photo_status AS photoStatus, l.photo_id AS photoId,
      l.source_url AS sourceUrl, l.paid_until AS paidUntil, ${PAID_SQL.replace(/paid_until/g, 'l.paid_until')} AS pageOn, l.updated_at AS updatedAt
    FROM lawyers l LEFT JOIN firms f ON f.slug = l.firm_slug WHERE l.slug = ?`).bind(slug).first();
  if (!r) throw new HttpError(404, 'Lawyer not found');
  let areas = [];
  try { const a = JSON.parse(r.areas || '[]'); if (Array.isArray(a)) areas = a.filter((x) => typeof x === 'string'); } catch { /* none */ }
  return { slug: r.slug, name: r.name, title: r.title || '', city: r.city, state: r.state, firmSlug: r.firmSlug || '', firmName: r.firmName || '', bio: r.bio || '', areas,
    status: r.status, photo: r.photoStatus === 'approved' && r.photoId ? `/img/${r.photoId}` : '', sourceUrl: r.sourceUrl || '', pageOn: !!r.pageOn, pageUntil: r.pageOn ? r.paidUntil : null, updatedAt: r.updatedAt };
}

export async function lawyersList({ request, env, url }) {
  await requireAdmin(env, request);
  const q = (url.searchParams.get('q') || '').trim().slice(0, 80);
  const filter = ['written', 'none', 'page'].includes(url.searchParams.get('show')) ? url.searchParams.get('show') : 'all';
  const after = clampInt(url.searchParams.get('after'), 0, 0, 1e9);
  const limit = clampInt(url.searchParams.get('limit'), 30, 1, 60);
  const where = ["l.status = 'live'", 'l.id > ?'], args = [after];
  if (q) { where.push("(l.name LIKE ? ESCAPE '\\' OR l.city LIKE ? ESCAPE '\\' OR f.name LIKE ? ESCAPE '\\' OR l.slug LIKE ? ESCAPE '\\')"); args.push(likeOf(q), likeOf(q), likeOf(q), likeOf(q)); }
  if (filter === 'written') where.push("l.bio IS NOT NULL AND l.bio != ''");
  if (filter === 'none') where.push("(l.bio IS NULL OR l.bio = '')");
  if (filter === 'page') where.push(PAID_SQL.replace(/paid_until/g, 'l.paid_until'));
  const [{ results }, counts] = await Promise.all([
    env.DB.prepare(`SELECT l.id, l.slug, l.name, l.title, l.city, l.state, f.name AS firmName, (l.bio IS NOT NULL AND l.bio != '') AS hasBio, ${PAID_SQL.replace(/paid_until/g, 'l.paid_until')} AS pageOn
      FROM lawyers l LEFT JOIN firms f ON f.slug = l.firm_slug WHERE ${where.join(' AND ')} ORDER BY l.id LIMIT ?`).bind(...args, limit).all(),
    env.DB.prepare(`SELECT COUNT(*) AS total, SUM(bio IS NOT NULL AND bio != '') AS written, SUM(${PAID_SQL}) AS pages FROM lawyers WHERE status = 'live'`).first(),
  ]);
  return reply({ lawyers: results.map((r) => ({ ...r, hasBio: !!r.hasBio, pageOn: !!r.pageOn })), counts: { total: counts?.total || 0, written: counts?.written || 0, pages: counts?.pages || 0 }, next: results.length === limit ? results[results.length - 1].id : null });
}

export async function lawyerGet({ request, env, params }) {
  await requireAdmin(env, request);
  return reply({ lawyer: await lawyerRecord(env, params.slug) });
}

export async function lawyerSave({ request, env, params }) {
  const admin = await requireAdmin(env, request);
  const body = await readJson(request, 20000);
  const sets = [], args = [], changed = [], warn = [];
  if ('bio' in body) { const v = cleanBio(body.bio); sets.push('bio = ?'); args.push(v || null); changed.push('bio'); warn.push(...claimWarnings(v)); }
  if ('title' in body) { const v = cleanTitle(body.title); sets.push('title = ?'); args.push(v || null); changed.push('title'); }
  if ('areas' in body) { const v = cleanAreas(body.areas); sets.push('areas = ?'); args.push(v.length ? JSON.stringify(v) : null); changed.push('areas'); warn.push(...claimWarnings(v.join(' . '))); }
  if ('page' in body) {
    if (typeof body.page !== 'boolean') throw new HttpError(422, 'page must be true or false');
    // Giving a page never shortens one that is already paid for; taking it away clears it.
    if (body.page) sets.push(`paid_until = CASE WHEN ${PAID_SQL} THEN paid_until ELSE datetime('now', '+${PAGE_DAYS} days') END`); else sets.push('paid_until = NULL');
    changed.push(body.page ? 'page on' : 'page off');
  }
  if (!sets.length) throw new HttpError(422, 'Nothing to change');
  const done = await env.DB.prepare(`UPDATE lawyers SET ${sets.join(', ')}, updated_at = datetime('now') WHERE slug = ?`).bind(...args, params.slug).run();
  if (!done.meta || !done.meta.changes) throw new HttpError(404, 'Lawyer not found');
  await audit(env, admin, 'lawyer.update', 'lawyer', params.slug, { changed, bioLength: 'bio' in body ? String(body.bio || '').length : undefined });
  return reply({ ok: true, lawyer: await lawyerRecord(env, params.slug), warnings: [...new Set(warn)] });
}

// Shows the photo the crawler found, inside the admin (the admin pages may not load pictures from other sites directly). The address comes from the database, never from the request.
export async function lawyerPhotoPreview({ request, env, url }) {
  await requireAdmin(env, request);
  const row = await env.DB.prepare('SELECT photo_url FROM lawyers WHERE slug = ?').bind(url.searchParams.get('slug') || '').first();
  if (!row || !row.photo_url) throw new HttpError(404, 'No photo');
  const { bytes, info } = await fetchPicture(env, row.photo_url);
  return new Response(bytes, { headers: { 'content-type': { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }[info.format], 'cache-control': 'private, max-age=600', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox" } });
}

export async function lawyerPhotosDecide({ request, env }) {
  const admin = await requireAdmin(env, request);
  if (!env.IMAGES) throw new HttpError(503, 'Picture storage is not available right now.');
  const body = await readJson(request, 20000);
  const list = Array.isArray(body.decisions) ? body.decisions.slice(0, 30) : [];
  if (!list.length) throw new HttpError(422, 'Nothing to decide.');
  const out = [];
  for (const d of list) {
    const slug = typeof d.slug === 'string' ? d.slug : '';
    const action = d.action === 'approve' || d.action === 'reject' ? d.action : '';
    const row = slug && action ? await env.DB.prepare("SELECT slug, photo_url, photo_id FROM lawyers WHERE slug = ? AND photo_url IS NOT NULL").bind(slug).first() : null;
    if (!row) { out.push({ slug, ok: false, error: 'Not found' }); continue; }
    try {
      if (action === 'approve') {
        if (row.photo_id) { out.push({ slug, ok: true, status: 'approved' }); continue; } // already approved: nothing to copy twice
        const { bytes, info } = await fetchPicture(env, row.photo_url);
        const contentType = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }[info.format];
        const id = hex24();
        await env.IMAGES.put(`img/${id}`, bytes, { httpMetadata: { contentType } });
        try {
          await env.DB.prepare("UPDATE lawyers SET photo_status = 'approved', photo_id = ?, photo_type = ?, photo_reviewed_at = datetime('now'), updated_at = datetime('now') WHERE slug = ?").bind(id, contentType, slug).run();
        } catch (err) { await env.IMAGES.delete(`img/${id}`).catch(() => {}); throw err; }
        out.push({ slug, ok: true, status: 'approved' });
      } else {
        await env.DB.prepare("UPDATE lawyers SET photo_status = 'rejected', photo_id = NULL, photo_type = NULL, photo_reviewed_at = datetime('now'), updated_at = datetime('now') WHERE slug = ?").bind(slug).run();
        if (row.photo_id) await env.IMAGES.delete(`img/${row.photo_id}`).catch(() => {}); // the lawyer stops showing at once (the page also checks the row)
        out.push({ slug, ok: true, status: 'rejected' });
      }
    } catch (err) {
      out.push({ slug, ok: false, error: String((err && err.message) || err).slice(0, 160) });
    }
  }
  await audit(env, admin, 'lawyer.photos', 'lawyer', String(out.length), { approved: out.filter((r) => r.ok && r.status === 'approved').length, rejected: out.filter((r) => r.ok && r.status === 'rejected').length });
  return reply({ results: out });
}

// ---------------------------------------------------------------- alert emails
// Who is told when someone signs up, claims or lists a firm, sends a report and so on. The admins always are (ADMIN_EMAILS); the owner can add more
// addresses here. They only receive the mail: being on this list gives no access to the admin.
export const ALERT_MAX = 10;
export async function alertsGet({ request, env }) {
  await requireAdmin(env, request);
  const fromEnv = (env.NOTIFY_EMAILS || '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
  return reply({ admins: [...adminEmails(env)], fromEnv, emails: await savedAlertEmails(env), max: ALERT_MAX });
}

export async function alertsSave({ request, env }) {
  const admin = await requireAdmin(env, request);
  const body = await readJson(request, 4000);
  if (!Array.isArray(body.emails)) throw new HttpError(422, 'emails must be a list of addresses');
  const emails = [...new Set(body.emails.map((e) => String(e ?? '').trim().toLowerCase()).filter(Boolean))];
  if (emails.length > ALERT_MAX) throw new HttpError(422, `At most ${ALERT_MAX} addresses`);
  const bad = emails.find((e) => !isEmail(e));
  if (bad) throw new HttpError(422, `"${bad.slice(0, 60)}" is not a valid email address`);
  await env.DB.prepare("INSERT INTO site_settings (key, value) VALUES ('notify_emails', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value").bind(JSON.stringify(emails)).run();
  await audit(env, admin, 'alerts.emails', 'site', 'notify_emails', { count: emails.length });
  return reply({ ok: true, emails });
}
