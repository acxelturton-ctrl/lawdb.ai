// The layout of a page about one kind of case (src/topics). White, charcoal and gold; the drawing is the only big picture. Works without JavaScript: /topic.js turns the
// numbered notes into one at a time, swaps the firm list without a reload, and does the dates.
import * as C from './firm-chunks.generated.js';
import { esc } from './firm-page.js';
import { ADSENSE_HEAD } from '../lib/adsense.js';
import { STATES, STATE_SLUG } from '../lib/us.js';
import { STATE_RULES, BLAME } from '../lib/state-rules.js';
import { logoLook, bgStyle } from '../lib/logo-look.js';
import { LICENCE } from '../lib/licence-deadlines.js';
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
  const total = all.firms.length, nStates = Object.keys(all.byState).length, kind = esc(topic.firms.others);
  if (!state) return `${total.toLocaleString('en-US')} firms in ${nStates} states. Here are a few from around the country; pick yours to see the rest.`;
  const n = all.byState[state] || 0, name = esc(STATES[state]), more = `/${STATE_SLUG[state]}${topic.parent[1]}`;
  if (!n) return `No firm we list in ${name} has written about ${esc(topic.firms.subject)} yet. <a href="${more}">See ${name} ${kind} firms</a>.`;
  return `${n} ${n === 1 ? 'firm' : 'firms'} in ${name}${shown < n ? `, ${shown} shown` : ''}. <a href="${more}">See every ${kind} firm in ${name}</a>.`;
}

// The state rules a page can show. card: one state's; table: all of them.
const byName = (o) => Object.keys(o).sort((a, b) => STATES[a].localeCompare(STATES[b]));
const RULES = {
  injury: {
    card: (s) => { const [n, law, b, note] = STATE_RULES[s]; return `<div class="tp-rule"><p class="tp-big"><b>${years(n)}</b><span>to file a lawsuit, usually from the day of the crash</span></p><small>${esc(law)}</small></div>` +
      `<div class="tp-rule"><p class="tp-big"><b>${BLAME[b][1]}</b><span>of $100,000, if you were 20% to blame</span></p><small>${esc(BLAME[b][0])}</small></div>${note ? `<p class="tp-rnote">${esc(note)}</p>` : ''}`; },
    all: 'See all 50 states and D.C.', heads: ['State', 'Time to file', 'If you were partly to blame'],
    rows: () => byName(STATE_RULES).map((s) => { const [n, law, b] = STATE_RULES[s]; return [s, `${years(n)}<small>${esc(law)}</small>`, esc(BLAME[b][0])]; }),
  },
  licence: {
    card: (s) => { const l = LICENCE[s]; if (!l) return `<p class="tp-rnote">We have not confirmed ${esc(STATES[s])}’s deadline on an official page, so we will not guess. Look for it on the paper the officer or the court gave you, and count in days, not weeks.</p>`;
      const [n, from, name, href, note] = l;
      return (n ? `<div class="tp-rule"><p class="tp-big"><b>${n} days</b><span>to ask for a hearing, counted from ${esc(from)}</span></p>${src([name, href])}</div><div class="tp-rule tp-due" data-n="${n}"><p class="tp-big"><b>Put in the date</b><span>and we will count the days</span></p></div>` : '') + (note ? `<p class="tp-rnote">${esc(note)}${n ? '' : ` ${src([name, href])}`}</p>` : ''); },
    all: `See the ${Object.keys(LICENCE).length} states we have confirmed`, heads: ['State', 'Time to ask', 'Counted from'],
    rows: () => byName(LICENCE).map((s) => { const [n, from, name, href, note] = LICENCE[s]; return [s, `${n ? `${n} days` : 'See note'}<small>${src([name, href])}</small>`, n ? esc(from) : esc(note)]; }),
  },
};

const statePick = (state) => (id, label, blank) => `<select id="${id}" name="in" class="tp-pick" aria-label="${label}"><option value="">${blank}</option>${Object.keys(STATES).sort((a, b) => STATES[a].localeCompare(STATES[b])).map((s) => `<option value="${s}"${s === state ? ' selected' : ''}>${esc(STATES[s])}</option>`).join('')}</select>`;
const foot = (t) => `<p class="tp-method"><b>How we made this page.</b> ${esc(t.method)} Last checked ${esc(t.checked)}. This is general information, not legal advice, and LawDB is not a law firm.</p>`;

