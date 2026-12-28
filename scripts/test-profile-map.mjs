// The map on a firm's profile (firm-map.js, the Location card in src/render/firm-page.js, site.css):  node --no-warnings scripts/test-profile-map.mjs
//   this firm's rating pill and up to three of the nearest firms, a card along the bottom with the picture, name, rating, kind of firm and "Open · Closes 5 PM", and one tap
//   anywhere on it to the firm's city page with the firm selected (?firm=<slug>, which the city page reads). A firm with no usable city sends the tap to the Find page (/find-lawyers?firm=<slug>), which opens the map on the firm.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { renderFirmPage } from '../src/render/firm-page.js';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };

// ---- /firm-map.js is a plain browser script: run it the way a browser does, with a `module` to hand its functions to
const src = readFileSync('firm-map.js', 'utf8');
const box = { module: { exports: {} }, Intl, Date, Number, Object, Array, JSON, encodeURIComponent, Promise };
vm.runInNewContext(src, box, { filename: 'firm-map.js' });
const M = box.module.exports;

ok(M.t12(540) === '9 AM' && M.t12(570) === '9:30 AM' && M.t12(0) === '12 AM' && M.t12(720) === '12 PM' && M.t12(1020) === '5 PM' && M.t12(1425) === '11:45 PM', 'times are drawn as 9 AM, 9:30 AM, 12 PM, 5 PM');
const WEEK = { 1: [[540, 1020]], 2: [[540, 1020]], 3: [[540, 1020]], 4: [[540, 1020]], 5: [[540, 1020]] };
const at = (iso, hours = WEEK, tz = 'America/New_York') => M.openLabel(hours, tz, new Date(iso));
// 2 December 2026 is a Wednesday; Miami is on standard time (UTC-5)
const wed2pm = '2026-12-02T19:00:00Z', wed8am = '2026-12-02T13:00:00Z', wed6pm = '2026-12-02T23:00:00Z', fri6pm = '2026-12-04T23:00:00Z', sat2pm = '2026-12-05T19:00:00Z';
const r1 = at(wed2pm), r2 = at(wed8am), r3 = at(wed6pm), r4 = at(fri6pm), r5 = at(sat2pm);
ok(r1.open === true && r1.text === 'Closes 5 PM', 'Wednesday 2 PM: Open, closes 5 PM');
ok(r2.open === false && r2.text === 'Opens 9 AM', 'Wednesday 8 AM: closed, opens 9 AM today');
ok(r3.open === false && r3.text === 'Opens tomorrow 9 AM', 'Wednesday 6 PM: closed, opens tomorrow 9 AM');
ok(r4.text === 'Opens Monday 9 AM' && r5.text === 'Opens Monday 9 AM', 'Friday evening and Saturday: opens Monday 9 AM');
ok(at('2026-12-02T17:00:00Z', WEEK, 'America/Los_Angeles').text === 'Closes 5 PM' && at('2026-12-02T01:30:00Z', WEEK, 'America/Los_Angeles').open === false, "the firm's own time zone is used (9 AM in Vancouver is 12 noon in Miami)");
const split = { 3: [[540, 720], [780, 1020]] };
ok(at('2026-12-02T17:30:00Z', split).text === 'Opens 1 PM' && at('2026-12-02T15:00:00Z', split).text === 'Closes 12 PM', 'a lunch break: closed until the afternoon hours begin');
ok(at(wed2pm, {}) === null && at(wed2pm, null) === null && at(wed2pm, { 3: [] }) === null && M.openLabel(WEEK, 'Not/AZone', new Date(wed2pm)) === null, 'no hours, or a time zone it does not know: nothing is said');
ok(M.withFirm('/florida/miami', 'acme-law-llp') === '/florida/miami?firm=acme-law-llp' && M.withFirm('/x/', 'a b&c') === '/x/?firm=a%20b%26c', 'the firm to select is added to the city page address, encoded');
ok(!/innerHTML|insertAdjacentHTML|document\.write|eval\(/.test(src) && /interactive: false/.test(src) && /pointerdown/.test(src) && /maplibregl-ctrl/.test(src), 'firm-map.js puts nothing in as HTML, keeps the map still, adds ?firm= only just before a tap, and ignores taps on the map credit');

// ---- where the map looks: this firm is always in the middle
{
  const size = { w: 356, h: 330, top: 52, bottom: 221, btn: 180 }, me = { lat: 43.65, lng: -79.38, n: 'Foo Law' };
  const at = (dLat, dLng, o = {}) => ({ lat: me.lat + dLat, lng: me.lng + dLng, n: 'x', ...o });
  const alone = M.layout(me, [], size), east = M.layout(me, [at(0, 0.008), at(0.001, 0.009), at(-0.001, 0.0085)], size);
  ok(alone.y === 137 && east.y === alone.y && alone.zoom === 14, 'the firm sits halfway between the button and the card, whether or not it has neighbours');
  ok(M.layout({ ...me, f: 1 }, [], size).y === 137 + 23, "a Featured firm's teardrop has its point lower, so the pin itself is in the middle");
  ok(east.show.length >= 1 && east.zoom <= 15 && east.zoom >= 13, 'neighbours all on one side are shown by zooming, not by moving the firm');
  ok(M.layout(me, [at(0, 0.00001)], size).show.length === 0, 'a neighbour in the same building is left out rather than drawn on top of the firm');
  ok(M.layout(me, [at(0, 0.0195)], size).zoom < 13 && M.layout(me, [at(0, 0.0195)], size).show.length === 1, 'the map goes further out than 13 only when it would show no neighbour otherwise');
  ok(M.layout(me, [at(0, 0.06)], size).show.length === 0 && M.layout(me, [at(0, 0.06)], size).zoom === 14, 'a neighbour too far away to fit never pulls the map: the firm is shown alone');
  const many = M.layout(me, [at(0.002, 0.004), at(-0.0015, 0.005), at(0.001, -0.005), at(-0.001, -0.007), at(0, 0.009)], size);
  ok(many.show.length <= 3, 'three neighbours at the most');
  ok(!/fitBounds/.test(src.slice(src.indexOf('function start('), src.indexOf('function startOffices('))), 'the profile map no longer fits a group of firms (only the map of one firm\'s own offices does)');
}

// ---- the page
const base = { name: 'Acme Law LLP', slug: 'acme-law-llp', city: 'Miami', state: 'FL', address: '350 Bay St, Miami, ON', phone: '+14165551234', lat: 43.6486, lng: -79.3756, rating: 4.8, count: 2550, tags: ['Employment Law', 'Disability Claims'], caseTypes: ['employment'], about: 'We act for employees across Florida. '.repeat(10) };
const mk = (o) => ({ name: o.slug, city: 'Miami', state: 'FL', rating: 4.5, count: 10, ...o });
const nearby = [
  mk({ slug: 'a-close', name: 'A Close', lat: 43.6490, lng: -79.3740 }), mk({ slug: 'b-close', name: 'B Close', lat: 43.6500, lng: -79.3800, rating: 0, count: 0 }),
  mk({ slug: 'c-close', name: 'C Close', lat: 43.6470, lng: -79.3700 }), mk({ slug: 'd-close', name: 'D Close', lat: 43.6600, lng: -79.3600 }),
  mk({ slug: 'e-far', name: 'E Far', lat: 43.9, lng: -79.5 }), mk({ slug: 'f-approx', name: 'F Approx', lat: 43.6487, lng: -79.3757, approxCoords: true }), mk({ slug: 'g-nopos', name: 'G Nopos' }),
];
const hours = { 1: [['09:00', '17:00']], 2: [['09:00', '17:00']], 3: [['09:00', '17:00']], 4: [['09:00', '17:00']], 5: [['09:00', '17:00']] };
const html = renderFirmPage({ firm: base, hours, nearby });
const data = JSON.parse((html.match(/<script type="application\/json" id="pfMapData">([^<]*)<\/script>/) || [])[1] || 'null');
ok(html.includes('id="pfMap"') && html.includes('id="firmMap"') && html.includes('<script src="/firm-map.js?v=5" defer></script>') && data, 'a profile with a position has the map, its data block and /firm-map.js');
ok(data.pins.length === 5 && data.pins[0].s === 'acme-law-llp' && data.pins[0].sel === 1 && data.pins[0].r === 4.8 && data.pins[0].h === '/florida/miami', "the first pin is this firm, with its rating and its city page");
ok(data.pins.slice(1).map((p) => p.s).join() === 'a-close,b-close,c-close,d-close', 'then the nearest firms, nearest first (not the far one, the one with approximate coordinates, or the one with no position)');
ok(data.pins[2].r === 0 && data.pins[1].r === 4.5 && data.pins[2].s === 'b-close', 'a firm with no rating has none on its pin');
ok(data.tz === 'America/New_York' && eqJson(data.hours, { 1: [[540, 1020]], 2: [[540, 1020]], 3: [[540, 1020]], 4: [[540, 1020]], 5: [[540, 1020]] }), 'the hours go in as minutes after midnight, with the firm\'s time zone');
function eqJson(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
ok(/<a class="pmc" href="\/florida\/miami" data-hub="\/florida\/miami" data-slug="acme-law-llp">/.test(html) && /<a class="pmc-expand" href="\/florida\/miami"[^>]*>[\s\S]*?<span>View on Miami map<\/span><\/a>/.test(html) && html.includes('<span class="pmc-go" aria-hidden="true">'), 'the card (with an arrow button on it) and a corner button that says "View on Miami map" are links to the Miami page');
ok(!/\?firm=/.test(html), 'the page itself has no address with ?firm= (it is added just before a tap, so search engines see one city page address, not one for every firm)');
ok(html.includes('class="pmc-name">Acme Law LLP<') && html.includes('<s>&#9733;</s> 4.8 &middot; Employment Law') && html.includes('id="pfMapSt" hidden'), 'the card shows the name, the rating, the first practice area, and an open line that /firm-map.js fills in');
ok(/<span class="pmc-img pmc-mono"[^>]*>SA<\/span>/.test(html) || /pmc-mono[^>]*>[A-Z]{1,2}<\/span>/.test(html), 'a firm with no picture gets its initials in the card');
const withLogo = renderFirmPage({ firm: { ...base, src: 'images/logos/acme.jpg' }, hours, nearby });
const withHero = renderFirmPage({ firm: { ...base, src: 'images/logos/acme.jpg', heroImage: 'img/abc123' }, hours, nearby });
const withRemote = renderFirmPage({ firm: { ...base, logoUrl: 'https://acme.com/logo.png' }, hours, nearby });
ok(/pmc-mono"[^>]*>AC<img src="[^"]*images\/logos\/acme\.jpg" alt=""[^>]*onerror="this\.remove\(\)"/.test(withLogo) && /<span class="pmc-img"><img src="[^"]*img\/abc123" alt=""/.test(withHero) && /pmc-mono"[^>]*>AC<img src="https:\/\/acme\.com\/logo\.png"[^>]*onerror="this\.remove\(\)"/.test(withRemote), 'the card picture is the cover photo, else the logo, else a logo from the firm\'s site over its initials (so a failed picture is never a blank tile)');

// a city with no page of its own: the tap leads to the LawDB map (the Find page) opened on the firm
const regina = renderFirmPage({ firm: { ...base, name: 'Prairie Legal', slug: 'prairie-legal', city: 'Nowhere', state: 'ZZ', rating: 0, count: 0, lat: 50.4452, lng: -104.6189 }, hours: null, nearby: [] });
const rdata = JSON.parse(regina.match(/id="pfMapData">([^<]*)</)[1]);
ok(!/View on Nowhere/.test(regina) && /<a class="pmc" href="\/find-lawyers" data-hub="\/find-lawyers" data-slug="prairie-legal">/.test(regina) && /<a class="pmc-expand" href="\/find-lawyers"[^>]*title="Open the LawDB map with Prairie Legal selected"[^>]*>[\s\S]*?<span>View on the map<\/span><\/a>/.test(regina) && rdata.pins.length === 1 && rdata.pins[0].h === '/find-lawyers', 'a city with no page (Nowhere) still leads somewhere: the card and the corner button ("View on the map") open the LawDB map on the firm');
ok(!/class="pmc-st"/.test(regina) || /id="pfMapSt" hidden/.test(regina), 'no hours: the open line stays hidden');

// the Find page opens on a firm (?firm=<slug>), after the deferred map scripts and the firm list are both there
const find = readFileSync(new URL('../find-lawyers.html', import.meta.url), 'utf8');
ok(/var slug = params\.get\('firm'\);/.test(find) && /Promise\.all\(\[loadFirms\(\), pageScriptsP\]\)/.test(find) && /startNear\(\{ lat: Number\(f\.lat\), lng: Number\(f\.lng\), label: f\.city \+ ', ' \+ f\.state, prov: f\.state, me: false \}, null\)/.test(find), 'the Find page opens the map on the firm named in ?firm=, as the nearest-firms view centred on it');

// every other thing it relies on
const approx = renderFirmPage({ firm: { ...base, approxCoords: true }, hours, nearby });
const nopos = renderFirmPage({ firm: { ...base, lat: undefined, lng: undefined }, hours, nearby });
ok(!approx.includes('id="pfMap"') && !nopos.includes('id="pfMap"') && approx.includes('pf-addr') && nopos.includes('pf-addr'), 'a firm with approximate or no coordinates has no map, and still has its address row');
const evil = renderFirmPage({ firm: { ...base, name: 'Evil </script><b>Law</b> "Firm"' }, hours, nearby: [mk({ slug: 'x-near', name: '</script><img src=x onerror=alert(1)>', lat: 43.6489, lng: -79.3750 })] });
const edata = (evil.match(/id="pfMapData">([\s\S]*?)<\/script>/) || [])[1];
ok(edata && !edata.includes('</script') && !edata.includes('<img') && JSON.parse(edata).pins[1].n === '</script><img src=x onerror=alert(1)>' && !evil.includes('<b>Law</b>'), 'a firm name with a closing script tag or markup cannot break out of the page (the data block and the card are escaped)');

// the style and the wiring
const css = readFileSync('site.css', 'utf8');
ok(['.pf-pin', '.pf-pin.is-sel', '.pmc', '.pmc-expand', '.pmc-go', '.pmc-name', '.pmc-st'].every((k) => css.includes(k)) && /\.pf-map \.firm-map\{[^}]*height:330px/.test(css), 'site.css styles the pins, the card, the corner button and the taller map');
ok(/\.pf-pin\{[^}]*\}/.test(css) && !/\.pf-pin\{[^}]*position:/.test(css), 'a pin does not set its own position (MapLibre positions it)');
const route = readFileSync('src/routes/firm-page.js', 'utf8');
ok(/CACHE_GENERATION = ([7-9]|[1-9]\d)/.test(route), 'the saved copies of profile pages were refreshed (cache generation)');

// the firm's name above its pin sits on an opaque white pill: with only a text shadow, the base map's own labels (a city name, a street) showed through the gaps between its letters
const nameRule = (css.match(/\.pf-pin i\{[^}]*\}/) || [''])[0];
ok(/background:#fff/.test(nameRule) && /border-radius:999px/.test(nameRule) && /padding:2px 8px/.test(nameRule) && !/text-shadow/.test(nameRule), "the name above a firm's pin is on an opaque white pill, so no map label shows through its letters");

if (bad) { console.log(`\n${bad} FAILED`); process.exit(1); }
console.log('\nprofile map checks passed');
