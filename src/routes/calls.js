// Calls booked on a firm's page (src/lib/calls.js has the rules).
//   GET  /api/openings                       every firm taking calls (its next open time and three days) how firms say clients can pay, a client's words and the languages spoken, for the Find and city pages
//   GET  /api/calls/:slug                    a firm's open times                         POST the same address books one
//   GET  /api/call/:token                    the person's call                           POST .../pick, .../cancel, .../happened       GET .../calendar.ics
//   GET  /api/firm-call/:token               the firm's side, from the link in its email  POST .../confirm, .../another, .../decline
//   GET, PUT /api/account/firms/:slug/calls  the firm's hours, payment options and calls  POST .../calls/:id/:act
//   GET, PUT /api/admin/firms/:slug/calls    the same for the admin, who can also turn bookings on again after two missed calls
import { json, readJson, HttpError, NO_STORE } from '../lib/http.js';
import { requireUser, requireAdmin } from '../lib/auth.js';
import { sha256Hex } from '../lib/crypto.js';
import { mailNow } from '../lib/email.js';
import { applyFirmEdit } from '../lib/firm-edit.js';
import { cardFacts } from '../lib/card-facts.js';
import * as C from '../lib/calls.js';

const reply = (body, status = 200) => json(body, status, NO_STORE);
const ctxOf = ({ env, url, exec }) => ({ origin: env.SITE_ORIGIN || url.origin, mail: (m) => mailNow(env, m), later: (p) => { exec(p); } });
const body = async (request, max = 5000) => { const b = await readJson(request, max); if (!b || typeof b !== 'object' || Array.isArray(b)) throw new HttpError(400, 'Invalid request body'); return b; };
const found = (k) => { if (!k) throw new HttpError(404, 'This link is not valid.'); return k; };

export async function openings({ request, env, exec }) {
  const keep = Number(env.PUBLIC_CACHE_TTL ?? 60) !== 0, key = new Request(new URL('/api/openings', request.url).toString());
  if (keep) { const hit = await caches.default.match(key); if (hit) return hit; }
  const res = json({ firms: await C.openings(env), pay: await C.payList(env), ...(await cardFacts(env)) }, 200, { 'cache-control': keep ? 'public, max-age=120, s-maxage=120' : 'no-cache' });
  if (keep) exec(caches.default.put(key, res.clone()));
  return res;
}
export async function times({ env, params }) {
  const c = await C.callsOf(env, params.slug);
  return reply(c ? { open: true, ...c } : { open: false });
}
export async function make(o) {
  const b = await body(o.request);
  if (b.botcheck) return reply({ ok: true }); // a box people cannot see
  const ipHash = await sha256Hex('ip:' + (o.request.headers.get('cf-connecting-ip') || 'local'));
  const k = await C.book(o.env, o.params.slug, b, { ...ctxOf(o), ipHash });
  return reply({ ok: true, token: k.token }, 201);
}

export const callGet = async ({ env, params }) => reply(await C.personView(env, found(await C.byToken(env, params.token))));
export async function callDo(o) {
  const { env, params, request } = o, k = found(await C.byToken(env, params.token)), b = await body(request, 500);
  let next;
  if (params.act === 'pick') next = await C.personPicks(env, k, b.start, ctxOf(o));
  else if (params.act === 'cancel') next = await C.personCancels(env, k, ctxOf(o));
  else if (params.act === 'happened' && typeof b.called === 'boolean') next = await C.personSays(env, k, b.called, ctxOf(o));
  else throw new HttpError(404, 'Not found');
  return reply(await C.personView(env, next));
}
export async function callCalendar({ env, params, url }) {
  const ics = await C.calendarOf(env, found(await C.byToken(env, params.token)), env.SITE_ORIGIN || url.origin);
  if (!ics) throw new HttpError(404, 'This call is not confirmed.');
  return new Response(ics, { headers: { 'content-type': 'text/calendar; charset=utf-8', 'content-disposition': 'attachment; filename="call.ics"', 'cache-control': 'no-store' } });
}
export const firmCallGet = async ({ env, params }) => reply(await C.firmView(env, found(await C.byFirmToken(env, params.token))));
export async function firmCallDo(o) {
  return reply(await C.firmView(o.env, await C.firmDoes(o.env, found(await C.byFirmToken(o.env, o.params.token)), o.params.act, ctxOf(o))));
}

// ---- signed in
async function owner(env, request, slug) {
  const user = await requireUser(env, request);
  if (!(await env.DB.prepare("SELECT 1 FROM firm_members WHERE user_id = ? AND firm_slug = ? AND status = 'approved'").bind(user.id, slug).first())) throw new HttpError(403, 'You do not manage this firm');
  return user;
}
async function save(env, actor, slug, b, admin) {
  if ('pay' in b) await applyFirmEdit(env, actor, slug, { pay: b.pay }, { admin });
  if ('on' in b || 'windows' in b) await C.saveCalls(env, actor, slug, b, { admin });
  return reply(await C.settingsOf(env, slug));
}
export async function ownerGet({ request, env, params }) { await owner(env, request, params.slug); return reply(await C.settingsOf(env, params.slug)); }
export async function ownerSave({ request, env, params }) { const user = await owner(env, request, params.slug); return save(env, user, params.slug, await body(request), false); }
export async function ownerDo(o) {
  await owner(o.env, o.request, o.params.slug);
  const k = found(await C.byId(o.env, o.params.slug, o.params.id));
  return reply(await C.firmView(o.env, await C.firmDoes(o.env, k, o.params.act, ctxOf(o))));
}
export async function adminGet({ request, env, params }) { await requireAdmin(env, request); return reply(await C.settingsOf(env, params.slug)); }
export async function adminSave({ request, env, params }) { const admin = await requireAdmin(env, request); return save(env, admin, params.slug, await body(request), true); }
