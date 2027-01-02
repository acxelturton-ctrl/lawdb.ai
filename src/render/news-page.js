// LawDB News: blog cards from member firms, about 1,000 chosen articles (src/lib/news-picks.js), newest first. Each card shows the firm, the headline, a short preview that
// opens a little wider, and a link to read the full article on the firm's own website. Text only, always escaped.
import * as C from './firm-chunks.generated.js';
import { esc, safeUrl } from './firm-page.js';
import { BLOG_CSS, cardHtml, safePostUrl } from './blog-cards.js';
import { STATES } from '../lib/us.js';
import { tidyPreview } from '../lib/stories.js';
import { TOPIC_LABEL, topicOf } from '../lib/news-picks.js';
import { ICON as SOCIAL_ICON } from './story-page.js';
import { NETWORKS, cleanSocial } from '../lib/social.js';
import { ADSENSE_HEAD } from '../lib/adsense.js';


const CSS = `<style>
/* LawDB News: a cream page with a serif headline, three numbers, how it works, who is writing, then the feed as picture-and-text cards. */
.news-band{max-width:1440px;margin:0 auto;box-sizing:border-box;color:#2a2a2a;padding:clamp(16px,5vw,64px) clamp(16px,4vw,72px) clamp(6px,1.5vw,20px);background:radial-gradient(ellipse at 18% 0%,rgba(255,255,255,.6),rgba(255,255,255,0) 62%)}
.news-eyebrow{display:flex;align-items:center;gap:14px;max-width:300px;margin:0 0 clamp(10px,1.6vw,16px);font:700 clamp(10.5px,1vw,12px)/1 'Inter',sans-serif;letter-spacing:.18em;text-transform:uppercase;color:#e2bd6a}
.news-eyebrow::after{content:'';flex:1;height:1px;background:#e6d4a4}
.news-band h1{font-family:'Source Serif 4',serif;font-size:clamp(34px,8.6vw,84px);line-height:1.02;margin:0 0 8px;color:#2a2a2a;letter-spacing:-.02em;font-weight:700}
.news-lede{font-family:'Source Serif 4',serif;font-size:clamp(14px,3.4vw,34px);line-height:1.3;color:#2a2a2a;margin:0 0 clamp(10px,1.8vw,18px);font-weight:600}
.news-lede em{font-style:italic;font-weight:500;color:#e2bd6a}
.news-band .news-intro{font-size:clamp(13.5px,1.3vw,19px);line-height:1.55;color:#5f5f5f;max-width:40em;margin:0}
.news-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));max-width:760px;margin:clamp(16px,3vw,40px) 0 0}
.news-stats div{min-width:0;padding:4px clamp(8px,2vw,28px);border-left:1px solid #e8e8e8}
.news-stats div:first-child{padding-left:0;border-left:0}
.news-stats b{display:block;font-family:'Source Serif 4',serif;font-size:clamp(22px,5.6vw,52px);line-height:1;color:#e2bd6a;font-weight:600}
.news-stats span{display:block;margin-top:6px;font:600 clamp(9.5px,2.4vw,11.5px)/1.3 'Inter',sans-serif;letter-spacing:.12em;color:#5f5f5f}
.news-main{max-width:1440px;margin:0 auto;box-sizing:border-box;padding:clamp(16px,3vw,44px) clamp(16px,4vw,72px) clamp(10px,2vw,30px)}
/* how it works */
.news-steps{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:0 0 clamp(20px,3.5vw,48px)}
.news-steps .news-step:nth-child(3){grid-column:1/-1}
@media(min-width:900px){.news-steps{grid-template-columns:repeat(3,minmax(0,1fr));gap:20px}.news-steps .news-step:nth-child(3){grid-column:auto}}
a.news-step{position:relative;display:block;background:rgba(255,255,255,.78);border:1px solid #e8e8e8;border-radius:14px;padding:clamp(11px,1.6vw,16px) clamp(26px,3vw,36px) clamp(12px,1.8vw,18px) clamp(11px,1.6vw,16px);color:inherit;text-decoration:none;box-shadow:0 10px 24px -18px rgba(42,42,42,0.45)}
a.news-step:hover{border-color:#c9a050}
.news-step .ns-top{display:flex;align-items:center;gap:8px;margin:0 0 clamp(7px,1vw,12px)}
.news-step i{flex:none;display:inline-flex;width:clamp(24px,2.6vw,30px);height:clamp(24px,2.6vw,30px);border-radius:50%;background:#f5f5f5;align-items:center;justify-content:center;font:700 clamp(12px,1.2vw,14px) 'Source Serif 4',serif;font-style:normal;color:#e2bd6a}
.news-step .ns-ic{flex:none;color:#e2bd6a;width:clamp(19px,2vw,24px);height:clamp(19px,2vw,24px)}
.news-step small{font:700 clamp(9px,.9vw,10.5px)/1.25 'Inter',sans-serif;letter-spacing:.12em;text-transform:uppercase;color:#e2bd6a}
.news-step h2{font-family:'Source Serif 4',serif;font-size:clamp(15.5px,1.8vw,24px);line-height:1.2;margin:0 0 4px;color:#2a2a2a}
.news-step p{margin:0;font-size:clamp(12px,1.1vw,16px);line-height:1.5;color:#5f5f5f}
.news-step .ns-go{position:absolute;top:clamp(14px,1.6vw,20px);right:clamp(8px,1.2vw,14px);width:16px;height:16px;color:#8c8c8c}
/* who is writing */
.news-people{margin:0 0 clamp(16px,3vw,36px)}
.news-people h2{display:flex;align-items:center;gap:14px;margin:0 0 clamp(12px,1.6vw,18px);font:600 clamp(17px,2vw,26px)/1.2 'Source Serif 4',serif;color:#2a2a2a}
.news-people h2::after{content:'';flex:0 0 clamp(56px,16vw,200px);height:1px;background:#c9a050}
.news-faces{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:12px 4px}
@media(min-width:700px){.news-faces{grid-template-columns:repeat(auto-fill,minmax(112px,1fr));gap:20px 10px}}
.news-faces a{display:flex;flex-direction:column;align-items:center;gap:8px;min-width:0;text-align:center;text-decoration:none;color:#2a2a2a;font:500 10px/1.3 'Inter',sans-serif}
@media(min-width:700px){.news-faces a{font-size:13px}}
.news-faces a span.nm{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:break-word}
.news-people .lw-av{width:clamp(34px,9vw,60px);height:clamp(34px,9vw,60px);border-radius:50%;background:#f5f5f5;border:1px solid #e8e8e8;display:flex;align-items:center;justify-content:center;overflow:hidden;font:700 18px 'Source Serif 4',serif;color:#5f5f5f}
.news-people .lw-av img{width:100%;height:100%;object-fit:contain;background:#fff}
.news-people .news-more{display:flex;justify-content:flex-end;margin:8px 0 0;font:600 clamp(12px,1.1vw,14px) 'Inter',sans-serif;color:#e2bd6a;text-decoration:none}
.news-people .news-more:hover{text-decoration:underline}
/* the firm filter */
.news-filter{margin:0 0 clamp(12px,2vw,26px)}
.news-pick{position:relative;display:flex;align-items:center;gap:10px;width:100%;max-width:520px;min-height:clamp(40px,4vw,50px);padding:0 14px;box-sizing:border-box;border:1px solid #e8e8e8;border-radius:26px;background:rgba(255,255,255,.82);font:500 clamp(12.5px,1.1vw,14px) 'Inter',sans-serif;color:#5f5f5f;cursor:pointer}
.news-pick svg{flex:none;color:#e2bd6a}
.news-pick b{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#2a2a2a;font-weight:600}
.news-pick select{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer;font-size:16px}
.news-pick:focus-within{border-color:#c9a050;box-shadow:0 0 0 3px rgba(201,160,80,0.3)}
.news-filter a{display:inline-block;margin:10px 0 0 4px;color:#e2bd6a;font-weight:600;font-size:14px}
.lw-by{display:flex;align-items:center;gap:6px;font-size:12px;font-weight:700;color:#2a2a2a}
.lw-by a{color:inherit;text-decoration:none}.lw-by a:hover{text-decoration:underline}
.lw-by .lw-ft{background:#e2bd6a;color:#2a2a2a;border-radius:999px;padding:1px 7px;font-size:10.5px;letter-spacing:.03em}
.news-empty{background:#fff;border:1px solid #e8e8e8;border-radius:12px;padding:26px;max-width:680px;color:#3a3a3a;font-size:17px;line-height:1.55}
.news-cta{margin:clamp(24px,3vw,48px) 0 0;background:#fff;border-block:1px solid #e6d4a4;padding:clamp(22px,3vw,44px) clamp(16px,4vw,72px);display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:16px}
.news-cta b{display:block;font-family:'Source Serif 4',serif;font-size:clamp(22px,2.4vw,34px);margin-bottom:4px}
.news-cta span{font-size:clamp(15px,1.2vw,18px);color:#3a3a3a}
.news-cta a{background:#2a2a2a;color:#fff;text-decoration:none;font-weight:700;border-radius:8px;padding:14px 24px;font-size:clamp(15px,1.15vw,17px)}
/* the rotating top story, then the one-column feed beside a sidebar (browse by topic, firms writing now) */
.nh{position:relative;display:block;border-radius:18px;overflow:hidden;height:clamp(250px,36vw,440px);margin:0 0 clamp(16px,2vw,24px);background:#2a2a2a;color:#fff;isolation:isolate}
.nh-slide{position:absolute;inset:0;opacity:0;transition:opacity .7s ease;pointer-events:none;color:inherit;text-decoration:none;display:block}
.nh-slide.on{opacity:1;pointer-events:auto}
.nh-slide img.nh-img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:-2}
.nh-ov{position:absolute;inset:0;display:flex;flex-direction:column;justify-content:flex-end;gap:clamp(6px,1vw,12px);padding:clamp(16px,3vw,40px) clamp(16px,3.4vw,48px) clamp(34px,4vw,48px);background:linear-gradient(0deg,rgba(42,42,42,.95) 0%,rgba(42,42,42,.7) 45%,rgba(42,42,42,.12) 100%);z-index:-1}
.nh-tag{align-self:flex-start;background:#e2bd6a;color:#2a2a2a;border-radius:999px;padding:5px 11px;font:700 clamp(9.5px,1vw,11px)/1 'Inter',sans-serif;letter-spacing:.1em;text-transform:uppercase}
.nh-t{margin:0;max-width:820px;font:700 clamp(21px,3.4vw,42px)/1.15 'Source Serif 4',serif}
.nh-x{margin:0;max-width:660px;font:400 clamp(13px,1.3vw,17px)/1.5 'Inter',sans-serif;color:#e6e9ee;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.nh-by{display:flex;align-items:center;gap:10px;font:600 clamp(12px,1.1vw,14px)/1.25 'Inter',sans-serif}
.nh-by small{display:block;font-weight:400;color:#d4d4d4}
.nh-av{flex:none;width:clamp(30px,3vw,40px);height:clamp(30px,3vw,40px);border-radius:50%;background:#fff;border:1px solid #e8e8e8;overflow:hidden;display:flex;align-items:center;justify-content:center;color:#5f5f5f;font:700 16px 'Source Serif 4',serif}
.nh-av img{width:100%;height:100%;object-fit:contain}
.nh-dots{position:absolute;right:clamp(14px,2vw,26px);bottom:clamp(12px,1.6vw,20px);display:flex;gap:7px;z-index:2}
.nh-dots button{width:9px;height:9px;padding:0;border:0;border-radius:50%;background:rgba(255,255,255,.45);cursor:pointer}
.nh-dots button.on{background:#e2bd6a;width:22px;border-radius:6px}
.news-layout{display:grid;grid-template-columns:minmax(0,1fr);gap:clamp(18px,2.4vw,32px);align-items:start}
@media(min-width:1000px){.news-layout{grid-template-columns:minmax(0,1fr) 340px}}
.news-layout .lw-feed{max-width:none;margin:0}
.news-layout .lw-feed .lw-bc h3{font-size:clamp(17px,1.6vw,21px)}
.news-layout .lw-feed .lw-teaser{font-size:clamp(14px,1.2vw,15.5px)}
.news-side{display:grid;grid-template-columns:minmax(0,1fr);gap:16px}
@media(min-width:1000px){.news-side{position:sticky;top:16px}}
.ns-box{background:#fff;border:1px solid #e8e8e8;border-radius:14px;padding:18px}
.ns-box h2{display:flex;align-items:center;gap:12px;margin:0 0 12px;font:600 20px/1.2 'Source Serif 4',serif;color:#2a2a2a}
.ns-box h2::after{content:'';flex:1;height:1px;background:#c9a050}
.ns-topics{display:flex;gap:8px;margin:0 calc(-1*clamp(0px,4vw,16px)) clamp(12px,2vw,20px) 0;padding:2px 16px 4px 0;list-style:none;overflow-x:auto;scrollbar-width:none}.ns-topics::-webkit-scrollbar{display:none}.ns-topics li{flex:none}
@media(min-width:1000px){.ns-topics{flex-wrap:wrap;overflow:visible;margin-right:0;padding-right:0}}
.ns-topics a{display:block;text-decoration:none;border:1px solid #e8e8e8;background:#fff;border-radius:999px;padding:10px 15px;white-space:nowrap;font:600 13.5px/1 'Inter',sans-serif;color:#3a3a3a;cursor:pointer}
.ns-topics a:hover{border-color:#c9a050}
.news-loadmore{display:block;margin:22px auto 0;border:1px solid #c9a050;background:#fff;color:#2a2a2a;border-radius:999px;padding:13px 26px;font:600 15px/1 'Inter',sans-serif;cursor:pointer}.news-loadmore[hidden]{display:none}.news-loadmore:disabled{opacity:.5}
.ns-topics a.on{background:#2a2a2a;color:#fff;border-color:#2a2a2a}
.ns-firm{display:flex;align-items:center;gap:10px;padding:9px 0;border-top:1px solid #efefef;color:#2a2a2a;text-decoration:none;min-width:0}
.ns-firm:first-of-type{border-top:0}
.ns-firm .lw-av{flex:none;width:38px;height:38px;border-radius:50%;background:#f5f5f5;border:1px solid #e8e8e8;display:flex;align-items:center;justify-content:center;overflow:hidden;font:700 15px 'Source Serif 4',serif;color:#5f5f5f}
.ns-firm .lw-av img{width:100%;height:100%;object-fit:contain;background:#fff}
.ns-firm b{display:block;font:600 14px/1.25 'Inter',sans-serif;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ns-firm small{display:block;font:400 12.5px 'Inter',sans-serif;color:#8c8c8c}
.ns-firm:hover b{text-decoration:underline}
.ns-cta{background:#fff;border-color:#e6d4a4}
.ns-cta b{display:block;font:700 21px/1.2 'Source Serif 4',serif;margin-bottom:6px}
.ns-cta p{margin:0 0 12px;font-size:14px;line-height:1.5;color:#3a3a3a}
.ns-cta a{display:inline-block;background:#2a2a2a;color:#fff;text-decoration:none;font-weight:700;border-radius:8px;padding:11px 18px;font-size:14px}
/* the strip at the foot of each story card: practice areas, the firm's social links and its LawDB profile */
.cf{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px;margin:0 16px;padding:12px 0 14px;border-top:1px solid #efefef}
.cf-tags{display:flex;flex-wrap:wrap;gap:6px;min-width:0}
.cf-tags span{background:#f5f5f5;color:#8a6a1f;border-radius:999px;padding:5px 10px;font:600 11.5px/1 'Inter',sans-serif;white-space:nowrap}
.cf-end{margin-left:auto;display:flex;align-items:center;gap:10px}
.cf-soc{display:flex;gap:6px}
.cf-soc a{width:32px;height:32px;border-radius:50%;border:1px solid #e8e8e8;background:#fff;color:#5f5f5f;display:flex;align-items:center;justify-content:center}
.cf-soc a:hover{border-color:#c9a050;color:#2a2a2a}
.cf-go{font:700 13px/1 'Inter',sans-serif;color:#2a2a2a;text-decoration:none;white-space:nowrap;background:#fff;border-radius:8px;padding:9px 12px}
.cf-go:hover{background:#f5f5f5}
@media(max-width:560px){.cf-end{margin-left:0;width:100%;justify-content:space-between}}
.news-layout .lw-feed .lw-teaser{-webkit-line-clamp:7}
.news-steps{margin-top:clamp(24px,3.5vw,48px)}
.news-foot{padding:clamp(16px,2vw,28px) clamp(16px,4vw,72px) clamp(26px,3vw,44px);font-size:13px;color:#8c8c8c;line-height:1.6;max-width:70em;margin:0}
</style>`;

