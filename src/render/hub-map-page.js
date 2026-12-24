// A city page (and, with the same map, a state page) with the map: /florida/miami is the Find page's map and list, already set to that city (the way lawdb.ca's Vancouver page is), with the page's own heading above
// it and, under it, the same firm list and city links the plain page has (src/render/hub-page.js), so the page keeps its links for search engines. The plain page's intro and
// practice-area list are left out: the owner found them too basic to be useful (24 December 2026).
// It is made from the static Find page (find-lawyers.html) when asked for: the Find page's head is swapped for the city's (title, description, canonical, JSON-LD), its hero
// is hidden, and a short script picks the city once the map scripts have run. Only that state's firms are downloaded (/firms_data.json?state=FL); the rest are fetched the
// first time the search box is used (lawdb-map.js, LAWDB_SCOPE). ?firm=<slug> opens the map on that firm (a firm's own page links here with it).
import { hubParts } from './hub-page.js';
import { esc } from './firm-page.js';
import { storyPath } from '../lib/stories.js';
import { safePostUrl } from './blog-cards.js';

// "images/x.png" and "./x.js" are written for the site root; this page is a folder down, so every relative address in a tag is made absolute. The page's own scripts are left
// alone (their templates have things like href="${f.url}" in them); only the tag that loads a script is fixed.
const fixTag = (tag) => tag.replace(/\b(href|src)="(?![a-z][a-z0-9+.-]*:|\/|#)(?:\.\/)*([^"]*)"/gi, (m, a, u) => `${a}="/${u.replace(/^(\.\.\/)+/, '')}"`);
const abs = (html) => html.replace(/(<script\b[^>]*>)([\s\S]*?)(<\/script>)|<(?![/!])[^>]*>/gi, (m, open, body, close) => (open !== undefined ? fixTag(open) + body + close : fixTag(m)));

// "Miami" and "FL" go into a script as JSON, with nothing that could close it.
const LS = new RegExp(String.fromCharCode(0x2028), 'g'), PS = new RegExp(String.fromCharCode(0x2029), 'g');
const js = (v) => JSON.stringify(v).replace(/</g, '\\u003c').replace(LS, '\\u2028').replace(PS, '\\u2029');

const CSS = `<style>
/* the Find page's own hero is not used here: the page has its own heading (.hb-band) above the map */
.fyh,.fyh-stats,#usmap,#browse{display:none!important}
.hb-below{padding-bottom:0}
.hb-below h2{margin-top:6px}
.hb-listing{padding-top:0}
/* a state page: the heading, a "browse by city" row, the map, then the news from firms in the state as a list that scrolls */
.hb-browse{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:12px 16px 0;padding:14px 16px;background:#f5f5f5;border:1px solid #e6d4a4;border-radius:12px;color:#2a2a2a;font:600 15px/1.35 'Inter',system-ui,sans-serif;text-decoration:none}
.hb-browse small{font-weight:600;color:#6b6b6b;white-space:nowrap}
.hb-browse:hover{border-color:#c9a050}
.hb-news{max-width:1100px;margin:18px auto 6px;padding:0 16px}
.hb-news h2{margin:0 0 4px}
.hb-news-sub{margin:0 0 12px;font-size:14px;color:#6b6b6b}
.hb-news-box{max-height:460px;overflow-y:auto;overscroll-behavior:contain;background:#fff;border:1px solid #e8e8e8;border-radius:14px;padding:4px 16px;-webkit-overflow-scrolling:touch}
.hb-news-i{display:flex;align-items:flex-start;gap:14px;padding:16px 0;border-bottom:1px solid #ececec;color:#2a2a2a;text-decoration:none}
.hb-news-i:last-child{border-bottom:0}
.hb-news-t{flex:1;min-width:0}
.hb-news-f{display:block;margin:0 0 6px;font-size:13px;line-height:1.35;color:#6b6b6b}
.hb-news-h{display:block;font:600 16px/1.4 'Inter',system-ui,sans-serif;color:#2a2a2a}
.hb-news-a{display:block;margin-top:8px;font-size:12.5px;color:#8c8c8c}
.hb-news-i:hover .hb-news-h{text-decoration:underline;text-decoration-color:#c9a050;text-underline-offset:3px}
.hb-news-i img{flex:none;width:96px;height:96px;object-fit:cover;border-radius:10px;background:#f0f0f0}
@media (min-width:760px){.hb-browse{box-sizing:border-box;width:calc(100% - 80px);max-width:1200px;margin:14px auto 0}.hb-news{max-width:1200px;padding:0 40px}.hb-news-i img{width:120px;height:90px}}
</style>`;

// "1 day 5 hours ago": how long ago a story was posted
export function ago(published, now = Date.now()) {
  const t = published ? Date.parse(String(published).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(String(published)) ? '' : 'Z')) : NaN;
  if (!Number.isFinite(t)) return '';
  const mins = Math.max(0, Math.floor((now - t) / 60000));
  if (mins < 60) return mins <= 1 ? 'just now' : `${mins} minutes ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} ${hrs === 1 ? 'hour' : 'hours'} ago`;
  const d = Math.floor(hrs / 24), rest = hrs - d * 24;
  if (d < 14) return `${d} ${d === 1 ? 'day' : 'days'}${rest ? ` ${rest} ${rest === 1 ? 'hour' : 'hours'}` : ''} ago`;
  return new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

