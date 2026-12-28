// "Latest from the firm's blog": clean cards with a headline, date and a short excerpt that opens a little wider,
// and a link to the full article on the firm's own website. Text only, always escaped; nothing from the feed is trusted as HTML.

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');

export const BLOG_CSS = `<style>
.lw-blog{margin:26px 0}
.lw-blog h2{font-size:18px;margin:0 0 4px}
.lw-blog .lw-blog-sub{margin:0 0 12px;color:#5f5f5f;font-size:13px}
.lw-bc-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px}
.lw-bc{background:#fff;border:1px solid #e8e8e8;border-radius:10px;overflow:hidden;display:flex;flex-direction:column}
.lw-bc-img{display:block;aspect-ratio:16/9;background:#fff;overflow:hidden}
.lw-bc-img img{display:block;width:100%;height:100%;object-fit:cover;object-position:center 30%;transition:transform .25s ease}
.lw-bc:hover .lw-bc-img img{transform:scale(1.03)}
.lw-bc-in{padding:14px 16px 14px;display:flex;flex-direction:column;gap:6px;flex:1}
.lw-bc time{font-size:11.5px;letter-spacing:.04em;text-transform:uppercase;color:#8c8c8c;font-weight:600}
.lw-bc h3{margin:0;font-size:15.5px;line-height:1.3}
.lw-bc h3 a{color:inherit;text-decoration:none}.lw-bc h3 a:hover{text-decoration:underline}
.lw-bc p{margin:0;font-size:13.5px;line-height:1.55;color:#3a3a3a}
.lw-bc details{margin-top:2px}
.lw-bc summary{cursor:pointer;color:#e2bd6a;font-weight:700;font-size:12.5px;list-style:none;padding:2px 0}
.lw-bc summary::-webkit-details-marker{display:none}
.lw-bc summary::after{content:' \\25BE'}.lw-bc details[open] summary::after{content:' \\25B4'}
.lw-bc details[open] summary{margin-bottom:6px}
.lw-bc .lw-more{margin-bottom:10px}
.lw-bc .lw-go{display:inline-block;background:#2a2a2a;color:#fff;border-radius:6px;padding:8px 12px;font-size:12.5px;font-weight:700;text-decoration:none}
.lw-bc:has(details:not(.lw-menu)[open]) .lw-teaser{display:none}
.lw-blog .lw-note{margin:10px 0 0;font-size:11.5px;color:#8c8c8c;line-height:1.5}
/* LawDB News: a feed of posts in the MSPdatabase layout, one column on a phone and a computer. Each post is a white panel: the firm's
   header with a menu, then the headline and preview on the left and the picture on the right. */
.lw-feed{grid-template-columns:1fr;gap:12px;max-width:620px;margin:0 auto}
.lw-feed .lw-bc{position:relative;border-radius:12px;background:#fff;border:1px solid #e8e8e8;box-shadow:none;overflow:visible;font-family:'Inter',sans-serif;color:#2a2a2a}
.lw-feed .lw-bc-head{display:flex;align-items:flex-start;gap:12px;padding:14px 10px 0 16px}
.lw-feed .lw-av{flex:none;width:44px;height:44px;border-radius:50%;background:#f5f5f5;border:1px solid #e8e8e8;display:flex;align-items:center;justify-content:center;overflow:hidden;font:700 17px/1 'Source Serif 4',serif;color:#5f5f5f}
.lw-feed .lw-av img{width:100%;height:100%;object-fit:contain;background:#fff}
.lw-feed .lw-who{min-width:0;flex:1;display:flex;flex-direction:column;gap:2px;padding-top:1px}
.lw-feed .lw-by{display:flex;align-items:center;flex-wrap:wrap;gap:4px 8px;font:700 15px/1.25 'Inter',sans-serif;color:#2a2a2a}
.lw-feed .lw-by a{color:inherit;text-decoration:none}.lw-feed .lw-by a:hover{text-decoration:underline}
.lw-feed .lw-ft{background:#e2bd6a;color:#2a2a2a;border-radius:999px;padding:1px 7px;font-size:10.5px;letter-spacing:.03em;font-weight:700}
.lw-feed .lw-sub{font:400 13px/1.35 'Inter',sans-serif;color:#5f5f5f;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lw-feed .lw-meta{display:flex;align-items:center;gap:5px;font:400 12.5px/1.3 'Inter',sans-serif;color:#8c8c8c}
.lw-feed .lw-meta time{font:inherit;letter-spacing:0;text-transform:none;color:inherit}
.lw-feed .lw-menu{position:relative;flex:none;margin-right:-4px}
.lw-feed .lw-menu summary{list-style:none;cursor:pointer;width:36px;height:36px;border-radius:50%;display:flex;align-items:center;justify-content:center;color:#5f5f5f}
.lw-feed .lw-menu summary::-webkit-details-marker{display:none}
.lw-feed .lw-menu summary::after{content:none}
.lw-feed .lw-menu summary:hover{background:#fff}
.lw-feed .lw-menu-list{position:absolute;right:0;top:38px;z-index:5;min-width:200px;display:flex;flex-direction:column;padding:6px;background:#fff;border:1px solid #e8e8e8;border-radius:10px;box-shadow:0 12px 30px -12px rgba(42,42,42,.35)}
.lw-feed .lw-menu-list a,.lw-feed .lw-menu-list button{display:block;width:100%;box-sizing:border-box;text-align:left;padding:9px 10px;border:0;border-radius:6px;background:none;font:600 14px/1.3 'Inter',sans-serif;color:#2a2a2a;text-decoration:none;cursor:pointer}
.lw-feed .lw-menu-list a:hover,.lw-feed .lw-menu-list button:hover{background:#fff}
.lw-feed .lw-bc-row{padding:12px 16px 12px}.lw-feed .lw-bc-row:last-child{padding-bottom:16px}
.lw-feed .lw-bc-in{flex:1;min-width:0;display:flex;flex-direction:column;gap:6px;padding:0}
.lw-feed .lw-bc h3{margin:0;font:700 17px/1.3 'Inter',sans-serif;color:#2a2a2a;display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden}
.lw-feed .lw-bc h3 a{color:inherit;text-decoration:none}.lw-feed .lw-bc h3 a:hover{text-decoration:underline}
.lw-feed .lw-teaser{margin:0;padding:0 16px 16px;font-size:15px;line-height:1.6;color:#3a3a3a}
.lw-feed .lw-bc-img{display:block;margin:0 16px 14px;aspect-ratio:16/9;max-height:340px;border-radius:10px;overflow:hidden;background:#f5f5f5}
.lw-feed .lw-bc-img img{width:100%;height:100%;object-fit:cover;object-position:center 30%}
/* a row of links (the profile cards) */
.lw-row{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-top:4px}
</style>`;

