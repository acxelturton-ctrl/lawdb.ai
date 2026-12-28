// Every button that leads to a firm's contact form opens the form too: the script on the profile (CONTACT_JS in
// src/render/firm-page.js) is run here against a small stand-in for the page.   node --no-warnings scripts/test-contact-opens.mjs
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { renderFirmPage, CONTACT_JS } from '../src/render/firm-page.js';

let bad = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) bad++; };

function visit(address) {
  const u = new URL(address, 'https://lawdb.ai'), on = { d: {}, w: {} }, cls = new Set();
  const toggle = { textContent: 'Send message', attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } }, box = { value: '' };
  const form = { classList: { add: (c) => cls.add(c) }, querySelector: (s) => (s === '.ls-toggle' ? toggle : s === 'textarea[name=message]' ? box : null) };
  const location = { hash: u.hash, search: u.search, pathname: u.pathname };
  const document = { querySelector: (s) => (s === '.lead-slim' ? form : null), addEventListener: (t, f) => { on.d[t] = f; } };
  vm.runInNewContext(CONTACT_JS.replace(/<\/?script>/g, ''), { document, location, URLSearchParams, window: { addEventListener: (t, f) => { on.w[t] = f; } } });
  const click = (href) => { const l = new URL(href, u); on.d.click({ target: { closest: (s) => (s === 'a[href$="#contact"]' && href.endsWith('#contact') ? { pathname: l.pathname } : null) } }); };
  return { open: () => cls.has('open'), toggle, box, location, click, hash: () => on.w.hashchange() };
}

let p = visit('/foo-law');
ok(!p.open() && p.toggle.textContent === 'Send message', 'a visitor who just opens the profile sees the form closed');
p.click('#contact');
ok(p.open() && p.toggle.textContent === 'Close' && p.toggle.attrs['aria-expanded'] === 'true', 'Request a consultation opens it, and its own button says Close');
p = visit('/foo-law#contact');
ok(p.open(), 'coming from the map, a lawyer\'s page, another tab or a case page (/foo-law#contact) finds it open');
p = visit('/foo-law'); p.location.hash = '#contact'; p.hash();
ok(p.open(), 'and so does an address that changes to #contact while the page is open');
p = visit('/foo-law'); p.click('/other-firm#contact');
ok(!p.open(), "a link to another firm's form does not open this one's");
p = visit('/foo-law'); p.click('#top'); p.location.hash = '#reviews'; p.hash();
ok(!p.open(), 'no other link opens it');
p = visit('/foo-law?ask=Help%20with%20a%20will#contact');
ok(p.open() && p.box.value === 'Hello, I found your firm through LawDB AI. Help with a will', 'LawDB AI still fills in the message');

const firm = { slug: 'foo-law', handle: 'foo-law', name: 'Foo Law', city: 'Miami', state: 'FL', phone: '+13055550100', about: 'x '.repeat(60) };
const page = (o) => renderFirmPage({ firm, hours: null, images: [], articles: [], nearby: [], locations: [], origin: 'https://lawdb.ai', ...o });
const html = page({});
ok(html.includes(CONTACT_JS) && html.split('class="lead-slim"').length === 2, 'the profile has one form and the script that opens it');
const links = [...html.matchAll(/href="([^"]*#contact)"/g)].map((m) => m[1]);
ok(links.length >= 1 && links.every((h) => h === '#contact' || h === '/foo-law#contact'), `every contact link on it leads to this form (${links.length} links)`);

const css = readFileSync('site.css', 'utf8');
ok(/\.lead-slim\.open \.ls-toggle\{[^}]*background:#fff/.test(css) && /\.ls-more button\[type=submit\]\{[^}]*background:var\(--lw-gold-deep\)/.test(css), 'with the form open, Send Message is the gold button and Close is a plain one');

if (bad) { console.error(`${bad} failed`); process.exit(1); }
