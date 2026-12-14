// A city page with the map: /florida/miami is the Find page's map and list, already set to that city (the way lawdb.ca's Vancouver page is), with the page's own heading above
// it and, under it, the same intro, practice areas and firm list the plain page has (src/render/hub-page.js), so the page keeps its text and its links for search engines.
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
/* the Find page's own hero is not used here: the page has its own heading (.hb-band) above the map */
.fyh,.fyh-stats,#usmap,#browse{display:none!important}
.hb-below{padding-bottom:0}
.hb-below h2{margin-top:6px}
.hb-listing{padding-top:0}
</style>`;

export function renderCityMapPage(h, findHtml) {
  const p = hubParts(h);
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
  // intro, the practice areas, the firm list and the other cities
  const place = `${h.cityName}, ${h.stateName}`;
  html = html.replace('<div class="results" id="results">', () => `<div class="city-hero"><h1>Find a Lawyer in ${esc(place)}</h1></div>\n<div class="results" id="results">`);
  const lower = `  <section class="hb-main hb-below" aria-label="About lawyers in ${esc(h.cityName)}">${p.crumb}<h2>About lawyers in ${esc(place)}</h2><p class="hb-intro">${esc(p.intro)}</p></section>\n${p.main.replace('<main class="hb-main">', '<main class="hb-main hb-listing">')}`;
  html = html.replace(/<section class="hm" id="usmap"/, () => `${lower}\n<section class="hm" id="usmap"`);
  // the home page's decorative map is not on this page
  html = html.replace(/<link[^>]*home-map\.css[^>]*>\s*/gi, '').replace(/<script[^>]*home-map\.js[^>]*><\/script>\s*/gi, '');
  html = abs(html);

  // pick the city once the page's scripts have run (the same state the Find page sets for a city search), and take the ?city=&state= it writes back out of the address
  const pick = `<script>
(function(){
  var NAME = ${js(h.cityName)}, ST = ${js(h.spec.state)};
  function clean(){ try { var u = new URL(location.href); u.searchParams.delete('city'); u.searchParams.delete('state'); history.replaceState({}, '', u); } catch(e){} }
  pageScriptsP.then(function(){ return loadFirms(); }).then(function(){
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