const fmtDate = (d) => {
  if (!d) return '';
  const t = new Date(String(d).replace(' ', 'T') + 'Z');
  return Number.isNaN(t.getTime()) ? '' : t.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
};
// Feed excerpts sometimes end with a picture's file name ("GGM_Medium", "Some_Photo_Name (1)"): those words are dropped before the text is shown.
const tidy = (s) => String(s || '').replace(/\s*\S*_\S*(?:\s*\(\d+\))?/g, '').replace(/\s{2,}/g, ' ').trim();
// A feed summary often ends in a stub the firm's own site added ("Continue Reading...", "Read more", a bare "..."). The stub is dropped, and the summary ends in "..." only
// when the source itself stopped short, or when this cut it: at the end of a sentence if there is one in the last 45%, else at a word.
const STUB = /\s*(?:\.{2,}|\u2026)?\s*(?:continue reading|read more|read the full (?:article|post|story)|learn more)\b[\s.\u2026\u00bb\u203a>\u2192-]*$/i;
const teaser = (s, max = 170) => {
  let t = tidy(s).replace(/\s+/g, ' ').trim();
  let short = STUB.test(t);
  t = t.replace(STUB, '').trim();
  if (/(?:\.{3}|\u2026)$/.test(t)) { short = true; t = t.replace(/(?:\.{3}|\u2026)+$/, '').trim(); }
  if (t.length <= max) return short ? t.replace(/[\s,;:.\-]+$/, '') + '...' : t;
  const head = t.slice(0, max);
  const stop = Math.max(head.lastIndexOf('. '), head.lastIndexOf('? '), head.lastIndexOf('! '));
  const sentence = stop >= max * 0.55;
  const cut = sentence ? head.slice(0, stop + 1) : head.slice(0, Math.max(head.lastIndexOf(' '), max - 40));
  return cut.replace(/[\s,;:\-]+$/, '') + (sentence ? ' ...' : '...');
};

