// LawDB News carries about 1,000 chosen articles (src/lib/news-picks.js, news-read.js, news-curate.js):  node --no-warnings scripts/test-news-picks.mjs
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { judge, pick, worth, PICKS, PER_FIRM, PER_FIRM_FEATURED, MIN_WORDS, TOPIC_LABEL } from '../src/lib/news-picks.js';
import { measure } from '../src/lib/news-read.js';
import { scanPosts, readNext, choosePicks, seedPicks, newsTick } from '../src/lib/news-curate.js';
import { tidyPreview } from '../src/lib/stories.js';
import { SEED } from '../src/lib/news-seed.generated.js';
import { newsPage, SHOWN } from '../src/routes/news-page.js';
import { homeNewsSlice } from '../src/routes/home-news.js';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };
const now = Date.parse('2027-01-02T00:00:00Z');
const text = 'Starting July 15, 2026, Senate Bill 50 lets residents set up a domestic asset protection trust. Here is who qualifies, what it costs and the two limits that still apply to existing debts under the statute.';
const j = (title, excerpt = text, more = {}) => judge({ title, excerpt, publishedAt: '2026-12-01 00:00:00', city: 'Fontana', firmName: 'Whitcomb & Lyle Law', ...more }, now);

// ---- what is out
for (const [title, why] of [
  ['Truck Collision Attorney in Fontana', 'ad'], ['Do I Need a Lawyer After a Minor Accident?', 'ad'], ['What Sets Whitcomb Apart in Probate Cases', 'ad'],
  ['Two Killed in Crash on I-95 Near Jacksonville', 'crash'], ['Attorney General Race: Jane Doe Joins the Litigation Team', 'firm'], ['Our Firm Celebrates Its 20th Anniversary', 'firm'],
  ['Motorcycle Safety Tips for Spring Riders in Court', 'off-topic'], ['¿Qué hacer después de un accidente de auto?', 'language'], ['Meet Sean Jarvis', 'headline'],
]) ok(j(title).out === why, `out (${why}): ${title}`);
ok(j('Can You Amend a Divorce Decree After It Is Final?', 'Too short.').out === 'preview' && j('Can You Amend a Divorce Decree After It Is Final?', '.box{padding:15px !important} ' + text).out === 'preview', 'out: a preview that is empty or is the blog\'s own code');
ok(j('Can You Amend a Divorce Decree After It Is Final?', text, { publishedAt: '2024-01-01 00:00:00' }).out === 'old' && j('Can You Amend a Divorce Decree After It Is Final?', text, { publishedAt: null }).out === 'old', 'out: an article that is old or has no date');

// ---- what is in, and what is worth more
for (const [title, topic] of [
  ['Kentucky Asset Protection Trust: How the New Law Works', 'wills'], ['What Does a Power of Attorney Let Someone Do?', 'wills'], ['Can a Juvenile Be Tried as an Adult in Tennessee?', 'criminal'],
  ['Supreme Court Broadens Who Can Sue Under the VPPA: What It Means', 'court'], ['How Arizona’s 2026 Law Changes Custody and Parenting Time', 'family'], ['Can Assault Charges Be Dropped if Someone Changes Their Story?', 'criminal'],
  ['Why Is USCIS Taking So Long to Process Applications in 2026?', 'immigration'], ['Can Chapter 7 Bankruptcy Wipe Out Medical Bills?', 'bankruptcy'],
]) { const r = j(title); ok(!r.out && r.topic === topic, `in (${topic}): ${title}${r.out || r.topic !== topic ? ' -> ' + JSON.stringify(r) : ''}`); }
const p = (...a) => j(...a).points;
ok(p('New Child Support Rules Take Effect in 2027') > p('What You Need to Know About Child Support'), 'news about a change is worth more than "what you need to know"');
ok(p('What Is the Divorce Process?') > p('What Is the Divorce Process in Fontana?') + 15 && p('What Is the Divorce Process?') > p('What Is the Divorce Process in Atlanta, GA?') + 15, 'a city put in the headline for search engines costs a lot');
ok(p('What Is the Divorce Process?') > p('What Is the Divorce Process?', 'Divorce can be overwhelming and navigating the complex process is stressful for you and your loved ones. Our experienced attorneys are here. Call us today to schedule a free consultation about your case.') + 15, 'filler and sales talk in the preview cost a lot');

