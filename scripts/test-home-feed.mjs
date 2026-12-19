// The home page news feed: which firm's article comes first, at most two per firm, only articles with a picture, and the practice-area filter.
import { readFileSync } from 'node:fs';
import { firmStrength, freshness, rankPosts, isPracticeType, imageKey, spread, PER_FIRM, GAP } from '../src/lib/home-feed.js';
import { FIRST, STEP, MAX } from '../src/routes/home-news.js';
import { cardHtml, BLOG_CSS } from '../src/render/blog-cards.js';

let failed = 0;
const ok = (cond, msg) => { if (!cond) { failed++; console.error('FAIL ', msg); } };

const strong = { featured: true, rating: 5, reviewCount: 300, aboutWords: 90, hasDetails: true, hasLogo: true, hasCover: true, hasHours: true };
const thin = { featured: false, rating: 0, reviewCount: 0, aboutWords: 0 };
ok(Math.round(firmStrength(strong, true)) === 100 && firmStrength(thin, true) === 0, 'a complete Featured firm with a 5.0 from 300 reviews scores 100; a bare listing scores 0');
ok(firmStrength({ ...thin, rating: 4.9, reviewCount: 500 }, true) > firmStrength({ ...thin, rating: 4.9, reviewCount: 5 }, true) && firmStrength({ ...thin, rating: 5, reviewCount: 3 }, true) < firmStrength({ ...thin, rating: 4.7, reviewCount: 200 }, true), 'more reviews count for more, and a 5.0 from 3 reviews does not beat a 4.7 from 200');
ok(firmStrength({ ...thin, aboutWords: 60 }) > firmStrength({ ...thin, aboutWords: 45 }) && firmStrength({ ...thin, aboutWords: 45 }) > firmStrength({ ...thin, aboutWords: 10 }), 'a written profile counts');

const now = Date.parse('2026-06-01T00:00:00Z');
ok(freshness('2026-06-01 00:00:00', now) === 20 && freshness('2026-04-01 00:00:00', now) < 11 && freshness('2025-01-01 00:00:00', now) === 0 && freshness('garbage', now) === 0, 'freshness is 20 today and fades to 0 over four months');

const row = (id, firm, firmFields, publishedAt, caseTypes = []) => ({ id, firmSlug: firm, publishedAt, caseTypes, title: 't' + id, url: 'https://x.example/' + id, ...firmFields });
const rows = [
  row(1, 'new-thin', thin, '2026-06-01 00:00:00'),
  row(2, 'top', strong, '2026-05-20 00:00:00', ['family']),
  row(3, 'top', strong, '2026-05-10 00:00:00', ['family']),
  row(4, 'top', strong, '2026-05-01 00:00:00', ['family']),
  row(5, 'mid', { featured: false, rating: 4.7, reviewCount: 120, aboutWords: 70, hasLogo: true }, '2026-05-28 00:00:00', ['injury']),
];
const ranked = rankPosts(rows, { now });
ok(ranked[0].firmSlug === 'top' && ranked.findIndex((r) => r.firmSlug === 'new-thin') > ranked.findIndex((r) => r.firmSlug === 'mid'), 'the strongest firm leads even though a thin firm posted today, and the thin firm comes after the better-rated one');
ok(ranked.filter((r) => r.firmSlug === 'top').length === PER_FIRM && !ranked.some((r) => r.id === 4), `at most ${PER_FIRM} articles per firm, the newest ones`);
ok(rankPosts(rows, { type: 'injury', now }).map((r) => r.id).join() === '5' && rankPosts(rows, { type: 'family', now }).length === 2, 'the practice-area filter keeps only that area');
ok(isPracticeType('family') && !isPracticeType('constructor') && !isPracticeType('') && !isPracticeType('__proto__'), 'only real practice areas are accepted');

