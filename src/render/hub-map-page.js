// A city page (and, with the same map, a state page) with the map: /florida/miami is the Find page's map and list, already set to that city (the way lawdb.ca's Vancouver page is), with the page's own heading above
// it and, under it, a feed of stories from the firms there (big cards, like a social feed; src/routes/home-news.js localNews, /local-news.js). The firm list and the city links the
// plain page has (src/render/hub-page.js) are kept in rows that open when tapped, so people see the news and search engines still find every firm. The plain page's intro and
// practice-area list are left out: the owner found them too basic to be useful (24 December 2026).
// It is made from the static Find page (find-lawyers.html) when asked for: the Find page's head is swapped for the city's (title, description, canonical, JSON-LD), its hero
// is hidden, and a short script picks the city once the map scripts have run. Only that state's firms are downloaded (/firms_data.json?state=FL); the rest are fetched the
// first time the search box is used (lawdb-map.js, LAWDB_SCOPE). ?firm=<slug> opens the map on that firm (a firm's own page links here with it).
import { hubParts } from './hub-page.js';
import { esc } from './firm-page.js';

// "images/x.png" and "./x.js" are written for the site root; this page is a folder down, so every relative address in a tag is made absolute. The page's own scripts are left
// alone (their templates have things like href="${f.url}" in them); only the tag that loads a script is fixed.
const fixTag = (tag) => tag.replace(/\b(href|src)="(?![a-z][a-z0-9+.-]*:|\/|#)(?:\.\/)*([^"]*)"/gi, (m, a, u) => `${a}="/${u.replace(/^(\.\.\/)+/, '')}"`);
const abs = (html) => html.replace(/(<script\b[^>]*>)([\s\S]*?)(<\/script>)|<(?![/!])[^>]*>/gi, (m, open, body, close) => (open !== undefined ? fixTag(open) + body + close : fixTag(m)));

// "Miami" and "FL" go into a script as JSON, with nothing that could close it.
const LS = new RegExp(String.fromCharCode(0x2028), 'g'), PS = new RegExp(String.fromCharCode(0x2029), 'g');
const js = (v) => JSON.stringify(v).replace(/</g, '\\u003c').replace(LS, '\\u2028').replace(PS, '\\u2029');

const CSS = `<style>
/* the Find page's own hero is not used here: the page has its own heading (.city-hero) above the map */
.fyh,.fyh-stats{display:none!important}
.hb-below{padding-bottom:0}
.hb-below .hb-crumb{margin:0}
.hb-folds{padding-top:8px}
/* a row that opens: "Browse lawyers by city in Texas (82 cities)" above the map, the firm list under the news */
.hb-fold{margin:0 0 12px;background:#fff;border:1px solid #e6d4a4;border-radius:12px;color:#2a2a2a}
.hb-fold>summary{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 16px;font:600 15px/1.35 'Inter',system-ui,sans-serif;cursor:pointer;list-style:none}
.hb-fold>summary::-webkit-details-marker{display:none}
.hb-fold>summary small{margin-left:auto;font-weight:600;font-size:13px;color:#6b6b6b;white-space:nowrap}
.hb-fold>summary::after{content:'';flex:none;width:8px;height:8px;margin:-4px 2px 0 0;border:solid #c9a050;border-width:0 2px 2px 0;transform:rotate(45deg)}
.hb-fold[open]>summary::after{margin-top:4px;transform:rotate(225deg)}
.hb-fold>summary:hover{background:#f7f7f7;border-radius:12px}
.hb-fold-in{padding:4px 16px 16px}
.hb-top{margin:12px 16px 0}
@media (min-width:760px){.hb-top{box-sizing:border-box;width:calc(100% - 80px);max-width:1200px;margin:14px auto 0}}
</style>`;
const fold = (cls, label, count, body) => `<details class="hb-fold${cls}"><summary><span>${label}</span><small>${count}</small></summary><div class="hb-fold-in">${body}</div></details>`;