const tidy = tidyPreview('Do Dog-Bite Rules Apply to Cats? Key Takeaways: Georgia treats other animals differently. Free consult. The post Do Dog-Bite Rules Apply to Cats? first appeared on Haug Law .', 'Do Dog-Bite Rules Apply to Cats?');
ok(tidy === 'Georgia treats other animals differently.' && tidyPreview('Summary judgment ends a case early.') === 'Summary judgment ends a case early.' && tidyPreview('') === '', `a preview is shown without the template text around it (${tidy})`);

// ---- the article itself
const para = (n) => `<p>${'The court looks at the whole record here '.repeat(n)}</p>`;
const m = measure(`<html><nav><p>${'menu words that do not count at all '.repeat(200)}</p></nav><article>${para(100)}<p>See Fla. Stat. § 733.501 and § 733.502, and <a href="https://www.uscourts.gov/rules">the federal rules</a>.</p><script>var x="<p>no</p>"</script></article><footer><p>${'foot '.repeat(900)}</p></footer></html>`);
ok(m.words > 790 && m.words < 830 && m.sources === 3, `an article is measured without its menu, footer and scripts, and its sources are counted (${JSON.stringify(m)})`);
const started = performance.now(); measure('<svg <p <nav '.repeat(60000)); measure('<p>x'.repeat(200000));
ok(performance.now() - started < 1500, 'a badly broken page does not hold the Worker up');
const a = { points: 60, publishedAt: '2026-12-20 00:00:00' };
ok(worth({ ...a, words: MIN_WORDS - 1, sources: 5 }, now) === -1 && worth({ ...a, words: -1, sources: 0 }, now) === -1 && worth({ ...a, words: 1500, sources: 5 }, now) > worth({ ...a, words: 800, sources: 0 }, now) && worth({ ...a, words: 800, sources: 0 }, now) > worth({ ...a, words: 0, sources: 0 }, now), 'a thin article and one whose picture is gone are out; a long one that names its sources is worth more');

// ---- the choice
const W = 'alimony appeal arbitration asylum bail bond burglary contract copyright custody damages deed easement eviction expungement felony foreclosure garnishment guardianship harassment indemnity injunction jury larceny lease liability lien mediation negligence notary overtime parole patent perjury plea probate quarantine restitution robbery severance sentencing subpoena tariff testimony theft trademark trespass vandalism visa warrant zoning'.split(' ');
const ST = ['CA', 'TX', 'FL', 'NY', 'OH', 'PA', 'IL', 'GA', 'NC', 'MI', 'WY', 'VT'], TP = Object.keys(TOPIC_LABEL);
const rows = Array.from({ length: 3000 }, (_, i) => ({ id: i + 1, url: `https://firm${i % 1300}.example/${i}`, title: `${W[i % 50]} ${W[(i * 7 + 3 + Math.floor(i / 50)) % 50]} ${W[(i * 3 + Math.floor(i / 7)) % 50]} q${i}`, image: `https://firm${i % 1300}.example/${i}.jpg`, firmSlug: `f${i % 1300}`, state: i % 97 === 0 ? 'VT' : ST[i % 10], featured: 0, points: 50 + (i % 40), topic: TP[i % TP.length], words: 1000, sources: 3, publishedAt: '2026-12-20 00:00:00' }));
rows.push(...Array.from({ length: 12 }, (_, i) => ({ id: 9000 + i, url: `https://gold.example/${i}`, title: `${W[i]} ${W[i + 20]} gold${i}`, image: `https://gold.example/${i}.jpg`, firmSlug: 'gold', state: 'FL', featured: 1, points: 30, topic: 'court', words: 0, sources: 0, publishedAt: '2026-12-20 00:00:00' })));
const ids = pick(rows, { now }), got = rows.filter((r) => ids.has(r.id));
const most = (k) => Math.max(...Object.values(got.reduce((c, r) => ({ ...c, [r[k]]: (c[r[k]] || 0) + 1 }), {})));
ok(ids.size <= PICKS && ids.size > 700, `never more than ${PICKS} (${ids.size})`);
ok(got.filter((r) => r.firmSlug === 'gold').length === PER_FIRM_FEATURED && most('firmSlug') === PER_FIRM_FEATURED && got.filter((r) => r.firmSlug === 'f5').length <= PER_FIRM, `a Featured firm always has its articles (${PER_FIRM_FEATURED}); any other firm at most ${PER_FIRM}`);
ok(most('state') <= PICKS * 0.1 + PER_FIRM_FEATURED && most('topic') <= PICKS * 0.15 + PER_FIRM_FEATURED, 'no state and no topic takes over');
const two = (t1, t2) => pick([{ ...rows[39], id: 1, title: t1, url: 'https://a.example/1', image: 'https://a.example/1.jpg' }, { ...rows[39], id: 2, title: t2, url: 'https://b.example/1', image: 'https://b.example/1.jpg' }], { now }).size;
ok(two('What Is the Statute of Limitations in Ohio?', 'Statute of Limitations in Texas: How Long Do You Have?') === 1 && two('What Is the Statute of Limitations in Ohio?', 'Can Grandparents Ask for Visitation in Ohio?') === 2, 'the same question asked for another state is one article, not two');

