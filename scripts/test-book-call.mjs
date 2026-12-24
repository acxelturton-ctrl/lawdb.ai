// The Book a call page (book-a-call.html, book-call.css, book-call.js):  node --no-warnings scripts/test-book-call.mjs
//   a five-step progress tracker (Get Started, Benefits, Create, Schedule, Booked!) over four cards and the Calendly calendar; Booked! only completes when Calendly
//   says a call was booked, and only for a message from calendly.com. White, charcoal and gold: no cream.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };
const html = readFileSync('book-a-call.html', 'utf8');
const css = readFileSync('book-call.css', 'utf8');
const js = readFileSync('book-call.js', 'utf8');

// ---- the page
ok(/<title>Book a Free Call \| LawDB\.ai<\/title>/.test(html) && html.includes('rel="canonical" href="https://lawdb.ai/book-a-call"'), 'title and canonical');
ok(html.includes('href="book-call.css') && html.includes('src="book-call.js'), 'loads its own stylesheet and script');
ok(!/lwa\.(js|css)|assets\.calendly\.com/.test(html), 'no animation module and no Calendly script on every visit (the page script loads it when needed)');
const steps = [...html.matchAll(/data-go="(bk-[a-z]+)"/g)].map((m) => m[1]);
ok(steps.join() === 'bk-start,bk-benefits,bk-create,bk-schedule,bk-booked', 'five tracker steps in order: ' + steps.join());
for (const id of steps) ok(html.includes(`id="${id}"`), `a card for ${id}`);
ok(/id="bk-booked"[^>]*hidden/.test(html), 'the Booked card starts hidden');
ok(/data-booked aria-disabled="true"/.test(html), 'the Booked! step starts disabled');
ok(/data-url="https:\/\/calendly\.com\/lawdb-info\/30min"/.test(html), 'the booking calendar is the existing LawDB Calendly');
ok(html.includes('href="/add-your-firm"') && /do not need a call/i.test(html), 'still says a free listing needs no call');
ok(html.includes('<div class="faq-section">') && (html.match(/class="faq-item"/g) || []).length === 6, 'the six FAQ answers are kept');
ok(html.includes('href="/terms"') && html.includes('href="/privacy-policy"'), 'terms and privacy are linked under the calendar');
ok(html.includes('googlesyndication.com') && html.includes('google-adsense-account'), 'AdSense tags still present');
ok(html.includes('id="menuDrawer"') && html.includes('<footer class="site-footer">'), 'header menu and footer unchanged');

// ---- the look: no cream
ok(!/#(fffdf8|f4ecd8|fbf3dc|fffaf0|f7f1e0|faf6ea|fdf8ee)\b/i.test(css), 'no cream colours in the stylesheet');
ok(css.includes('.bk-track{ position:sticky'), 'the tracker sticks under the header');

// ---- the script: run it against a small fake page
const els = {};
const mk = (id, extra = {}) => (els[id] = Object.assign({ id, hidden: false, style: {}, listeners: {}, attrs: {}, classes: new Set(),
  addEventListener(t, f) { this.listeners[t] = f; }, setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; },
  getAttribute(k) { return this.attrs[k] ?? null; }, hasAttribute(k) { return k in this.attrs; }, querySelector() { return null; }, querySelectorAll() { return []; },
  getBoundingClientRect() { return { top: 9999, bottom: 100 }; }, scrollIntoView() {}, appendChild() {} }, extra));
const stepLis = [0, 1, 2, 3, 4].map((i) => {
  const btn = mk('btn' + i, i === 4 ? { attrs: { 'data-booked': '', 'aria-disabled': 'true' } } : {});
  const li = mk('li' + i);
  li.classList = { toggle(c, on) { on ? li.classes.add(c) : li.classes.delete(c); }, contains: (c) => li.classes.has(c) };
  li.querySelector = () => btn;
  return li;
});
const track = mk('bkTrack', { querySelectorAll: () => stepLis, querySelector: (q) => (q === '[data-booked]' ? els.btn4 : null) });
const secs = ['bk-start', 'bk-benefits', 'bk-create', 'bk-schedule'].map((id, i) => mk(id, { attrs: { 'data-step': String(i) } }));
mk('bkFill'); mk('bkLive'); mk('bk-booked', { hidden: true }); mk('bkCal', { attrs: { 'data-url': 'https://calendly.com/lawdb-info/30min' } }); mk('bkCalWait');
let message;
const win = {
  innerHeight: 800, matchMedia: () => ({ matches: false }), requestAnimationFrame: (f) => f(), setTimeout: () => 0,
  addEventListener(t, f) { if (t === 'message') message = f; },
};
const doc = { getElementById: (id) => els[id] || null, querySelectorAll: (q) => (q.includes('data-step') ? secs : []), head: { appendChild() {} }, createElement: () => ({}) };
vm.runInNewContext(js, { window: win, document: doc, fetch: () => Promise.resolve({ ok: false }), Promise, Math, JSON }, { filename: 'book-call.js' });
const done = () => stepLis.map((l) => (l.classes.has('is-done') ? 1 : 0)).join('');
ok(done() === '10000' && els.bkFill.style.width === '0%', 'at the top only Get Started is ticked');
ok(els.btn4.attrs['aria-disabled'] === 'true' && els['bk-booked'].hidden === true, 'Booked! and its card wait for a booking');
message({ origin: 'https://evil.example', data: { event: 'calendly.event_scheduled' } });
ok(done() === '10000' && els['bk-booked'].hidden === true, 'a booking message from another website is ignored');
message({ origin: 'https://calendly.com', data: { event: 'calendly.page_height' } });
ok(done() === '10000', 'other Calendly messages do not complete it');
message({ origin: 'https://calendly.com', data: { event: 'calendly.event_scheduled' } });
ok(done() === '11111' && els.bkFill.style.width === '100%', 'a real booking ticks all five steps');
ok(els['bk-booked'].hidden === false && els.btn4.attrs['aria-disabled'] === 'false', 'the Booked card opens and its step becomes a link');
ok(/booked/i.test(els.bkLive.textContent || ''), 'a screen reader is told');

console.log(bad ? `\n${bad} check(s) FAILED` : '\nbook-a-call page: all checks passed');
process.exit(bad ? 1 : 0);