// The story that opens over the page (also used by the home page news feed).
export const DIALOG_CSS = `<style>
.st-dlg{border:0;padding:0;width:min(940px,calc(100% - 32px));max-height:92dvh;border-radius:20px;background:#fff;color:#2a2a2a;overflow:auto;margin:auto;box-shadow:0 30px 80px rgba(42,42,42,0.35)}
.st-dlg::backdrop{background:rgba(42,42,42,0.62)}
.st-dlg .st{padding:clamp(18px,3vw,38px)}
.st-x{position:sticky;top:10px;float:right;margin:10px 12px 0 0;z-index:5;width:44px;height:44px;border-radius:50%;border:1px solid #e8e8e8;background:#fff;color:#2a2a2a;font-size:26px;line-height:1;cursor:pointer}
@media(max-width:700px){.st-dlg{width:100%;height:100dvh;max-height:100dvh;border-radius:0}}
</style>`;

// Tapping a story opens it over the page (and gives it its own address, so Back closes it and the link can be shared). Without JavaScript it is an ordinary link to the story's own page.
export const STORY_JS = `(function(){var d=document.getElementById('story-dlg');if(!d||!d.showModal)return;var b=document.getElementById('story-body'),open=false;
function show(h,push){fetch(h+(h.indexOf('?')>-1?'&':'?')+'partial=1').then(function(r){if(!r.ok)throw 0;return r.text()}).then(function(t){b.innerHTML=t;if(window.lawdbSocial)window.lawdbSocial.init(b);if(!d.open)d.showModal();d.scrollTop=0;if(push)history.pushState({story:h},'',h);open=true}).catch(function(){location.href=h})}
document.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a[data-story]');if(!a||e.defaultPrevented||e.button||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;e.preventDefault();show(a.getAttribute('href'),true)});
d.addEventListener('close',function(){if(open&&history.state&&history.state.story){open=false;history.back()}else open=false});
d.querySelector('.st-x').addEventListener('click',function(){d.close()});
d.addEventListener('click',function(e){if(e.target===d)d.close()});
window.addEventListener('popstate',function(e){if(d.open){open=false;d.close()}else if(e.state&&e.state.story){show(e.state.story,false)}});
})();`;