function shell(t, { title, name, description, path, trail, shown, total, main, data }) {
  const url = ORIGIN + path;
  const ld = [
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: trail.map(([n, h], i) => ({ '@type': 'ListItem', position: i + 1, name: n, item: ORIGIN + h })) },
    { '@context': 'https://schema.org', '@type': 'CollectionPage', name, url, description, image: ORIGIN + t.image, dateModified: t.checkedIso, inLanguage: 'en-US', isPartOf: { '@type': 'WebSite', name: 'LawDB.ai', url: `${ORIGIN}/` }, publisher: { '@type': 'Organization', name: 'LawDB.ai', url: `${ORIGIN}/` },
      mainEntity: { '@type': 'ItemList', numberOfItems: total, itemListElement: shown.slice(0, 20).map((f, i) => ({ '@type': 'ListItem', position: i + 1, url: `${ORIGIN}/${f.slug}`, name: f.name })) } },
  ];
  return abs(['<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="UTF-8">\n' + ADSENSE_HEAD + '\n' + C.FAVICONS + '\n<meta name="viewport" content="width=device-width, initial-scale=1.0">',
    `<title>${esc(title)}</title>`, `<meta name="description" content="${esc(description)}">`, '<meta name="robots" content="max-image-preview:large">', `<link rel="canonical" href="${url}">`,
    `<meta property="og:title" content="${esc(name)}"><meta property="og:type" content="website"><meta property="og:url" content="${url}"><meta property="og:description" content="${esc(description)}"><meta property="og:image" content="${ORIGIN}${t.image}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:site_name" content="LawDB.ai"><meta name="twitter:card" content="summary_large_image">`,
    ld.map((o) => `<script type="application/ld+json">${json(o)}</script>`).join('\n'),
    C.STYLE + '\n<link rel="stylesheet" href="/desktop.css">\n<link rel="stylesheet" href="/site.css">\n<link rel="stylesheet" href="/topic.css">\n</head>',
    '<body>\n  ' + C.HEADER.replace(/<a[^>]*>Back to results<\/a>/, ''),
    `<main class="tp" data-topic="${t.slug}">
  <nav class="tp-crumb" aria-label="Breadcrumb">${trail.map(([n, h], i) => (i === trail.length - 1 ? `<span>${esc(n)}</span>` : `<a href="${h}">${esc(n)}</a><span aria-hidden="true">›</span>`)).join('')}</nav>
${main}
  ${foot(t)}
</main>`,
    `<script type="application/json" id="tp-data">${json(data)}</script>`,
    '  ' + C.FOOTER, '<script src="/site.js" defer></script>', '<script src="/topic.js" defer></script>', '</body>\n</html>\n'].filter(Boolean).join('\n'));
}

const UNIT = { h: 'hours', m: 'months', y: 'years' };
const usd = (n) => `${n < 0 ? '-' : ''}$${Math.abs(Math.round(n)).toLocaleString('en-US')}`;

