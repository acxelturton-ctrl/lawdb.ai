// A firm with several offices: one page per office, one Featured plan for all of them.
//
// Each office is an ordinary listing (its own address, phone, website and page, in its own city's list and on the map). What ties them together is a row in
// firm_locations: the MAIN listing holds the plan, the LOCATIONS follow it. Whenever the main listing's Featured flag changes (a payment, the free month starting
// or ending, a cancellation, the admin) syncLocationFeatured copies it to every location, so all the Featured benefits (badge, placement, pictures, booking link,
// inquiries dashboard, analytics) apply to every office page with no second payment. A location never has a plan of its own: its plan card says so, a payment
// made from it is credited to the main listing, and its Featured flag cannot be set by hand.
import { HttpError } from './http.js';
import { audit } from './audit.js';
import { cleanSlug } from './firm-slug.js';
import { isState, STATES } from './us.js';

export const MAX_LOCATIONS = 5; // extra office pages one firm may have (the admin can link more by hand)

export async function mainOf(env, slug) {
  const r = await env.DB.prepare('SELECT l.main_slug AS slug, f.name, f.city, f.state FROM firm_locations l JOIN firms f ON f.slug = l.main_slug WHERE l.location_slug = ?').bind(slug).first();
  return r || null;
}

export async function locationsOf(env, mainSlug) {
  return (await env.DB.prepare(
    `SELECT f.slug, f.name, f.city, f.state, f.status, f.featured FROM firm_locations l JOIN firms f ON f.slug = l.location_slug
     WHERE l.main_slug = ? ORDER BY f.state, f.city, f.name`
  ).bind(mainSlug).all()).results.map((r) => ({ ...r, featured: !!r.featured }));
}

// Is this page an office of the same firm? A firm that was collected in several cities has one page per city under one handle: morganmorgan, morganmorgan-al ...
// A shared handle is not proof (smithlaw and smithlaw-sc are two firms), so there must be evidence in the records:
//  - the same website, or
//  - the same social profile AND the same name. A one-word name ("Payne Law Firm") counts only within one state.
const GENERIC = new Set(('the a of and at law laws lawyer lawyers attorney attorneys firm firms office offices group associates injury accident personal trial criminal defense dui dwi family divorce bankruptcy '
  + 'legal practice llc pllc pc pa ps llp lp lpa apc aplc co company esq inc chtd').split(' '));
