// Finds the job postings a law firm puts on its OWN website (src/lib/jobs-found.js turns them into rows on the Jobs board). Used by the nightly-ish finder in the Worker and by
// scripts/find-jobs.mjs (a one-off run over every firm). Plain fetch and text reading, so it runs in a Worker and in Node alike.
//
// Rules it keeps (so it is a polite visitor, not a crawler that gets the site blocked):
//   - it names itself (LawDB-JobsFinder) and obeys each site's robots.txt;
//   - it asks one site one question at a time, with a pause, and never more than a handful of pages per firm;
//   - it reads only the firm's own website (and the hosted job pages the careers page links to: Greenhouse, Lever, Workable and the like), never Indeed, LinkedIn or any other job board.
// What counts as a posting, best first: schema.org JobPosting markup on a page (the firm said so itself); a link on the careers page whose text is a job title and whose page reads like
// a job (it says to apply, and has the words of a job: responsibilities, qualifications...). A page that only says "we are always looking for talent", a practice-area page, or a page named
// after a city is not a posting.
export const UA = 'LawDB-JobsFinder/1.0 (+https://lawdb.ai)';
export const tune = { pause: 600 }; // ms between two requests to the same site (the tests set it to 0)
const MAX_BYTES = 1_500_000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const lastHit = new Map(); // host -> time of the last request, so one site is never asked twice at once
async function polite(host) {
  const wait = Math.max(0, (lastHit.get(host) || 0) + tune.pause - Date.now());
  lastHit.set(host, Date.now() + wait);
  if (wait) await sleep(wait);
}