export function renderCityMapPage(h, findHtml, { news = null } = {}) {
  // news: the first cards of the feed ({ html, next, title } from localNews), so they are in the page itself; without them /local-news.js asks for them
  const p = hubParts(h);
  let html = String(findHtml);
  if (!/<body[\s>]/.test(html) || !html.includes('<div class="results" id="results">') || !html.includes('id="localNews"')) return null; // not the page this was written for: the caller serves the plain page

  // head: the city's own title, description, canonical, social tags and JSON-LD take the place of the Find page's
  html = html
    .replace(/<title>[\s\S]*?<\/title>\s*/i, '')
    .replace(/<meta name="(?:description|robots)"[^>]*>\s*/gi, '')
    .replace(/<link rel="canonical"[^>]*>\s*/gi, '')
    .replace(/<meta (?:property="og:[a-z_:]+"|name="twitter:[a-z]+")[^>]*>\s*/gi, '')
    // the Find page's own heading is hidden here (.fyh): the place's heading is the only h1
    .replace(/<h1>(Find your <em>lawyer<\/em>)<\/h1>/, '<p>$1</p>')
    .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>\s*/gi, '');
  // a page that stays out of search results also stays out of the ads, as the plain page does
  if (!p.indexable) html = html.replace(/<meta name="google-adsense-account"[^>]*>\s*/i, '').replace(/<script async src="https:\/\/pagead2\.googlesyndication\.com[^>]*><\/script>\s*/i, '');
  const scope = `<script>var LAWDB_SCOPE = ${js(h.spec.state)};</script>`;
  html = html.replace(/<\/head>/i, () => `${p.meta}\n${p.css}\n${CSS}\n${scope}\n</head>`);
  // the page's heading above the map (the map's script styles a .city-hero as the heading of the page, as it does on lawdb.ca's city pages)
  const isState = !h.spec.city;
  const place = isState ? h.stateName : `${h.cityName}, ${h.stateName}`;
  const many = (n, one, more) => `(${n.toLocaleString('en-US')} ${n === 1 ? one : more})`;
  const nCities = h.cities.filter((c) => c.n >= 1).length;
  const top = isState
    ? `<div class="city-hero"><h1>Lawyers and law firms in ${esc(place)}</h1></div>\n${p.citiesHtml ? fold(' hb-top', `Browse lawyers by city in ${esc(h.stateName)}`, many(nCities, 'city', 'cities'), p.citiesHtml) : ''}`
    : `<div class="city-hero"><h1>Find a Lawyer in ${esc(place)}</h1></div>`;
  html = html.replace('<div class="results" id="results">', () => `${top}\n<div class="results" id="results">`);
  // under the map: the breadcrumb, the news feed (already in the Find page), then the firm list and the other cities in rows that open
  html = html.replace(/<section class="ln" id="localNews"[^>]*>/, (m) => `<section class="hb-main hb-below">${p.crumb}</section>\n${m}`);
  if (news && news.html) {
    html = html.replace(/(<h2 id="lnH">)[^<]*/, (m, open) => open + esc(news.title))
      .replace('<div class="lw-feed ln-feed" id="lnFeed">', () => `<div class="lw-feed ln-feed" id="lnFeed" data-key="${esc([h.spec.state, h.cityName || '', ''].join('|'))}" data-next="${news.next === null ? '' : Number(news.next)}">${news.html}`);
  }
  const folds = `<div class="hb-main hb-folds">${fold('', `Law firms in ${esc(place)}`, many(h.total, 'firm', 'firms'), p.listHtml)}` +
    `${!isState && p.citiesHtml ? fold('', `Other cities in ${esc(h.stateName)}`, many(h.nearby.length, 'city', 'cities'), p.citiesHtml) : ''}</div>`;
  html = html.replace('<!--/local-news-->', () => folds);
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