// no picture twice and no firm back to back (13 December 2026: "don't include any duplicate images or back-to-back posts from the same firm")
ok(imageKey('https://www.firm.ca/wp-content/uploads/2026/05/team-300x200.jpg?ver=2') === imageKey('https://firm.ca/wp-content/uploads/2026/05/team.jpg') && imageKey('https://firm.ca/a.jpg') !== imageKey('https://firm.ca/b.jpg') && imageKey('not a url') === 'not a url' && imageKey('') === '', 'a picture is the same picture under a size suffix, a query string or a www');
const pic = (n, firm, f, at, image) => ({ ...row(n, firm, f, at), image });
const mid = { featured: false, rating: 4.7, reviewCount: 120, aboutWords: 70, hasLogo: true };
const dup = rankPosts([
  pic(1, 'a', strong, '2026-05-30 00:00:00', 'https://a.example/shared-600x400.jpg'),
  pic(2, 'b', mid, '2026-05-30 00:00:00', 'https://www.a.example/shared.jpg?x=1'),
  pic(3, 'b', mid, '2026-05-29 00:00:00', 'https://b.example/own.jpg'),
  pic(4, 'c', thin, '2026-05-29 00:00:00', ''),
], { now });
ok(dup.map((r) => r.id).sort().join() === '1,3,4', 'a picture shows once in the feed: the better-ranked story keeps it, the other story with that picture is left out (stories with no picture value are not mistaken for each other)');
const droppedDup = rankPosts([pic(1, 'a', strong, '2026-05-30 00:00:00', 'https://a.example/x.jpg'), pic(2, 'a', strong, '2026-05-29 00:00:00', 'https://a.example/x.jpg'), pic(3, 'a', strong, '2026-05-28 00:00:00', 'https://a.example/y.jpg'), pic(4, 'a', strong, '2026-05-27 00:00:00', 'https://a.example/z.jpg')], { now });
ok(droppedDup.map((r) => r.id).join() === '1,3', 'a repeated picture does not use up the firm\'s two places');
const firms = ['a', 'b', 'c', 'd', 'e', 'f'].map((k, i) => ({ k, f: { ...mid, rating: 4.9 - i * 0.2, reviewCount: 200 - i * 20 } }));
const many = firms.flatMap(({ k, f }, i) => [pic(i * 2 + 1, k, f, '2026-05-30 00:00:00', `https://${k}.example/1.jpg`), pic(i * 2 + 2, k, f, '2026-05-29 00:00:00', `https://${k}.example/2.jpg`)]);
const spreadOut = rankPosts(many, { now });
const gaps = (list) => list.flatMap((r, i) => { const j = list.findIndex((x, k) => k > i && x.firmSlug === r.firmSlug); return j === -1 ? [] : [j - i]; });
ok(spreadOut.length === 12 && Math.min(...gaps(spreadOut)) > GAP, `with six firms, no firm comes again within ${GAP} stories (${gaps(spreadOut).join()})`);
const three = rankPosts([...many.filter((r) => 'abc'.includes(r.firmSlug))], { now });
ok(three.length === 6 && three.every((r, i) => i === 0 || r.firmSlug !== three[i - 1].firmSlug), 'with only three firms no firm is ever straight after itself');
ok(spread([{ firmSlug: 'a', id: 1 }, { firmSlug: 'a', id: 2 }, { firmSlug: 'b', id: 3 }]).map((r) => r.id).join() === '1,3,2' && spread([{ firmSlug: 'a', id: 1 }, { firmSlug: 'a', id: 2 }]).map((r) => r.id).join() === '1,2' && spread([]).length === 0, 'the spread keeps the order, moves a repeat back only when another firm can go there, and never loses a story');
ok(/imageKey\(r\.image\)/.test(readFileSync(new URL('../src/lib/home-feed.js', import.meta.url), 'utf8')), 'the ranking compares each story\'s picture');
ok(/\.lw-feed \.lw-bc-img\{[^}]*margin:0 16px[^}]*aspect-ratio:16\/9/.test(BLOG_CSS) && !/\.lw-feed \.lw-bc-img\{[^}]*(width:clamp|flex:none)/.test(BLOG_CSS) && !/\.lw-feed \.lw-bc-row\{[^}]*display:flex/.test(BLOG_CSS), 'the picture is the full width of the card under the headline, not a small one beside it');