const robotsCache = new Map();
async function allowed(url) {
  const u = new URL(url);
  let rules = robotsCache.get(u.host);
  if (!rules) {
    rules = [];
    try {
      await polite(u.host);
      const r = await fetch(`${u.origin}/robots.txt`, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(8000), redirect: 'follow' });
      if (r.ok && /text\//.test(r.headers.get('content-type') || 'text/plain')) {
        let applies = false, any = false;
        for (const raw of (await r.text()).split(/\r?\n/)) {
          const line = raw.replace(/#.*/, '').trim();
          const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(line);
          if (!m) continue;
          const k = m[1].toLowerCase(), v = m[2].trim();
          if (k === 'user-agent') { if (any && rules.length === 0 && !applies) { /* a new group starts */ } applies = v === '*' || /lawdb/i.test(v); any = true; }
          else if (k === 'disallow' && applies && v) rules.push(v);
          else if (k === 'allow' && applies && v) rules.push('!' + v);
        }
      }
    } catch { /* no robots.txt, or none we could read: nothing is forbidden */ }
    if (robotsCache.size > 500) robotsCache.clear(); // a Worker keeps this between runs: never let it grow without end
    robotsCache.set(u.host, rules);
  }
  const path = u.pathname + u.search;
  let verdict = true, best = -1;
  for (const rule of rules) {
    const allow = rule.startsWith('!'), p = allow ? rule.slice(1) : rule;
    const pat = new RegExp('^' + p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$'));
    if (pat.test(path) && p.length > best) { best = p.length; verdict = allow; }
  }
  return verdict;
}

async function page(url) {
  if (!(await allowed(url))) return { skipped: 'robots' };
  const host = new URL(url).host;
  await polite(host);
  try {
    const r = await fetch(url, { headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml' }, signal: AbortSignal.timeout(15000), redirect: 'follow' });
    if (!r.ok) return { status: r.status };
    if (!/html/.test(r.headers.get('content-type') || '')) return { status: 'not html' };
    const buf = new Uint8Array(await r.arrayBuffer());
    return { status: 200, url: r.url, html: new TextDecoder('utf-8', { fatal: false }).decode(buf.slice(0, MAX_BYTES)) };
  } catch (e) { return { status: 'error ' + (e.name || '') }; }
}

// ---------------------------------------------------------------- reading a page
export const decode = (s) => s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&#8217;|&rsquo;|&lsquo;|&#8216;/g, '’').replace(/&#8211;|&ndash;/g, '–').replace(/&#8212;|&mdash;/g, '—').replace(/&ldquo;|&rdquo;|&#8220;|&#8221;/g, '"').replace(/&bull;|&#8226;/g, '•').replace(/&hellip;|&#8230;/g, '…').replace(/&#x([0-9a-f]+);/gi, (m, h) => (parseInt(h, 16) < 65536 ? String.fromCharCode(parseInt(h, 16)) : m)).replace(/&#(\d+);/g, (m, n) => (n < 65536 ? String.fromCharCode(n) : m));
const strip = (h) => decode(String(h).replace(/<(script|style|noscript|svg|nav|footer|header|form)[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>|<\/(p|div|li|h[1-6]|tr)>/gi, '\n').replace(/<[^>]+>/g, ' ')).replace(/[ \t\f\v]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
// the same, but a posting keeps its shape: each list item on its own line after a bullet, a heading on a line of its own (the saver lays it out again)
const richStrip = (h) => decode(String(h).replace(/<(script|style|noscript|svg|nav|footer|header|form)[\s\S]*?<\/\1>/gi, ' ').replace(/<li[^>]*>/gi, '\n• ').replace(/<\/?(ul|ol)[^>]*>/gi, '\n').replace(/<h[1-6][^>]*>/gi, '\n\n').replace(/<br\s*\/?>|<\/(p|div|li|h[1-6]|tr|section|article)>/gi, '\n').replace(/<[^>]+>/g, ' ')).replace(/[ \t\f\v]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
const CAREER = /career|\bjobs?\b|join[\s-]*(our|the|us)|work(ing)?[\s-]*(with|at|for)[\s-]*us|employment[\s-]*opportunit|current[\s-]*opportunit|recruit|hiring|articl(ing|eship)|summer[\s-]*(associate|program)|openings|vacanc/i;
const PRACTICE_PAGE = /employment[\s-]*(law|lawyer)|labour|wrongful|immigration[\s-]*lawyer|criminal[\s-]*(law|lawyer)|family[\s-]*(law|lawyer)|real[\s-]*estate[\s-]*lawyer/i;
// a title that names a page about hiring in general, not one job
const GENERIC = /\b(careers?|opportunit(y|ies)|application process|join (us|our|the)|working (here|at)|why )\b/i;
// what a real job page says (a practice-area page about "our lawyers" does not)
const JOBWORDS = [/responsibilit/i, /qualifications?/i, /requirements?/i, /\bduties\b/i, /we offer/i, /compensation|salary/i, /benefits/i, /what you.?ll/i, /about the (role|position|opportunity|job)/i, /ideal candidate|successful candidate/i, /call to the bar|licensed paralegal|law degree|llb|j\.?d\b/i, /you will|you.ll be/i];
const NOT_CAREER_HREF = /^(mailto:|tel:|javascript:|#)|\.(pdf|docx?|jpe?g|png|webp|zip)(\?|$)|\/(blog|news|insights?|articles?|category|tag|author|wp-content)\//i;
const ATS = /(^|\.)(greenhouse\.io|lever\.co|workable\.com|bamboohr\.com|recruitee\.com|applytojob\.com|jobvite\.com|smartrecruiters\.com|breezy\.hr|teamtailor\.com|myworkdayjobs\.com|ultipro\.com|paylocity\.com|adp\.com|hiringthing\.com|jazz\.co|catsone\.com|zohorecruit\.com|zoho\.com)$/i;
const TITLE = /^(?:(?:senior|junior|intermediate|mid-level|part[- ]time|full[- ]time|summer|temporary|contract|experienced|entry[- ]level|new call|immigration|family|real estate|litigation|corporate|commercial|criminal|personal injury|employment|estates?|wills|tax|insurance|bilingual|french|in-house)\s+)*(?:associate(?: lawyer| attorney)?|lawyer|counsel|paralegal|law clerk|legal assistant|legal secretary|legal administrative assistant|articling student|law student|student[- ]at[- ]law|clerk|litigation assistant|receptionist|intake (?:specialist|coordinator|clerk)|office manager|conveyancing clerk|real estate clerk|licensed paralegal|lawyer\b)\b/i;
// link text that names a page about people or the firm, not one job ("Our lawyers", "Lawyer profiles", "Meet the team")
const NOT_A_JOB = /\b(profiles?|bios?|lawyers|attorneys|meet|our team|the team|about us|why )\b/i;
// A service page ("Lawyer as Executor", "Wills Lawyer Surrey") reads like a job to a program. A real posting either sits at an address about hiring, or its title says which job it is
// (associate, junior, paralegal, clerk, "5+ years" ...): a bare "<area> Lawyer" on an ordinary address is a service page.
const QUALIFIER = /\b(associate|junior|senior|intermediate|experienced|articling|summer|intern|externship|counsel|clerk|paralegal|assistant|receptionist|student|secretary|conveyancer|\d\+?\s*years?)\b/i;
const CAREERISH_PATH = /career|jobs?\b|job[-_]|vacanc|opening|position|hiring|join|opportunit|recruit|apply|work-(with|for|at)/i;
export function looksLikeJob(title, url) {
  let path = '';
  try { path = new URL(url).pathname; } catch { return false; }
  return QUALIFIER.test(title) || CAREERISH_PATH.test(path) || ATS.test(new URL(url).hostname);
}
const NO_OPENINGS = /no (current |open |available )?(openings|vacancies|positions|postings)|not (currently )?(hiring|accepting applications)|currently (have )?no (open )?(positions|openings)/i;
const APPLY = /\bapply\b|send (us )?your (resume|résumé|cv)|cover letter|submit (your )?(resume|application)|\bresume\b/i;

function linksOf(html, base) {
  const out = [];
  for (const m of html.matchAll(/<a\s[^>]*?href\s*=\s*["']([^"'#][^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    let abs; try { abs = new URL(decode(m[1]), base); } catch { continue; }
    if (!/^https?:$/.test(abs.protocol)) continue;
    abs.hash = '';
    out.push({ url: abs.toString(), text: strip(m[2]).replace(/\s+/g, ' ').slice(0, 200), host: abs.hostname.replace(/^www\./, ''), path: abs.pathname });
  }
  return out;
}

// ---------------------------------------------------------------- a picture for the posting
// The firm's own picture for a posting, if the posting's page has one that is about the posting: its schema.org image, its share picture (og:image) when that is not the picture the firm's
// whole site shares, or a large picture in the body of the page. Never a logo, an icon, a badge or a seal, never the site-wide share picture (that is usually a logo card), never an address that
// is not https. The picture stays on the firm's website (LawDB shows it from there, with a credit, and a firm or an admin can switch it off).
const IMG_SKIP = /logo|icon|favicon|sprite|avatar|badge|seal|anniversar|award|spinner|pixel|tracking|blank|placeholder|arrow|button|facebook|twitter|instagram|google|star|rating|payment|\.svg(\?|$)|\.gif(\?|$)|data:image/i;
const metaOf = (html, re) => { const m = html.match(re); return m ? m[1] : ''; };
const absUrl = (u, base) => { if (!u) return ''; try { return new URL(decode(u), base).toString(); } catch { return ''; } }; // (an empty address is no address: new URL('', base) is the page itself)
export const ogOf = (html, base) => absUrl(metaOf(html, /<meta[^>]+property=["']og:image(?::secure_url)?["'][^>]+content=["']([^"']+)["']/i) || metaOf(html, /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i) || metaOf(html, /<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i), base);
export const usableImage = (u, siteWide = '') => !!u && /^https:\/\/[^\s"'<>]+$/.test(u) && u.length <= 500 && !IMG_SKIP.test(u) && u !== siteWide;
export function pickImage(html, base, siteWide = '') {
  const og = ogOf(html, base);
  if (usableImage(og, siteWide)) return og;
  const main = (html.match(/<(main|article)[\s\S]*?<\/\1>/i) || [html])[0].replace(/<(nav|footer|header|aside)[\s\S]*?<\/\1>/gi, ' ');
  for (const m of main.matchAll(/<img\b[^>]*>/gi)) {
    const tag = m[0];
    const src = absUrl(metaOf(tag, /\bdata-src=["']([^"']+)["']/i) || metaOf(tag, /\bsrc=["']([^"']+)["']/i), base);
    const w = Number(metaOf(tag, /\bwidth=["']?(\d+)/i)) || 0;
    const wide = Math.max(0, ...[...metaOf(tag, /\bsrcset=["']([^"']+)["']/i).matchAll(/(\d{3,4})w/g)].map((x) => Number(x[1])));
    if ((w >= 500 || wide >= 800) && usableImage(src, siteWide) && !IMG_SKIP.test(metaOf(tag, /\balt=["']([^"']*)["']/i) + ' ' + metaOf(tag, /\bclass=["']([^"']*)["']/i))) return src;
  }
  return '';
}
const imgOf = (v) => { const x = Array.isArray(v) ? v[0] : v; const u = x && typeof x === 'object' ? x.url || x.contentUrl : x; return typeof u === 'string' ? u : ''; };

export function jsonLdPostings(html) {
  const found = [];
  for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    let data; try { data = JSON.parse(decode(m[1]).trim()); } catch { continue; }
    const walk = (o) => {
      if (Array.isArray(o)) return o.forEach(walk);
      if (!o || typeof o !== 'object') return;
      const t = [].concat(o['@type'] || []);
      if (t.includes('JobPosting')) found.push(o);
      if (o['@graph']) walk(o['@graph']);
      for (const v of Object.values(o)) if (v && typeof v === 'object' && !t.includes('JobPosting')) walk(v);
    };
    walk(data);
  }
  return found.map((o) => ({
    title: decode(String(o.title || '')).replace(/\s+/g, ' ').trim(), url: typeof o.url === 'string' ? o.url : '', description: richStrip(/&lt;\/?[a-z]/i.test(String(o.description || '')) ? decode(String(o.description)) : String(o.description || '')).slice(0, 20000),
    datePosted: o.datePosted || '', validThrough: o.validThrough || '', employmentType: [].concat(o.employmentType || []).join(','), source: 'jsonld',
    salary: o.baseSalary && o.baseSalary.value ? o.baseSalary.value : null, image: imgOf(o.image),
  })).filter((p) => p.title);
}

// The date a page says it was posted ("Date Posted: November 22, 2024", "Posted on 2024-11-22"), or ''. A posting the firm dated long ago is probably filled (src/lib/jobs-found.js leaves it out).
const MONTHS = 'january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec';
export function postedDateOf(text) {
  // a page that shows a bare timestamp near its top ("Ritika Nanda 2024-04-22T14:58:39+00:00": the way many blog themes print the day an entry was published) is dated by it
  const stamp = /\b(\d{4}-\d{2}-\d{2})T\d{2}:\d{2}:\d{2}/.exec(String(text || '').slice(0, 1500));
  const m = new RegExp(`(?:date posted|posted(?: on)?|published(?: on)?)\\s*:?\\s*((?:${MONTHS})\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4}|\\d{4}-\\d{2}-\\d{2})`, 'i').exec(String(text || '').slice(0, 6000));
  if (!m) return stamp ? stamp[1] : '';
  const t = new Date(m[1].replace(/(\d)(st|nd|rd|th)/i, '$1') + ' 12:00:00 UTC');
  return Number.isNaN(t.getTime()) ? '' : t.toISOString().slice(0, 10);
}

// a page that is one job: its title (the h1), what it says, and whether it says how to apply
export function jobPage(html) {
  const h1 = (html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1];
  const title = h1 ? strip(h1).replace(/\s+/g, ' ') : '';
  const main = (html.match(/<(main|article)[\s\S]*?<\/\1>/i) || [html])[0];
  const text = richStrip(main);
  return { title, text, apply: APPLY.test(text) };
}

// firm: { website, city }. limits: how many careers pages and posting pages to open (the Worker keeps these small: it may make 50 requests a run).
// A posting's markup often carries only a short summary while its page has the whole thing (duties, requirements, benefits, pay). When the page says clearly more, the page's text is the posting.
const oneTitle = (jp) => new Set(jp.map((p) => p.title.toLowerCase())).size <= 1; // a page about one job (some mark it up twice)
const fuller = (short, full) => (full.length >= 1500 && full.length > String(short).length * 1.4 + 300 ? full.slice(0, 20000) : short);
export async function findJobs(firm, { maxCareerPages = 3, maxPostingPages = 6, maxImagePages = 3, maxDetailPages = 3 } = {}) {
  const site = new URL(firm.website);
  const home = await page(site.origin + '/');
  if (!home.html) return { status: 'no home: ' + (home.skipped || home.status) };
  const base = home.url || site.origin + '/';
  const siteWide = ogOf(home.html, base); // the picture the whole site shares: not a picture of one job
  const sameSite = (host) => host === new URL(base).hostname.replace(/^www\./, '');
  const homeLinks = linksOf(home.html, base);
  const cand = [];
  for (const l of homeLinks) {
    if (NOT_CAREER_HREF.test(l.url) && !ATS.test(l.host)) continue;
    if (!(sameSite(l.host) || ATS.test(l.host))) continue;
    if (PRACTICE_PAGE.test(l.text + ' ' + l.path)) continue;
    if (CAREER.test(l.text) || CAREER.test(l.path)) { if (!cand.includes(l.url) && l.path !== '/' ) cand.push(l.url); }
  }
  if (!cand.length) for (const p of ['/careers', '/join-us', '/jobs']) cand.push(site.origin + p);
  const careers = [];
  for (const u of cand.slice(0, maxCareerPages)) {
    const r = await page(u);
    if (r.html) careers.push({ url: r.url || u, html: r.html });
  }
  if (!careers.length) return { status: 'no careers page' };
  const postings = [];
  const seen = new Set();
  let noOpenings = false, careersUrl = careers[0].url;
  for (const c of careers) {
    for (const p of jsonLdPostings(c.html)) { const k = p.title.toLowerCase(); if (!seen.has(k) && !GENERIC.test(p.title)) { seen.add(k); postings.push({ ...p, url: p.url || c.url }); } }
    if (NO_OPENINGS.test(strip(c.html))) noOpenings = true;
    // links on the careers page that are named like a job: each is a candidate posting page
    let pages = 0;
    for (const l of linksOf(c.html, c.url)) {
      if (pages >= maxPostingPages) break;
      if (!(sameSite(l.host) || ATS.test(l.host)) || NOT_CAREER_HREF.test(l.url) || l.url === c.url) continue;
      if (!TITLE.test(l.text) || l.text.length > 90 || NOT_A_JOB.test(l.text)) continue;
      pages++;
      const r = await page(l.url);
      if (!r.html) continue;
      const jp = jsonLdPostings(r.html);
      if (jp.length) { const full = oneTitle(jp) ? jobPage(r.html).text : ''; for (const p of jp) { const k = p.title.toLowerCase(); if (!seen.has(k) && !GENERIC.test(p.title)) { seen.add(k); postings.push({ ...p, description: fuller(p.description, full), detailed: true, url: p.url || r.url || l.url, image: usableImage(p.image, siteWide) ? p.image : pickImage(r.html, r.url || l.url, siteWide) }); } } continue; }
      const j = jobPage(r.html);
      const title = TITLE.test(j.title) && j.title.length <= 100 ? j.title : l.text;
      const jobWords = JOBWORDS.filter((re) => re.test(j.text)).length;
      // a practice-area page for a city ("Immigration Lawyer Mississauga") reads like a job to a program: its title ends in the city, or says lawyer then a place
      const cityTitle = (firm.city && title.toLowerCase().includes(String(firm.city).toLowerCase())) || /\b(lawyers?|attorneys?)\s+(in\s+)?[A-Z][A-Za-z.' -]+(,\s*[A-Z]{2})?$/.test(title);
      if (!cityTitle && looksLikeJob(title, r.url || l.url) && j.text.length >= 200 && j.apply && jobWords >= 2 && !GENERIC.test(title) && r.url !== new URL(base).origin + '/' && !seen.has(title.toLowerCase())) { seen.add(title.toLowerCase()); postings.push({ title, url: r.url || l.url, description: j.text.slice(0, 20000), source: 'page', datePosted: postedDateOf(j.text), image: pickImage(r.html, r.url || l.url, siteWide) }); }
    }
  }
  // a posting marked up on the careers page itself, with a page of its own that was not opened yet: that page may hold the whole text
  let detailPages = maxDetailPages;
  for (const p of postings) {
    if (p.source !== 'jsonld' || p.detailed || detailPages <= 0 || !p.url || careers.some((c) => c.url === p.url) || String(p.description).length >= 1500) continue;
    detailPages--;
    const r = await page(p.url);
    if (r.html && oneTitle(jsonLdPostings(r.html))) p.description = fuller(p.description, jobPage(r.html).text);
  }
  // a posting the firm marked up on its list page, with a page of its own: that page may carry the picture (a few are opened, so a run stays within what a Worker may ask)
  let imagePages = maxImagePages;
  for (const p of postings) {
    if (usableImage(p.image, siteWide)) continue;
    p.image = '';
    if (imagePages <= 0 || !p.url || careers.some((c) => c.url === p.url)) continue;
    imagePages--;
    const r = await page(p.url);
    if (r.html) p.image = pickImage(r.html, r.url || p.url, siteWide);
  }
  return { status: 'ok', careersUrl, noOpenings, postings };
}

