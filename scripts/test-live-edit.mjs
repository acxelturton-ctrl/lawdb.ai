// Tests for the owner dashboard (sidebar, Get started list) and the live profile editor: the Worker route, the page the editor shows, and what the screens must never do.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { withEditor, livePreview } from '../src/routes/live-edit.js';
import { renderFirmPage } from '../src/render/firm-page.js';
import { tabsFor } from '../src/render/firm-tabs.js';

const LS = String.fromCharCode(0x2028); // a line separator: legal in JSON, but it ends a line inside a script
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('PASS ', m); };
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const worker = read('src/worker.js'), acc = read('account/account.js'), dash = read('account/dashboard.js'), editor = read('account/live-editor.js'), frame = read('account/live-frame.js'), route = read('src/routes/live-edit.js');

// ---- the Worker route
ok(/route\('GET', '\/api\/account\/firms\/:slug\/live-preview', livePreview\)/.test(worker), 'the Worker serves the live preview at /api/account/firms/:slug/live-preview');
ok(/status = 'approved'/.test(route) && /requireUser/.test(route) && /403/.test(route), 'only an approved owner of that exact firm can open it');
const denied = await livePreview({ env: { DB: { prepare: () => ({ bind: () => ({ first: async () => null, all: async () => ({ results: [] }) }) }) } }, request: new Request('https://lawdb.ai/x'), params: { slug: 'a' }, url: new URL('https://lawdb.ai/x') }).then(() => 0, (e) => e.status || 0);
ok(denied === 401, 'someone who is not signed in is refused');

// ---- the page the editor shows
const firm = { slug: 'acme-law', name: 'Acme Law', city: 'Tampa', state: 'FL', phone: '(813) 555-0100', website: 'https://acme.example', address: '1 Main St, Tampa, FL', about: 'We help families.', tags: ['Family Law'] };
const html = renderFirmPage({ firm, hours: null, images: [], tab: 'overview', tabs: tabsFor(firm, 0, 0, 0), allPosts: [], lawyers: [], jobs: [], posts: [], nearby: [], locations: [], stats: null, verified: null, origin: 'https://lawdb.ai' });
ok(/rel="canonical"/.test(html), 'the public page has a canonical address (so the test below proves it is taken out)');
const page = withEditor(html.replace('</head>', '<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-1" crossorigin="anonymous"></script></head>'), { slug: 'acme-law', featured: false, firm: { name: '</script><b>x', about: 'a' + LS + 'b', tags: [] } });
ok(/<script src="\/account\/live-frame\.js"><\/script>\n<\/body>/.test(page) && /<link rel="stylesheet" href="\/account\/live-frame\.css">/.test(page), 'the editing script and stylesheet are added to the page');
ok(/<meta name="robots" content="noindex,nofollow">/.test(page) && !/rel="canonical"/.test(page) && !/pagead2/.test(page), 'the page is kept out of search, has no canonical address and loads no advertising');
ok(/navigator\.sendBeacon=function\(\)\{return true\}/.test(page), 'nothing done while editing counts as a visit');
ok(!/<\/script><b>x/.test(page.slice(page.indexOf('window.LW_EDIT'))) && /\\u003c\/script>\\u003cb>x/.test(page) && !page.slice(page.indexOf('window.LW_EDIT')).includes(LS), 'the data handed to the script cannot close the script tag');
ok(/class="li-name"|class="li-name /.test(page) && /pa-wrap/.test(page) && /pf-meta/.test(page) && /li-cover/.test(page) && /li-logo/.test(page), 'the page still has every part the editor makes editable (name, practice areas, contact details, cover, logo)');

// ---- the screens
ok(/\.\.\.\s*if \(location\.hash\.split\('\/'\)\[2\] !== 'classic'\)|location\.hash\.split\('\/'\)\[2\] !== 'classic'\) return liveEditor/.test(acc) && /Edit on the page/.test(acc), 'editing opens the page editor, and the old form is still at #edit/<firm>/classic');
ok(/link\('dashboard', 'Dashboard', 'home'\)/.test(acc) && /class: 'dx-side'/.test(acc) && /name === 'firms' \|\| name === 'edit' \|\| name === 'setup' \? 'firms' : 'dashboard'/.test(acc), 'the sidebar has a Dashboard, and it is where the account opens');
ok(/Get started/.test(dash) && /Find or add your firm/.test(dash) && /Start your free month/.test(dash), 'someone who has just signed up sees a short Get started list');
const strip = (s) => s.replace(/\/\/.*$/gm, '');
ok(![dash, editor].some((s) => /innerHTML|insertAdjacentHTML|outerHTML/.test(strip(s))) && !/innerHTML/.test(strip(frame)), 'the screens never insert HTML');
ok(![dash, editor].some((s) => /setAttribute\('style'|\bstyle\s*:\s*['"]/.test(strip(s))), 'the screens set no style attribute (the page\'s security policy refuses them)');
ok(/e\.origin !== location\.origin \|\| e\.source !== frame\.contentWindow/.test(editor) && /e\.origin !== ORIGIN \|\| e\.source !== window\.parent/.test(frame), 'messages are only taken from this site\'s own frame and dashboard');
for (const f of ['account/dash.css', 'account/live-editor.css', 'account/live-frame.css']) ok(!/#(fffdf8|f4ecd8|f7f1e0|ece6d3)\b/i.test(read(f)), `${f} has no cream`);
ok(/dash\.css/.test(read('account/index.html')) && /live-editor\.css/.test(read('account/index.html')), 'the account page loads the dashboard and editor styles');
console.log(`live edit: ${n} checks passed`);