// the feed sits right under the "Get the right lawyer" banner and loads 15 at a time, like a social feed (13 December 2026)
const index = readFileSync(new URL('../index.html', import.meta.url), 'utf8'), route = readFileSync(new URL('../src/routes/home-news.js', import.meta.url), 'utf8');
ok(FIRST === 15 && STEP === 15 && MAX >= 150, 'the page holds the first 15 stories and each request brings the next 15, from a ranked list long enough to scroll for a while');
ok(/data-next/.test(route) && /homeNewsSlice\(env, \{ offset: 0, limit: FIRST \}\)/.test(route), 'the page tells the script where the next 15 start');
const at = (k) => index.indexOf(k);
ok(at('class="h4-banner"') > 0 && at('class="h4-banner"') < at('id="homeNews"') && at('id="homeNews"') < at('id="states"') && !index.includes('id="cities"') && !index.includes('Straight from the firms'), 'the feed starts right under the banner with no heading block, and there is no city strip any more');
ok(index.includes('id="homeNewsMore"') && index.includes('id="homeNewsEnd"') && index.includes('IntersectionObserver') && index.includes('/api/home-news?offset=') && /AUTO_MAX=3/.test(index), 'a Load more button, and the next 15 arrive by themselves three times as the reader nears the bottom');
ok(!/hn-prev|hn-next/.test(index), 'no sideways arrows: it is a feed you scroll down');
ok(/home-feed\.css\?v=1/.test(index) && /padding-top: 44px/.test(readFileSync(new URL('../home-feed.css', import.meta.url), 'utf8')), 'the desktop layout keeps topics, feed and join card side by side, with less space above it');

// each story shows a real summary, about 420 characters, the full width of the card (13 December 2026: "you should be able to see more words on each post")
const head = { avatar: 'A', name: 'Firm', href: '/firm', place: 'Miami, Florida' };
const card = (ex) => cardHtml({ id: 1, title: 'A headline', url: 'https://x.example/a', publishedAt: '2026-12-10 10:00:00', excerpt: ex, image: 'https://x.example/i.jpg', storyHref: '/news/f/a-1' }, { head });
const teaserOf = (html) => ((html.match(/<p class="lw-teaser">([^<]*)<\/p>/) || [])[1] || '');
const longText = 'Performance improvement plans usually land without warning. Responding correctly shapes your legal options. In Ontario an employer must still act in good faith and give you a fair chance to meet the targets, and a plan cannot be used as a trap to build a case for dismissal without notice. Get advice before you sign anything that acknowledges the plan, and keep your own record of every meeting. '.repeat(2);
const c1 = card(longText);
ok(c1.indexOf('<h3>') > 0 && c1.indexOf('<h3>') < c1.indexOf('class="lw-bc-img"') && c1.indexOf('class="lw-bc-img"') < c1.indexOf('class="lw-teaser"') && /<\/div>\s*<a class="lw-bc-img"/.test(c1) && /<\/a>\s*<p class="lw-teaser">/.test(c1), 'the headline comes first, the picture is underneath it and the summary under the picture, each the full width of the card (13 December 2026: the picture was beside the headline and left empty space)');
ok(teaserOf(c1).length > 300 && teaserOf(c1).length <= 430 && /\.\s\.\.\.$/.test(teaserOf(c1)), 'a long summary is cut at the end of a sentence near 420 characters, not after 200');
ok(teaserOf(card('A short summary that is complete.')) === 'A short summary that is complete.', 'a short summary is shown whole, with no dots added');
const stubbed = teaserOf(card('Ontario Family Law Rules now have a built-in screen for cases that should never have been brought. New Rule 1.4 was added\u2026 Continue Reading\u2026'));
ok(!/continue reading/i.test(stubbed) && /\.\.\.$/.test(stubbed), 'the "Continue Reading..." stub a firm adds is dropped, and the summary says it is cut');
ok(!/-webkit-line-clamp/.test((BLOG_CSS.match(/\.lw-feed \.lw-teaser\{[^}]*\}/) || [''])[0]) && /\.lw-feed \.lw-teaser\{[^}]*font-size:15px/.test(BLOG_CSS), 'the summary is not cut to three lines any more, and is set at a size that reads well');
ok(/newsCardsHtml\(slice, \{ length: 420 \}\)/.test(readFileSync(new URL('../src/routes/home-news.js', import.meta.url), 'utf8')), 'the home feed asks for the 420 character summaries');
const app = readFileSync(new URL('../lw-app.js', import.meta.url), 'utf8');
ok(!/homeFeed|lw-hf/.test(app) && !/\.lw-hf/.test(readFileSync(new URL('../lw-app.css', import.meta.url), 'utf8')), 'no "Your feed" block on the home page for signed-in members');

if (failed) process.exit(1);
console.log('home feed checks passed');
