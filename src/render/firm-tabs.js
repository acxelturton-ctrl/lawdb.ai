// Tabs on a firm profile: /<handle> (Overview), /<handle>/lawyers, /<handle>/articles, /<handle>/jobs.
// Every tab is its own page with its own address, title, description, canonical and breadcrumb, so each can be found in search on its own.
// A tab exists only when the firm has real content for it (tabsFor); a firm without it has no page at that address and no tab button, so nothing thin is published.
import { cleanDetails } from '../lib/details.js';
import { MAX_LAWYERS } from '../lib/lawyers.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const MIN_LAWYERS = 2;  // a "Lawyers" page of one name would be a stub
export const MIN_ARTICLES = 3; // same for the articles page
export const TAB_SLUGS = ['lawyers', 'articles', 'jobs'];

// Which tabs this firm has. `postCount` is how many of its blog posts are shown on LawDB (the feed is switched on); `lawyerCount` is how many lawyers
// with their own profile (and checked photo) it has. One full profile is real content; a bare list needs MIN_LAWYERS names.
export function tabsFor(firm, postCount = 0, lawyerCount = 0, jobCount = 0) {
  const d = cleanDetails(firm && firm.details);
  const tabs = ['overview'];
  if (lawyerCount >= 1 || (d && d.lawyers && d.lawyers.length >= MIN_LAWYERS)) tabs.push('lawyers');
  if (postCount >= MIN_ARTICLES) tabs.push('articles');
  if (jobCount >= 1) tabs.push('jobs'); // a Jobs page shows only while the firm has a live job (src/lib/jobs.js)
  return tabs;
}

export const tabPath = (slug, tab) => `/${slug}${tab && tab !== 'overview' ? `/${tab}` : ''}`;
export const lawyerPath = (slug) => `/lawyers/${slug}`; // a lawyer's own page is not under a firm

const LABEL = { overview: 'Overview', lawyers: 'Lawyers', articles: 'Articles', jobs: 'Jobs' };

// The tab bar: real links to separate pages (not a script that hides and shows parts of one page). Nothing is drawn for a firm with only an Overview.
export function tabNavHtml(f, tabs, current) {
  if (!tabs || tabs.length < 2) return '';
  const items = tabs.map((t) => {
    const on = t === current;
    return `<li><a href="${esc(tabPath(f.slug, t))}"${on ? ' aria-current="page" class="on"' : ''}>${esc(LABEL[t])}</a></li>`;
  }).join('');
  return `<nav class="pf-ptabs" aria-label="${esc(f.name)} sections"><ul>${items}</ul></nav>`;
}

export const TABNAV_CSS = `<style>
.pf-ptabs{margin:0 0 18px;border-bottom:1px solid #e8e8e8;overflow-x:auto;-webkit-overflow-scrolling:touch}
.pf-ptabs ul{display:flex;gap:4px;margin:0;padding:0;list-style:none;white-space:nowrap}
.pf-ptabs a{display:block;padding:12px 16px;font-weight:600;font-size:15px;color:#5f5f5f;text-decoration:none;border-bottom:3px solid transparent;margin-bottom:-1px}
.pf-ptabs a:hover{color:#1a1a1a}
.pf-ptabs a.on{color:#1a1a1a;border-bottom-color:#b8892b}
.pf-ptabs a:focus-visible{outline:2px solid #b8892b;outline-offset:-2px}
.pf-tabpage h2{margin:0 0 6px;font-size:22px}
.pf-tabpage .pf-lead{margin:0 0 18px;color:#5f5f5f}
.tl-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px;margin:0;padding:0;list-style:none}
.tl-card{display:flex;gap:12px;align-items:center;padding:14px;border:1px solid #e8e8e8;border-radius:12px;background:#fff}
.tl-av{flex:none;width:44px;height:44px;border-radius:50%;background:#f5f5f5;color:#7a5a14;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:15px}
.tl-card b{display:block;font-size:16px;line-height:1.25}
.tl-card span{display:block;color:#5f5f5f;font-size:14px}
.tl-note{margin:16px 0 0;color:#5f5f5f;font-size:14px}
.tl-areas{margin:22px 0 0}.tl-areas h3{margin:0 0 8px;font-size:17px}
.tl-areas ul{display:flex;flex-wrap:wrap;gap:8px;margin:0;padding:0;list-style:none}
.tl-areas li{padding:6px 12px;border:1px solid #e8e8e8;border-radius:999px;font-size:14px;background:#fff}
.tl-cta{margin:22px 0 0}
.tl-pro{padding:12px}.tl-ph{flex:none;line-height:0}.tl-ph img{width:64px;height:64px;border-radius:50%;object-fit:cover;background:#fff}
.tl-more{display:inline-block;margin-top:4px;font-size:13px;font-weight:600;color:#7a5a14}.tl-nm{color:#1a1a1a;text-decoration:none}.tl-nm:hover b{text-decoration:underline}
.tl-head{display:flex;gap:20px;align-items:center;flex-wrap:wrap;margin:0 0 18px}
.tl-big img{width:140px;height:140px;border-radius:16px;object-fit:cover;background:#fff;display:block}
.tl-role{margin:2px 0 12px;color:#5f5f5f}.tl-role a{color:inherit}
.tl-links{display:flex;flex-wrap:wrap;gap:8px}
.tl-soc{display:flex;flex-wrap:wrap;gap:14px;margin:12px 0 0;padding:0;list-style:none;font-size:14px}
.tl-p{margin:0 0 12px;line-height:1.65}
</style>`;