export const dialogHtml = '<dialog id="story-dlg" class="st-dlg" aria-label="Story"><button class="st-x" type="button" aria-label="Close">&times;</button><div id="story-body"></div></dialog>';

const initial = (n) => esc((n || '?').trim().charAt(0).toUpperCase());
const avatarOf = (logo, name) => {
  const l = safeUrl(logo);
  return l ? `<img src="${esc(/^https:/.test(l) || l.startsWith('/') ? l : '/' + l)}" alt="" loading="lazy" width="44" height="44">` : initial(name);
};
// A post's header on a card: the firm's logo (or initial), its name with the Featured badge, where the firm is, and a Follow button for the menu.
const headOf = (p) => ({
  avatar: avatarOf(p.logo, p.firmName),
  name: p.firmName,
  href: `/${p.firmSlug}`,
  featured: !!p.featured,
  place: [p.city, STATES[p.state] || p.state].filter(Boolean).join(', '),
  follow: `<button class="lw-fbtn" type="button" data-follow="${esc(p.firmSlug)}">Follow</button>`,
});

// The cards of a feed, as HTML. With `lead`, the newest post that has a picture leads as one large card.
// A post is shown in the feed only with its photo: a feed of pictures reads as more professional, and a card without one looks unfinished.
const tidy = (p) => ({ ...p, excerpt: tidyPreview(p.excerpt, p.title) });
const withPhoto = (p) => Boolean(p.image && safePostUrl(p.image));

