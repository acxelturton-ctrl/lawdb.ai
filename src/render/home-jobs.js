// The "Legal jobs on LawDB" card in the home page's feed, between two stories (as on lawdb.ca): a row of jobs that slides sideways, each with the firm's
// logo, the title, the firm and the place, and a link to the whole board along the bottom. The arrows are beside the heading, so they never cover a job's title.
import { STATES } from '../lib/us.js';
import { logoSrc, initials } from './jobs-page.js';
import { jobPath, payText, WORKPLACE } from '../lib/jobs.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');
// a title a firm typed in capitals ("LITIGATION LEGAL ASSISTANT") reads like the others
export const calmTitle = (t) => { const s = String(t || ''); return /[a-z]/.test(s) || !/\s/.test(s) ? s : s.toLowerCase().replace(/(^|[\s(/-])([a-z])/g, (m, a, b) => a + b.toUpperCase()); };

export const HOME_JOBS_CSS = `<style>
.hj{box-sizing:border-box;min-width:0;width:100%;background:#fff;border:1px solid #e6e6e6;border-radius:12px;font-family:'Inter',sans-serif;color:#2a2a2a;overflow:hidden}
.hj-top{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 16px 0;min-height:36px}
.hj-top h3{margin:0;font:700 17px/1.3 'Inter',sans-serif;color:#2a2a2a}
.hj-nav{display:flex;gap:8px}.hj-nav[hidden]{display:none}
.hj-nav button{width:36px;height:36px;padding:0;border-radius:50%;border:1px solid #c9a050;background:#fff;color:#2a2a2a;display:flex;align-items:center;justify-content:center;cursor:pointer}
.hj-nav button:hover{background:#e2bd6a}.hj-nav button:disabled{opacity:.35;cursor:default;background:#fff}
.hj-track{list-style:none;margin:0;padding:12px 16px 16px;display:flex;gap:12px;overflow-x:auto;scroll-snap-type:x mandatory;scroll-padding:0 16px;scrollbar-width:none;-webkit-overflow-scrolling:touch}
.hj-track::-webkit-scrollbar{display:none}
.hj-track li{flex:0 0 min(270px,78%);scroll-snap-align:start;display:flex}
.hj-job{box-sizing:border-box;width:100%;display:flex;flex-direction:column;gap:3px;padding:16px;border:1px solid #e6e6e6;border-radius:12px;background:#fff;color:#5f5f5f;text-decoration:none;font:400 14px/1.4 'Inter',sans-serif}
.hj-job:hover{border-color:#c9a050}.hj-job:hover b{text-decoration:underline;text-underline-offset:3px}
.hj-job:focus-visible,.hj-all:focus-visible,.hj-nav button:focus-visible{outline:2px solid #c9a050;outline-offset:-2px}
.hj-logo{width:48px;height:48px;margin-bottom:8px;border-radius:10px;border:1px solid #e6e6e6;background:#fff;display:flex;align-items:center;justify-content:center;overflow:hidden;font:700 16px/1 'Source Serif 4',serif;color:#5f5f5f}
.hj-logo img{width:100%;height:100%;object-fit:contain}
.hj-job b{font:700 16px/1.3 'Inter',sans-serif;color:#2a2a2a;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.hj-job .hj-firm{color:#2a2a2a}.hj-job .hj-pay{font-weight:600;color:#2a2a2a}
.hj-all{display:flex;align-items:center;justify-content:center;gap:8px;padding:14px 16px;border-top:1px solid #e6e6e6;color:#2a2a2a;text-decoration:none;font:700 15px/1.3 'Inter',sans-serif}
.hj-all svg{color:#c9a050}.hj-all:hover{text-decoration:underline;text-underline-offset:3px}
.lw-feed .hj,.hn-track>.hj{grid-column:1/-1}
</style>`;

const icon = (d) => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

function jobItem(j) {
  const logo = logoSrc(j.logo), place = [j.city, STATES[j.state] || j.state].filter(Boolean).join(', ');
  // "In the office" is what a posting that does not say gets, so only Hybrid and Remote are worth a word here
  const how = j.workplace === 'hybrid' || j.workplace === 'remote' ? ` (${WORKPLACE[j.workplace]})` : '';
  return `<li><a class="hj-job" href="${esc(jobPath(j.id, j.title))}"><span class="hj-logo">${logo ? `<img src="${esc(logo)}" alt="" width="48" height="48" loading="lazy" decoding="async" onerror="this.remove()">` : esc(initials(j.firmName))}</span>` +
    `<b>${esc(calmTitle(j.title))}</b><span class="hj-firm">${esc(j.firmName)}</span><span>${esc(place + how)}</span>${payText(j) ? `<span class="hj-pay">${esc(payText(j))}</span>` : ''}</a></li>`;
}

export function homeJobsCard({ jobs, total }) {
  if (!jobs || !jobs.length) return '';
  return `<div class="hj" id="homeJobs" role="region" aria-labelledby="homeJobsH"><div class="hj-top"><h3 id="homeJobsH">Legal jobs on LawDB</h3>` +
    `<div class="hj-nav" hidden><button type="button" data-go="-1" aria-label="Earlier jobs" disabled>${icon('<path d="M15 6l-6 6 6 6"/>')}</button><button type="button" data-go="1" aria-label="More jobs">${icon('<path d="M9 6l6 6-6 6"/>')}</button></div></div>` +
    `<ul class="hj-track">${jobs.map(jobItem).join('')}</ul>` +
    `<a class="hj-all" href="/jobs">${total > jobs.length ? `See all ${Number(total).toLocaleString('en-US')} legal jobs` : 'See all legal jobs'} ${icon('<path d="M5 12h14M13 6l6 6-6 6"/>')}</a></div>`;
}

// The arrows: shown only when there is more than fits, each off at its own end. A thumb slides the row without them.
export const HOME_JOBS_JS = "(function(){var s=document.getElementById('homeJobs');if(!s)return;var t=s.querySelector('.hj-track'),n=s.querySelector('.hj-nav'),b=n.querySelectorAll('button');function paint(){var m=t.scrollWidth-t.clientWidth;n.hidden=m<4;b[0].disabled=t.scrollLeft<4;b[1].disabled=t.scrollLeft>m-4}n.addEventListener('click',function(e){var x=e.target.closest('button');if(!x)return;var w=t.querySelector('li').offsetWidth+12;t.scrollBy({left:x.getAttribute('data-go')*w*Math.max(1,Math.floor(t.clientWidth/w)),behavior:'smooth'})});t.addEventListener('scroll',paint,{passive:true});window.addEventListener('resize',paint);paint()})();";

// Into the feed after the second story (or at the end of a shorter one).
export function intoFeed(cards, jobsCard) {
  if (!jobsCard) return cards;
  let at = -1;
  for (let i = 0; i < 2; i++) { const next = cards.indexOf('</article>', at + 1); if (next < 0) break; at = next; }
  return at < 0 ? cards + jobsCard : cards.slice(0, at + 10) + jobsCard + cards.slice(at + 10);
}