const words = (name) => [...new Set(String(name || '').split(/ [-\u2013\u2014] |[:|(]/)[0].toLowerCase().replace(/[.'\u2019]/g, '').split(/[^a-z0-9]+/).filter((w) => w && !GENERIC.has(w)))].sort();
// Addresses many firms share (a profile on another site) say nothing about who the firm is.
const SHARED_HOST = /(^|\.)(facebook|instagram|linkedin|x|twitter|youtube|google|avvo|justia|findlaw|lawyers|martindale|superlawyers|yelp|linktr|wixsite|weebly|wordpress|square|godaddysites|business)\.[a-z.]+$/;
const host = (u) => { try { const h = new URL(u).hostname.toLowerCase().replace(/^www\./, ''); return SHARED_HOST.test(h) ? '' : h; } catch { return ''; } };
const profiles = (o) => Object.entries(o && typeof o === 'object' ? o : {}).filter(([, v]) => typeof v === 'string' && v).map(([k, v]) => `${k} ${v.toLowerCase().replace(/\/+$/, '')}`);
export function sameFirm(a, b) {
  if (host(a.website) && host(a.website) === host(b.website)) return true;
  const mine = new Set(profiles(a.social));
  if (!profiles(b.social).some((x) => mine.has(x))) return false;
  const [x, y] = [words(a.name), words(b.name)];
  return x.length > 0 && x.join(' ') === y.join(' ') && (x.length > 1 || a.state === b.state);
}
// morganmorgan-al, morganmorgan-al-2 -> morganmorgan
export const handleBase = (slug) => { const m = String(slug).match(/^(.+)-([a-z]{2})(?:-\d+)?$/); return m && isState(m[2].toUpperCase()) ? m[1] : String(slug); };
const doorOf = (o) => { const a = String(o.address || '').toLowerCase(); const m = a.match(/\d+[a-z]?\s+\S+/); return m ? `${m[0]} ${String(o.city || '').toLowerCase()}` : ''; };

// "906 Convent Ave, Pascagoula, MS 39567" -> street, city and state code; anything it cannot read stays whole.
const ADDRESS = new RegExp(`^(.*?),\\s*([^,]+?),?\\s+([A-Z]{2}|${Object.values(STATES).join('|')})\\.?(?:,?\\s+\\d{5}(?:-\\d{4})?)?$`, 'i');
export function splitAddress(raw) {
  const text = String(raw || '').trim().replace(/,?\s*(USA|United States)\.?$/i, '');
  const m = text.match(ADDRESS);
  if (!m) return { street: text, city: '', state: '' };
  const st = m[3].trim(), code = STATES[st.toUpperCase()] ? st.toUpperCase() : Object.keys(STATES).find((k) => STATES[k].toLowerCase() === st.toLowerCase());
  return code ? { street: m[1].trim(), city: m[2].trim(), state: code } : { street: text, city: '', state: '' };
}

// What the search boxes need to draw ONE row per firm, with its offices under it (suggest.js, lawdb-map.js). The same rule as the Locations card (sameFirm within one handle, or linked by hand).
// rows: [{ slug, name, city, state, address, website, featured, social, offices }], links: [{ main, location }].
// Map: main listing -> { of: [{ c: city, p: state, a: address of the page, s?: slug of its own listing }] } when it has two offices or more; its other listings -> { om: slug of the main one }.
export function officesForSearch(rows, links = []) {
  const at = new Map(rows.map((r) => [r.slug, r])), up = new Map(), mains = new Set(links.map((l) => l.main)), out = new Map();
  const root = (s) => { while (up.has(s)) s = up.get(s); return s; };
  const join = (a, b) => { const x = root(a), y = root(b); if (x !== y && at.has(a) && at.has(b)) up.set(x, y); };
  const byBase = new Map();
  for (const r of rows) { const k = handleBase(r.slug); if (!byBase.has(k)) byBase.set(k, []); byBase.get(k).push(r); }
  for (const set of byBase.values()) for (let i = 1; i < set.length; i++) for (let j = 0; j < i; j++) if (root(set[i].slug) !== root(set[j].slug) && sameFirm(set[i], set[j])) join(set[i].slug, set[j].slug);
  for (const l of links) join(l.location, l.main);
  const groups = new Map();
  for (const r of rows) { const k = root(r.slug); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
  for (const set of groups.values()) {
    const own = (r) => (Array.isArray(r.offices) ? r.offices : []).filter((o) => o && typeof o.address === 'string' && o.address.trim());
    if (set.length < 2 && !own(set[0]).length) continue;
    // the main listing: the one the others are linked to, then a Featured one, then the one whose address is the plain handle (morganmorgan before morganmorgan-al)
    set.sort((a, b) => (mains.has(b.slug) - mains.has(a.slug)) || (!!b.featured - !!a.featured) || ((handleBase(b.slug) === b.slug) - (handleBase(a.slug) === a.slug)) || (a.slug < b.slug ? -1 : 1));
    const main = set[0], doors = new Set(), list = [];
    const add = (o, x) => { const d = doorOf(o); if (d && doors.has(d)) return; if (d) doors.add(d); list.push(x); };
    for (const r of set) add(r, { c: r.city, p: r.state, a: r.slug, s: r.slug, street: splitAddress(r.address).street });
    for (const r of set) for (const o of own(r).slice(0, 25)) {
      const to = splitAddress(o.address), c = o.name || to.city;
      if (c) add({ address: o.address, city: to.city }, { c, p: to.state, a: `${r.slug}#locations`, street: to.street });
    }
    for (const r of set.slice(1)) out.set(r.slug, { om: main.slug });
    if (list.length < 2) continue;
    const count = {}; for (const o of list) { const k = `${o.c}|${o.p}`; count[k] = (count[k] || 0) + 1; }
    out.set(main.slug, { of: list.map(({ street, ...o }) => ({ ...o, c: count[`${o.c}|${o.p}`] > 1 && street ? `${o.c} (${street.split(',')[0]})` : o.c })) }); // two offices in one town: the street says which
  }
  return out;
}
export async function searchOffices(env) {
  const [rows, links] = await Promise.all([
    env.DB.prepare(`SELECT ${OFFICE_COLS}, featured, json_extract(data, '$.offices') AS offices FROM firms WHERE status = 'live' ORDER BY rowid`).all(),
    env.DB.prepare('SELECT location_slug AS location, main_slug AS main FROM firm_locations').all(),
  ]);
  return officesForSearch(rows.results.map((r) => ({ ...readOffice(r), offices: r.offices ? JSON.parse(r.offices) : null })), links.results);
}

const OFFICE_COLS = "slug, name, city, state, json_extract(data, '$.address') AS address, json_extract(data, '$.phone') AS phone, json_extract(data, '$.website') AS website, json_extract(data, '$.social') AS social, json_extract(data, '$.lat') AS lat, json_extract(data, '$.lng') AS lng, json_extract(data, '$.approxCoords') AS approxCoords";
const readOffice = (r) => { let social = null; try { social = JSON.parse(r.social || 'null'); } catch { /* none */ } return { ...r, social }; };

// The other LIVE pages of the same firm, for the Locations card on each page: the ones linked by hand (firm_locations) and the ones found by sameFirm.
// Only linked pages share a Featured plan; a page found here is shown, nothing more. `main` marks the main listing of linked pages.
export async function siblingsOf(env, slug) {
  const main = await mainOf(env, slug);
  const root = main ? main.slug : slug;
  const linked = (await env.DB.prepare('SELECT location_slug AS slug FROM firm_locations WHERE main_slug = ?').bind(root).all()).results.map((r) => r.slug);
  const hand = new Set(linked.length ? [root, ...linked] : []);
  const base = handleBase(slug);
  // '.' comes right after '-', so this range is the handle and everything that starts with "handle-": the primary key answers it without reading the table.
  // (+status keeps SQLite on that range instead of the index of every live firm.)
  const { results } = await env.DB.prepare(
    `SELECT ${OFFICE_COLS} FROM firms WHERE slug >= ?1 AND slug < ?1 || '.' AND +status = 'live' AND (slug = ?1 OR slug GLOB ?1 || '-[a-z][a-z]' OR slug GLOB ?1 || '-[a-z][a-z]-[0-9]*') LIMIT 100`
  ).bind(base).all();
  const all = results.map(readOffice);
  const missing = [...hand].filter((s) => !all.some((r) => r.slug === s)).slice(0, 60);
  if (missing.length) all.push(...(await env.DB.prepare(`SELECT ${OFFICE_COLS} FROM firms WHERE +status = 'live' AND slug IN (${missing.map(() => '?').join(',')})`).bind(...missing).all()).results.map(readOffice));
  const me = all.find((r) => r.slug === slug);
  // everyone connected to this page, directly or through another office
  const group = all.filter((r) => r.slug === slug || hand.has(r.slug));
  for (let i = 0; i < group.length; i++) for (const r of all) if (!group.includes(r) && sameFirm(group[i], r)) group.push(r);
  // two pages at one address are a duplicate listing, not two offices
  const doors = new Set(me ? [doorOf(me)].filter(Boolean) : []);
  return group.filter((r) => {
    if (r.slug === slug) return false;
    const d = doorOf(r); if (d && doors.has(d) && !hand.has(r.slug)) return false;
    doors.add(d); return true;
  }).map(({ social, ...r }) => ({ ...r, main: hand.size > 0 && r.slug === root }))
    .sort((a, b) => (b.main - a.main) || String(a.state).localeCompare(b.state) || String(a.city).localeCompare(b.city) || (a.slug < b.slug ? -1 : 1));
}

async function writeFeatured(env, slug, value, actor, why) {
  const row = await env.DB.prepare('SELECT data FROM firms WHERE slug = ?').bind(slug).first();
  if (!row) return false;
  const firm = JSON.parse(row.data);
  if (!!firm.featured === value) return false;
  firm.featured = value;
  await env.DB.prepare("UPDATE firms SET data = ?, featured = ?, updated_at = datetime('now') WHERE slug = ?").bind(JSON.stringify(firm), value ? 1 : 0, slug).run();
  await audit(env, actor, 'firm.featured', 'firm', slug, { featured: value, why });
  return true;
}

// Copies the main listing's Featured flag to all of its locations. Does nothing for a firm with no locations.
export async function syncLocationFeatured(env, mainSlug, actor, why) {
  const main = await env.DB.prepare('SELECT featured FROM firms WHERE slug = ?').bind(mainSlug).first();
  if (!main) return 0;
  const { results } = await env.DB.prepare('SELECT location_slug AS slug FROM firm_locations WHERE main_slug = ?').bind(mainSlug).all();
  let n = 0;
  for (const r of results) if (await writeFeatured(env, r.slug, !!main.featured, actor, `follows ${mainSlug}${why ? ': ' + why : ''}`)) n++;
  return n;
}

// Admin: make an existing listing an office page of another firm.
export async function linkLocation(env, admin, locationSlug, rawMain) {
  const mainSlug = cleanSlug(rawMain);
  if (mainSlug === locationSlug) throw new HttpError(422, 'A listing cannot be an office of itself. Enter the address of the firm\'s main listing.');
  const [loc, main] = await Promise.all([
    env.DB.prepare('SELECT slug, name FROM firms WHERE slug = ?').bind(locationSlug).first(),
    env.DB.prepare('SELECT slug, name FROM firms WHERE slug = ?').bind(mainSlug).first(),
  ]);
  if (!loc) throw new HttpError(404, 'Firm not found');
  if (!main) throw new HttpError(404, `There is no listing at /${mainSlug}. Enter the address of the firm's main listing.`);
  const current = await mainOf(env, locationSlug);
  if (current) {
    if (current.slug === mainSlug) return { slug: locationSlug, main: mainSlug, unchanged: true };
    throw new HttpError(409, `This listing is already an office of ${current.name}. Unlink it first.`);
  }
  const outer = await mainOf(env, mainSlug);
  if (outer) throw new HttpError(409, `${main.name} is itself an office of ${outer.name}. Use that firm's main listing.`);
  if ((await locationsOf(env, locationSlug)).length) throw new HttpError(409, 'This listing has office pages of its own. Unlink them first.');
  if (await env.DB.prepare("SELECT 1 FROM firm_subscriptions WHERE firm_slug = ? AND status IN ('active', 'past_due')").bind(locationSlug).first()) {
    throw new HttpError(409, 'This listing has its own paid Featured plan. Cancel or move that payment first, so the firm does not pay twice.');
  }
  if (await env.DB.prepare("SELECT 1 FROM firm_trials WHERE firm_slug = ? AND status = 'active'").bind(locationSlug).first()) {
    throw new HttpError(409, 'This listing is in its own free month. End that first, so it does not switch Featured off by itself later.');
  }
  await env.DB.prepare('INSERT INTO firm_locations (location_slug, main_slug, created_by) VALUES (?, ?, ?)').bind(locationSlug, mainSlug, admin?.id ?? null).run();
  await syncLocationFeatured(env, mainSlug, admin, 'linked');
  await audit(env, admin, 'firm.location_link', 'firm', locationSlug, { main: mainSlug, name: loc.name });
  return { slug: locationSlug, main: mainSlug };
}

// Admin: the office becomes an ordinary listing again, Featured only if it pays for itself.
export async function unlinkLocation(env, admin, locationSlug) {
  const current = await mainOf(env, locationSlug);
  if (!current) throw new HttpError(404, 'This listing is not an office of another firm.');
  await env.DB.prepare('DELETE FROM firm_locations WHERE location_slug = ?').bind(locationSlug).run();
  const own = await env.DB.prepare("SELECT 1 FROM firm_subscriptions WHERE firm_slug = ? AND status IN ('active', 'past_due')").bind(locationSlug).first();
  await writeFeatured(env, locationSlug, !!own, admin, `unlinked from ${current.slug}`);
  await audit(env, admin, 'firm.location_unlink', 'firm', locationSlug, { main: current.slug });
  return { slug: locationSlug };
}