// The news from the firms in a state, as a list that scrolls inside its own box (firm and city, headline, picture, how long ago). posts are already ranked (src/lib/home-feed.js:
// one picture once, a firm not back to back). Nothing is shown for a state with fewer than three stories.
export const MIN_NEWS = 3, MAX_NEWS = 12;
export function stateNewsHtml(posts, stateName, now = Date.now()) {
  const list = (posts || []).slice(0, MAX_NEWS);
  if (list.length < MIN_NEWS) return '';
  const items = list.map((p) => {
    const img = safePostUrl(p.image) ? p.image : '';
    return `<a class="hb-news-i" href="${esc(storyPath(p.firmSlug, p.id, p.title))}"><span class="hb-news-t"><span class="hb-news-f">${esc(p.firmName || '')}${p.city ? ` - ${esc(p.city)}, ${esc(p.state || '')}` : ''}</span>` +
      `<span class="hb-news-h">${esc(p.title || '')}</span><span class="hb-news-a">${esc(ago(p.publishedAt, now))}</span></span>` +
      (img ? `<img src="${esc(img)}" alt="" loading="lazy" width="120" height="90">` : '') + '</a>';
  }).join('');
  return `  <section class="hb-news" aria-label="News from law firms in ${esc(stateName)}"><h2>LawDB News in ${esc(stateName)}</h2><p class="hb-news-sub">Recent articles from law firms in ${esc(stateName)}.</p><div class="hb-news-box" tabindex="0">${items}</div></section>\n`;
}

export function renderCityMapPage(h, findHtml, { news = [], now = Date.now() } = {}) {
  const p = hubParts(h, { practiceChips: false });
  let html = String(findHtml);
  if (!/<body[\s>]/.test(html) || !html.includes('<div class="results" id="results">')) return null; // not the page this was written for: the caller serves the plain page

  // head: the city's own title, description, canonical, social tags and JSON-LD take the place of the Find page's
  html = html
    .replace(/<title>[\s\S]*?<\/title>\s*/i, '')
    .replace(/<meta name="(?:description|robots)"[^>]*>\s*/gi, '')
    .replace(/<link rel="canonical"[^>]*>\s*/gi, '')
    .replace(/<meta (?:property="og:(?:title|description|url|type|site_name|locale)"|name="twitter:(?:title|description)")[^>]*>\s*/gi, '')
    .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>\s*/gi, '');
  // a page that stays out of search results also stays out of the ads, as the plain page does
  if (!p.indexable) html = html.replace(/<meta name="google-adsense-account"[^>]*>\s*/i, '').replace(/<script async src="https:\/\/pagead2\.googlesyndication\.com[^>]*><\/script>\s*/i, '');
  const scope = `<script>var LAWDB_SCOPE = ${js(h.spec.state)};</script>`;
  html = html.replace(/<\/head>/i, () => `${p.meta}\n${p.css}\n${CSS}\n${scope}\n</head>`);
  // the page's heading above the map (the map's script styles a .city-hero as the heading of the page, as it does on lawdb.ca's city pages), and under the map the breadcrumb, the
  // firm list and the other cities
  const isState = !h.spec.city;
  const place = isState ? h.stateName : `${h.cityName}, ${h.stateName}`;
  if (isState) {
    const nCities = h.cities.filter((c) => c.n >= 1).length;
    const browse = nCities ? `<a class="hb-browse" href="#hb-cities"><span>Browse lawyers by city in ${esc(h.stateName)}</span><small>(${nCities.toLocaleString('en-US')} ${nCities === 1 ? 'city' : 'cities'}) &rsaquo;</small></a>` : '';
    html = html.replace('<div class="results" id="results">', () => `<div class="city-hero"><h1>Lawyers and law firms in ${esc(h.stateName)}</h1></div>\n${browse}\n<div class="results" id="results">`);
  } else {
    html = html.replace('<div class="results" id="results">', () => `<div class="city-hero"><h1>Find a Lawyer in ${esc(place)}</h1></div>\n<div class="results" id="results">`);
  }
  // under the map: (a state) the news from its firms, then the breadcrumb, the firm list and the other cities (no intro and no practice-area list: the owner found them too basic, 24 December 2026)
  const main = p.main.replace('<main class="hb-main">', '<main class="hb-main hb-listing">').replace(`<h2>Cities in ${esc(h.stateName)}</h2>`, () => `<h2 id="hb-cities">Cities in ${esc(h.stateName)}</h2>`);
  const lower = (isState ? stateNewsHtml(news, h.stateName, now) : '') +
    `  <section class="hb-main hb-below">${p.crumb}</section>\n${main}`;
  html = html.replace(/<section class="hm" id="usmap"/, () => `${lower}\n<section class="hm" id="usmap"`);
  // the home page's decorative map is not on this page
  html = html.replace(/<link[^>]*home-map\.css[^>]*>\s*/gi, '').replace(/<script[^>]*home-map\.js[^>]*><\/script>\s*/gi, '');
  html = abs(html);

  // pick the city once the page's scripts have run (the same state the Find page sets for a city search), and take the ?city=&state= it writes back out of the address
  const pick = `<script>
(function(){
  var NAME = ${js(h.cityName || '')}, ST = ${js(h.spec.state)};
  function clean(){ try { var u = new URL(location.href); u.searchParams.delete('city'); u.searchParams.delete('state'); history.replaceState({}, '', u); } catch(e){} }
  pageScriptsP.then(function(){ return loadFirms(); }).then(function(){
    if(!NAME){ selectedCase = null; selectedState = ST; selectedRegion = null; selectedCityName = null; showResults(true); clean(); return; }
    var c = findCity(NAME + ', ' + ST);
    if(!c) return;
    selectedCase = null; selectedState = c.state; selectedRegion = c.region; selectedCityName = c.name;
    showResults(true);
    clean();
  }).catch(function(){});
})();
</script>`;
  html = html.replace(/<\/body>/i, () => `${pick}\n</body>`);
  return html;
}
