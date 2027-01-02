// A lawyer's own page: /lawyers/<name>-<city>-<state>. Lawyers are listed apart from law firms; this page exists only while the lawyer is on the Lawyer plan
// (src/lib/lawyers.js), whatever plan their firm is on. A lawyer linked to a listed firm has the firm's header card and tabs above their own part, as on lawdb.ca (`profile`, loaded by
// src/routes/lawyer-page.js); one with no firm has the same page without them.
import * as C from './firm-chunks.generated.js';
import { esc, jsonForHtml, profileCard, breadcrumb, carousel, likeAside, metaFromAbout } from './firm-page.js';
import { TABNAV_CSS, tabNavHtml, tabPath, lawyerPath, lawyerAvatar, LAWYER_NOTE } from './firm-tabs.js';
import { NET_LABEL, showPhone } from '../lib/lawyers.js';
import { lawyerAbout } from '../lib/lawyer-bio.js';
import { STATES, STATE_SLUG } from '../lib/us.js';
import { ADSENSE_HEAD } from '../lib/adsense.js';

const CSS = '<style>.lp-main{max-width:760px}.lp-links .pf-btn{flex:none}@media(max-width:520px){.lp-links .pf-btn{flex:1 1 auto}}</style>';

const abs = (html) => html.replace(/\b(href|src)="\.\.\//g, '$1="/');

// "Dana Morris - Criminal Defense Attorney | Panama City, FL | LawDB": the title and the firm only while they fit a search result
function titleOf(l, where) {
  const role = l.title ? ` - ${l.title}` : '', at = l.firmName ? ` at ${l.firmName}` : '';
  const tries = [`${l.name}${role}${at} | ${where} | LawDB`, `${l.name}${role} | ${where} | LawDB`, `${l.name}, Lawyer${at} | ${where}`, `${l.name}, Lawyer | ${where} | LawDB`];
  return tries.find((t) => t.length <= 65) || tries[3];
}

export function lawyerMeta(l) {
  const about = lawyerAbout({ lawyer: l, firmName: l.firmName, city: l.city, state: l.state });
  const where = `${l.city}, ${l.state}`;
  return {
    about,
    title: titleOf(l, where),
    description: metaFromAbout((l.bio || [])[0]) || about.description,
  };
}

export function lawyerLd(l, url, origin) {
  return {
    '@context': 'https://schema.org', '@type': 'Person', name: l.name, ...(l.title ? { jobTitle: l.title } : {}), ...(l.photo ? { image: l.photo.startsWith('/') ? origin + l.photo : l.photo } : {}), url,
    address: { '@type': 'PostalAddress', addressLocality: l.city, addressRegion: l.state, addressCountry: 'US' },
    ...(l.firmSlug ? { worksFor: { '@type': 'LegalService', name: l.firmName, url: `${origin}/${l.firmSlug}` } } : {}),
    ...(l.phone ? { telephone: `+1${l.phone}` } : {}), ...(l.email ? { email: l.email } : {}),
    ...(Object.keys(l.socials || {}).length || l.sourceUrl ? { sameAs: [...Object.values(l.socials || {}), ...(l.sourceUrl ? [l.sourceUrl] : [])] } : {}),
    ...((l.areas || []).length ? { knowsAbout: l.areas } : {}),
  };
}

export function renderLawyerPage(l, { origin = 'https://lawdb.ai', profile = null } = {}) {
  const { about, title, description } = lawyerMeta(l);
  const url = `${origin}/lawyers/${l.slug}`;
  const prov = STATES[l.state] || l.state;
  const ps = STATE_SLUG[l.state];
  const first = l.name.split(' ')[0];
  const thin = !((l.bio && l.bio.length) || (l.areas && l.areas.length));
  const trail = [['LawDB', `${origin}/`], ['United States', `${origin}/find-lawyers`], ...(ps ? [[prov, `${origin}/${ps}/`]] : []), [l.name, url]];
  const crumbLd = { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: trail.map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })) };
  const f = profile && profile.firm;
  const btn = (href, text, ext) => `<a class="pf-btn" href="${esc(href)}"${ext ? ' target="_blank" rel="noopener nofollow me"' : ''}>${esc(text)}</a>`;
  const links = (l.phone ? btn(`tel:+1${l.phone}`, `Call ${showPhone(l.phone)}`) : '') + (l.email ? btn(`mailto:${l.email}`, `Email ${first}`) : '') +
    Object.keys(l.socials || {}).map((k) => btn(l.socials[k], NET_LABEL[k], true)).join('') + (l.sourceUrl ? btn(l.sourceUrl, 'On the firm\'s website', true) : '') +
    (l.firmSlug ? `<a class="pf-btn pf-primary" href="/${esc(l.firmSlug)}#contact">Request a consultation</a>` : '');
  const paras = (l.bio && l.bio.length ? l.bio : about.paragraphs).map((p) => `<p>${esc(p)}</p>`).join('');
  const areas = (l.areas || []).length ? `<section class="pf-lawyers"><h2>Practice areas</h2><ul class="lp-tags">${l.areas.map((a) => `<li>${esc(a)}</li>`).join('')}</ul></section>` : '';
  const where = `${esc(l.city)}, ${esc(prov)}`;
  const role = l.firmSlug ? `${l.title ? `${esc(l.title)} at ` : 'At '}<a href="/${esc(l.firmSlug)}" style="color:inherit">${esc(l.firmName)}</a>, ${where}` : `${l.title ? `${esc(l.title)}, ` : ''}${where}`;
  const others = ((profile && profile.lawyers) || []).filter((x) => x.slug !== l.slug).slice(0, 6);
  const more = others.length ? `<section class="pf-lawyers" aria-label="More lawyers at ${esc(l.firmName)}"><h2>More lawyers at ${esc(l.firmName)}</h2><ul>${others.map((x) => `<li>${x.paid ? `<a href="${esc(lawyerPath(x.slug))}">${esc(x.name)}</a>` : `<span>${esc(x.name)}</span>`}</li>`).join('')}</ul><a class="all" href="${esc(tabPath(l.firmSlug, 'lawyers'))}">See all lawyers &rarr;</a></section>` : '';
  const top = f
    ? breadcrumb(f, STATES[f.state] || f.state, l.name) + profileCard(f, { overview: false, managed: profile.managed, verified: profile.verified, contact: `/${f.slug}#contact` }) + tabNavHtml(f, profile.tabs, 'lawyers', profile.counts) +
      (profile.tabs.includes('lawyers') ? `<p class="lp-back"><a href="${esc(tabPath(f.slug, 'lawyers'))}">&larr; All lawyers at ${esc(f.name)}</a></p>` : '')
    : breadcrumb({ city: l.city, state: l.state }, prov, l.name);
  const body = `<article aria-label="${esc(l.name)}"><div class="lp-head">${lawyerAvatar(l, l.firmName, true)}<div><h1 class="pf-h1">${esc(l.name)}</h1><p class="t">${role}</p></div></div>` +
    `<section class="lp-bio" aria-label="About ${esc(l.name)}"><h2>About ${esc(l.name)}</h2>${paras}</section>${areas}<div class="lp-links">${links}</div>${more}<p class="pf-note">${LAWYER_NOTE}</p></article>`;
  const page = [
    '<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="UTF-8">\n' + ADSENSE_HEAD + '\n' + C.FAVICONS + '\n<meta name="viewport" content="width=device-width, initial-scale=1.0">',
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(description)}">`,
    `<meta property="og:title" content="${esc(title.replace(/ \| LawDB$/, ''))}">`,
    `<meta property="og:description" content="${esc(description)}">`,
    '<meta property="og:type" content="profile">',
    `<link rel="canonical" href="${esc(url)}">`,
    `<meta property="og:url" content="${esc(url)}">`,
    ...(thin ? ['<meta name="robots" content="noindex,follow">'] : []), // a page with nothing but the generated text stays out of search until the lawyer adds a biography or practice areas
    '<meta property="og:site_name" content="LawDB.ai">',
    `<meta property="og:image" content="${l.photo ? esc(l.photo.startsWith('/') ? origin + l.photo : l.photo) : `${origin}/images/og-default.jpg`}">`,
    `<script type="application/ld+json">\n${jsonForHtml(lawyerLd(l, url, origin))}\n</script>`,
    `<script type="application/ld+json">\n${jsonForHtml(crumbLd)}\n</script>`,
    C.STYLE + TABNAV_CSS + CSS + '\n<link rel="stylesheet" href="/desktop.css">\n<link rel="stylesheet" href="/site.css?v=3">\n</head>',
    '<body class="pg-firm pg-msp">\n  ' + C.HEADER,
    `  <div class="wrap pf-wrap">\n   <div class="pf-main">\n    ${top}\n    ${body}`,
    f ? carousel(f, profile.nearby) : '',
    `\n   </div>${f ? likeAside(profile.nearby) : ''}\n  </div>\n  ` + C.FOOTER,
  ].join('\n');
  return abs(page);
}
