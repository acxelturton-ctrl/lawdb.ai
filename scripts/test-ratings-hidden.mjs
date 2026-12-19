// Google ratings are switched off on the whole site (src/lib/ratings-switch.js): none reaches a page, a list, a map or a search result.
import { readFileSync } from 'node:fs';
import { SHOW_GOOGLE_RATINGS, withoutRatings } from '../src/lib/ratings-switch.js';
import { firmStrength } from '../src/lib/home-feed.js';
import { renderFirmPage } from '../src/render/firm-page.js';

let fails = 0;
const ok = (c, m) => { if (c) console.log('PASS ', m); else { fails++; console.log('FAIL ', m); } };

ok(SHOW_GOOGLE_RATINGS === false, 'the switch is off');
const firm = { slug: 'x', name: 'X Law', city: 'Miami', state: 'FL', rating: 4.9, count: 120, reviewCount: 120, reviews: { rating: 4.9, count: 120, items: [{}, {}, {}] } };
const o = withoutRatings({ ...firm });
ok(o.rating === 0 && o.count === 0 && o.reviewCount === 0 && !('reviews' in o), 'withoutRatings takes the rating, the count and the reviews out');
ok(firmStrength({ rating: 5, reviewCount: 500 }) === 0, 'a hidden rating ranks nothing in the home feed');

// the routes that hand a firm to a page or a list all go through the switch
const src = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
ok(/withoutRatings\(JSON\.parse\(json\)\)/.test(src('../src/routes/dynamic.js')), 'the firm list (/firms_data.json and the inline lists) is cleaned');
const fp = src('../src/routes/firm-page.js');
ok((fp.match(/withoutRatings\(/g) || []).length >= 2, "a firm's own page and the firms near it are cleaned");
ok(/SHOW_GOOGLE_RATINGS \? Number\(r\.rating\)/.test(src('../src/lib/hubs.js')), 'the state hubs list no rating');
ok(/SHOW_GOOGLE_RATINGS \? r\.rating/.test(src('../src/routes/social.js')), 'the follow lists show no rating');

// the pages and scripts print nothing for a firm without one
ok(/f\.rating > 0 \? `<div class="frate">/.test(src('../find-lawyers.html')) && /f\.rating > 0 \? starString/.test(src('../find-lawyers.html')), 'the Find page prints no stars for an unrated firm');
ok(/\(f\.rating>0\?'<span class="ls-r ls-rate">/.test(src('../suggest.js')), 'the search suggestions print no stars for an unrated firm');
ok(!/No Google rating on LawDB yet/.test(src('../city-pages.js')), 'the city page does not announce that a firm has no rating');
const mp = src('../lawdb-map.js');
ok(/f\.rating > 0 \? \[\['rv', 'Reviews'\]\] : \[\]/.test(mp) && /anyRated \? chipHtml\('top'/.test(mp), 'the map has no Reviews tab and no Top rated chip without ratings');
ok(/if \(p\.r\) a\.appendChild\(pill\)/.test(src('../firm-map.js')), "a firm's profile map draws no rating tag under a pin without one");

const html = renderFirmPage({ firm: { ...withoutRatings({ ...firm }), tags: [], caseTypes: [], about: '' }, hours: null });
ok(typeof html === 'string' && !/Google reviews|star Google rating|pf-rv-sum/.test(html), "a firm's page prints no rating and no Google reviews");

if (fails) { console.log(`\n${fails} failed`); process.exit(1); }
console.log('ratings-hidden tests passed');
