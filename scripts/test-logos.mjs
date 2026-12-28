// Firm logos are shown whole on their own colour, and the site's own logo is the same everywhere:  node --no-warnings scripts/test-logos.mjs
import { readFileSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';
import vm from 'node:vm';
import { logoLook, logoKey, CHARCOAL } from '../src/lib/logo-look.js';
import { LOGO_COLORS, COVER_COLORS } from '../src/lib/logo-colors.generated.js';
import { renderFirmPage } from '../src/render/firm-page.js';
import { serveImage } from '../src/routes/images.js';

let failed = 0; const ok = (c, m) => { console.log(c ? 'ok   ' : 'FAIL ', m); if (!c) failed++; };
const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

// ---- the look
ok(JSON.stringify(JSON.parse(read('logo-bg.json'))) === JSON.stringify(LOGO_COLORS), 'the browser and the Worker use the same list');
ok(Object.values(LOGO_COLORS).every((v) => v === 1 || /^[0-9a-f]{6}$/.test(v)) && Object.keys(LOGO_COLORS).length > 500, 'every entry is charcoal (1) or a colour');
const URL1 = 'https://firm.example/a%20logo.png'; LOGO_COLORS[logoKey(URL1)] = '102030'; LOGO_COLORS[logoKey('https://firm.example/white.png')] = 1;
ok(logoLook({ logoUrl: URL1 }).bg === '#102030' && logoLook({ logoUrl: URL1 }).full, 'a logo with its own background fills the badge in that colour');
ok(logoLook({ logoUrl: 'https://firm.example/white.png' }).bg === CHARCOAL && !logoLook({ logoUrl: 'https://firm.example/white.png' }).full, 'a white drawing goes on charcoal');
ok(logoLook({ logoUrl: 'https://firm.example/other.png' }).bg === '' && logoLook({}).bg === '' && logoLook({ logoUrl: '%%%' }).bg === '', 'anything else stays on white');
ok(logoLook({ logoBg: '#aabbcc', logoUrl: 'https://firm.example/white.png' }).bg === '#aabbcc' && logoLook({ logoBg: 'red;x' }).bg === '', 'a colour saved on the firm wins, and only a real colour is used');
const firm = { slug: 'acme', name: 'Acme Law', city: 'Miami', state: 'FL', address: '1 Bay St, Miami, FL 33131', about: 'We help. '.repeat(40), type: 'logo', logoUrl: URL1 };
const html = renderFirmPage({ firm, hours: null });
ok(/li-logo li-logo-full" style="background:#102030"/.test(html) && /<\/svg><img src="https:\/\/firm\.example\/a%20logo\.png"[^>]*onerror="this\.remove\(\)"/.test(html), 'the profile draws it, over the initials');
// a cover that is only a logo on one colour is never cut off
{
  const cover = 'https://firm.example/social-card.png'; COVER_COLORS[logoKey(cover)] = 'ffffff';
  const near = { slug: 'next', name: 'Next Law', city: 'Miami', state: 'FL', lat: 25.77, lng: -80.19, heroImage: cover };
  const page = renderFirmPage({ firm: { ...firm, lat: 25.76, lng: -80.19, heroImage: cover }, hours: null, nearby: [near] });
  ok(/li-cover whole" style="background:#ffffff"/.test(page) && /lc-cover whole" style="background:#ffffff"/.test(page) && /pmc-img whole" style="background:#ffffff"/.test(page), 'a cover that is a flat graphic is shown whole on its own colour, on the profile, the cards and the map');
  ok(!/li-cover whole|lc-cover whole/.test(renderFirmPage({ firm: { ...firm, heroImage: 'https://firm.example/photo.jpg' }, hours: null, nearby: [] })), 'a photo still fills the cover');
  ok(Object.values(COVER_COLORS).every((v) => /^[0-9a-f]{6}$/.test(v)), 'every cover colour is a colour');
}
const css = read('site.css');
ok(/li-logo-full img\{ padding:0; object-fit:contain; \}/.test(css), 'and never crops it');

// ---- the same thing in the browser (site.js), with a pretend page
{
  const js = read('site.js'), code = js.slice(js.indexOf('/* Firm logos, wherever'));
  const run = async ({ src, list, origin = 'https://lawdb.ai', pixels }) => {
    const cls = (c) => ({ contains: (x) => c.split(' ').includes(x) });
    const box = { style: {}, classList: cls('hj-logo'), parentNode: { className: '' } };
    const img = { tagName: 'IMG', src, naturalWidth: 4, naturalHeight: 4, complete: true, style: {}, at: {}, closest: () => box, getAttribute(k) { return this.at[k]; }, setAttribute(k, v) { this.at[k] = v; } };
    const doc = { images: [img], addEventListener() {}, createElement: () => ({ getContext: () => ({ drawImage() {}, getImageData: (x, y, w, h) => ({ data: Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) => pixels[i % 4]) }) }) }) };
    vm.runInNewContext(code, { document: doc, location: { origin }, URL, Math, Array, Uint8ClampedArray, fetch: async () => ({ json: async () => list }) });
    await new Promise((r) => setTimeout(r, 5));
    return { box: box.style.background, pad: img.style.padding };
  };
  const remote = await run({ src: 'https://firm.example/a%20logo.png', list: { [logoKey(URL1)]: '102030' } });
  ok(remote.box === '#102030' && remote.pad === '0', 'the browser finds the same address in the list');
  ok((await run({ src: 'https://firm.example/x.png', list: {} })).box === undefined, 'an address that is not in it is left alone');
  const navy = await run({ src: 'https://lawdb.ai/img/' + 'a'.repeat(24), pixels: [16, 32, 64, 255] });
  ok(navy.box === '#102040' && navy.pad === '0', 'an uploaded logo is read in the browser: its own navy, edge to edge');
  ok((await run({ src: 'https://lawdb.ai/img/' + 'b'.repeat(24), pixels: [255, 255, 255, 255] })).box === undefined, 'a white one stays on white');
}

// ---- the site's own logo
const files = execSync("git ls-files -co --exclude-standard '*.html' 'account/*' 'src/render/*.js'", { cwd: new URL('..', import.meta.url), encoding: 'utf8' }).split('\n').filter((f) => f && existsSync(new URL('../' + f, import.meta.url)));
ok(!files.some((f) => /class=\\?"wordmark/.test(read(f))), 'no page still spells the old wordmark');
ok(files.filter((f) => /images\/logo\.svg/.test(read(f))).length >= 25 && files.filter((f) => /images\/logo-dark\.svg/.test(read(f))).length >= 25, 'the header and the dark footer use the new logo');
ok(['images/logo.svg', 'images/logo-dark.svg', 'images/logo-icon.svg', 'images/badges/lawdb-badge-light.svg', 'images/badges/lawdb-badge-dark.svg', 'images/badges/lawdb-badge-seal.svg', 'images/logo-icon-dark.svg'].every((f) => /fill="#17294d" d="M48 13\.5L53 20\.7/.test(read(f))), 'with the navy star');
const band = (f) => (read(f).match(/fill="(#[0-9a-f]{6})" d="M12 31A/) || [])[1];
ok(['images/logo.svg', 'images/logo-icon.svg', 'images/badges/lawdb-badge-light.svg'].every((f) => band(f) === '#17294d') && ['images/logo-dark.svg', 'images/logo-icon-dark.svg', 'images/badges/lawdb-badge-dark.svg', 'images/badges/lawdb-badge-seal.svg'].every((f) => band(f) === '#ffffff'), 'a navy band on light backgrounds, a white one on dark');
ok(/dx-brand[^\n]*logo-icon-dark\.svg/.test(read('account/account.js')) && /logo-icon-dark\.svg/.test(read('admin/admin.js')), 'the dark dashboard and admin bars use the one for dark backgrounds');

// ---- a picture that came with the site
{
  const id = 'c'.repeat(24), env = { PUBLIC_CACHE_TTL: 0, IMAGES: { get: async () => null }, ASSETS: { fetch: async (r) => (new URL(r.url).pathname === `/images/uploads/${id}.jpg` ? new Response('pic') : new Response('no', { status: 404 })) } };
  const db = (row) => ({ prepare: (sql) => ({ bind: () => ({ first: async () => (/FROM lawyers/.test(sql) ? row : null) }) }) });
  const get = (row, x = id) => serveImage({ request: new Request('https://lawdb.ai/img/' + x), env: { ...env, DB: db(row) }, ctx: {} });
  const r = await get({ photo_type: 'image/jpeg' });
  ok(r.status === 200 && r.headers.get('content-type') === 'image/jpeg' && await r.text() === 'pic', 'an approved photo that is not in storage is read from images/uploads');
  ok((await get(null)).status === 404 && (await get({ photo_type: 'image/jpeg' }, 'd'.repeat(24))).status === 404, 'not without an approved row, and a missing file is a 404');
}
if (failed) { console.log(`${failed} FAILED`); process.exit(1); }
console.log('logos: all checks passed');