// ---- in the database
const raw = new DatabaseSync(':memory:');
for (const f of ['0001_schema.sql', '0011_news_picks.sql']) raw.exec(readFileSync('migrations/' + f, 'utf8'));
class Stmt { constructor(s, a = []) { this.s = s; this.a = a; } bind(...x) { return new Stmt(this.s, x); } async all() { return { results: raw.prepare(this.s).all(...this.a).map((r) => ({ ...r })) }; } async first() { const r = raw.prepare(this.s).get(...this.a); return r ? { ...r } : null; } async run() { return { meta: raw.prepare(this.s).run(...this.a) }; } }
const env = { DB: { prepare: (s) => new Stmt(s), batch: async (l) => { for (const s of l) await s.run(); } }, PUBLIC_CACHE_TTL: '0', DEV_ECHO_LINK: '1' };
const one = (s, ...x) => Object.values(raw.prepare(s).get(...x))[0];
let n = 0;
const firm = (slug, state, featured, titles) => {
  raw.prepare("INSERT INTO firms (slug, name, city, state, featured, data, status) VALUES (?,?,?,?,?,?,'live')").run(slug, slug, 'Springfield', state, featured, JSON.stringify({ name: slug, website: `https://${slug}.example`, caseTypes: ['injury'] }));
  raw.prepare("INSERT INTO firm_feeds (firm_slug, enabled, status, source, last_checked_at) VALUES (?,1,'ok','auto',datetime('now'))").run(slug);
  for (const t of titles) { n++; raw.prepare("INSERT INTO firm_posts (firm_slug, guid, title, url, published_at, excerpt, image_url) VALUES (?,?,?,?,datetime('now', ?),?,?)").run(slug, 'g' + n, t, `https://${slug}.example/${n}`, `-${n} hours`, text, `https://${slug}.example/${n}.jpg`); }
};
firm('a', 'OH', 0, ['New Ohio Alimony Law Takes Effect in 2027', 'Truck Collision Attorney in Fontana', 'Can a Juvenile Record Be Sealed in Ohio?']);
firm('b', 'TX', 0, ['How the New Eviction Statute Changes Notice Periods', 'Our Firm Celebrates Its 20th Anniversary', 'Thin Article About the New Overtime Rule']);
firm('gold', 'FL', 1, ['Why Clients Choose Our Lawyers for Divorce']);
const site = { words: `<article>${para(130)}</article>`, thin: `<article>${para(30)}</article>` };
const opened = [], real = globalThis.fetch;
globalThis.fetch = async (u) => { opened.push(String(u)); return /\.jpg$/.test(u) ? new Response('x', { status: /\/3\.jpg/.test(u) ? 404 : 200, headers: { 'content-type': 'image/jpeg' } }) : new Response(/\/6$/.test(u) ? site.thin : site.words, { headers: { 'content-type': 'text/html' } }); };
ok((await scanPosts(env)) === 7 && one('SELECT COUNT(*) FROM news_picks') === 4 && (await scanPosts(env)) === 0, 'the scan keeps the four real articles and never looks at a post twice');
await readNext(env, 10);
ok(one('SELECT words FROM news_picks WHERE post_id = 3') === -1 && one('SELECT words FROM news_picks WHERE post_id = 1') > MIN_WORDS && (await readNext(env, 10)) === 0, 'each article is opened once; one whose picture is gone is marked');
const before = one('SELECT COUNT(*) FROM firm_posts');
await choosePicks(env);
const on = () => raw.prepare('SELECT post_id FROM news_picks WHERE picked = 1 ORDER BY post_id').all().map((r) => r.post_id).join();
ok(on() === '1,4,7' && one('SELECT COUNT(*) FROM firm_posts') === before, `the good ones and the Featured firm's article are on, the thin one is not, and no article is deleted (${on()})`);
raw.exec("UPDATE firms SET status = 'hidden' WHERE slug = 'b'"); await choosePicks(env);
raw.exec("UPDATE firms SET status = 'live' WHERE slug = 'b'");
const html = await (await newsPage({ request: new Request('https://lawdb.ai/news'), env, ctx: { waitUntil() {} } })).text();
ok(html.includes('New Ohio Alimony Law') && html.includes('Why Clients Choose') && !html.includes('Truck Collision Attorney') && !html.includes('20th Anniversary'), 'the News page shows the chosen articles only');
ok(/<b>3<\/b><span>ARTICLES CHOSEN/.test(html), 'and counts them');
const own = await (await newsPage({ request: new Request('https://lawdb.ai/news?firm=a'), env, ctx: { waitUntil() {} } })).text();
ok(own.includes('New Ohio Alimony Law') && own.includes('Truck Collision Attorney'), 'one firm\'s own list still has all of its articles');
const fam = await homeNewsSlice(env, { type: 'family' });
ok(fam.total === 2 && fam.html.includes('Alimony') && (await homeNewsSlice(env, { type: 'injury' })).total === 0, 'the home page\'s topic buttons go by what the article is about, not by the firm');

