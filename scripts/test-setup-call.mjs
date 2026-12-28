// The free setup call offered as the last step of listing a firm (account/setup-call.js, #setup), what is kept of it, and the short address lawdb.ai/add.
//   node --no-warnings scripts/test-setup-call.mjs
import { readFileSync } from 'node:fs';
import { decisionEmail } from '../src/lib/email.js';
import { cleanPath } from '../src/lib/redirects.js';
import { isReserved } from '../src/lib/reserved-paths.js';
import { callAtOf, callsByEmail, keepCall } from '../src/lib/setup-call.js';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };
const read = (f) => readFileSync(f, 'utf8');
const src = read('account/setup-call.js'), acc = read('account/account.js'), dash = read('account/dashboard.js'), admin = read('admin/admin.js'), css = read('account/dash.css');

// ---- the times offered
const { openDays, spread } = await import('data:text/javascript,' + encodeURIComponent(src.replace(/^import .*$/m, 'const h = () => {}, note = () => {};')));
const now = Date.parse('2027-01-04T12:00:00Z'), at = (d, hr) => new Date(Date.UTC(2027, 0, d, hr)).toISOString();
const days = openDays([at(8, 15), at(4, 11), at(5, 16), at(5, 15), at(6, 15), at(7, 15), at(11, 15)], now);
ok(days.length === 4 && days[0][1].join() === [at(5, 15), at(5, 16)].join() && !days.some(([, t]) => t.includes(at(4, 11)) || t.includes(at(11, 15))), 'the next four days with open times, in order, and nothing that has passed');
ok(openDays([], now).length === 0 && /if \(!days\.length\) return elsewhere\(/.test(src), 'with nothing open, the screen points to the full calendar');
const many = Array.from({ length: 20 }, (_, i) => i), few = spread(many);
ok(few.length === 8 && few[0] === 0 && few[7] === 19 && new Set(few).size === 8 && spread([1, 2]).length === 2, 'a long day shows eight times from morning to evening, and "More times" shows the rest');

// ---- the screen
ok(/Skip, go to my dashboard/.test(src) && /You don’t need the call to be approved/.test(src), 'the call can be skipped, and the screen says it is not needed to be approved');
ok(/we tell you what we offer and what it costs/.test(src) && !/guarantee|first page|no pitch/i.test(src), 'it says that prices may come up, and promises no results');
ok(/you agree that LawDB may contact you/.test(src) && src.includes("href: '/privacy-policy'"), 'and it carries the same small print as the Book a Call page');
ok(!/innerHTML|insertAdjacentHTML|style:/.test(src), 'nothing is inserted as HTML, and no style attribute is written (the page\'s security policy refuses them)');
ok(/d\.code === 'taken'/.test(src) && /d\.code === 'off' \|\| d\.code === 'unsure'/.test(src) && src.includes("'/book-a-call#schedule'"), 'a time that has gone, or a calendar that is down, still leaves a way to book');

// ---- where it is offered
ok((acc.match(/location\.hash = '#setup\/' \+ (firm|made)\.slug/g) || []).length === 2 && !/location\.hash = '#firms'/.test(acc), 'asking to manage a firm and adding a new one both end on it');
ok(/name === 'setup'/.test(acc) && /if \(!firm\) \{ location\.replace\('#find'\)/.test(acc), 'it is a page of its own, and without a firm it leads to the search');
ok(/\['#setup', 'Book your free setup call'\]/.test(dash) && /Your setup call: /.test(dash) && /#setup\/\$\{m\.slug\}/.test(acc), 'while a request waits, the dashboard and My firms offer the call, or show when it is');

// ---- the approval email
const base = { firmName: 'A & B Law', approved: true }, w = decisionEmail('https://lawdb.ai', { ...base, offerCall: true }), wo = decisionEmail('https://lawdb.ai', base);
ok([w.text, w.html].every((t) => t.includes('https://lawdb.ai/account/#setup')) && ![wo.text, wo.html].some((t) => t.includes('#setup')), 'the approval email offers the call only to someone who has not booked');
ok(!/#setup/.test(JSON.stringify(decisionEmail('https://lawdb.ai', { firmName: 'X', approved: false, offerCall: true }))), 'and never when a request is declined');
ok(/offerCall: !\(await callsByEmail\(env\)\)\.get\(m\.email\)/.test(read('src/routes/admin.js')), 'the approval step passes on whether they booked');

// ---- Approvals
ok(/callAt: calls\.get\(r\.email\)/.test(read('src/routes/admin.js')) && /No setup call booked\. /.test(admin) && /href: 'tel:'/.test(admin) && (admin.match(/setupCall\(m\)/g) || []).length === 2, 'Approvals shows who booked, and the number of who did not, before and after approving');

// ---- what is kept
ok(/ALTER TABLE users ADD COLUMN call_at TEXT/.test(read('migrations/0009_setup_call.sql')) && /we also keep the date and time of the call on your account/.test(read('privacy-policy.html')), 'only the time is kept, and the privacy policy says so');

{ // the time of a call may never break an account, an approval or a booking, even before the column exists
  const real = console.error; console.error = () => {};
  const broken = { DB: { prepare() { throw new Error('no such column: call_at'); } } };
  ok((await callAtOf(broken, 1)) === '' && (await callsByEmail(broken)).size === 0 && (await keepCall(broken, 'a@b.co', 'x')) === undefined, 'a database without the column only means no call is shown');
  console.error = real;
}

// ---- lawdb.ai/add
ok(cleanPath('/add') === '/list-your-firm' && cleanPath('/add/') === '/list-your-firm' && cleanPath('/address') === null, 'lawdb.ai/add opens List Your Firm');
ok(isReserved('add'), 'and no firm or lawyer can take that address');
ok(/You can book a free setup call as soon as your listing is in/i.test(read('list-your-firm.html')), 'List Your Firm mentions the call, as something optional');
ok(/^\.sc \{/m.test(css) && !/gradient/.test(css.slice(css.indexOf('/* ---- the setup call'))), 'white and gold, no gradients');

if (bad) { console.log(`\n${bad} FAILED`); process.exit(1); }
console.log('\nsetup call checks passed');
