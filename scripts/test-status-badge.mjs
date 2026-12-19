// The LawDB mark on a firm's cover replaces the "Featured on LawDB" text: tap it and a box says what it stands for (Featured, Verified, Managed by the firm).
import { readFileSync } from 'node:fs';
import { renderFirmPage } from '../src/render/firm-page.js';
let bad = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) bad++; };
const base = { slug: 'x', name: 'X Law', city: 'Miami', state: 'FL', tags: [], caseTypes: [], about: '' };
const v = { at: '2026-12-01', checked: { identity: true, registration: true, office: true }, society: { name: 'The Florida Bar', directory: 'https://www.floridabar.org' } };
const page = (o) => renderFirmPage({ firm: { ...base, ...(o.firm || {}) }, hours: null, verified: o.verified || null, managed: !!o.managed });

const all = page({ firm: { featured: true }, verified: v, managed: true });
ok(/<details class="li-badge"><summary [^>]*aria-label="Featured on LawDB: tap for details"/.test(all), 'a Featured firm has the mark on its cover');
ok(/Featured on LawDB<\/p>/.test(all) && /<a href="#verified"[^>]*>Verified by LawDB<\/a>/.test(all) && /Managed by the firm<\/p>/.test(all), 'the box lists Featured, Verified (a link to the details) and Managed by the firm');
ok(!/pf-feat/.test(all), 'the old "Featured on LawDB" text is gone');
ok(/details\.li-badge/.test(all), 'the page closes the box on an outside tap or Escape');
const plain = page({});
ok(!/li-badge/.test(plain) && !/details\.li-badge/.test(plain), 'a firm with none of the three has no mark and no script');
const managedOnly = page({ managed: true });
ok(/aria-label="Managed by the firm: tap for details"/.test(managedOnly) && !/Featured on LawDB<\/p>/.test(managedOnly), 'a managed firm that is not Featured says only that it is managed');
const route = readFileSync('src/routes/firm-page.js', 'utf8');
ok(/const managed = await managedBy\(env, m\[1\]\);[\s\S]*renderFirmPage\(\{[^\n]*managed: !!managed/.test(route), "the firm's own page passes whether the firm is managed to the page");
if (bad) { console.log(`\n${bad} FAILED`); process.exit(1); }
console.log('\nstatus badge checks passed');