export const initials = (name) => String(name).replace(/^(?:Me|Mr\.?|Ms\.?|Mrs\.?|Dr\.?)\s+/i, '').split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase();

// Page-level facts for a tab: title, description, heading text. Plain text; the caller escapes it.
// Search results show about 60 characters of a title and 155 of a description, so a long firm name drops the town, then the site name, from the title,
// and a description is cut at the last whole word.
const fitTitle = (head, where) => [`${head} | ${where} | LawDB`, `${head} | ${where}`, `${head} | LawDB`].find((t) => t.length <= 62) || `${head} | LawDB`;
const fitDesc = (text, max = 158) => (text.length <= max ? text : text.slice(0, max + 1).replace(/\s+\S*$/, '').replace(/[,;:(\s]+$/, '') + '.');
export function tabMeta(f, tab, { lawyers = [], postCount = 0, jobs = [] } = {}) {
  const where = `${f.city}, ${f.state}`;
  if (tab === 'lawyers') {
    const n = lawyers.length;
    return {
      title: fitTitle(`Lawyers at ${f.name}`, where),
      description: fitDesc(`Meet the ${n} lawyers at ${f.name} (${where}), with their titles as listed on the firm's website.`),
      crumb: 'Lawyers',
    };
  }
  if (tab === 'jobs') {
    const names = jobs.slice(0, 2).map((j) => (j.title.length > 50 ? j.title.slice(0, 49).trimEnd() + '\u2026' : j.title));
    const open = jobs.length === 1 ? 'An open job' : `${jobs.length} open jobs`;
    return {
      title: fitTitle(`Jobs at ${f.name}`, where),
      description: fitDesc(`${open} at ${f.name} (${where}): ${names.join('; ')}. Apply on the firm's own site.`),
      crumb: 'Jobs',
    };
  }
  if (tab === 'articles') {
    return {
      title: fitTitle(`Articles by ${f.name}`, where),
      description: fitDesc(`Recent articles from ${f.name} (${where}): headlines and excerpts, with links to the full articles on the firm's website.`),
      crumb: 'Articles',
    };
  }
  return null;
}

export const PHOTO = (l, f, size) => !l.photo ? `<span class="tl-av" style="width:${size}px;height:${size}px" aria-hidden="true">${esc(initials(l.name))}</span>` : `<img src="${esc(l.photo)}" alt="${esc(`${l.name}${l.title ? `, ${l.title}` : ''}${(f ? f.name : l.firmName) ? ` at ${f ? f.name : l.firmName}` : ''}`)}" width="${size}" height="${size}" loading="lazy" referrerpolicy="no-referrer">`;

// The Lawyers page: a card for each lawyer who has a profile (photo, name, title, a link), or, for a firm with only names, the plain list.
// A lawyer on the Lawyer plan (`paid`) has a card that links to their own page; any other lawyer is a photo, a name and a title. At most MAX_LAWYERS are shown.
export function lawyersBodyHtml(f, details, lawyers = []) {
  const areas = (details && details.areas) || [];
  const card = (l) => l.paid
    ? `<li class="tl-card tl-pro"><a class="tl-ph" href="${esc(lawyerPath(l.slug))}" tabindex="-1" aria-hidden="true">${PHOTO(l, f, 64)}</a><div><a class="tl-nm" href="${esc(lawyerPath(l.slug))}"><b>${esc(l.name)}</b></a>${l.title ? `<span>${esc(l.title)}</span>` : ''}<a class="tl-more" href="${esc(lawyerPath(l.slug))}">View profile</a></div></li>`
    : `<li class="tl-card tl-pro"><span class="tl-ph">${PHOTO(l, f, 64)}</span><div><b>${esc(l.name)}</b>${l.title ? `<span>${esc(l.title)}</span>` : ''}</div></li>`;
  const cards = lawyers.length
    ? lawyers.slice(0, MAX_LAWYERS).map(card).join('')
    : ((details && details.lawyers) || []).slice(0, MAX_LAWYERS).map((l) =>
      `<li class="tl-card"><span class="tl-av" aria-hidden="true">${esc(initials(l.name))}</span><div><b>${esc(l.name)}</b>${l.title ? `<span>${esc(l.title)}</span>` : ''}</div></li>`).join('');
  return `<section class="pf-tabpage" aria-label="Lawyers at ${esc(f.name)}"><h2>Lawyers at ${esc(f.name)}</h2>` +
    `<p class="pf-lead">${esc(f.name)} is a law firm in ${esc(f.city)}, ${esc(f.state)}. These are the lawyers it shows on its own website.</p>` +
    `<ul class="tl-list">${cards}</ul>` +
    `<p class="tl-note">Names, titles and photos are taken from the firm's website. LawDB does not rank lawyers or vouch for any of them; check a lawyer's license with the state bar before you hire.</p>` +
    (areas.length ? `<div class="tl-areas"><h3>Practice areas the firm lists</h3><ul>${areas.map((a) => `<li>${esc(a)}</li>`).join('')}</ul></div>` : '') +
    `<p class="tl-cta"><a class="pf-btn pf-primary" href="#contact" data-open-contact><span>Request a consultation</span></a></p></section>`;
}