// How long ago a post was written, as the feed shows it ("3h", "2d", "4w"), and the exact time for the page. Null when the date is unknown.
const timeOf = (d) => {
  const t = d ? new Date(String(d).replace(' ', 'T') + 'Z') : null;
  if (!t || Number.isNaN(t.getTime())) return null;
  const min = Math.max(0, (Date.now() - t.getTime()) / 60000);
  const label = min < 60 ? `${Math.max(1, Math.floor(min))}m`
    : min < 1440 ? `${Math.floor(min / 60)}h`
    : min < 10080 ? `${Math.floor(min / 1440)}d`
    : min < 44640 ? `${Math.floor(min / 10080)}w`
    : min < 525600 ? `${Math.floor(min / 43200)}mo`
    : `${Math.floor(min / 525600)}y`;
  return { label, iso: t.toISOString() };
};
const GLOBE = '<svg class="lw-globe" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M2.5 12h19M12 2.5c2.6 2.7 3.9 6 3.9 9.5s-1.3 6.8-3.9 9.5c-2.6-2.7-3.9-6-3.9-9.5s1.3-6.8 3.9-9.5z"/></svg>';
const DOTS = '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>';

// One card. `byline` (optional) names the firm, for compact lists. `head` (optional) makes it a LawDB News post:
// { avatar, name, href, featured, place, follow } (see feedCardHtml).
export function cardHtml(p, { byline = '', head = null, hero = false, length = 0 } = {}) {
  let host = '';
  try { host = new URL(p.url).hostname.replace(/^www\./, ''); } catch {}
  const max = length || (hero ? 380 : 170);
  const more = p.excerpt && p.excerpt.length > max;
  const date = fmtDate(p.publishedAt);
  // The picture is the one the firm chose for the article, loaded from their own site; if it cannot load the card just drops it.
  // With a story page (`storyHref`) the card opens LawDB's own expanded view of the story; the firm's full article is one more tap away.
  const here = p.storyHref ? { href: p.storyHref, extra: ' data-story' } : { href: p.url, extra: ' target="_blank" rel="noopener nofollow"' };
  const pic = p.image && safePostUrl(p.image)
    ? `<a class="lw-bc-img" href="${esc(here.href)}"${here.extra} tabindex="-1" aria-hidden="true"><img src="${esc(p.image)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" width="640" height="360" onerror="this.parentNode.remove()"></a>`
    : '';
  if (head) return feedCardHtml(p, { head, here, pic, host, hero, length });
  const action = p.storyHref
    ? `<div class="lw-row"><a class="lw-go" href="${esc(p.storyHref)}" data-story>Read the story &rarr;</a>${p.id ? `<button class="lw-sbtn" type="button" data-save="${Number(p.id)}">Save</button>` : ''}</div>`
    : more
      ? `<details><summary>Read more</summary><p class="lw-more">${esc(p.excerpt)}</p><a class="lw-go" href="${esc(p.url)}" target="_blank" rel="noopener nofollow">Read the full article on ${esc(host)} &rarr;</a></details>`
      : `<a class="lw-go" style="align-self:flex-start;margin-top:4px" href="${esc(p.url)}" target="_blank" rel="noopener nofollow">Read on ${esc(host)} &rarr;</a>`;
  const text = `${byline}${date ? `<time>${esc(date)}</time>` : ''}<h3><a href="${esc(here.href)}"${here.extra}>${esc(p.title)}</a></h3>` +
    (p.excerpt ? `<p class="lw-teaser">${esc(teaser(p.excerpt, max))}</p>` : '');
  return `<article class="lw-bc${hero ? ' lw-hero' : ''}">${pic}<div class="lw-bc-in">${text}${action}</div></article>`;
}

// A LawDB News post in the MSPdatabase layout: the firm's header (logo, name, place, time) with a menu of the post's actions,
// then the headline, the picture underneath it (the full width of the card, so there is no empty space beside a short headline) and the summary
// under that. The menu holds every action, so the card has no buttons of its own.
function feedCardHtml(p, { head, here, pic, host, hero, length = 0 }) {
  const max = length || 420;
  const when = timeOf(p.publishedAt);
  const menu = p.storyHref
    ? `<a href="${esc(p.storyHref)}" data-story>Read the story</a>${p.id ? `<button type="button" data-save="${Number(p.id)}">Save</button>` : ''}`
    : `<a href="${esc(p.url)}" target="_blank" rel="noopener nofollow">Read on ${esc(host)}</a>`;
  const top = `<div class="lw-bc-head"><span class="lw-av">${head.avatar}</span><div class="lw-who">` +
    `<span class="lw-by"><a href="${esc(head.href)}">${esc(head.name)}</a>${head.featured ? '<span class="lw-ft">Featured</span>' : ''}</span>` +
    (head.place ? `<span class="lw-sub">${esc(head.place)}</span>` : '') +
    `<span class="lw-meta">${when ? `<time datetime="${esc(when.iso)}">${esc(when.label)}</time> · ` : ''}${GLOBE}</span></div>` +
    `<details class="lw-menu"><summary aria-label="More options">${DOTS}</summary><div class="lw-menu-list">${menu}${head.follow || ''}</div></details></div>`;
  const text = `<h3><a href="${esc(here.href)}"${here.extra}>${esc(p.title)}</a></h3>`;
  // the picture sits under the headline and the summary under the picture, each the full width of the card, so a phone shows a real paragraph
  const summary = p.excerpt ? `<p class="lw-teaser">${esc(teaser(p.excerpt, max))}</p>` : '';
  return `<article class="lw-bc${hero ? ' lw-hero' : ''}">${top}<div class="lw-bc-row"><div class="lw-bc-in">${text}</div></div>${pic}${summary}</article>`;
}

