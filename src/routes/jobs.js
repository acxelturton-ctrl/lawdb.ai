// The Jobs routes. Public: GET /jobs (the board), GET /jobs/<title>-<id> (one job), GET /sitemap-jobs.xml. Owners (an approved member of the firm): GET/POST
// /api/account/firms/:slug/jobs and PATCH/DELETE .../jobs/:id. Admins: GET /api/admin/jobs and PATCH /api/admin/jobs/:id (hide or restore). The rules are in src/lib/jobs.js.
import { json, readJson, NO_STORE, HttpError } from '../lib/http.js';
import { requireUser, requireAdmin } from '../lib/auth.js';
import { renderJobsBoard, renderJobPage, renderJobPartial } from '../render/jobs-page.js';
import { boardPage, boardFacets, reelJobs, publicJob, relatedJobs, sitemapJobs, sitemapTabs, parseJobPath, jobPath, firmHref, ownerJobs, createJob, updateJob, removeJob, adminJobs, adminSetJob, ROLES, EMPLOYMENT, JOB_SITEMAP_LIMIT } from '../lib/jobs.js';
import { isIndexable } from '../lib/indexing.js';

// The board and the job pages are cached for at most five minutes, whatever the site-wide time is (4 hours in production): a firm that posts, closes or renews a job opens the board to see it.
const ttlOf = (env) => {
  const n = Number(env.PUBLIC_CACHE_TTL ?? 60);
  return Math.min(300, Number.isFinite(n) && n >= 0 ? n : 60);
};
const HTML = { 'content-type': 'text/html; charset=utf-8', 'x-content-type-options': 'nosniff' };
const origin = (env, url) => (env.SITE_ORIGIN || url.origin).replace(/\/+$/, '');
const day = (d) => { const t = d ? new Date(String(d).replace(' ', 'T') + 'Z') : null; return t && !Number.isNaN(t.getTime()) ? t.toISOString().slice(0, 10) : ''; };

