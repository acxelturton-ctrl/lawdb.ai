// The layout of a page about one kind of case (src/topics). White, charcoal and gold; the drawing is the only big picture. Works without JavaScript: /topic.js turns the
// numbered notes into one at a time, swaps the firm list without a reload, and does the dates.
import * as C from './firm-chunks.generated.js';
import { esc } from './firm-page.js';
import { ADSENSE_HEAD } from '../lib/adsense.js';
import { STATES, STATE_SLUG } from '../lib/us.js';
import { STATE_RULES, BLAME } from '../lib/state-rules.js';
import { logoLook, bgStyle } from '../lib/logo-look.js';
import { MIN_INDEXABLE } from '../lib/hubs.js';
import { topicPath } from '../topics/index.js';

const ORIGIN = 'https://lawdb.ai';
const abs = (html) => html.replace(/\b(href|src)="\.\.\//g, '$1="/');
const json = (o) => JSON.stringify(o).replace(/</g, '\\u003c');
const safePic = (u) => (typeof u === 'string' && /^https:\/\/[^\s"'<>]+$/.test(u) ? u : typeof u === 'string' && /^\/?[A-Za-z0-9_\-./]+$/.test(u) ? '/' + u.replace(/^\//, '') : '');
const src = (s) => (s ? `<a class="tp-src" href="${esc(s[1])}" target="_blank" rel="noopener">${esc(s[0])}</a>` : '');
const tel = (p) => { const d = String(p || '').replace(/\D/g, '').replace(/^1(?=\d{10}$)/, ''); return d.length === 10 ? [`tel:+1${d}`, `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`] : null; };
const years = (n) => `${n} ${n === 1 ? 'year' : 'years'}`;

function logo(f) {
  const u = safePic(f.src || f.logoUrl), l = logoLook(f);
  return `<span class="tp-logo"${u ? bgStyle(l) : ''} aria-hidden="true">${esc((f.initials || f.name.slice(0, 2)).toUpperCase())}${u ? `<img${l.full ? ' class="full"' : ''}${bgStyle(l)} src="${esc(u)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.parentNode.removeAttribute('style');this.remove()">` : ''}</span>`;
}

export function firmCards(topic, firms, faces = {}) {
  return firms.map((f) => {
    const t = tel(f.phone), who = faces[f.slug] || [];
    return `<li class="tp-firm${f.featured ? ' on' : ''}">${logo(f)}<div class="tp-who"><a class="tp-name" href="/${esc(f.slug)}">${esc(f.name)}</a>${f.featured ? '<span class="tp-feat">Featured</span>' : ''}<span class="tp-city">${esc(f.city)}, ${esc(f.state)}</span></div>` +
      `<p class="tp-wrote">${f.n === 1 ? 'Wrote' : `${f.n} articles on ${esc(topic.firms.subject)}, including`} <a href="${esc(f.latest.href)}">${esc(f.latest.title)}</a></p>` +
      `<div class="tp-foot">${who.length ? `<span class="tp-faces">${who.map((w) => `<img src="${esc(w.photo)}" alt="${esc(w.name)}" title="${esc(w.name)}" width="34" height="34" loading="lazy">`).join('')}</span>` : ''}<span class="tp-acts">${t ? `<a href="${t[0]}" aria-label="Call ${esc(f.name)}">${t[1]}</a>` : ''}<a class="go" href="/${esc(f.slug)}">See the firm</a></span></div></li>`;
  }).join('');
}

// what the list says about itself: how many, and where to go when a state has none
export function listLine(topic, all, state, shown) {
  const total = all.firms.length, nStates = Object.keys(all.byState).length;
  if (!state) return `${total.toLocaleString('en-US')} firms in ${nStates} states. Here are a few from around the country; pick yours to see the rest.`;
  const n = all.byState[state] || 0, name = esc(STATES[state]), more = `/${STATE_SLUG[state]}${topic.parent[1]}`;
  if (!n) return `No firm we list in ${name} has written about ${esc(topic.firms.subject)} yet. <a href="${more}">See ${name} injury firms</a>.`;
  return `${n} ${n === 1 ? 'firm' : 'firms'} in ${name}${shown < n ? `, ${shown} shown` : ''}. <a href="${more}">See every injury firm in ${name}</a>.`;
}

const ruleHtml = (s) => { const [n, law, b, note] = STATE_RULES[s]; return `<div class="tp-rule"><p class="tp-big"><b>${years(n)}</b><span>to file a lawsuit, usually from the day of the crash</span></p><small>${esc(law)}</small></div>` +
  `<div class="tp-rule"><p class="tp-big"><b>${BLAME[b][1]}</b><span>of $100,000, if you were 20% to blame</span></p><small>${esc(BLAME[b][0])}</small></div>${note ? `<p class="tp-rnote">${esc(note)}</p>` : ''}`; };

const statePick = (state) => (id, label, blank) => `<select id="${id}" name="state" class="tp-pick" aria-label="${label}"><option value="">${blank}</option>${Object.keys(STATES).sort((a, b) => STATES[a].localeCompare(STATES[b])).map((s) => `<option value="${s}"${s === state ? ' selected' : ''}>${esc(STATES[s])}</option>`).join('')}</select>`;

// The states as links, so search engines and people without JavaScript reach every state's page. Only states with enough firms to fill a page.
const stateLinks = (t, all, except) => {
  const list = Object.keys(all.byState).filter((s) => s !== except && STATES[s] && all.byState[s] >= MIN_INDEXABLE).sort((a, b) => STATES[a].localeCompare(STATES[b]));
  return list.length ? `<details class="tp-all tp-states"><summary>${esc(t.name)} in ${except ? 'other states' : 'every state'}</summary><ul>${list.map((s) => `<li><a href="${topicPath(t, s)}">${esc(STATES[s])}</a> <small>${all.byState[s]}</small></li>`).join('')}</ul></details>` : '';
};
const foot = (t) => `<p class="tp-method"><b>How we made this page.</b> ${esc(t.method)} Last checked ${esc(t.checked)}. This is general information, not legal advice, and LawDB is not a law firm.</p>`;

function shell(t, { title, name, description, path, trail, shown, total, main, data = null, index = true }) {
  const url = ORIGIN + path;
  const ld = [
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: trail.map(([n, h], i) => ({ '@type': 'ListItem', position: i + 1, name: n, item: ORIGIN + h })) },
    { '@context': 'https://schema.org', '@type': 'CollectionPage', name, url, description, image: ORIGIN + t.image, dateModified: t.checkedIso, inLanguage: 'en-US', isPartOf: { '@type': 'WebSite', name: 'LawDB.ai', url: `${ORIGIN}/` }, publisher: { '@type': 'Organization', name: 'LawDB.ai', url: `${ORIGIN}/` },
      mainEntity: { '@type': 'ItemList', numberOfItems: total, itemListElement: shown.slice(0, 20).map((f, i) => ({ '@type': 'ListItem', position: i + 1, url: `${ORIGIN}/${f.slug}`, name: f.name })) } },
  ];
  return abs(['<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="UTF-8">\n' + (index ? ADSENSE_HEAD + '\n' : '') + C.FAVICONS + '\n<meta name="viewport" content="width=device-width, initial-scale=1.0">',
    `<title>${esc(title)}</title>`, `<meta name="description" content="${esc(description)}">`, index ? '<meta name="robots" content="max-image-preview:large">' : '<meta name="robots" content="noindex,follow">', `<link rel="canonical" href="${url}">`,
    `<meta property="og:title" content="${esc(name)}"><meta property="og:type" content="website"><meta property="og:url" content="${url}"><meta property="og:description" content="${esc(description)}"><meta property="og:image" content="${ORIGIN}${t.image}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:site_name" content="LawDB.ai"><meta name="twitter:card" content="summary_large_image">`,
    ld.map((o) => `<script type="application/ld+json">${json(o)}</script>`).join('\n'),
    C.STYLE + '\n<link rel="stylesheet" href="/desktop.css">\n<link rel="stylesheet" href="/site.css">\n<link rel="stylesheet" href="/topic.css">\n</head>',
    '<body>\n  ' + C.HEADER.replace(/<a[^>]*>Back to results<\/a>/, ''),
    `<main class="tp" data-topic="${t.slug}">
  <nav class="tp-crumb" aria-label="Breadcrumb">${trail.map(([n, h], i) => (i === trail.length - 1 ? `<span>${esc(n)}</span>` : `<a href="${h}">${esc(n)}</a><span aria-hidden="true">›</span>`)).join('')}</nav>
${main}
  ${foot(t)}
</main>`,
    data ? `<script type="application/json" id="tp-data">${json(data)}</script>` : '',
    '  ' + C.FOOTER, '<script src="/site.js" defer></script>', '<script src="/topic.js" defer></script>', '</body>\n</html>\n'].filter(Boolean).join('\n'));
}

// /truck-accident-lawyers/texas: the state's firms first, then its two rules. What is the same everywhere stays on the main page, one tap away.
export function renderTopicStatePage(t, { all, shown, faces, state }) {
  const name = STATES[state], n = all.byState[state] || 0, mine = all.firms.filter((f) => f.state === state), [yrs] = STATE_RULES[state];
  const towns = {}; for (const f of mine) towns[f.city] = (towns[f.city] || 0) + 1;
  const top = Object.entries(towns).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 3).filter(([, c]) => c > 1);
  const where = top.length > 1 ? ` The most are in ${top.length === 3 ? `${top[0][0]}, ${top[1][0]} and ${top[2][0]}` : `${top[0][0]} and ${top[1][0]}`}.` : '';
  const title = `${t.title.split(':')[0]} in ${name} | LawDB.ai`, h1 = `${t.name} in ${name}`, firms = `${n || 'No'} ${name} law ${n === 1 ? 'firm' : 'firms'}`;
  const description = `${n ? `${firms} with ${n === 1 ? 'its' : 'their'} own articles on ${t.firms.subject}, and phone numbers. ` : ''}${name} usually gives you ${years(yrs)} to sue. See what to save first.`;
  return shell(t, { title, name: h1, description, path: topicPath(t, state), trail: [['LawDB', '/'], [name, `/${STATE_SLUG[state]}`], [t.parent[0], `/${STATE_SLUG[state]}${t.parent[1]}`], [t.name, topicPath(t, state)]], shown, total: n, index: n >= MIN_INDEXABLE,
    main: `  <header class="tp-head"><h1>${esc(h1)}</h1><p>${n ? `${esc(firms)} ${n === 1 ? 'has' : 'have'} published ${n === 1 ? 'its' : 'their'} own articles about ${esc(t.firms.subject)}.${esc(where)} ` : ''}You usually have ${years(yrs)} to file a lawsuit here, but the evidence can be gone much sooner.</p>
    <form class="tp-find" method="get" action="/${t.slug}">${statePick(state)('tp-go', 'State', 'All states')}<button type="submit">Change state</button></form></header>
  <section class="tp-sec first" id="firms"><h2>${esc(t.firms.heading)}</h2><p class="tp-line">${n ? `<a href="/${STATE_SLUG[state]}${t.parent[1]}">See every ${esc(t.parent[0].toLowerCase())} firm in ${esc(name)}</a>` : listLine(t, all, state, 0)}</p><ul class="tp-firms" id="tp-firms">${firmCards(t, shown, faces)}</ul><p class="tp-fine">${esc(t.firms.note)}</p></section>
  <section class="tp-sec" id="rules"><h2>Two rules to know in ${esc(name)}</h2><div class="tp-rules">${ruleHtml(state)}</div><p class="tp-fine">${esc(t.rules.note)}</p></section>
  <a class="tp-main" href="/${t.slug}#look"><span class="tp-pic" aria-hidden="true">${t.art}</span><span class="tp-mt"><b>${esc(t.more[0])}</b><span>${esc(t.more[1])}</span></span></a>
  ${stateLinks(t, all, state)}` });
}

export function renderTopicPage(t, { all, shown, faces, reads }) {
  const state = '', name = '', pick = statePick('');
  const points = t.points.map((p, i) => `<li id="tp-p${i + 1}"><b>${i + 1}</b><div><h3>${esc(p.title)}</h3><p>${esc(p.text)}</p>${p.src.length ? `<p class="tp-srcs">${p.src.map(src).join('')}</p>` : ''}</div></li>`).join('');
  const dots = t.points.map((p, i) => `<a class="tp-dot" href="#tp-p${i + 1}" style="left:${p.x}%;top:${p.y}%" aria-label="${i + 1}. ${esc(p.title)}">${i + 1}</a>`).join('');
  const UNIT = { h: 'hours', m: 'months', y: 'years' };
  const clock = t.clock.map((c) => `<li${c.n ? ` data-n="${c.n}" data-u="${c.unit}"${c.test ? ' data-test' : ''}` : ''}><span class="tp-when">${c.n ? `<b>${c.n}</b> ${UNIT[c.unit]}` : esc(c.label)}</span><div><h3>${esc(c.what)}</h3><p>${esc(c.why)} ${src(c.src)}</p></div><span class="tp-left" aria-live="off"></span></li>`).join('');
  const table = Object.keys(STATE_RULES).sort((a, b) => STATES[a].localeCompare(STATES[b])).map((s) => { const [n, law, b] = STATE_RULES[s]; return `<tr><th scope="row">${esc(STATES[s])}</th><td>${years(n)}<small>${esc(law)}</small></td><td>${esc(BLAME[b][0])}</td></tr>`; }).join('');
  const L = t.lookup;
  const list = firmCards(t, shown, faces);
  return shell(t, { title: t.title, name: t.name, description: t.description, path: topicPath(t), trail: [['LawDB', '/'], t.parent, [t.name, topicPath(t)]], shown, total: all.firms.length,
    data: { names: STATES, rules: Object.fromEntries(Object.keys(STATE_RULES).map((s) => [s, ruleHtml(s)])), slugs: STATE_SLUG },
    main: `  <header class="tp-head"><h1>${esc(t.name)}</h1><p>${esc(t.lede)}</p>
    <form class="tp-find" method="get" action="/${t.slug}#firms">${pick('tp-state', 'Your state', 'Choose your state')}<button type="submit">Show firms</button></form></header>
  <section class="tp-look" id="look" aria-label="${esc(t.pointsTitle)}"><div class="tp-art">${t.art}${dots}</div>
    <div class="tp-say"><h2>${esc(t.pointsTitle)}</h2><p class="tp-hint">${esc(t.pointsHint)}</p><ol class="tp-points">${points}</ol></div></section>
  <aside class="tp-aside"><h3>${esc(t.aside.title)}</h3><p>${esc(t.aside.text)} ${src(t.aside.src)}</p></aside>
  <section class="tp-sec" id="firms"><div class="tp-row"><h2>${esc(t.firms.heading)}<span id="tp-in">${name ? ` in ${esc(name)}` : ''}</span></h2><form method="get" action="/${t.slug}#firms">${pick('tp-state2', 'Show firms in', 'All states')}<noscript><button type="submit">Show</button></noscript></form></div>
    <p class="tp-line" id="tp-line" aria-live="polite">${listLine(t, all, state, shown.length)}</p><ul class="tp-firms" id="tp-firms">${list}</ul><p class="tp-fine">${esc(t.firms.note)}</p>${stateLinks(t, all, '')}</section>
  <section class="tp-sec" id="clock"><h2>${esc(t.clockTitle)}</h2><p class="tp-text">${esc(t.clockText)}</p>
    <p class="tp-date" hidden><label for="tp-day">Date of the crash</label><input type="date" id="tp-day" min="2015-01-01"></p><ol class="tp-clock">${clock}</ol><p class="tp-fine">${esc(t.clockNote)}</p></section>
  <section class="tp-sec" id="rules"><div class="tp-row"><h2>${esc(t.rules.title)}</h2><form method="get" action="/${t.slug}#rules">${pick('tp-state3', 'Your state', 'Choose your state')}<noscript><button type="submit">Show</button></noscript></form></div><p class="tp-text">${esc(t.rules.text)}</p>
    <div class="tp-rules" id="tp-rules" aria-live="polite">${state ? ruleHtml(state) : ''}</div><details class="tp-all"><summary>See all 50 states and D.C.</summary><div class="tp-scroll"><table><thead><tr><th>State</th><th>Time to file</th><th>If you were partly to blame</th></tr></thead><tbody>${table}</tbody></table></div></details><p class="tp-fine">${esc(t.rules.note)}</p></section>
  <section class="tp-sec tp-lookup" id="lookup"><div><h2>${esc(L.title)}</h2><p class="tp-text">${esc(L.text)}</p><form method="get" action="${esc(L.action)}" target="_blank" rel="noopener">${Object.entries(L.hidden).map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`).join('')}<label for="tp-dot">${esc(L.label)}</label><span><input id="tp-dot" name="${esc(L.field)}" inputmode="numeric" pattern="${esc(L.pattern)}" maxlength="8" required autocomplete="off"><button type="submit">${esc(L.button)}</button></span></form></div>
    <p class="tp-fact"><b>${esc(L.fact[0])}</b>${esc(L.fact[1])} ${src(L.fact[2])}</p></section>
  <section class="tp-sec" id="ask"><h2>${esc(t.askTitle)}</h2><dl class="tp-ask">${t.ask.map(([q, a]) => `<div><dt>“${esc(q)}”</dt><dd>${esc(a)}</dd></div>`).join('')}</dl><p class="tp-fine">${esc(t.askNote)}</p></section>
  ${reads.length ? `<section class="tp-sec" id="reads"><h2>${esc(t.readsTitle)}</h2><ul class="tp-reads">${reads.map((r) => `<li><a href="${esc(r.href)}">${safePic(r.image) ? `<img src="${esc(safePic(r.image))}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}<span><b>${esc(r.title)}</b><i>${esc(r.why)}</i><small>${esc(r.firmName)}, ${esc(r.state)}</small></span></a></li>`).join('')}</ul></section>` : ''}
` });
}
