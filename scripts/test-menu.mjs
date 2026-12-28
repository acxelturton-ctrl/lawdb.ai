// The menu is the same on every page, in the owner's order, for the desktop header and the hamburger menu:  node --no-warnings scripts/test-menu.mjs
import { readFileSync, readdirSync } from 'node:fs';
let bad = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) bad++; };
const TOP = 'Find Your Lawyer|List Your Firm|Get Featured|Marketplace|LawDB News';
const ALL = `${TOP}|Apply for Jobs|New listed firms|Book a Call|About Us|Contact Us`;
const names = (h) => [...h.matchAll(/<a [^>]*>([^<]+)<\/a>/g)].map((m) => m[1]);
const pages = [...readdirSync('.').filter((f) => f.endsWith('.html')), 'account/index.html', 'scripts/case-page.shell.html', 'src/render/firm-chunks.generated.js'].map((f) => [f, readFileSync(f, 'utf8').replaceAll('\\"', '"').replaceAll('\\n', '\n')]);
const nav = pages.map(([f, h]) => [f, (h.match(/<nav class="desktop-nav"[^>]*>(.*?)<\/nav>/) || [])[1]]).filter(([, n]) => n);
const wrong = nav.filter(([f, n]) => names(n).join('|') !== `${TOP}|${f === 'account/index.html' ? 'Join now|Sign in' : f === 'index.html' ? 'Book a Call' : 'Sign in|Book a Call'}`);
ok(nav.length >= 25 && !wrong.length, `the desktop menu is the same on ${nav.length} pages ${wrong.map((w) => w[0]).join()}`);
const drawers = pages.map(([f, h]) => [f, (h.match(/<button class="menu-close"[\s\S]*?(?=<a class="menu-cta")/) || [])[0]]).filter(([, n]) => n);
const off = drawers.filter(([, n]) => names(n).join('|') !== ALL);
ok(drawers.length >= 27 && !off.length, `and so is the hamburger menu, on ${drawers.length} pages ${off.map((w) => w[0]).join()}`);
ok(pages.every(([, h]) => !/nav-ai/.test(h) && !/book-a-call"[^>]*>Request a Consultation/.test(h)), 'LawDB AI is the round button only, and a call with LawDB is "Book a Call" everywhere (Request a consultation is for a firm)');
if (bad) { console.error(`${bad} failed`); process.exit(1); }
