// The Jobs board (/jobs) and one job's page (/jobs/<title>-<id>), plus the cards the Jobs tab on a firm's page uses. Text only, always escaped; the firm's own words are never
// treated as markup. A job page that is no longer open says so and is kept out of search, and carries no JobPosting markup (Google asks for that).
import * as C from './firm-chunks.generated.js';
import { ADSENSE_HEAD } from '../lib/adsense.js';
import { ROLES, EMPLOYMENT, WORKPLACE, PRACTICE, jobPath, firmHref, payText, jobPostingLd, stateOf } from '../lib/jobs.js';
import { JOBS_OPEN_FEATURED, JOB_DAYS_FEATURED, JOB_DAYS_BASIC } from '../lib/plans.js';
import { jobHtml, experienceOf } from '../lib/job-facts.js';
import { STATES } from '../lib/us.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;'); // the same rule as firm-page.js (kept here so the two pages do not import each other)
const STATE = STATES; // state names (src/lib/us.js)

// The banner slides by itself every four seconds, stops while a finger or the pointer is on it, has a dot for each slide, skips a slide whose picture did not load, and does not move at all for
// someone who has asked their device for less motion. Without scripts it is the first slide, still.
export const HERO_JS = `(function(){var el=document.getElementById('jb-hero');if(!el)return;var slides=[].slice.call(el.querySelectorAll('.jb-slide')),dots=el.querySelector('.jb-dots'),cur=0,timer=0,paused=false;if(slides.length<2)return;
function bad(s){return s.getAttribute('data-bad')}
slides.forEach(function(s,n){var b=document.createElement('button');b.type='button';b.setAttribute('aria-label','Show opening '+(n+1));b.onclick=function(){go(n);restart()};dots.appendChild(b);var im=s.querySelector('img.jb-img');
if(im){if(im.complete&&!im.naturalWidth)s.setAttribute('data-bad','1');im.onerror=function(){s.setAttribute('data-bad','1');b.hidden=true;if(slides[cur]===s)go(cur+1)}}});
function go(n){var k=slides.length,t=0;for(;t<k;t++){n=(n+k)%k;if(!bad(slides[n]))break;n++}if(t===k){el.hidden=true;return}
slides.forEach(function(s,m){s.classList.toggle('on',m===n);s.setAttribute('aria-hidden',m===n?'false':'true');s.tabIndex=m===n?0:-1;dots.children[m].classList.toggle('on',m===n);dots.children[m].hidden=!!bad(s)});cur=n}
function restart(){clearInterval(timer);if(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches)return;timer=setInterval(function(){if(!paused&&!document.hidden)go(cur+1)},4000)}
['mouseenter','touchstart','focusin'].forEach(function(e){el.addEventListener(e,function(){paused=true})});['mouseleave','touchend','focusout'].forEach(function(e){el.addEventListener(e,function(){paused=false})});
go(0);restart()})();`;

// Tapping a job on the board opens it over the list, as a sheet that slides up (and gives it its own address, so Back closes it and the link can be shared), the way LawDB News opens a story.
// Without JavaScript it is an ordinary link to the job's own page. The Share button uses the phone's share sheet, or copies the link.
export const JOBS_JS = `(function(){var d=document.getElementById('job-dlg');
if(d&&d.showModal){var b=document.getElementById('job-body'),open=false;
function show(h,push){fetch(h+(h.indexOf('?')>-1?'&':'?')+'partial=1').then(function(r){if(!r.ok)throw 0;return r.text()}).then(function(t){b.innerHTML=t;if(!d.open)d.showModal();d.scrollTop=0;if(push)history.pushState({job:h},'',h);open=true}).catch(function(){location.href=h})}
document.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a[data-job]');if(!a||e.defaultPrevented||e.button||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;e.preventDefault();show(a.getAttribute('href'),true)});
d.addEventListener('close',function(){if(open&&history.state&&history.state.job){open=false;history.back()}else open=false});
d.querySelector('.jb-x').addEventListener('click',function(){d.close()});
d.addEventListener('click',function(e){if(e.target===d)d.close()});
window.addEventListener('popstate',function(e){if(d.open){open=false;d.close()}else if(e.state&&e.state.job){show(e.state.job,false)}})}
document.addEventListener('click',function(e){var s=e.target.closest&&e.target.closest('[data-share]');if(!s)return;var u=s.getAttribute('data-share'),t=s.getAttribute('data-title')||document.title;
if(navigator.share){navigator.share({title:t,url:u}).catch(function(){})}else if(navigator.clipboard){navigator.clipboard.writeText(u).then(function(){var l=s.querySelector('span');if(l)l.textContent='Link copied'})}});
})();`;

