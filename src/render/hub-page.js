// The state, city and practice-area landing pages (see src/lib/hubs.js). Drawn from the database; every piece of text from the data is escaped.
import * as C from './firm-chunks.generated.js';
import { esc } from './firm-page.js';
import { PRACTICE } from '../lib/practice.js';
import { PRACTICE_NOUN, PRACTICE_PEOPLE, hubPath, MAX_FIRMS_SHOWN } from '../lib/hubs.js';
import { STATE_SLUG } from '../lib/us.js';
import { ADSENSE_HEAD } from '../lib/adsense.js';

const ORIGIN = 'https://lawdb.ai';
// The shared header, footer and icons were written for pages one folder down ("../images/..."); these pages are two or three deep, so make them absolute.
const abs = (html) => html.replace(/\b(href|src)="\.\.\//g, '$1="/');

const CSS = `<style>
.hb-band{max-width:1120px;margin:0 auto;padding:clamp(28px,5vw,56px) clamp(16px,4vw,40px) 10px;box-sizing:border-box;color:#2a2a2a}
.hb-crumb{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 14px;font-size:13px;color:#5f5f5f}
.hb-crumb a{color:#5f5f5f;text-decoration:underline;text-decoration-color:#e0d6b8}
.hb-eyebrow{margin:0 0 10px;font:700 12px/1 'Inter',sans-serif;letter-spacing:.18em;text-transform:uppercase;color:#c9a050}
.hb-band h1{font-family:'Source Serif 4',serif;font-size:clamp(30px,5.5vw,48px);line-height:1.12;margin:0 0 12px;color:#2a2a2a}
.hb-intro{font-size:16px;line-height:1.65;color:#5f5f5f;max-width:46em;margin:0 0 18px}
.hb-cta{display:inline-block;background:#2a2a2a;color:#fff;font:700 14px/1 'Inter',sans-serif;border-radius:999px;padding:13px 22px;text-decoration:none}
.hb-cta:hover{background:#c9a050;color:#2a2a2a}
.hb-main{max-width:1120px;margin:0 auto;padding:clamp(18px,3vw,30px) clamp(16px,4vw,40px) 40px;box-sizing:border-box;color:#2a2a2a}
.hb-main h2{font-family:'Source Serif 4',serif;font-size:clamp(22px,3.4vw,28px);margin:34px 0 14px}
.hb-main h2:first-child{margin-top:0}
.hb-chips{display:flex;flex-wrap:wrap;gap:8px;list-style:none;margin:0;padding:0}
.hb-chips a{display:inline-flex;gap:6px;align-items:baseline;font-size:14px;color:#2a2a2a;background:#fff;border:1px solid #e8e8e8;border-radius:999px;padding:7px 14px;text-decoration:none}
.hb-chips a:hover{border-color:#c9a050;background:#f5f5f5}
.hb-chips small{color:#8a8a8a;font-size:12px}
.hb-list{display:grid;gap:14px;list-style:none;margin:0;padding:0}
.hb-firm{display:grid;grid-template-columns:64px 1fr auto;gap:16px;align-items:center;background:#fff;border:1px solid #e8e8e8;border-radius:16px;padding:16px 18px;box-shadow:0 2px 6px #ece6d3}
.hb-firm:hover{border-color:#c9a050}
.hb-logo{position:relative;display:flex;align-items:center;justify-content:center;width:64px;height:64px;background:#fff;border:1px solid #e8e8e8;border-radius:14px;overflow:hidden;font:700 18px/1 'Source Serif 4',serif;color:#8a6d2b}
.hb-logo img{position:absolute;inset:0;width:100%;height:100%;background:#fff;object-fit:contain;padding:6px;box-sizing:border-box}
.hb-name{font-family:'Source Serif 4',serif;font-size:19px;line-height:1.25;font-weight:700;color:#2a2a2a;text-decoration:none}
.hb-name:hover{text-decoration:underline}
.hb-feat{display:inline-block;margin-left:8px;font:700 10.5px/1 'Inter',sans-serif;letter-spacing:.08em;text-transform:uppercase;background:#c9a050;color:#2a2a2a;border-radius:999px;padding:4px 8px;vertical-align:middle}
.hb-meta{font-size:13.5px;color:#5f5f5f;margin-top:3px}
.hb-tags{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.hb-tags i{font-style:normal;font-size:12px;background:#f5f5f5;border-radius:999px;padding:3px 9px}
.hb-act{display:flex;flex-direction:column;gap:8px;align-items:flex-end}
.hb-act a{font:700 13.5px/1 'Inter',sans-serif;color:#2a2a2a;text-decoration:none;border:1px solid #2a2a2a;border-radius:999px;padding:9px 16px;white-space:nowrap}
.hb-act a:hover{background:#2a2a2a;color:#fff}
.hb-act a.hb-tel{border-color:#e8e8e8;font-weight:600}
.hb-more{margin:16px 0 0;font-size:14px;color:#5f5f5f}
@media(max-width:640px){.hb-firm{grid-template-columns:52px 1fr}.hb-logo{width:52px;height:52px}.hb-act{grid-column:1/-1;flex-direction:row;align-items:center}}
</style>`;

const picUrl = (u) => (/^https:/.test(u) || u.startsWith('/') ? u : `/${u}`);
const safePic = (u) => (typeof u === 'string' && (/^https:\/\/[^\s"'<>]+$/.test(u) || /^\/?[A-Za-z0-9_\-./]+$/.test(u)) ? u : '');
const showPhone = (p) => { const d = String(p || '').replace(/\D/g, ''); const m = d.length === 11 && d[0] === '1' ? d.slice(1) : d; return m.length === 10 ? `(${m.slice(0, 3)}) ${m.slice(3, 6)}-${m.slice(6)}` : ''; };
const plural = (n, one, many) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
const cut = (s, max) => (s.length <= max ? s : s.slice(0, max - 1).replace(/\s+\S*$/, '') + '…');

// Where the page is: "Miami, FL", "Florida", with the practice noun when there is one.
function wording(h) {
  const { spec, stateName, cityName } = h;
  const place = cityName ? `${cityName}, ${spec.state}` : stateName;
  const placeLong = cityName ? `${cityName}, ${stateName}` : stateName;
  const noun = spec.practice ? PRACTICE_NOUN[spec.practice] : '', people = spec.practice ? PRACTICE_PEOPLE[spec.practice] : '';
  return {
    place, placeLong, noun, people,
    title: spec.practice ? `${people} Lawyers in ${place} | LawDB.ai` : `${place} Lawyers & Law Firms | LawDB.ai`,
    h1: spec.practice ? `${people[0]}${people.slice(1).toLowerCase()} lawyers in ${placeLong}` : cityName ? `Lawyers and law firms in ${placeLong}` : `Lawyers and law firms in ${stateName}`,
  };
}

function intro(h, w) {
  const { spec, total, cities, practices } = h;
  const parts = [];
  if (spec.practice) {
    parts.push(`LawDB lists ${plural(total, 'law firm', 'law firms')} in ${w.placeLong} that handle ${w.noun.toLowerCase()} matters.`);
  } else {
    parts.push(`LawDB lists ${plural(total, 'law firm', 'law firms')} in ${w.placeLong}${spec.city ? '' : `, across ${plural(cities.length, 'city', 'cities')}`}.`);
    const top = practices.slice(0, 3).map((p) => `${PRACTICE_NOUN[p.ct]} (${p.n})`);
    if (top.length) parts.push(`The most common practice areas here are ${top.join(', ')}.`);
  }
  parts.push('Open a firm\'s profile to see its practice areas, address and phone number, then contact the firm directly or ask LawDB to match you with one.');
  return parts.join(' ');
}

function firmRow(f) {
  const src = safePic(f.logo);
  // The firm's initials sit under the logo, so they show when the logo is missing or fails to load.
  const logo = esc((f.initials || f.name.slice(0, 2)).toUpperCase()) +
    (src ? `<img src="${esc(picUrl(src))}" alt="" loading="lazy" decoding="async"${/^https:/.test(src) ? ' referrerpolicy="no-referrer" onerror="this.remove()"' : ''}>` : '');
  const tags = f.tags.slice(0, 3).map((t) => `<i>${esc(t)}</i>`).join('');
  const tel = showPhone(f.phone);
  return `<li class="hb-firm"><span class="hb-logo" aria-hidden="true">${logo}</span>` +
    `<div><a class="hb-name" href="/${esc(f.slug)}">${esc(f.name)}</a>${f.featured ? '<span class="hb-feat">Featured</span>' : ''}` +
    (f.address ? `<div class="hb-meta">${esc(f.address)}</div>` : '') + (tags ? `<div class="hb-tags">${tags}</div>` : '') + '</div>' +
    `<div class="hb-act"><a href="/${esc(f.slug)}">View profile</a>${tel ? `<a class="hb-tel" href="tel:${esc(String(f.phone).replace(/[^\d+]/g, ''))}">${esc(tel)}</a>` : ''}</div></li>`;
}

const chips = (items) => `<ul class="hb-chips">${items.map((i) => `<li><a href="${esc(i.href)}">${esc(i.label)} <small>${i.n}</small></a></li>`).join('')}</ul>`;

// The pieces of a hub page, so the city page (src/render/hub-map-page.js) can put the same SEO head, intro and firm list around the map.
export function hubParts(h) {
  const { spec } = h;
  const w = wording(h);
  const path = hubPath(spec);
  const url = ORIGIN + path;
  const kind = spec.practice ? `${w.noun.toLowerCase()} ` : '', towns = spec.city ? [] : h.cities.slice(0, 3).map((c) => c.name);
  const from = towns.length === 3 ? `, from ${towns[0]} and ${towns[1]} to ${towns[2]}` : '';
  const desc = cut(`${h.total.toLocaleString('en-US')} ${kind}${h.total === 1 ? 'firm' : 'firms'} in ${w.placeLong}${from}. See what each one handles, its address and phone number${spec.practice ? '' : ', on a map'}.`.replace(/^(\S+) (firms? in)/, '$1 law $2'), 158);
  const shown = h.firms.slice(0, MAX_FIRMS_SHOWN);
  const closer = (h.topics || []).filter((t) => t.practice === spec.practice && !spec.city);

  // Breadcrumb: United States > state > city > this page.
  const stateHref = `/${STATE_SLUG[spec.state]}`;
  const trail = [['LawDB', '/'], ['United States', '/find-lawyers'], [h.stateName, stateHref]];
  if (spec.city) trail.push([h.cityName, hubPath({ state: spec.state, city: spec.city })]);
  if (spec.practice) trail.push([`${w.people} lawyers`, path]);
  const crumbHtml = trail.map(([name, href], i) => (i === trail.length - 1 ? `<span>${esc(name)}</span>` : `<a href="${esc(href)}">${esc(name)}</a>`)).join('<span aria-hidden="true">›</span>');

  const listHtml = `<ul class="hb-list">${shown.map(firmRow).join('')}</ul>`;
  const sections = [];
  sections.push(`<h2>${spec.practice ? `${esc(w.noun)} firms in ${esc(w.place)}` : `Law firms in ${esc(w.place)}`}</h2>` +
    listHtml +
    (h.total > shown.length ? `<p class="hb-more">Showing ${shown.length} of ${h.total.toLocaleString('en-US')} firms. ${spec.city ? 'Narrow the list by practice area above.' : 'Pick a city below to see the rest.'}</p>` : ''));

  if (!spec.practice && h.practices.length) {
    const base = spec.city ? { state: spec.state, city: spec.city } : { state: spec.state };
    sections.unshift(`<h2>Practice areas in ${esc(w.place)}</h2>` + chips(h.practices.map((p) => ({ href: hubPath({ ...base, practice: p.ct }), label: `${PRACTICE_PEOPLE[p.ct]} lawyers`, n: p.n }))));
  } else if (spec.practice) {
    const base = spec.city ? { state: spec.state, city: spec.city } : { state: spec.state };
    if (closer.length) sections.unshift(chips(closer.map((t) => ({ href: t.href, label: t.label, n: t.n }))));
    sections.push(`<h2>Other law firms in ${esc(w.place)}</h2>` + chips([{ href: hubPath(base), label: `All lawyers in ${w.place}`, n: '' }]).replace(' <small></small>', ''));
  }
  let citiesHtml = '';
  if (!spec.city) {
    const list = h.cities.filter((c) => c.n >= 1).slice(0, 120);
    citiesHtml = chips(list.map((c) => ({ href: hubPath({ state: spec.state, city: c.slug, ...(spec.practice ? { practice: spec.practice } : {}) }), label: c.name, n: c.n })));
    sections.push(`<h2>Cities in ${esc(h.stateName)}</h2>` + citiesHtml);
  } else if (h.nearby.length) {
    citiesHtml = chips(h.nearby.map((c) => ({ href: hubPath({ state: spec.state, city: c.slug }), label: c.name, n: c.n })));
    sections.push(`<h2>Other cities in ${esc(h.stateName)}</h2>` + citiesHtml);
  }

  const ld = [
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: trail.map(([name, href], i) => ({ '@type': 'ListItem', position: i + 1, name, item: ORIGIN + href })) },
    { '@context': 'https://schema.org', '@type': 'CollectionPage', name: w.h1, url, description: desc, isPartOf: { '@type': 'WebSite', name: 'LawDB.ai', url: `${ORIGIN}/` },
      mainEntity: { '@type': 'ItemList', numberOfItems: h.total, itemListElement: shown.slice(0, 20).map((f, i) => ({ '@type': 'ListItem', position: i + 1, url: `${ORIGIN}/${f.slug}`, name: f.name })) } },
  ];
  const ldHtml = ld.map((o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`).join('\n');

  const meta = [
    `<title>${esc(w.title)}</title>`,
    `<meta name="description" content="${esc(desc)}">`,
    h.indexable ? '' : '<meta name="robots" content="noindex,follow">',
    `<link rel="canonical" href="${esc(url)}">`,
    `<meta property="og:title" content="${esc(w.title)}"><meta property="og:type" content="website"><meta property="og:url" content="${esc(url)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:site_name" content="LawDB.ai"><meta property="og:image" content="${ORIGIN}/images/og-default.jpg"><meta name="twitter:card" content="summary_large_image">`,
    ldHtml,
  ].filter(Boolean).join('\n');
  const band = [
    `  <header class="hb-band"><nav class="hb-crumb" aria-label="Breadcrumb">${crumbHtml}</nav><p class="hb-eyebrow">${esc(spec.city ? 'City guide' : 'State guide')}</p><h1>${esc(w.h1)}</h1>` +
      `<p class="hb-intro">${esc(intro(h, w))}</p><a class="hb-cta" href="/get-matched">Get matched with a lawyer</a></header>`,
  ].join('');
  const main = '  <main class="hb-main">' + sections.join('\n') + '</main>';
  const html = [
    '<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="UTF-8">\n' + (h.indexable ? ADSENSE_HEAD + '\n' : '') + abs(C.FAVICONS) + '\n<meta name="viewport" content="width=device-width, initial-scale=1.0">',
    meta,
    C.STYLE + CSS + '\n<link rel="stylesheet" href="/desktop.css">\n<link rel="stylesheet" href="/site.css">\n</head>',
    '<body>\n  ' + abs(C.HEADER.replace(/<a[^>]*>Back to results<\/a>/, '')),
    band,
    main,
    '  ' + abs(C.FOOTER),
    '</body>\n</html>\n',
  ].filter(Boolean).join('\n');
  return { html, meta, css: CSS, band, main, w, desc, url, indexable: !!h.indexable, crumb: `<nav class="hb-crumb" aria-label="Breadcrumb">${crumbHtml}</nav>`, listHtml, citiesHtml };
}

export const renderHubPage = (h) => hubParts(h).html;
