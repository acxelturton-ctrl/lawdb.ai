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

// The tab bar, as on lawdb.ca: real links to separate pages (not a script that hides and shows parts of one page), each with how many it holds. Nothing is drawn for a firm with only an Overview.
export function tabNavHtml(f, tabs, current, counts = {}) {
  if (!tabs || tabs.length < 2) return '';
  return `<nav class="pf-tabs" aria-label="${esc(f.name)} sections">${tabs.map((t) => `<a href="${esc(tabPath(f.slug, t))}"${t === current ? ' aria-current="page"' : ''}>${esc(LABEL[t])}${counts[t] ? ` <span class="n">${Number(counts[t])}</span>` : ''}</a>`).join('')}</nav>`;
}

// Styles of the tab bar, the Lawyers page and a lawyer's own page.
export const TABNAV_CSS = `<style>.pf-tabs{display:flex;gap:4px;margin:0 0 20px;border-bottom:1px solid #e8e8e8;overflow-x:auto;scrollbar-width:none}.pf-tabs::-webkit-scrollbar{display:none}.pf-tabs a{flex:none;display:inline-flex;align-items:center;gap:7px;padding:12px 16px;font:600 15px Inter,sans-serif;color:#5f5f5f;text-decoration:none;border-bottom:3px solid transparent;margin-bottom:-1px;white-space:nowrap}.pf-tabs a:hover{color:#2a2a2a}.pf-tabs a[aria-current="page"]{color:#2a2a2a;border-bottom-color:#c9a050}.pf-tabs .n{font:700 12px Inter,sans-serif;background:#f5f5f5;color:#8a6a1f;border-radius:999px;padding:2px 8px}.pf-h1{margin:0 0 8px;font:700 clamp(24px,3vw,32px)/1.15 "Source Serif 4",Georgia,serif;color:#2a2a2a}.pf-lede{margin:0 0 18px;color:#5f5f5f;font-size:15.5px;line-height:1.55}.pf-note{margin:6px 0 24px;font-size:13.5px;line-height:1.5;color:#5f5f5f}.pf-note a{color:#c9a050;font-weight:600}.lw-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px;margin:0 0 18px}.lw-person{display:flex;gap:14px;align-items:flex-start;background:#fff;border:1px solid #e8e8e8;border-radius:14px;padding:14px}.lw-av{flex:none;width:64px;height:64px;border-radius:50%;background:#2a2a2a;color:#e2bd6a;display:grid;place-items:center;font:700 20px "Source Serif 4",Georgia,serif;overflow:hidden}.lw-av img{width:100%;height:100%;object-fit:cover;display:block}.lw-av-lg{width:96px;height:96px;font-size:30px}.lw-person b{display:block;font:700 16px/1.25 Inter,sans-serif;color:#2a2a2a}.lw-person b a{color:inherit;text-decoration:none}.lw-person b a:hover{text-decoration:underline;text-decoration-color:#c9a050;text-underline-offset:3px}.lw-person span.t{display:block;margin-top:3px;font:500 13.5px/1.4 Inter,sans-serif;color:#5f5f5f}.lw-person span.f{display:block;margin-top:5px;font:500 12.5px/1.4 Inter,sans-serif;color:#5f5f5f}.lw-person .lw-feat{display:inline-block;margin:0 0 5px;font:700 10.5px Inter,sans-serif;letter-spacing:.06em;text-transform:uppercase;background:#c9a050;color:#2a2a2a;border-radius:999px;padding:2px 9px}.lw-person .call{display:block;margin-top:6px;font:700 13.5px Inter,sans-serif;color:#2a2a2a;text-decoration:none}.lw-person a.call:hover{color:#c9a050}.lw-person .go{display:inline-block;margin-top:8px;font:700 13px Inter,sans-serif;color:#c9a050;text-decoration:none}.pf-lawyers{margin:22px 0}.pf-lawyers h2{font-size:18px;margin:0 0 10px}.pf-lawyers ul{margin:0 0 10px;padding:0;list-style:none;display:flex;flex-wrap:wrap;gap:8px}.pf-lawyers li a,.pf-lawyers li span{display:inline-block;padding:7px 12px;border:1px solid #e8e8e8;border-radius:999px;background:#fff;font:600 14px Inter,sans-serif;color:#2a2a2a;text-decoration:none}.pf-lawyers li a:hover{border-color:#c9a050}.pf-lawyers .all{font:700 14px Inter,sans-serif;color:#c9a050;text-decoration:none}.lp-head{display:flex;gap:18px;align-items:center;margin:0 0 16px}.lp-head .pf-h1{margin:0}.lp-head .t{margin:4px 0 0;color:#5f5f5f;font:500 15.5px/1.4 Inter,sans-serif}.lp-facts{margin:18px 0;display:grid;grid-template-columns:max-content 1fr;gap:8px 18px;font-size:15px;line-height:1.5}.lp-facts dt{font-weight:700;color:#5f5f5f}.lp-facts dd{margin:0}.lp-links{display:flex;flex-wrap:wrap;gap:10px;margin:0 0 22px}.lp-back{margin:0 0 18px}.lp-back a{font:700 14px Inter,sans-serif;color:#c9a050;text-decoration:none}@media(max-width:520px){.lp-facts{grid-template-columns:1fr;gap:2px}.lp-facts dd{margin-bottom:8px}.lp-head{flex-direction:column;align-items:flex-start}}.lw-ver{display:flex;align-items:center;gap:6px;margin:3px 0 0;font:600 12.5px/1.3 Inter,sans-serif;color:#2a2a2a}.lw-ver svg{flex:none;width:16px;height:16px;padding:2px;box-sizing:border-box;border-radius:50%;background:#e2bd6a;color:#2a2a2a}.lp-bio{margin:0 0 18px}.lp-bio h2{margin:0 0 8px;font:700 20px/1.25 "Source Serif 4",Georgia,serif}.lp-bio p{margin:0 0 12px;font:400 16px/1.7 Inter,sans-serif;color:#3a3a3a}.lp-bio p:last-child{margin-bottom:0}.lp-ver{display:flex;gap:14px;align-items:flex-start;margin:0 0 18px;padding:16px 18px;border:1px solid #e6d4a4;border-left:4px solid #c9a050;border-radius:14px;background:#fff}.lp-ver-ic{flex:none;width:34px;height:34px;border-radius:50%;background:#e2bd6a;color:#2a2a2a;display:grid;place-items:center}.lp-ver-ic svg{width:20px;height:20px}.lp-tags{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:8px}.lp-tags li{background:#f5f5f5;border:1px solid #e6d4a4;border-radius:999px;padding:6px 14px;font:600 13.5px Inter,system-ui,sans-serif;color:#2a2a2a}.pf-tabpage{margin:0 0 20px}.pf-tabs a:focus-visible{outline:2px solid #c9a050;outline-offset:-2px}</style>`;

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