export const JOBS_CSS = `<style>
/* Jobs: a cream page with a serif headline, the filter, then one card per job. Featured firms' jobs carry a small gold tag. */
.jb-band{max-width:1100px;margin:0 auto;box-sizing:border-box;color:#2a2a2a;padding:clamp(16px,5vw,56px) clamp(16px,4vw,48px) clamp(6px,1.5vw,18px)}
.jb-eyebrow{display:flex;align-items:center;gap:14px;max-width:300px;margin:0 0 12px;font:700 11px/1 'Inter',sans-serif;letter-spacing:.18em;text-transform:uppercase;color:#c9a050}
.jb-eyebrow::after{content:'';flex:1;height:1px;background:#e6d4a4}
.jb-band h1{font-family:'Source Serif 4',serif;font-size:clamp(32px,7vw,64px);line-height:1.04;margin:0 0 10px;color:#2a2a2a;letter-spacing:-.02em;font-weight:700}
.jb-lede{font-size:clamp(14px,1.5vw,18px);line-height:1.55;color:#5f5f5f;max-width:40em;margin:0}
.jb-stats{display:flex;flex-wrap:wrap;gap:8px 28px;margin:clamp(14px,2.4vw,26px) 0 0;padding:0;list-style:none}
.jb-stats li{font:600 12px/1.3 'Inter',sans-serif;letter-spacing:.08em;color:#5f5f5f;text-transform:uppercase}
.jb-stats b{display:block;font:600 clamp(24px,4vw,38px)/1 'Source Serif 4',serif;color:#c9a050;letter-spacing:0;margin-bottom:3px}
.jb-main{max-width:1100px;margin:0 auto;box-sizing:border-box;padding:clamp(12px,2vw,28px) clamp(16px,4vw,48px) clamp(10px,2vw,30px)}
.jb-filter{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:0 0 14px;padding:12px;background:#fff;border:1px solid #e6e6e6;border-radius:14px}
.jb-filter>label:first-child,.jb-filter>label.type,.jb-filter>button,.jb-filter>a.jb-clear{grid-column:1/-1}
@media(min-width:760px){.jb-filter{grid-template-columns:1.5fr 1fr 1fr 1fr auto auto;align-items:end}.jb-filter>label:first-child,.jb-filter>label.type,.jb-filter>button,.jb-filter>a.jb-clear{grid-column:auto}}
.jb-filter label{display:block;font:700 10.5px/1.2 'Inter',sans-serif;letter-spacing:.1em;text-transform:uppercase;color:#5f5f5f}
.jb-filter input,.jb-filter select{display:block;width:100%;box-sizing:border-box;margin-top:4px;min-height:44px;padding:0 12px;font:500 15px 'Inter',sans-serif;color:#2a2a2a;background:#fff;border:1px solid #e6e6e6;border-radius:10px}
.jb-filter input:focus,.jb-filter select:focus{outline:2px solid #c9a050;outline-offset:1px}
.jb-filter button{min-height:44px;padding:0 20px;border:0;border-radius:10px;background:#c9a050;color:#2a2a2a;font:700 15px 'Inter',sans-serif;cursor:pointer}
.jb-filter a.jb-clear{align-self:center;text-align:center;font:600 14px 'Inter',sans-serif;color:#5f5f5f;text-decoration:underline}
.jb-list{display:grid;gap:12px;margin:0;padding:0;list-style:none}
.jb-card{position:relative;background:#fff;border:1px solid #e6e6e6;border-radius:14px;padding:clamp(14px,2vw,20px);display:grid;grid-template-columns:auto minmax(0,1fr);column-gap:14px;row-gap:8px;align-items:start}
.jb-card>*{grid-column:2}
.jb-card>.jb-av{grid-column:1;grid-row:1/span 4;width:52px;height:52px;font-size:15px}
.jb-card.nolgo{grid-template-columns:minmax(0,1fr)}
.jb-card.nolgo>*{grid-column:1}
.jb-meta{display:flex;flex-wrap:wrap;gap:4px 14px;margin:0;padding:0;list-style:none;font:500 13.5px/1.4 'Inter',sans-serif;color:#5f5f5f}
.jb-meta li{display:inline-flex;align-items:center;gap:5px}
.jb-meta svg{flex:none;color:#c9a050}
.jb-card.ft{border-color:#e6d4a4;box-shadow:0 1px 0 #e6d4a4}
.jb-card h2,.jb-card h3{margin:0;font:700 clamp(17px,2vw,21px)/1.25 'Source Serif 4',serif}
.jb-card h2 a,.jb-card h3 a{color:#2a2a2a;text-decoration:none}
.jb-card h2 a:hover,.jb-card h3 a:hover{color:#c9a050;text-decoration:underline}
.jb-firm{display:flex;align-items:center;gap:10px;min-width:0;color:#5f5f5f;font:500 14px/1.3 'Inter',sans-serif}
.jb-av{flex:none;display:inline-flex;width:34px;height:34px;border-radius:10px;background:#fff;color:#c9a050;font:700 13px 'Inter',sans-serif;align-items:center;justify-content:center;overflow:hidden;border:1px solid #e6e6e6;box-sizing:border-box}
.jb-av img{width:100%;height:100%;object-fit:contain;background:#fff;padding:4px;box-sizing:border-box}
.jb-firm a{color:#2a2a2a;font-weight:600;text-decoration:none}
.jb-firm a:hover{text-decoration:underline}
.jb-ft{display:inline-block;margin-left:6px;padding:2px 7px;border-radius:999px;background:#f5f5f5;color:#2a2a2a;font:700 10px/1.4 'Inter',sans-serif;letter-spacing:.08em;text-transform:uppercase}
.jb-chips{display:flex;flex-wrap:wrap;gap:6px;margin:0;padding:0;list-style:none}
.jb-chips li{padding:4px 10px;border-radius:999px;background:#fff;border:1px solid #e6e6e6;font:600 12.5px/1.3 'Inter',sans-serif;color:#2a2a2a}
.jb-chips li.pay{background:#f5f5f5;border-color:#e6d4a4}
.jb-chips li.exp{background:#fff;border-color:#e6d4a4}
.jb-when{font:500 12.5px/1.3 'Inter',sans-serif;color:#8c8c8c}
.jb-bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 16px;margin:0 0 12px;font:500 14px/1.4 'Inter',sans-serif;color:#5f5f5f}
.jb-bar b{color:#2a2a2a}
.jb-sort{display:inline-flex;align-items:center;gap:6px}
.jb-sort a{padding:5px 11px;border-radius:999px;border:1px solid transparent;color:#5f5f5f;text-decoration:none;font-weight:600}
.jb-sort a.on{background:#f5f5f5;border-color:#e6d4a4;color:#2a2a2a}
.jb-pages{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:12px;margin:22px 0 4px;font:600 14px 'Inter',sans-serif;color:#5f5f5f}
.jb-pages .btn{display:inline-flex;align-items:center;justify-content:center;min-height:46px;padding:0 20px;border:1px solid #e6d4a4;border-radius:12px;background:#fff;color:#2a2a2a;text-decoration:none;font:700 15px 'Inter',sans-serif}
.jb-pages .btn.off{opacity:.45;border-color:#e6e6e6}
.jb-pages .btn:last-child{justify-self:end}
.jb-pages .btn:first-child{justify-self:start}
.jb-pgno{text-align:center}
.jb-herowrap{max-width:1100px;margin:0 auto;box-sizing:border-box;padding:0 clamp(16px,4vw,48px) clamp(14px,2vw,22px)}
.jb-hero{position:relative;display:block;border-radius:18px;overflow:hidden;height:clamp(230px,34vw,400px);background:#fff;color:#2a2a2a;border:1px solid #e6d4a4;box-sizing:border-box;isolation:isolate}
.jb-slide{position:absolute;inset:0;opacity:0;transition:opacity .7s ease;pointer-events:none;color:inherit;text-decoration:none;display:block}
.jb-slide.on{opacity:1;pointer-events:auto}
.jb-slide img.jb-img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:-2}
.jb-slide.nopic::before{content:'';position:absolute;inset:0;z-index:-2;background:#fff}
.jb-slide.nopic .jb-ov{background:none}
.jb-big{position:absolute;right:clamp(18px,5vw,70px);top:clamp(18px,4vw,46px);width:clamp(68px,13vw,148px);height:clamp(68px,13vw,148px);border-radius:clamp(14px,2.4vw,26px);background:#fff;border:1px solid #e6d4a4;box-sizing:border-box;box-shadow:0 2px 8px rgba(42,42,42,.08);display:flex;align-items:center;justify-content:center;overflow:hidden;font:700 clamp(22px,4vw,44px)/1 'Inter',sans-serif;color:#c9a050;z-index:0}
.jb-big img{width:100%;height:100%;object-fit:contain;padding:10%;box-sizing:border-box;background:#fff}
.jb-slide.nopic .jb-sav{display:none}
.jb-ov{position:absolute;inset:0;display:flex;flex-direction:column;justify-content:flex-end;gap:clamp(6px,1vw,10px);padding:clamp(16px,3vw,36px) clamp(16px,3.4vw,44px) clamp(34px,4vw,46px);background:linear-gradient(0deg,rgba(255,255,255,.97) 0%,rgba(255,255,255,.88) 42%,rgba(255,255,255,0) 100%);z-index:-1}
.jb-tag{align-self:flex-start;background:#e2bd6a;color:#2a2a2a;border-radius:999px;padding:5px 11px;font:700 clamp(9.5px,1vw,11px)/1 'Inter',sans-serif;letter-spacing:.1em;text-transform:uppercase}
.jb-t{margin:0;max-width:760px;font:700 clamp(21px,3.2vw,38px)/1.15 'Source Serif 4',serif}
.jb-by{display:flex;align-items:center;gap:10px;font:600 clamp(12px,1.1vw,14px)/1.3 'Inter',sans-serif}
.jb-by small{display:block;font-weight:400;color:#5f5f5f}
.jb-sav{flex:none;width:clamp(30px,3vw,40px);height:clamp(30px,3vw,40px);border-radius:50%;background:#fff;border:1px solid #e6e6e6;overflow:hidden;display:flex;align-items:center;justify-content:center;color:#5f5f5f;font:700 14px 'Inter',sans-serif}
.jb-sav img{width:100%;height:100%;object-fit:contain}
.jb-dots{position:absolute;right:clamp(14px,2vw,26px);bottom:clamp(12px,1.6vw,20px);display:flex;gap:7px;z-index:2}
.jb-dots button{width:9px;height:9px;padding:0;border:0;border-radius:50%;background:rgba(42,42,42,.22);cursor:pointer}
.jb-dots button.on{background:#c9a050;width:22px;border-radius:6px}
.jb-coverwrap{position:relative;margin:0 0 38px}
.jb-cover{position:relative;aspect-ratio:16/9;border-radius:16px;overflow:hidden;background:#f5f5f5}
@media(min-width:640px){.jb-cover{aspect-ratio:16/6}}
.jb-cover img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.jb-cover::after{content:'';position:absolute;inset:0;background:linear-gradient(180deg,rgba(42,42,42,0) 55%,rgba(42,42,42,.35))}
.jb-credit{position:absolute;right:10px;bottom:10px;z-index:1;max-width:calc(100% - 20px);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:3px 10px;border-radius:999px;background:rgba(42,42,42,.6);color:#fff;font:500 11px/1.4 'Inter',sans-serif}
.jb-coverwrap .jb-av{position:absolute;left:16px;bottom:-30px;z-index:2;width:60px;height:60px;border:3px solid #fff;border-radius:12px;font-size:16px}
.jb-firm.cover{padding-left:76px;min-height:36px;margin-top:-6px}
.jb-empty{padding:clamp(20px,4vw,40px);text-align:center;background:#fff;border:1px dashed #e6d4a4;border-radius:14px;color:#5f5f5f;line-height:1.55}
.jb-empty b{display:block;font:700 20px 'Source Serif 4',serif;color:#2a2a2a;margin-bottom:6px}
.jb-cta{max-width:1100px;margin:clamp(14px,3vw,34px) auto;box-sizing:border-box;padding:0 clamp(16px,4vw,48px)}
.jb-cta>div{display:flex;flex-wrap:wrap;gap:14px;align-items:center;justify-content:space-between;background:#fff;color:#2a2a2a;border:1px solid #e6d4a4;border-radius:16px;padding:clamp(16px,3vw,28px)}
.jb-cta b{display:block;font:700 clamp(18px,2.4vw,24px)/1.25 'Source Serif 4',serif;margin-bottom:4px}
.jb-cta span{display:block;color:#5f5f5f;font:500 14px/1.5 'Inter',sans-serif;max-width:46em}
.jb-cta a{flex:none;display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:0 24px;border-radius:12px;background:#c9a050;color:#2a2a2a;font:700 15px 'Inter',sans-serif;text-decoration:none}
@media(max-width:560px){.jb-cta>div{gap:18px}.jb-cta a{width:100%}}
.jb-foot{max-width:1100px;margin:0 auto 28px;box-sizing:border-box;padding:0 clamp(16px,4vw,48px);font:400 12.5px/1.55 'Inter',sans-serif;color:#8c8c8c}
/* one job */
.jb-wrap{max-width:820px;margin:0 auto;box-sizing:border-box;padding:clamp(14px,3vw,36px) clamp(16px,4vw,32px) 12px;color:#2a2a2a}
.jb-crumb{margin:0 0 12px;font:500 13px 'Inter',sans-serif;color:#8c8c8c}
.jb-crumb a{color:#5f5f5f}
.jb-wrap h1{font-family:'Source Serif 4',serif;font-size:clamp(26px,5vw,40px);line-height:1.12;margin:10px 0 12px;letter-spacing:-.01em}
.jb-closed{margin:0 0 16px;padding:12px 14px;border-radius:12px;background:#f5f5f5;border:1px solid #e6d4a4;font:600 14px/1.45 'Inter',sans-serif}
.jb-body{margin:18px 0;font:400 16px/1.7 'Inter',sans-serif;color:#2a2a2a}
.jb-body p{margin:0 0 14px}
.jb-body h3{margin:24px 0 8px;font:700 19px/1.3 'Source Serif 4',serif}
.jb-body ul{margin:0 0 16px;padding:0 0 0 20px}
.jb-body li{margin:0 0 6px;padding-left:2px}
.jb-body li::marker{color:#c9a050}
.jb-apply{display:grid;gap:10px;margin:18px 0 8px}
@media(min-width:600px){.jb-apply{grid-template-columns:repeat(2,max-content)}}
.jb-apply a{display:inline-flex;align-items:center;justify-content:center;min-height:50px;padding:0 24px;border-radius:12px;font:700 16px 'Inter',sans-serif;text-decoration:none}
.jb-apply .go{background:#c9a050;color:#2a2a2a}
.jb-apply .mail{background:#fff;color:#2a2a2a;border:1px solid #e6d4a4}
.jb-note{margin:6px 0 0;font:400 13px/1.55 'Inter',sans-serif;color:#5f5f5f}
.jb-box{margin:20px 0 0;padding:16px;background:#fff;border:1px solid #e6e6e6;border-radius:14px}
.jb-box h2{margin:0 0 8px;font:700 18px 'Source Serif 4',serif}
.jb-box ul{margin:0;padding-left:18px;line-height:1.7}
.jb-box a{color:#2a2a2a}
.jb-tab{display:grid;gap:12px}
.jb-more{margin-top:6px;padding-top:10px;border-top:1px solid #e6e6e6}
.jb-more summary{cursor:pointer;font:700 14px/1.4 'Inter',sans-serif;color:#2a2a2a}
.jb-more .jb-body{margin:12px 0 8px;font-size:15px}
.jb-moreact{display:flex;flex-wrap:wrap;gap:10px 18px;align-items:center;margin:0}
.jb-moreact a{font:600 14px 'Inter',sans-serif;color:#2a2a2a}
.jb-moreact .go{display:inline-flex;align-items:center;min-height:44px;padding:0 18px;border-radius:12px;background:#c9a050;text-decoration:none;font-weight:700}
.pf-lede a{color:#2a2a2a;text-decoration:underline;text-decoration-color:#c9a050;text-underline-offset:3px}
.jb-posted{margin:10px 0 0;font:500 13.5px/1.4 'Inter',sans-serif;color:#8c8c8c}
.jb-actions{display:flex;gap:10px;align-items:stretch;margin:18px 0 8px}
.jb-actions .go{flex:1;display:inline-flex;align-items:center;justify-content:center;min-height:52px;padding:8px 16px;border-radius:12px;background:#c9a050;color:#2a2a2a;font:700 15px/1.25 'Inter',sans-serif;text-decoration:none;text-align:center}
.jb-share{flex:none;display:inline-flex;align-items:center;justify-content:center;gap:8px;min-width:52px;min-height:52px;padding:0 16px;border-radius:12px;border:1px solid #e6d4a4;background:#fff;color:#2a2a2a;font:700 15px 'Inter',sans-serif;cursor:pointer}
.jb-mail{display:flex;align-items:center;justify-content:center;min-height:48px;margin:0 0 8px;border-radius:12px;border:1px solid #e6d4a4;background:#fff;color:#2a2a2a;font:700 15px 'Inter',sans-serif;text-decoration:none}
.jb-sheet{padding:clamp(16px,3vw,28px)}
.jb-sheet h2.jb-h{font-family:'Source Serif 4',serif;font-size:clamp(24px,4.4vw,34px);line-height:1.15;margin:10px 0 12px}
.jb-open{display:inline-block;margin:6px 0 0;font:600 14px 'Inter',sans-serif;color:#5f5f5f}
.jb-dlg{border:0;padding:0;width:min(760px,calc(100% - 32px));max-height:92dvh;border-radius:20px;background:#fff;color:#2a2a2a;overflow:auto;margin:auto;box-shadow:0 30px 80px rgba(42,42,42,.35)}
.jb-dlg::backdrop{background:rgba(42,42,42,.62)}
.jb-dlg[open]{animation:jb-up .28s ease}
@keyframes jb-up{from{transform:translateY(36px);opacity:0}to{transform:none;opacity:1}}
.jb-dlg-top{position:sticky;top:0;z-index:5;display:flex;align-items:center;justify-content:space-between;padding:8px 8px 8px 20px;background:#fff;border-bottom:1px solid #e6e6e6;font:700 14px 'Inter',sans-serif;letter-spacing:.04em}
.jb-x{width:44px;height:44px;border-radius:50%;border:1px solid #e6e6e6;background:#fff;color:#2a2a2a;font-size:26px;line-height:1;cursor:pointer}
@media(max-width:700px){.jb-dlg{width:100%;max-width:100%;margin:auto 0 0;border-radius:20px 20px 0 0}}
</style>`;