export function newsCardsHtml(posts, { lead = false, length = 0 } = {}) {
  const shown = posts.filter((p) => safePostUrl(p.url) && withPhoto(p)).map(tidy);
  const first = lead ? shown.find((p) => p.image) || null : null;
  return (first ? [cardHtml(first, { head: headOf(first), hero: true, length })] : []).concat(shown.filter((p) => p !== first).map((p) => cardHtml(p, { head: headOf(p), length }))).join('');
}

// A story's topic, as its label (src/lib/news-picks.js).
const topicLabel = (p) => TOPIC_LABEL[p.topic || topicOf(p.title, p.excerpt)] || 'The law';

// The top story banner: shows one story with its picture, headline and firm; the page script shuffles the stories and switches every 3 seconds.
const heroItem = (p) => ({
  t: p.title, x: tidyPreview(p.excerpt, p.title).slice(0, 170), i: p.image, h: p.storyHref || p.url, s: p.storyHref ? 1 : 0,
  f: p.firmName, p: [p.city, STATES[p.state] || p.state].filter(Boolean).join(', '), l: p.logo ? avatarOf(p.logo, p.firmName) : '', c: topicLabel(p).replace(/&amp;/g, '&').replace(/&rsquo;/g, '\u2019'),
});
export const HERO_JS = `(function(){var el=document.getElementById('news-hero'),d=document.getElementById('news-hero-data');if(!el||!d)return;var items;try{items=JSON.parse(d.textContent)}catch(e){return}
if(!items||items.length<2)return;for(var i=items.length-1;i>0;i--){var j=Math.floor(Math.random()*(i+1)),t=items[i];items[i]=items[j];items[j]=t}
var box=el.querySelector('.nh-slides'),dots=el.querySelector('.nh-dots'),cur=-1,timer=0,paused=false,slides=[];
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
items.forEach(function(it,n){var a=document.createElement('a');a.className='nh-slide';a.href=it.h;if(it.s)a.setAttribute('data-story','');else{a.target='_blank';a.rel='noopener nofollow'}
a.innerHTML='<img class="nh-img" src="'+esc(it.i)+'" alt="" referrerpolicy="no-referrer"'+(n<2?'':' loading="lazy"')+' decoding="async"><div class="nh-ov"><span class="nh-tag">'+esc(it.c)+'</span><h2 class="nh-t">'+esc(it.t)+'</h2>'+(it.x?'<p class="nh-x">'+esc(it.x)+'</p>':'')+'<span class="nh-by"><span class="nh-av">'+(it.l||esc((it.f||'?').charAt(0)))+'</span><span>'+esc(it.f)+(it.p?'<small>'+esc(it.p)+'</small>':'')+'</span></span></div>';
var im=a.querySelector('img');im.onerror=function(){a.setAttribute('data-bad','1');if(slides[cur]===a)go(cur+1)};slides.push(a);box.appendChild(a)});
dots.innerHTML='';items.forEach(function(_,n){var b=document.createElement('button');b.type='button';b.setAttribute('aria-label','Show story '+(n+1));b.onclick=function(){go(n);restart()};dots.appendChild(b)});
function go(n){var k=slides.length;for(var tries=0;tries<k;tries++){n=(n+k)%k;if(!slides[n].getAttribute('data-bad'))break;n++}
if(n===cur)return;slides.forEach(function(s,m){s.classList.toggle('on',m===n);s.setAttribute('aria-hidden',m===n?'false':'true');s.tabIndex=m===n?0:-1;dots.children[m].classList.toggle('on',m===n)});cur=n}
function restart(){clearInterval(timer);if(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches)return;timer=setInterval(function(){if(!paused&&!document.hidden)go(cur+1)},3000)}
el.addEventListener('mouseenter',function(){paused=true});el.addEventListener('mouseleave',function(){paused=false});el.addEventListener('focusin',function(){paused=true});el.addEventListener('focusout',function(){paused=false});
el.querySelector('.nh-first').remove();go(0);restart()})();`;
export const MORE_JS = `(function(){var b=document.getElementById('news-more'),f=document.getElementById('feed');if(!b||!f)return;b.hidden=false;
b.addEventListener('click',function(){b.disabled=true;fetch(b.getAttribute('data-url')+b.getAttribute('data-next')).then(function(r){if(!r.ok)throw 0;return r.json()}).then(function(d){
var t=document.createElement('div');t.innerHTML=d.html;while(t.firstChild)f.appendChild(t.firstChild);if(window.lawdbSocial)window.lawdbSocial.init(f);b.disabled=false;if(d.next===null)b.remove();else b.setAttribute('data-next',d.next)}).catch(function(){b.disabled=false})})})();`;