// The round picture of a lawyer: their approved photo, else their initials.
export const lawyerAvatar = (l, firmName, big) => `<span class="lw-av${big ? ' lw-av-lg' : ''}">${l.photo ? `<img src="${esc(l.photo)}" alt="${esc(`${l.name}${l.title ? `, ${l.title}` : ''}${firmName ? ` at ${firmName}` : ''}`)}" width="96" height="96"${big ? '' : ' loading="lazy"'} referrerpolicy="no-referrer">` : esc(initials(l.name))}</span>`;
export const LAWYER_NOTE = 'Taken from the firm\'s own website and not checked with the state bar. Something to correct or remove? <a href="/contact">Tell us</a>.';

// The Lawyers page: a card for each lawyer who has a profile (photo, name, title, a link), or, for a firm with only names, the plain list.
// A lawyer on the Lawyer plan (`paid`) has a card that links to their own page; any other lawyer is a photo, a name and a title. At most MAX_LAWYERS are shown.
export function lawyersBodyHtml(f, details, lawyers = []) {
  const list = (lawyers.length ? lawyers : (details && details.lawyers) || []).slice(0, MAX_LAWYERS);
  const card = (l) => {
    const href = l.paid && l.slug ? esc(lawyerPath(l.slug)) : '';
    return `<li class="lw-person">${lawyerAvatar(l, f.name)}<div><b>${href ? `<a href="${href}">${esc(l.name)}</a>` : esc(l.name)}</b>${l.title ? `<span class="t">${esc(l.title)}</span>` : ''}${href ? `<a class="go" href="${href}">View profile &rarr;</a>` : ''}</div></li>`;
  };
  return `<section class="pf-tabpage" aria-label="Lawyers at ${esc(f.name)}"><h1 class="pf-h1">Lawyers at ${esc(f.name)}</h1>` +
    `<ul class="lw-grid" style="list-style:none;padding:0">${list.map(card).join('')}</ul><p class="pf-note">${LAWYER_NOTE}</p></section>`;
}