const initials = (name) => String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const logoSrc = (logo) => (logo && /^(https:\/\/[^\s"'<>]+|\/?[A-Za-z0-9_\-./]+)$/.test(logo) ? (/^https:/.test(logo) || logo.startsWith('/') ? logo : '/' + logo) : '');
const avatar = (j) => { const s = logoSrc(j.logo); return `<span class="jb-av">${s ? `<img src="${esc(s)}" alt="" loading="lazy" decoding="async" onerror="this.remove()">` : esc(initials(j.firmName))}</span>`; };

export function postedText(postedAt, now = new Date()) {
  const t = postedAt ? new Date(String(postedAt).replace(' ', 'T') + 'Z') : null;
  if (!t || Number.isNaN(t.getTime())) return '';
  const days = Math.floor((now - t) / 86400000);
  return days < 1 ? 'Posted today' : days === 1 ? 'Posted yesterday' : days < 30 ? `Posted ${days} days ago` : `Posted ${t.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })}`;
}
const where = (j) => [j.city, STATE[j.state] || j.state].filter(Boolean).join(', ');

// compact: the card's chips (the place, the workplace and the type are in its meta line); the job's own page shows them all
const chips = (j, compact = false) => {
  const exp = j.experience !== undefined ? (j.experience ? { label: j.experience, years: /^Entry/.test(j.experience) ? 0 : 1 } : null) : experienceOf(j.description); // the experience the posting asks for, next to the pay
  return '<ul class="jb-chips">' +
    [ROLES[j.role], ...(compact ? [] : [EMPLOYMENT[j.employment], WORKPLACE[j.workplace]]), j.practice ? PRACTICE[j.practice] : ''].filter(Boolean).map((t) => `<li>${esc(t)}</li>`).join('') +
    (payText(j) ? `<li class="pay">${esc(payText(j))}</li>` : '') + (exp ? `<li class="exp">${esc(exp.years === 0 ? exp.label : exp.label + ' experience')}</li>` : '') + '</ul>';
};

const svg = (d, n = 14) => `<svg viewBox="0 0 24 24" width="${n}" height="${n}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = {
  pin: svg('<path d="M12 21s6-5.6 6-11a6 6 0 1 0-12 0c0 5.4 6 11 6 11z"/><circle cx="12" cy="10" r="2.2"/>'),
  office: svg('<path d="M4 21V5l8-3 8 3v16"/><path d="M9 21v-5h6v5"/><path d="M8 9h2M14 9h2M8 13h2M14 13h2"/>'),
  clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  share: svg('<circle cx="18" cy="5" r="2.6"/><circle cx="6" cy="12" r="2.6"/><circle cx="18" cy="19" r="2.6"/><path d="M8.3 10.7l7.4-4.3M8.3 13.3l7.4 4.3"/>', 18),
};
// The firm's own picture for a found job (src/lib/jobs-found.js): only an https address, shown from the firm's own website. If it does not load, the picture goes and the page is as it was.
const picOf = (j) => (j.imageUrl && /^https:\/\/[^\s"'<>]+$/.test(j.imageUrl) ? j.imageUrl : '');
const imgTag = (u) => `<img src="${esc(u)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"`;
// the place, where you work and the type, each with its small drawing (like the list on MSPdatabase)
const metaLine = (j, withPlace = true) => '<ul class="jb-meta">' +
  (withPlace ? `<li>${ICON.pin}${esc(where(j))}</li>` : '') +
  `<li>${ICON.office}${esc(WORKPLACE[j.workplace] || '')}</li><li>${ICON.clock}${esc(EMPLOYMENT[j.employment] || '')}</li></ul>`;

// One job as a card: the firm's logo on the left, then the title (a link; on the board it opens the job over the list), the firm, the meta line, the chips and when it was posted.
// `withFirm` is false on the firm's own Jobs tab (the firm is already the page).
// A card never carries a picture: the firm's picture is on the "Hiring now" banner at the top of the board and on the job's own page, never twice on one page.
export function jobCard(j, { withFirm = true, now = new Date() } = {}) {
  const h = withFirm ? 2 : 3;
  return `<li class="jb-card${j.featured && withFirm ? ' ft' : ''}${withFirm ? '' : ' nolgo'}">` +
    (withFirm ? avatar(j) : '') +
    `<h${h}><a data-job href="${esc(jobPath(j.id, j.title))}">${esc(j.title)}</a></h${h}>` +
    (withFirm ? `<div class="jb-firm"><span><a href="${esc(firmHref(j.firmSlug))}">${esc(j.firmName)}</a>${j.featured ? '<span class="jb-ft">Featured</span>' : ''}</span></div>` : '') +
    metaLine(j, withFirm) + chips(j, true) + `<span class="jb-when">${esc(postedText(j.postedAt, now))}</span></li>`;
}

// What the Jobs tab on a firm's page holds.
// Under each card its details: the pay and the experience asked for (the chips), then the whole posting (duties, requirements, benefits), and how to apply. In the page for search engines to read; a tab with one job
// has it open.
const moreHtml = (j, open) => `<details class="jb-more"${open ? ' open' : ''}><summary>Duties, requirements and benefits</summary><div class="jb-body">${jobHtml(j.description)}</div>` +
  `<p class="jb-moreact">${j.applyUrl ? `<a class="go" href="${esc(j.applyUrl)}" target="_blank" rel="noopener nofollow">${j.source === 'found' ? 'See the full posting on the firm\'s site' : 'Apply on the firm\'s site'}</a>` : ''}<a href="${esc(jobPath(j.id, j.title))}">Open the full page</a></p></details>`;
export const jobsTabHtml = (jobs, now = new Date()) => `<ul class="jb-list jb-tab">${jobs.map((j) => jobCard(j, { withFirm: false, now }).replace(/<\/li>$/, moreHtml(j, jobs.length === 1) + '</li>')).join('')}</ul>`;

const shell = ({ title, desc, canonical, robots = '', ld = [], og = 'website', image = '', script = '', body }) => [
  '<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="UTF-8">\n' + C.FAVICONS + (robots ? '' : '\n' + ADSENSE_HEAD) + '\n<meta name="viewport" content="width=device-width, initial-scale=1.0">',
  `<title>${esc(title)}</title>`,
  `<meta name="description" content="${esc(desc)}">`,
  `<link rel="canonical" href="${esc(canonical)}">` + (robots ? `<meta name="robots" content="${robots}">` : ''),
  `<meta property="og:title" content="${esc(title)}"><meta property="og:type" content="${og}"><meta property="og:url" content="${esc(canonical)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:image" content="${esc(image || 'https://lawdb.ai/images/og-lawdb.jpg')}"><meta name="twitter:card" content="summary_large_image">`,
  ...ld.map((o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`),
  C.STYLE + JOBS_CSS + '\n<link rel="stylesheet" href="/desktop.css">\n<link rel="stylesheet" href="/site.css">\n</head>',
  '<body>\n  ' + C.HEADER.replace(/<a[^>]*>Back to results<\/a>/, ''),
  body,
  '  ' + C.FOOTER, // the footer loads site.js
  '<script src="/follow.js" defer></script>',
  ...(script ? [`<script>${script}</script>`] : []),
  '</body>\n</html>\n',
].join('\n');

const option = (value, label, on) => `<option value="${esc(value)}"${on ? ' selected' : ''}>${esc(label)}</option>`;

// The address of the board for these filters and this page (what the pager, the sort links and the canonical use).
export function boardUrl(filters = {}, page = 1) {
  const p = new URLSearchParams();
  if (filters.role) p.set('role', filters.role);
  if (filters.state) p.set('state', filters.state);
  if (filters.employment) p.set('employment', filters.employment);
  if (filters.q) p.set('q', filters.q);
  if (filters.sort) p.set('sort', filters.sort);
  if (page > 1) p.set('page', String(page));
  const s = p.toString();
  return '/jobs' + (s ? '?' + s : '');
}

const dialogHtml = '<dialog id="job-dlg" class="jb-dlg" aria-label="Job details"><div class="jb-dlg-top"><span>Job details</span><button class="jb-x" type="button" aria-label="Close">&times;</button></div><div id="job-body"></div></dialog>';

// jobs: boardPage rows; facets: boardFacets (what exists, for the filters and the three numbers); filters: { role, state, employment, q, sort }
// paging: { page, pages, total } from boardPage (omit it to show one page of whatever jobs are given); reel: reelJobs rows (the banner's slides)
export function renderJobsBoard({ jobs, facets, filters = {}, paging = null, reel = [], origin = 'https://lawdb.ai', now = new Date() }) {
  const { role = '', state = '', employment = '', q = '', sort = '' } = filters;
  const filtered = !!(role || state || employment || q || sort);
  const pg = paging || { page: 1, pages: 1, total: jobs.length };
  const roleOpts = Object.keys(ROLES).filter((k) => facets.roles[k] || k === role).map((k) => option(k, `${ROLES[k]}${facets.roles[k] ? ` (${facets.roles[k]})` : ''}`, k === role)).join('');
  const stateOpts = Object.keys(STATE).filter((k) => facets.states[k] || k === state).map((k) => option(k, `${STATE[k]}${facets.states[k] ? ` (${facets.states[k]})` : ''}`, k === state)).join('');
  const typeOpts = Object.keys(EMPLOYMENT).map((k) => option(k, EMPLOYMENT[k], k === employment)).join('');
  const form = `<form class="jb-filter" method="get" action="/jobs" role="search" aria-label="Find a job">` +
    `<label>Job or firm<input type="search" name="q" value="${esc(q)}" maxlength="60" placeholder="Associate, paralegal, firm name or city"></label>` +
    `<label>Role<select name="role"><option value="">All roles</option>${roleOpts}</select></label>` +
    `<label>State<select name="state"><option value="">All states</option>${stateOpts}</select></label>` +
    `<label class="type">Type<select name="employment"><option value="">All types</option>${typeOpts}</select></label>` +
    `<button type="submit">Search</button>${filtered ? '<a class="jb-clear" href="/jobs">Clear</a>' : ''}</form>`;
  // "N jobs found", and the order: Featured firms first (the default) or newest first
  const bar = jobs.length
    ? `<div class="jb-bar"><span><b>${pg.total}</b> ${pg.total === 1 ? 'job' : 'jobs'} found</span><span class="jb-sort">Sort by <a${sort ? '' : ' class="on"'} href="${esc(boardUrl({ ...filters, sort: '' }, 1))}">Featured first</a><a${sort === 'new' ? ' class="on"' : ''} href="${esc(boardUrl({ ...filters, sort: 'new' }, 1))}">Newest</a></span></div>`
    : '';
  const btn = (rel, label, to, on) => (on ? `<a class="btn" rel="${rel}" href="${esc(boardUrl(filters, to))}">${label}</a>` : `<span class="btn off" aria-disabled="true">${label}</span>`);
  const pager = pg.pages > 1
    ? `<nav class="jb-pages" aria-label="More jobs">${btn('prev', 'Previous', pg.page - 1, pg.page > 1)}<span class="jb-pgno">Page ${pg.page} of ${pg.pages}</span>${btn('next', 'Next', pg.page + 1, pg.page < pg.pages)}</nav>`
    : '';
  const list = jobs.length
    ? `${bar}<ul class="jb-list">${jobs.map((j) => jobCard(j, { now })).join('')}</ul>${pager}`
    : filtered
      ? '<div class="jb-empty"><b>No jobs match that search.</b>Try a different role or state, or <a href="/jobs">see every open job</a>.</div>'
      : '<div class="jb-empty"><b>The first jobs are coming.</b>Law firms listed on LawDB can post an opening for free. Check back soon, or post one if you are hiring.</div>';
  const desc = 'Jobs at US law firms: attorneys, law students and interns, paralegals, clerks and legal assistants. Posted by the firms; apply on the firm\'s own site.';
  // every page of the board has its own address and title; only the first, unfiltered one is offered to search engines (the jobs themselves are in the sitemap)
  const canonical = `${origin}${filtered ? '/jobs' : boardUrl({}, pg.page)}`;
  const ld = [{
    '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Law firm jobs in the United States', url: canonical, description: desc,
    isPartOf: { '@type': 'WebSite', name: 'LawDB', url: `${origin}/` },
    mainEntity: { '@type': 'ItemList', itemListElement: jobs.slice(0, 20).map((j, i) => ({ '@type': 'ListItem', position: i + 1, url: `${origin}${jobPath(j.id, j.title)}`, name: j.title })) },
  }];
  const stats = facets.total
    ? `<ul class="jb-stats"><li><b>${facets.total}</b>open ${facets.total === 1 ? 'job' : 'jobs'}</li><li><b>${facets.firms}</b>${facets.firms === 1 ? 'firm' : 'firms'} hiring</li><li><b>${Object.keys(facets.states).length}</b>${Object.keys(facets.states).length === 1 ? 'state' : 'states'}</li></ul>`
    : '';
  // "Hiring now": a sliding banner like LawDB News's, one slide for each firm that is hiring (its newest job, with "and N more"), so nothing comes up twice.
  // A slide has the firm's own picture only when someone chose one; otherwise it is a clean panel with the firm's logo. Only on the first, unfiltered page, and only with at least two firms to slide through.
  const slides = !filtered && pg.page === 1 ? reel : [];
  const logoOf = (j) => { const l = logoSrc(j.logo); return l ? `<img src="${esc(l)}" alt="" loading="lazy" decoding="async" onerror="this.remove()">` : esc(initials(j.firmName)); };
  const hero = slides.length >= 2
    ? `<div class="jb-herowrap"><section class="jb-hero" id="jb-hero" aria-label="Firms hiring now"><div class="jb-slides">${slides.map((j, n) => `<a class="jb-slide${n === 0 ? ' on' : ''}${picOf(j) ? '' : ' nopic'}" data-job href="${esc(jobPath(j.id, j.title))}">${picOf(j) ? `${imgTag(picOf(j)).replace('loading="lazy"', n === 0 ? 'fetchpriority="high"' : 'loading="lazy"').replace('<img', '<img class="jb-img"')} onerror="this.closest('.jb-slide').setAttribute('data-bad','1')">` : `<span class="jb-big">${logoOf(j)}</span>`}<div class="jb-ov"><span class="jb-tag">Hiring now</span><h2 class="jb-t">${esc(j.title)}</h2><div class="jb-by"><span class="jb-sav">${logoOf(j)}</span><span>${esc(j.firmName)}<small>${esc(where(j))}${j.more ? ` &middot; and ${j.more} more ${j.more === 1 ? 'opening' : 'openings'} here` : ''}</small></span></div></div></a>`).join('')}</div><div class="jb-dots"></div></section></div>\n`
    : '';
  const body = `  <header class="jb-band"><p class="jb-eyebrow">Careers in law</p><h1>Law firm jobs in the United States</h1>` +
    `<p class="jb-lede">Openings for attorneys, law students and interns, paralegals, law clerks and legal assistants, posted by the firms themselves. Apply on the firm's own site or by email: LawDB never takes your application.</p>${stats}</header>\n` +
    hero + `  <main class="jb-main">${form}${list}</main>\n` +
    `  <div class="jb-cta"><div><span><b>Hiring? Post a job free.</b>Every firm listed on LawDB can post openings at no cost. Featured firms' jobs show first and stay up for ${JOB_DAYS_FEATURED} days instead of ${JOB_DAYS_BASIC}, with room for ${JOBS_OPEN_FEATURED} open at once.</span><a href="/account/#jobs">Post a job</a></div></div>\n` +
    `  <p class="jb-foot">Jobs are posted by the firms and are not checked or endorsed by LawDB. Apply on the firm's own website or by email, and never pay to apply for a job. LawDB is an independent directory.</p>\n  ${dialogHtml}`;
  return shell({ title: `Law Firm Jobs in the US | Attorney, Paralegal | LawDB${pg.page > 1 ? ` (page ${pg.page})` : ''}`, desc, canonical, robots: filtered || pg.page > 1 ? 'noindex,follow' : '', ld, script: (hero ? HERO_JS : '') + JOBS_JS, body });
}

// What a job shows, on its own page and in the sheet that opens over the board: the picture, the firm, the title, the chips, how long ago, the text, how to apply (with Share), and a note.
// partial: the sheet (a small heading, a link to the full page, no related jobs).
function jobView(job, { origin, now, partial = false, related = [] }) {
  const open = stateOf(job, now) === 'live';
  const place = where(job);
  const here = jobPath(job.id, job.title);
  const toFirm = firmHref(job.firmSlug);
  const paras = jobHtml(job.description);
  const mailHref = job.applyEmail ? `mailto:${encodeURIComponent(job.applyEmail).replace(/%40/g, '@')}?subject=${encodeURIComponent('Application: ' + job.title)}` : '';
  const found = job.source === 'found'; // read by LawDB on the firm's own website, not posted by the firm here: the text is the firm's posting, kept whole
  const share = `<button class="jb-share" type="button" data-share="${esc(origin + here)}" data-title="${esc(`${job.title} at ${job.firmName}`)}" aria-label="Share this job">${ICON.share}<span>Share</span></button>`;
  const primary = job.applyUrl
    ? `<a class="go" href="${esc(job.applyUrl)}" target="_blank" rel="noopener nofollow">${found ? `See the full posting on ${esc(job.firmName)}'s site` : `Apply on ${esc(job.firmName)}'s site`}</a>`
    : mailHref ? `<a class="go" href="${esc(mailHref)}" rel="nofollow">Apply by email</a>` : '';
  const apply = open
    ? `<div class="jb-actions">${primary}${share}</div>${job.applyUrl && mailHref ? `<a class="jb-mail" href="${esc(mailHref)}" rel="nofollow">Apply by email</a>` : ''}` +
      (found ? `<p class="jb-note">This job was found on ${esc(job.firmName)}'s own website, and the details above are the firm's posting. It is not LawDB's: to apply, or to see anything the firm has changed since, use the firm's page. LawDB does not collect applications, is not the employer, and will never ask you to pay to apply.</p>`
        : '<p class="jb-note">Applications go straight to the firm. LawDB does not collect them, does not check employers, and will never ask you to pay to apply.</p>')
    : '';
  const closed = open ? '' : `<p class="jb-closed">This job is no longer open. <a href="${esc(toFirm)}/jobs">See ${esc(job.firmName)}'s other openings</a> or <a href="/jobs">browse every open job</a>.</p>`;
  const pic = picOf(job);
  const cover = pic
    ? `<div class="jb-coverwrap"><div class="jb-cover">${imgTag(pic)} onerror="this.closest('.jb-coverwrap').classList.add('gone');this.parentNode.remove()"><span class="jb-credit">Picture from ${esc(job.firmName)}'s website</span></div>${avatar(job)}</div>`
    : '';
  const h = partial ? `<h2 class="jb-h">${esc(job.title)}</h2>` : `<h1>${esc(job.title)}</h1>`;
  return `${closed}${cover}` +
    `<div class="jb-firm${pic ? ' cover' : ''}">${pic ? '' : avatar(job)}<span><a href="${esc(toFirm)}">${esc(job.firmName)}</a>${job.featured ? '<span class="jb-ft">Featured</span>' : ''}<br>${esc(place)}</span></div>` +
    `${h}${chips(job)}<p class="jb-posted">${esc(postedText(job.postedAt, now))}</p>` +
    `<div class="jb-body">${paras}</div>${apply}` +
    `<div class="jb-box"><h2>About ${esc(job.firmName)}</h2><p><a href="${esc(toFirm)}">See ${esc(job.firmName)} on LawDB</a> for its practice areas, lawyers and contact details.</p></div>` +
    (partial ? `<a class="jb-open" href="${esc(here)}">Open the full page</a>` : '') +
    (!partial && related.length ? `<div class="jb-box"><h2>More open jobs</h2><ul>${related.map((r) => `<li><a href="${esc(jobPath(r.id, r.title))}">${esc(r.title)}</a>, ${esc(r.firmName)}${r.city ? `, ${esc(r.city)}` : ''}</li>`).join('')}</ul></div>` : '');
}

// The sheet that opens over the board when a job is tapped (GET /jobs/<title>-<id>?partial=1): just the job, no page around it.
export function renderJobPartial({ job, origin = 'https://lawdb.ai', now = new Date() }) {
  return `<div class="jb-sheet">${jobView(job, { origin, now, partial: true })}</div>`;
}

// job: publicJob row; related: relatedJobs rows
export function renderJobPage({ job, related = [], origin = 'https://lawdb.ai', now = new Date() }) {
  const open = stateOf(job, now) === 'live';
  const canonical = `${origin}${jobPath(job.id, job.title)}`;
  const firmUrl = `${origin}${firmHref(job.firmSlug)}`;
  const place = where(job);
  const desc = `${job.title} at ${job.firmName} in ${place}. ${String(job.description).replace(/\s+/g, ' ').slice(0, 110).replace(/\s+\S*$/, '')}`.slice(0, 158);
  const ld = [];
  if (open) ld.push(jobPostingLd(job, { origin, firmUrl }));
  ld.push({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Jobs', item: `${origin}/jobs` }, { '@type': 'ListItem', position: 2, name: job.firmName, item: firmUrl }, { '@type': 'ListItem', position: 3, name: job.title, item: canonical }] });
  const pic = picOf(job);
  const body = `  <main class="jb-wrap"><p class="jb-crumb"><a href="/jobs">Jobs</a> &rsaquo; ${esc(job.firmName)}</p>${jobView(job, { origin, now, related })}</main>`;
  const full = `${job.title} at ${job.firmName}, ${job.city} | LawDB Jobs`; // a search result shows about 60 characters: drop the city, then the firm, before the title is cut
  const noCity = `${job.title} at ${job.firmName} | LawDB Jobs`;
  const cut = (t, n) => (t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t);
  const title = full.length <= 66 ? full : noCity.length <= 66 ? noCity : `${cut(job.title, 53)} | LawDB Jobs`;
  return shell({ title, desc, canonical, robots: open ? '' : 'noindex,follow', ld, og: 'article', image: open ? pic : '', script: JOBS_JS, body });
}