const notFound = () => new Response('<!DOCTYPE html><meta charset="utf-8"><meta name="robots" content="noindex"><title>Job not found | LawDB Jobs</title><body style="font-family:system-ui;max-width:560px;margin:12vh auto;padding:0 20px"><h1>That job is no longer here</h1><p>It may have been filled or taken down. <a href="/jobs">See every open job</a>.</p></body>', {
  status: 404, headers: { ...HTML, 'cache-control': 'no-cache' },
});
const busy = () => new Response('The jobs could not be loaded right now. Please try again in a moment.', { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8', 'retry-after': '30' } });

// GET /jobs and GET /jobs/<title>-<id>: one entry point, because both live under /jobs.
export async function jobsPage({ request, env, ctx }) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  return path === '/jobs' ? board({ request, env, ctx, url }) : one({ request, env, ctx, url, path });
}

async function board({ env, ctx, url }) {
  const pick = (k, re) => { const v = (url.searchParams.get(k) || '').trim(); return re.test(v) ? v : ''; };
  const filters = { role: pick('role', /^[a-z]{3,12}$/), state: pick('state', /^[A-Z]{2}$/), employment: pick('employment', /^[a-z_]{4,12}$/), q: (url.searchParams.get('q') || '').trim().slice(0, 60), sort: url.searchParams.get('sort') === 'new' ? 'new' : '' };
  if (filters.role && !ROLES[filters.role]) filters.role = '';
  if (filters.employment && !EMPLOYMENT[filters.employment]) filters.employment = '';
  const page = Math.min(Math.max(Number.parseInt(url.searchParams.get('page') || '1', 10) || 1, 1), 1000);
  // a typed search word is never cached (every word would be its own cache entry, and anyone could fill the cache with them); the role, state and page views are
  const ttl = filters.q ? 0 : ttlOf(env);
  const key = new Request(`${url.origin}/jobs?role=${filters.role}&state=${filters.state}&employment=${filters.employment}&sort=${filters.sort}&page=${page}`, { method: 'GET' });
  if (ttl > 0) { const hit = await caches.default.match(key); if (hit) return hit; }
  try {
    const plain = !filters.role && !filters.state && !filters.employment && !filters.q && !filters.sort && page === 1; // the "Hiring now" strip is on the first, unfiltered page only
    const [paged, facets, reel] = await Promise.all([boardPage(env, filters, page), boardFacets(env), plain ? reelJobs(env) : []]);
    const res = new Response(renderJobsBoard({ jobs: paged.jobs, facets, filters, paging: paged, reel, origin: origin(env, url) }), { headers: { ...HTML, 'cache-control': ttl > 0 ? `public, max-age=${ttl}` : 'no-cache' } });
    if (ttl > 0) ctx.waitUntil(caches.default.put(key, res.clone()));
    return res;
  } catch (err) {
    console.error('jobs board failed', err);
    return busy();
  }
}

async function one({ env, ctx, url, path }) {
  const ref = parseJobPath(path);
  if (!ref) return notFound();
  const ttl = ttlOf(env);
  const partial = url.searchParams.get('partial') === '1'; // the sheet that opens over the board: just the job, kept out of search
  const key = new Request(`${url.origin}${path}?g=1&partial=${partial ? 1 : 0}`, { method: 'GET' });
  if (ttl > 0) { const hit = await caches.default.match(key); if (hit) return hit; }
  try {
    const job = await publicJob(env, ref.id);
    if (!job) return notFound();
    const right = jobPath(job.id, job.title);
    if (path !== right) return Response.redirect(url.origin + right + url.search, 301); // a wrong or old wording of the title
    const headers = { ...HTML, 'cache-control': ttl > 0 ? `public, max-age=${ttl}` : 'no-cache', ...(partial ? { 'x-robots-tag': 'noindex' } : {}) };
    const res = partial
      ? new Response(renderJobPartial({ job, origin: origin(env, url) }), { headers })
      : new Response(renderJobPage({ job, related: await relatedJobs(env, job), origin: origin(env, url) }), { headers });
    if (ttl > 0) ctx.waitUntil(caches.default.put(key, res.clone()));
    return res;
  } catch (err) {
    console.error('job page failed', path, err);
    return busy();
  }
}

// GET /sitemap-jobs.xml: the board, every live job, and the Jobs tab of every firm that has one.
export async function jobsSitemap({ request, env }) {
  const o = origin(env, new URL(request.url));
  try {
    const [rows, tabs] = await Promise.all([sitemapJobs(env), sitemapTabs(env)]);
    if (rows.length >= JOB_SITEMAP_LIMIT) console.error(`job sitemap reached its limit of ${JOB_SITEMAP_LIMIT} jobs: some are missing from it`);
    const lm = (d) => (day(d) ? `<lastmod>${day(d)}</lastmod>` : '');
    const urls = [`  <url><loc>${o}/jobs</loc>${lm(rows[0]?.updatedAt)}</url>`,
      ...rows.map((r) => `  <url><loc>${o}${jobPath(r.id, r.title)}</loc>${lm(r.updatedAt)}</url>`),
      // a firm's Jobs tab is offered only when the firm's own page is (a real description: the same rule as its other tabs, src/lib/indexing.js)
      ...tabs.filter((r) => isIndexable(r.about)).map((r) => `  <url><loc>${o}${firmHref(r.firmSlug, 'jobs')}</loc>${lm(r.updatedAt)}</url>`)];
    return new Response('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + urls.join('\n') + '\n</urlset>\n', { headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=600' } });
  } catch (err) {
    console.error('job sitemap failed', err);
    return new Response('Unavailable', { status: 503, headers: { 'retry-after': '60' } });
  }
}

// ---------------------------------------------------------------- owners
const reply = (body, status = 200) => json(body, status, NO_STORE);
async function ownerOf(env, request, slug) {
  const user = await requireUser(env, request);
  const m = await env.DB.prepare("SELECT 1 FROM firm_members WHERE user_id = ? AND firm_slug = ? AND status = 'approved'").bind(user.id, slug).first();
  if (!m) throw new HttpError(403, 'You do not manage this firm');
  return user;
}
export async function ownerList({ request, env, params }) { await ownerOf(env, request, params.slug); return reply(await ownerJobs(env, params.slug)); }
export async function ownerCreate({ request, env, params }) { const u = await ownerOf(env, request, params.slug); return reply(await createJob(env, u, params.slug, await readJson(request, 12000)), 201); }
export async function ownerUpdate({ request, env, params }) { const u = await ownerOf(env, request, params.slug); return reply(await updateJob(env, u, params.slug, params.id, await readJson(request, 12000))); }
export async function ownerRemove({ request, env, params }) { const u = await ownerOf(env, request, params.slug); return reply(await removeJob(env, u, params.slug, params.id)); }

// ---------------------------------------------------------------- admins
export async function adminList({ request, env, url }) {
  await requireAdmin(env, request);
  return reply({ jobs: await adminJobs(env, { status: url.searchParams.get('status') || '' }) });
}
export async function adminSet({ request, env, params }) {
  const admin = await requireAdmin(env, request);
  const body = await readJson(request, 500);
  if (body.image === '' && body.status === undefined) return reply(await adminSetJob(env, admin, params.id, null, { image: '' })); // switch a found job's picture off
  if (!['hidden', 'live', 'closed'].includes(body.status)) throw new HttpError(422, 'status: hidden, live or closed');
  return reply(await adminSetJob(env, admin, params.id, body.status));
}
