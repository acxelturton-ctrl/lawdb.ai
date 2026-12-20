// POST /api/a: the page's tiny traffic message (see src/lib/stats.js). Always answers 204 and never sets a cookie; counting must never get in the way of a page.
// GET /api/admin/traffic: the owner's report for the admin Traffic tab. GET /api/admin/traffic.csv: the same counts as one spreadsheet file (up to 90 days).
import { json, readJson, clampInt, NO_STORE } from '../lib/http.js';
import { requireAdmin } from '../lib/auth.js';
import { isBot, throttled, eventIncs, firmIncs, easternDay, trafficReport, trafficCsv } from '../lib/stats.js';
import { countInBackground } from '../lib/stats-buffer.js';

const done = () => new Response(null, { status: 204, headers: NO_STORE });

export async function collect({ request, env, exec }) {
  try {
    if (isBot(request.headers.get('user-agent')) || throttled(request.headers.get('cf-connecting-ip') || 'local')) return done();
    const body = await readJson(request, 600);
    const cf = request.cf || {};
    const geo = { country: cf.country, region: cf.regionCode };
    const incs = eventIncs(body, geo);
    // Counted twice on purpose: site-wide for the owner's Traffic tab, and per firm for the firm's own dashboard. Both are gathered and written in batches (stats-buffer.js).
    if (incs) countInBackground(env, exec, easternDay(), incs, firmIncs(body, geo));
  } catch { /* an odd message is simply not counted */ }
  return done();
}

export async function adminReport({ request, env, url }) {
  await requireAdmin(env, request);
  return json(await trafficReport(env, clampInt(url.searchParams.get('days'), 30, 1, 90)), 200, NO_STORE);
}

// The Traffic tab as one CSV (a person or a chat assistant can read it without knowing the layout; see trafficCsv in src/lib/stats.js). Admin only, never stored by a browser or the edge.
export async function adminCsv({ request, env, url }) {
  await requireAdmin(env, request);
  const days = clampInt(url.searchParams.get('days'), 90, 1, 90);
  const csv = trafficCsv(await trafficReport(env, days, { wide: true }));
  return new Response(csv, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="lawdb-traffic-${easternDay()}-last-${days}-days.csv"`, ...NO_STORE } });
}