// The strip at the foot of a story card (only the parts the firm has): up to three practice areas, its social links, and its LawDB profile.
const parseJson = (v) => { if (v && typeof v === 'object') return v; try { return v ? JSON.parse(v) : null; } catch { return null; } };
function footHtml(p) {
  const tags = (parseJson(p.tags) || []).filter((t) => typeof t === 'string' && t.trim()).slice(0, 3);
  const soc = cleanSocial(parseJson(p.social));
  const icons = NETWORKS.filter(({ key }) => soc[key]).map(({ key, label }) =>
    `<a href="${esc(soc[key])}" target="_blank" rel="noopener nofollow" aria-label="${esc(p.firmName)} on ${label}" title="${label}"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SOCIAL_ICON[key]}</svg></a>`).join('');
  return `<div class="cf">${tags.length ? `<span class="cf-tags">${tags.map((t) => `<span>${esc(t)}</span>`).join('')}</span>` : ''}<span class="cf-end">${icons ? `<span class="cf-soc">${icons}</span>` : ''}<a class="cf-go" href="/${esc(p.firmSlug)}">View profile &rarr;</a></span></div>`;
}

const fmtDay = (d) => {
  const t = d ? new Date(String(d).replace(' ', 'T') + 'Z') : null;
  return t && !Number.isNaN(t.getTime()) ? t.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) : '';
};