export const safePostUrl = (u) => /^https:\/\//.test(u) || /^http:\/\/127\.0\.0\.1/.test(u);

// The firm's own articles, listed under the profile's map the way MSPdatabase does it: each article is a row with the headline and a
// short preview on the left, and its picture on the right, with how long ago it was written. Text is escaped; only https pictures and
// links are used, as on the other cards.
const ARTICLES_CSS = `<style>
.fa{margin:28px 0 8px}
.fa h2{font:600 19px/1.3 'Source Serif 4',Georgia,serif;color:#2a2a2a;margin:0 0 6px}
.fa-row{display:flex;gap:16px;align-items:flex-start;padding:16px 0;border-top:1px solid #e8e8e8}
.fa-main{flex:1;min-width:0;color:#2a2a2a;text-decoration:none}
.fa-main h3{margin:0 0 6px;font:700 16px/1.3 'Inter',system-ui,sans-serif;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.fa-main:hover h3{text-decoration:underline}
.fa-main p{margin:0 0 8px;font-size:14px;line-height:1.5;color:#5f5f5f;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.fa-meta{display:flex;align-items:center;gap:5px;font:500 12.5px/1.3 'Inter',system-ui,sans-serif;color:#8c8c8c}
.fa-pic{flex:none;width:clamp(96px,34%,150px);aspect-ratio:4/3;border-radius:8px;overflow:hidden;background:#fff}
.fa-pic img{width:100%;height:100%;object-fit:cover;display:block}
.fa-note{margin:14px 0 0;font-size:12px;color:#8c8c8c;line-height:1.5}
</style>`;

function articleRowHtml(p) {
  const href = p.storyHref || p.url;
  const target = p.storyHref ? '' : ' target="_blank" rel="noopener nofollow"';
  const when = timeOf(p.publishedAt);
  const pic = p.image && safePostUrl(p.image)
    ? `<span class="fa-pic"><img src="${esc(p.image)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.parentNode.remove()"></span>`
    : '';
  return `<article class="fa-row"><a class="fa-main" href="${esc(href)}"${target}><h3>${esc(p.title)}</h3>` +
    (p.excerpt ? `<p>${esc(teaser(p.excerpt, 170))}</p>` : '') +
    `<span class="fa-meta">${when ? `<time datetime="${esc(when.iso)}">${esc(when.label)}</time> · ` : ''}${GLOBE}</span></a>${pic}</article>`;
}

// The Articles tab: the same rows as the profile, longer (up to 20).
export function renderFirmArticlesPage({ firmName, posts }) {
  const shown = (posts || []).slice(0, 20).filter((p) => safePostUrl(p.url));
  if (!shown.length) return '';
  return `${ARTICLES_CSS}<section class="fa pf-tabpage" aria-label="Articles by ${esc(firmName)}"><h1 class="pf-h1">Articles by ${esc(firmName)}</h1>` +
    shown.map(articleRowHtml).join('') +
    `<p class="fa-note">Headlines and short excerpts come from the firm's public blog. The articles belong to ${esc(firmName)}; the full text is on their website.</p></section>`;
}

export function renderFirmArticles({ firmName, posts }) {
  const shown = (posts || []).slice(0, 5).filter((p) => safePostUrl(p.url));
  if (!shown.length) return '';
  return `${ARTICLES_CSS}<section class="fa" aria-label="Recent articles by ${esc(firmName)}"><h2>Recent articles by ${esc(firmName)}</h2>` +
    shown.map(articleRowHtml).join('') +
    `<p class="fa-note">Headlines and short excerpts come from the firm's public blog. The articles belong to ${esc(firmName)}; the full text is on their website.</p></section>`;
}