// ---- paging
raw.exec('DELETE FROM news_picks');
for (let i = 0; i < 40; i++) firm(`p${i}`, 'TX', 0, [`Story number ${i} about a court`, `Second story ${i} about a court`]);
raw.exec("INSERT INTO news_picks (post_id, points, topic, words, picked) SELECT id, 60, CASE WHEN id % 4 = 0 THEN 'family' ELSE 'court' END, 900, 1 FROM firm_posts WHERE firm_slug LIKE 'p%'");
const page = async (q) => (await newsPage({ request: new Request('https://lawdb.ai/news?' + q), env, ctx: { waitUntil() {} } })).json();
const first = await (await newsPage({ request: new Request('https://lawdb.ai/news'), env, ctx: { waitUntil() {} } })).text();
const heads = (h) => [...h.matchAll(/<h3><a href="([^"]+)"/g)].map((x) => x[1]);
let all = heads(first), next = Number((/data-next="(\d+)"/.exec(first) || [])[1]);
ok(all.length === SHOWN && next === SHOWN && first.includes('href="/news?topic=family"'), `the page opens with ${SHOWN} stories, a button for more and the topics`);
while (next) { const r = await page(`partial=1&offset=${next}`); all = all.concat(heads(r.html)); next = r.next; }
ok(all.length === 80 && new Set(all).size === 80, 'showing more brings every story once');
ok(heads((await page('partial=1&topic=family&offset=0')).html).length === 20 && (await page('partial=1&offset=99999')).html === '', 'a topic has only its stories, and an odd offset is harmless');

// ---- the first choice, and local development
raw.exec('DELETE FROM news_picks');
ok(SEED.length > 2000 && SEED.filter((r) => r[5]).length > 750 && SEED.filter((r) => r[5]).length <= PICKS && SEED.every((r) => r.length === 6 && Object.hasOwn(TOPIC_LABEL, r[2])), `the first choice is in the code (${SEED.filter((r) => r[5]).length} picked of ${SEED.length})`);
raw.prepare("UPDATE firm_posts SET id = ? WHERE id = 1").run(SEED.find((r) => r[0] > 5000)[0]);
ok((await seedPicks(env)) && one('SELECT COUNT(*) FROM news_picks') >= 1 && !(await seedPicks(env)), 'it fills an empty table once, for posts that still exist');
const calls = opened.length; await newsTick(env, 11);
ok(opened.length === calls, 'local development opens no websites');
ok(/newsTick\(env, new Date\(event\.scheduledTime\)\.getUTCMinutes\(\)\)/.test(readFileSync('src/worker.js', 'utf8')), 'the Worker does a little of this every minute');
globalThis.fetch = real;
if (bad) { console.error(`${bad} failed`); process.exit(1); }
console.log('news picks: all checks passed');