// posts: [{ firmSlug, firmName, featured, logo, title, url, publishedAt, excerpt, image }]; firms: [{ slug, name, logo }] (people strip and filter chips)
// stats: { firms, articles, latest } for the whole page (not just the filtered view)
// The story cards of the News page, also sent by themselves when the reader asks for more.
export const newsList = (posts) => posts.filter((p) => safePostUrl(p.url) && withPhoto(p)).map(tidy).map((q) => cardHtml(q, { head: headOf(q), length: 420 }).replace(/<\/article>$/, footHtml(q) + '</article>')).join('');

// topics: [[key, how many]] of the whole collection; topic: the one being read; next: where the following stories start, or null.
export function renderNewsPage({ posts, firms, people: strip = null, selected = '', stats = null, topics = [], topic = '', next = null }) {
  const shown = posts.filter((p) => safePostUrl(p.url) && withPhoto(p));
  const st = stats || { firms: firms.length, articles: shown.length, latest: shown[0]?.publishedAt || null };
  const ICON = { filter: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4"/></svg>',
    down: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
    go: '<svg class="ns-go" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>' };
  const pickedName = (firms.find((f) => f.slug === selected) || {}).name;
  const chips = firms.length > 1
    ? `<form class="news-filter" method="get" action="/news" aria-label="Filter by firm"><label class="news-pick" for="news-firm">${ICON.filter}<span>Show articles from</span><b>${pickedName ? esc(pickedName) : `All ${firms.length} firms`}</b>${ICON.down}<select id="news-firm" name="firm" onchange="this.form.submit()"><option value="">All ${firms.length} firms</option>${firms.map((f) =>
        `<option value="${esc(f.slug)}"${selected === f.slug ? ' selected' : ''}>${esc(f.name)}</option>`).join('')}</select></label><noscript><button type="submit">Show</button></noscript>${selected ? '<a href="/news">Show all firms</a>' : ''}</form>`
    : '';
  const faces = strip || firms.slice(0, 15);
  const sideFirms = faces.slice(0, 9).map((f) => `<a class="ns-firm" href="/news?firm=${esc(f.slug)}"><span class="lw-av">${avatarOf(f.logo, f.name)}</span><span style="min-width:0"><b>${esc(f.name)}</b>${f.city ? `<small>${esc(f.city)}</small>` : ''}</span></a>`).join('');
  const topicRow = topics.length > 1 ? `<nav aria-label="Browse by topic"><ul class="ns-topics">${[['', 0], ...topics].map(([k]) => `<li><a href="/news${k ? `?topic=${k}` : ''}"${k === topic && !selected ? ' class="on" aria-current="page"' : ''}>${k ? TOPIC_LABEL[k] : 'All'}</a></li>`).join('')}</ul></nav>` : '';
  const side = `<aside class="news-side" aria-label="Firms">` +
    (faces.length ? `<div class="ns-box" id="firms"><h2>Firms writing now</h2>${sideFirms}</div>` : '') +
    `</aside>`;
  const lead = shown[0];
  const heroPool = [];
  const heroFirms = new Set();
  for (const q of shown) { if (!heroFirms.has(q.firmSlug)) { heroFirms.add(q.firmSlug); heroPool.push(q); } if (heroPool.length >= 8) break; }
  const hero = lead
    ? `<div class="nh" id="news-hero" aria-label="Top stories"><div class="nh-slides"><a class="nh-slide on nh-first" href="${esc(lead.storyHref || lead.url)}"${lead.storyHref ? ' data-story' : ' target="_blank" rel="noopener nofollow"'}><img class="nh-img" src="${esc(lead.image)}" alt="" referrerpolicy="no-referrer" fetchpriority="high" decoding="async"><div class="nh-ov"><span class="nh-tag">${topicLabel(lead)}</span><h2 class="nh-t">${esc(lead.title)}</h2>${lead.excerpt ? `<p class="nh-x">${esc(tidyPreview(lead.excerpt, lead.title).slice(0, 170))}</p>` : ''}<span class="nh-by"><span class="nh-av">${lead.logo ? avatarOf(lead.logo, lead.firmName) : initial(lead.firmName)}</span><span>${esc(lead.firmName)}</span></span></div></a></div><div class="nh-dots"></div>` +
      (heroPool.length > 1 ? `<script type="application/json" id="news-hero-data">${JSON.stringify(heroPool.map(heroItem)).replace(/</g, '\\u003c')}</script>` : '') + `</div>`
    : '';
  const cards = newsList(shown);
  const body = shown.length
    ? `<div class="lw-bc-grid lw-feed" id="feed">${cards}</div>${next === null ? '' : `<button type="button" class="news-loadmore" id="news-more" hidden data-next="${next}" data-url="/news?${selected ? `firm=${esc(selected)}&amp;` : topic ? `topic=${topic}&amp;` : ''}partial=1&amp;offset=">Show more stories</button>`}`
    : '<div class="news-empty"><b>LawDB News is filling up.</b><br>Articles from the firms listed on LawDB appear here as soon as their blogs are found. Check back soon.</div>';
  const latest = fmtDay(st.latest);
  const stats3 = st.articles
    ? `<div class="news-stats"><div><b>${Number(st.firms).toLocaleString('en-US')}</b><span>${st.firms === 1 ? 'FIRM WRITING' : 'FIRMS WRITING'}</span></div><div><b>${Number(st.articles).toLocaleString('en-US')}</b><span>${st.articles === 1 ? 'ARTICLE' : 'ARTICLES'} CHOSEN</span></div>${latest ? `<div><b>${esc(latest)}</b><span>LATEST STORY</span></div>` : ''}</div>`
    : '';
  const step = (n, href, icon, label, title, text) => `<a class="news-step" href="${href}"><div class="ns-top"><i>${n}</i><svg class="ns-ic" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icon}</svg><small>${label}</small></div><h2>${title}</h2><p>${text}</p>${ICON.go}</a>`;
  const steps = `<div class="news-steps">
      ${step(1, '#firms', '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>', 'Legal insights', 'The firms write', 'Law firms listed on LawDB publish on their own websites, in their own words. These are real lawyers explaining real situations.')}
      ${step(2, '#news-firm', '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17" cy="9" r="2.4"/><path d="M16 14.2c2.9.3 5 2.6 5 5.8"/>', 'Firm updates', 'We keep the good ones', 'We look past the ads, the crash reports and the firm announcements for articles that teach you something, and an article makes room when a better one comes along.')}
      ${step(3, '#feed', '<path d="M3 5.5C5 4.4 8 4.4 12 6.5c4-2.1 7-2.1 9-1v13c-2-1.1-5-1.1-9 1-4-2.1-7-2.1-9-1z"/><path d="M12 6.5v13"/>', 'Read &amp; learn', 'You read the real thing', 'Tap any story to read the full article on the firm\'s own site, and contact the firm directly if it speaks to your situation.')}
    </div>`;
  const desc = 'About 1,000 articles chosen from thousands that US law firms publish: what changed in the law, what your rights are and what happens next, state by state.';
  const ld = {
    '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'LawDB News', url: 'https://lawdb.ai/news', description: desc,
    isPartOf: { '@type': 'WebSite', name: 'LawDB', url: 'https://lawdb.ai/' },
    mainEntity: { '@type': 'ItemList', itemListElement: shown.filter((p) => p.storyHref && p.indexable !== false).slice(0, 20).map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: `https://lawdb.ai${p.storyHref}`, name: p.title })) },
  };
  return [
    '<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="UTF-8">\n' + ADSENSE_HEAD + '\n' + C.FAVICONS + '\n<meta name="viewport" content="width=device-width, initial-scale=1.0">',
    '<title>LawDB News | Articles from US Law Firms | LawDB.ai</title>',
    `<meta name="description" content="${esc(desc)}">`,
    '<link rel="canonical" href="https://lawdb.ai/news">',
    '<meta property="og:title" content="LawDB News"><meta property="og:type" content="website"><meta property="og:url" content="https://lawdb.ai/news">' + `<meta property="og:description" content="${esc(desc)}">` + '<meta property="og:image" content="https://lawdb.ai/images/og-default.jpg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:site_name" content="LawDB.ai"><meta name="twitter:card" content="summary_large_image">',
    '<script type="application/ld+json">' + JSON.stringify(ld).replace(/</g, '\\u003c') + '</script>',
    C.STYLE + BLOG_CSS + CSS + DIALOG_CSS + '\n<link rel="stylesheet" href="/desktop.css">\n<link rel="stylesheet" href="/site.css">\n</head>',
    '<body>\n  ' + C.HEADER.replace(/<a[^>]*>Back to results<\/a>/, ''),
    '  <header class="news-band"><p class="news-eyebrow">News &amp; insights</p><h1><span class="u">LawDB News</span></h1><p class="news-lede">Worth reading. <em>Chosen from thousands.</em></p>' +
    '<p class="news-intro">Law firms across the country publish thousands of articles. We keep about 1,000 that explain something well: what changed in the law, what your rights are, and what happens next. Each one opens on the website of the firm that published it.</p>' + stats3 + '</header>',
    '  <main class="news-main">',
    '    ' + hero,
    '    <div class="news-layout"><div class="news-col">',
    '    ' + topicRow + chips,
    '    ' + body,
    '    </div>',
    '    ' + side,
    '    </div>',
    '    ' + steps,
    '  </main>',
    '  <div class="news-cta"><div><b>Run a law firm?</b><span>If your website has a blog, LawDB reads it and picks the articles that help people most, free, with your logo and a link back to your site. Featured members always have a place here, with a badge on every story.</span></div><a href="/for-firms">For law firms &rarr;</a></div>',
    '  <p class="news-foot">Headlines and short excerpts come from each firm\'s public blog. The articles belong to the firms that wrote them, and the full text is on their websites. LawDB is an independent directory and does not endorse any article or firm.</p>',
    '  <dialog id="story-dlg" class="st-dlg" aria-label="Story"><button class="st-x" type="button" aria-label="Close">&times;</button><div id="story-body"></div></dialog>',
    '  ' + C.FOOTER,
    '<script src="/site.js" defer></script>',
    '<script src="/follow.js" defer></script>',
    '<script>' + STORY_JS + '</script>',
    '<script>' + HERO_JS + '</script>',
    '<script>' + MORE_JS + '</script>',
    '</body>\n</html>\n',
  ].join('\n');
}
