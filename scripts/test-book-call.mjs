// The Book a call page (book-a-call.html, book-call.css, book-call.js), the same page as lawdb.ca's:  node --no-warnings scripts/test-book-call.mjs
import { readFileSync, existsSync } from 'node:fs';
import vm from 'node:vm';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };
const html = readFileSync('book-a-call.html', 'utf8'), css = readFileSync('book-call.css', 'utf8'), js = readFileSync('book-call.js', 'utf8');
const main = html.slice(html.indexOf('<main class="bk">'), html.indexOf('</main>'));

// ---- the page
ok(/<title>Get Your Law Firm Found on Google \| Free Call \| LawDB\.ai<\/title>/.test(html) && html.includes('rel="canonical" href="https://lawdb.ai/book-a-call"'), 'title and canonical');
ok(html.includes('href="book-call.css?v=2"') && html.includes('src="book-call.js?v=2"') && !/assets\.calendly\.com/.test(html), 'its own stylesheet and script; Calendly loads only when the calendar is near');
const steps = [...main.matchAll(/data-step="([a-z]+)"/g)].map((m) => m[1]);
ok(steps.join() === 'start,benefits,setup,schedule,booked' && steps.every((s) => main.includes(`id="${s}"`)), 'the progress bar has its five steps, in order, each with its card');
ok(/id="booked"[^>]* hidden>/.test(main), 'the "You\'re booked" card is hidden until a time is booked');
ok(/data-url="https:\/\/calendly\.com\/lawdb-info\/30min"/.test(main) && /href="https:\/\/calendly\.com\/lawdb-info\/30min" target="_blank" rel="noopener"/.test(main), 'the calendar is the owner\'s Calendly, with a plain link if it does not show');
ok(!/lawdb\.ca|Canad|provinc|enquir|\$199|7 days|grow-your-practice|request-a-lawyer/i.test(main) && /\$89 a month/.test(main) && /30 days are free/.test(main), 'US terms: $89, 30 days free, nothing Canadian');
ok(!/\b(guarantee|he|his)\b/i.test(main) && /Can you promise we’ll be first on Google\?<\/summary><p>No,/.test(main), 'no promise of a place on Google');
ok(/href="\/add-your-firm"/.test(main) && /Do I need a call\?<\/summary><p>No\./.test(main) && main.includes('href="/get-matched"'), 'a free listing needs no call, and someone looking for a lawyer is sent to the right page');
for (const [, src] of main.matchAll(/<img src="\/([^"]+)"/g)) ok(existsSync(src), `${src} exists`);
for (const [, path] of main.matchAll(/href="\/([a-z-]+)"/g)) ok(existsSync(`${path}.html`), `/${path} exists`);
ok(html.includes('googlesyndication.com') && html.includes('id="menuDrawer"') && html.includes('<footer class="site-footer">'), 'AdSense, menu and footer unchanged');
ok(!/#(fffdf8|f4ecd8|fbf3dc|fffaf0|f7f1e0|faf6ea|fdf8ee|ece6d3)\b/i.test(css) && !/gradient\(/.test(css), 'no cream and no gradients');

// ---- the script, run against a small stand-in page
const tops = { start: 500, benefits: 900, setup: 1300, schedule: 1700 };
const cls = () => { const s = new Set(); return { toggle: (c, v) => (v ? s.add(c) : s.delete(c)), has: (c) => s.has(c) }; };
const dots = steps.map((s, i) => ({ classList: cls(), a: i < 4 ? { setAttribute() {}, removeAttribute() {} } : null, querySelector() { return this.a; } }));
const on = {}, fill = { style: { setProperty: (k, v) => { fill.p = v; } } }, done = { hidden: true, scrollIntoView() { this.seen = true; }, focus() {} };
const host = { style: {}, getAttribute: () => 'https://calendly.com/lawdb-info/30min', querySelector: () => null }, wait = { hidden: false };
let y = 0, seen, widget, scripts = 0;
const el = (id) => ({ bkFill: fill, booked: done, bkCal: host, bkWait: wait }[id] || { getBoundingClientRect: () => ({ top: tops[id] - y }) });
const win = { innerHeight: 800, addEventListener: (t, f) => { on[t] = f; }, requestAnimationFrame: (f) => f(), matchMedia: () => ({ matches: true }), setTimeout: () => 0, IntersectionObserver: 1 };
class IO { constructor(f) { seen = f; } observe() {} disconnect() {} }
const doc = { getElementById: el, querySelectorAll: () => dots, createElement: () => ({}), head: { appendChild(s) { scripts++; win.Calendly = { initInlineWidget: (o) => { widget = o; } }; s.onload(); } } };
vm.runInNewContext(js, { window: win, document: doc, IntersectionObserver: IO, fetch: async () => ({ ok: true, json: async () => ({ user: { email: 'pat@firm.test' } }) }), Promise, Math, parseInt, Error });
const lit = () => dots.filter((d) => d.classList.has('on')).length;
const first = [lit(), fill.p]; y = 700; on.scroll(); const second = [lit(), fill.p]; y = 2000; on.scroll(); const last = [lit(), fill.p];
ok(first[0] === 1 && second[0] === 2 && last[0] === 4 && first[1] < second[1] && second[1] < last[1] && last[1] < 1, 'the bar fills as the reader scrolls, and stops before Booked');
ok(scripts === 0, 'Calendly is not loaded until the calendar is near');
seen([{ isIntersecting: true }]); await new Promise((r) => setTimeout(r, 5));
ok(scripts === 1 && /hide_event_type_details=1/.test(widget.url) && widget.parentElement === host && widget.prefill.email === 'pat@firm.test' && wait.hidden, 'then it opens in the page, with a signed-in visitor\'s email filled in');
on.message({ origin: 'https://evil.example', data: { event: 'calendly.event_scheduled' } }); on.message({ origin: 'https://calendly.com', data: 'x' });
ok(lit() === 4 && done.hidden, 'a message from any other site does nothing');
on.message({ origin: 'https://calendly.com', data: { event: 'calendly.page_height', payload: { height: '980px' } } });
ok(host.style.height === '980px', 'the calendar grows to fit, so it does not scroll inside the page');
on.message({ origin: 'https://calendly.com', data: { event: 'calendly.event_scheduled', payload: {} } });
ok(lit() === 5 && fill.p === 1 && !done.hidden && done.seen, 'once a time is booked, the last step lights up and the "You\'re booked" card shows');

console.log(bad ? `\n${bad} check(s) FAILED` : '\nbook-a-call page: all checks passed');
process.exit(bad ? 1 : 0);