// The parts a page can have under its drawing and its firms. A topic gets the ones it has content for, in the order of t.order.
const PARTS = {
  // what is left of an offer. The same sums are in /topic.js.
  offer: (t) => { const o = t.offer, s = o.start, fee = (s.offer * s.fee) / 100, left = s.offer - fee - s.costs - s.bills;
    const field = (id, label, v, unit, step) => `<label>${label}<span class="tp-in">${unit === '$' ? '<i>$</i>' : ''}<input type="number" inputmode="decimal" min="0" step="${step}" id="${id}" value="${v}">${unit === '%' ? '<i>%</i>' : ''}</span></label>`;
    return `<section class="tp-sec tp-offer" id="offer"><div><h2>${esc(o.title)}</h2><p class="tp-text">${esc(o.text)}</p>
    <form class="tp-sums" hidden onsubmit="return false">${field('of-offer', 'The offer', s.offer, '$', 500)}${field('of-fee', 'Lawyer’s fee', s.fee, '%', 0.1)}${field('of-costs', 'Costs of the case', s.costs, '$', 100)}${field('of-bills', 'Medical money to pay back', s.bills, '$', 100)}<label class="wide">The fee is taken<select id="of-when"><option value="before">before the costs come out</option><option value="after">after the costs come out</option></select></label></form></div>
    <div class="tp-slip"><p class="tp-slip-h"><span>An example</span></p><dl aria-live="polite"><div><dt>The offer</dt><dd id="ol-offer">${usd(s.offer)}</dd></div><div><dt>Lawyer’s fee</dt><dd id="ol-fee">-${usd(fee)}</dd></div><div><dt>Costs of the case</dt><dd id="ol-costs">-${usd(s.costs)}</dd></div><div><dt>Medical money paid back</dt><dd id="ol-bills">-${usd(s.bills)}</dd></div><div class="sum"><dt>Left for you</dt><dd id="ol-left">${usd(left)}</dd></div></dl></div>
    <div class="tp-tip"><h3>${esc(o.tip[0])}</h3><p>${esc(o.tip[1])}</p></div><p class="tp-fine">${esc(o.note)}</p></section>`; },
  list: (t) => `<section class="tp-sec" id="list"><h2>${esc(t.list.title)}</h2><p class="tp-text">${esc(t.list.text)}</p><dl class="tp-ask">${t.list.items.map(([q, a]) => `<div><dt>${esc(q)}</dt><dd>${esc(a)}</dd></div>`).join('')}</dl>${t.list.note ? `<p class="tp-fine">${esc(t.list.note)}</p>` : ''}</section>`,
  facts: (t) => `<section class="tp-sec" id="facts"><h2>${esc(t.facts.title)}</h2><ul class="tp-facts">${t.facts.items.map(([big, text, s]) => `<li><b>${esc(big)}</b><p>${esc(text)}</p>${src(s)}</li>`).join('')}</ul></section>`,
  clock: (t) => `<section class="tp-sec" id="clock"><h2>${esc(t.clockTitle)}</h2><p class="tp-text">${esc(t.clockText)}</p>
    <p class="tp-date" hidden><label for="tp-day">Date of the crash</label><input type="date" id="tp-day" min="2015-01-01"></p><ol class="tp-clock">${t.clock.map((c) => `<li${c.n ? ` data-n="${c.n}" data-u="${c.unit}"${c.test ? ' data-test' : ''}` : ''}><span class="tp-when">${c.n ? `<b>${c.n}</b> ${UNIT[c.unit]}` : esc(c.label)}</span><div><h3>${esc(c.what)}</h3><p>${esc(c.why)} ${src(c.src)}</p></div><span class="tp-left" aria-live="off"></span></li>`).join('')}</ol><p class="tp-fine">${esc(t.clockNote)}</p></section>`,
  rules: (t, { state, pick }) => { const r = t.rules, R = RULES[r.kind];
    return `<section class="tp-sec" id="rules"><div class="tp-row"><h2>${esc(r.title)}</h2><form method="get" action="/${t.slug}#rules">${pick('tp-state3', 'Your state', 'Choose your state')}<noscript><button type="submit">Show</button></noscript></form></div><p class="tp-text">${esc(r.text)}</p>
    ${r.day ? `<p class="tp-date" hidden><label for="tp-from">${esc(r.day)}</label><input type="date" id="tp-from" min="2015-01-01"></p>` : ''}<div class="tp-rules" id="tp-rules" aria-live="polite">${state ? R.card(state) : ''}</div><details class="tp-all"><summary>${R.all}</summary><div class="tp-scroll"><table><thead><tr>${R.heads.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${R.rows().map(([s, a, b]) => `<tr><th scope="row">${esc(STATES[s])}</th><td>${a}</td><td>${b}</td></tr>`).join('')}</tbody></table></div></details><p class="tp-fine">${esc(r.note)}</p></section>`; },
  lookup: (t) => { const L = t.lookup; return `<section class="tp-sec tp-lookup" id="lookup"><div><h2>${esc(L.title)}</h2><p class="tp-text">${esc(L.text)}</p><form method="get" action="${esc(L.action)}" target="_blank" rel="noopener">${Object.entries(L.hidden).map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`).join('')}<label for="tp-dot">${esc(L.label)}</label><span><input id="tp-dot" name="${esc(L.field)}" inputmode="numeric" pattern="${esc(L.pattern)}" maxlength="8" required autocomplete="off"><button type="submit">${esc(L.button)}</button></span></form></div>
    <p class="tp-fact"><b>${esc(L.fact[0])}</b>${esc(L.fact[1])} ${src(L.fact[2])}</p></section>`; },
  ask: (t) => `<section class="tp-sec" id="ask"><h2>${esc(t.askTitle)}</h2><dl class="tp-ask">${t.ask.map(([q, a]) => `<div><dt>“${esc(q)}”</dt><dd>${esc(a)}</dd></div>`).join('')}</dl><p class="tp-fine">${esc(t.askNote)}</p></section>`,
  reads: (t, { reads }) => (reads.length ? `<section class="tp-sec" id="reads"><h2>${esc(t.readsTitle)}</h2><ul class="tp-reads">${reads.map((r) => `<li><a href="${esc(r.href)}">${safePic(r.image) ? `<img src="${esc(safePic(r.image))}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}<span><b>${esc(r.title)}</b><i>${esc(r.why)}</i><small>${esc(r.firmName)}, ${esc(r.state)}</small></span></a></li>`).join('')}</ul></section>` : ''),
};

// One page for the whole country. state: the one picked, if any; the address search engines are given is always the plain one.
export function renderTopicPage(t, { all, shown, faces, reads, state = '' }) {
  const pick = statePick(state), R = RULES[t.rules.kind], ctx = { state, pick, reads };
  const points = t.points.map((p, i) => `<li id="tp-p${i + 1}"><b>${i + 1}</b><div><h3>${esc(p.title)}</h3><p>${esc(p.text)}</p>${p.src.length ? `<p class="tp-srcs">${p.src.map(src).join('')}</p>` : ''}</div></li>`).join('');
  const dots = t.points.map((p, i) => `<a class="tp-dot" href="#tp-p${i + 1}" style="left:${p.x}%;top:${p.y}%" aria-label="${i + 1}. ${esc(p.title)}">${i + 1}</a>`).join('');
  const firms = `<section class="tp-sec" id="firms"><div class="tp-row"><h2>${esc(t.firms.heading)}<span id="tp-in">${state ? ` in ${esc(STATES[state])}` : ''}</span></h2><form method="get" action="/${t.slug}#firms">${pick('tp-state2', 'Show firms in', 'All states')}<noscript><button type="submit">Show</button></noscript></form></div>
    <p class="tp-line" id="tp-line" aria-live="polite">${listLine(t, all, state, shown.length)}</p><ul class="tp-firms" id="tp-firms">${firmCards(t, shown, faces)}</ul><p class="tp-fine">${esc(t.firms.note)}</p></section>`;
  return shell(t, { title: t.title, name: t.name, description: t.description, path: topicPath(t), trail: [['LawDB', '/'], t.parent, [t.name, topicPath(t)]], shown, total: all.firms.length,
    data: { names: STATES, rules: Object.fromEntries(Object.keys(STATES).map((s) => [s, R.card(s)])) },
    main: `  <header class="tp-head"><h1>${esc(t.name)}</h1><p>${esc(t.lede)}</p>
    <form class="tp-find" method="get" action="/${t.slug}#firms">${pick('tp-state', 'Your state', 'Choose your state')}<button type="submit">Show firms</button></form></header>
  <section class="tp-look" id="look" aria-label="${esc(t.pointsTitle)}"><div class="tp-art">${t.art}${dots}</div>
    <div class="tp-say"><h2>${esc(t.pointsTitle)}</h2><p class="tp-hint">${esc(t.pointsHint)}</p><ol class="tp-points">${points}</ol></div></section>
  <aside class="tp-aside"><h3>${esc(t.aside.title)}</h3><p>${esc(t.aside.text)} ${src(t.aside.src)}</p></aside>
  ${t.order.map((k) => (k === 'firms' ? firms : PARTS[k](t, ctx))).join('\n  ')}
` });
}
