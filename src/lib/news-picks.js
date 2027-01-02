// Which articles LawDB News carries: about 1,000 of the best, not everything the firms' blogs publish. The owner: "it looks like there's just AI pulling it ... maybe 1,000 articles,
// high quality, informative". Nothing is deleted: an article that is not picked still shows on its own firm's profile, and its page still opens.
//
// judge()  reads the headline and the preview: ads for the firm, crash reports, firm announcements and off-topic posts are out; the rest gets points.
// read     the article itself is then opened once (src/lib/news-read.js): a thin page is out, and a long one that names its sources moves up.
// pick()   takes the best PICKS of them, with a limit for each firm, state and practice area so that no one fills the page.

import { STATES } from './us.js';
import { imageKey } from './home-feed.js';
import { tidyPreview } from './stories.js';

export const PICKS = 1000;
export const PER_FIRM = 2, PER_FIRM_FEATURED = 6;
export const MAX_AGE_DAYS = 540;
export const MIN_WORDS = 600; // a shorter article is a note, not something to learn from
const STATE_SHARE = 0.1, TOPIC_SHARE = 0.15;
const STATE_FIRST = 8, STATE_FLOOR = 62, FLOOR = 64; // every state's best eight go in before the rest compete; nothing under the floor goes in at all, even if that leaves fewer than 1,000

// "attorney" that is not an advertisement
const PLAIN_ATTORNEY = /power of attorney|attorney general|attorney[- ]client|attorney'?s?'? fees|district attorney|u\.?s\.? attorney|prosecuting attorney|without an? (?:attorney|lawyer)/gi;
const AD = /\b(?:lawyers?|attorneys?|law firms?|law offices?|law group|legal team|counsel|abogad[oa]s?|representation|near me|free consultation|call (?:us|now|today)|hire|hiring|how we\b|help(?:s|ing)? you|we (?:can|help))\b/i;
const CRASH = new RegExp([
  /\b(?:killed|dies|died|dead|injured|injures|injuring|fatal(?:ity|ly|ities)?|hospitali[sz]ed|hurt|critical condition|pedestrian struck|struck by|victims? identified)\b.*\b(?:crash|collision|accident|shooting|wreck|rollover|pileup|fire|explosion|on|in|near|at)\b/,
  /\b(?:crash|collision|accident|wreck|rollover|shooting|explosion|pileup|derailment)\b.*\b(?:kills?|killed|injur(?:es|ed|ing)|leaves?|claims|hospitali[sz]es?|reported|closes?|sends?|near|dead|fatal)\b/,
  /\b(?:on|at|near|along) (?:I-?\d|US[- ]?\d|SR[- ]?\d|Highway \d|Hwy|(?:Route|Rte\.?|Rt\.?) \d|Interstate|FM \d|Loop \d|the intersection)/, /\bintersection\b|\bdangerous (?:\w+ )?(?:roads|intersections|highways|streets)\b|\bcrash data\b|\b(?:injur(?:y|ies)|death) reported\b/,
].map((r) => r.source).join('|'), 'i');
const FIRM_NEWS = /\b(?:welcomes?|joins?|joined|announc\w+|named|elected|appointed|promoted|recogni[sz]\w+|awards?|honou?r(?:ed|s)?|selected|inducted|nominated|featured (?:in|on)|podcast|episode|webinar|scholarship|sponsor(?:s|ing|ed)?|newsletter|anniversary|congratulat\w+|celebrat\w+|our (?:firm|team|clients?|office|attorneys)|press release|journal|testimonials?|case results?|verdicts?|million|secures?|obtains?|wins|won(?!['\u2019])|settles for|attends?|speaks? (?:at|to)|presents|spotlight|meet (?:the|our)|grand opening|new office|rebrand\w*|super lawyers|best lawyers|avvo|martindale|happy|merry|office clos\w+|food drive|toy drive|charity|fundraiser|community(?! property)|volunteer\w*|giveaway|raffle|video|watch|part \d+|weekly|roundup|round-up|review of the posts|dismissed|not guilty|acquitted|charges dropped)\b/i;
const OFF_TOPIC = /\bnational .*\b(?:month|day|week)\b|\b(?:awareness (?:month|week|day)|safety tips|stay(?:ing)? safe|safety guide|things to do|festival|parade|fair\b|recipes?|trivia|tourism|super bowl|world cup|game day|black friday|halloween|thanksgiving|christmas|new year'?s|fireworks|seo|marketing|occupiers|reporter|vol\.|websites?|holiday (?:road|travel|party)|road trip|best (?:places|apps?|software)|law students?|law school|bar exam|celebrity|netflix|taylor swift|movie)\b/i;
const SPANISH = /[¿¡ñáéíóú]|\b(?:accidentes?|lesion(?:es|ado|ados)|abogad\w+|puede|debes|saber|derechos|divorcio|para)\b/i;
const EXCERPT_AD = /\(?\d{3}\)?[-. ]\d{3}[-. ]\d{4}|\b(?:call (?:us|now|today)|contact (?:us|our)|free (?:case (?:review|evaluation)|consultation)|schedule (?:a|your)|our (?:firm|attorneys?|lawyers?|team|office|experienced)|we(?:'re| are) here|click here|years of experience|experienced (?:\w+ ){0,3}(?:attorney|lawyer)|(?:attorney|lawyer)s? (?:at|from) |podcast|episode|law firm)\b/i;
const JUNK = /!important|\{|\}|\d+px|&\w+;|\[\/?\w+|wp-block/i; // the blog's own code in the preview
const TEMPLATE = /\b(?:key takeaways|tl;dr|quick answer|at a glance|table of contents|reading time|last updated|reviewed by|estimated read)\b/i;
const CHATTER = /\b(?:navigat(?:e|ing)|overwhelming|daunting|complex(?:ities)?|crucial|vital|landscape|in today'?s|when it comes to|you or (?:a|someone) (?:loved one|you love)|loved ones?|stressful|emotional(?:ly)?|life[- ]changing|look no further|peace of mind|a split second|rest assured|delve|ever-changing|one of the most)\b/gi;
const STOCK_TITLE = /\b(?:what you (?:need to|should|must) know|everything you need|you need to know|need to know|should know|must know|ultimate guide|complete guide|comprehensive guide|step[- ]by[- ]step|explained|understanding|navigating|guide to|tips|common (?:mistakes|myths|causes)|importance of|the role of|benefits of|reasons (?:to|why)|know your rights|protect(?:ing)? your)\b/i;
const LAW = /§|\b(?:statutes?|stat\.|u\.s\.c|c\.f\.r|code section|section \d|act\b|supreme court|court of appeals|appeals court|circuit|ruling|ruled|holding|regulation|rulemaking|senate bill|house bill|s\.b\.|h\.b\.|sb \d|hb \d|amend(?:ed|ment)|effective (?:january|february|march|april|may|june|july|august|september|october|november|december)|new (?:law|rule|deadline)|uscis|irs|eeoc|nlrb|ftc|department of labor|osha|federal register)\b/i;
const CHANGE = /\b(?:new (?:law|rule|deadline|limit|requirement|form|fee)s?|chang(?:es?|ed|ing)|what changed|supreme court|ruling|ruled|court (?:says|holds|rejects|upholds|blocks)|20(?:26|27)|takes effect|now requires?|ban(?:s|ned)?|veto\w*|repeal\w*)\b/i;
const ASKS = /^(?:can|does|do|is|are|how|what|when|who|why|will|should|which)\b/i;

const words = (s) => (String(s || '').match(/[A-Za-z0-9\u2019'$%.,-]+/g) || []).length;
const isCut = (s) => /(?:\.\.\.|\u2026|\[\u2026\])\s*$/.test(s);

// The topic an article is about, from its own words. '' when none fits.
const TOPICS = [
  ['immigration', /immigra|\bvisas?\b|green card|citizenship|naturali[sz]|uscis|deport|asylum|ice (?:agents?|raids?|detain\w*|detention)|h-1b|\bdaca\b|i-\d{3}/i],
  ['tax', /\btax(?:es|able)?\b|\birs\b/i],
  ['bankruptcy', /bankrupt|chapter (?:7|11|13)\b|creditors?\b|debt/i],
  ['wills', /\bwills\b|\b(?:last|living|a|your|handwritten|holographic|pour-over) will\b|estate (?:plan|tax|dispute|administration)|probate|\btrusts?\b|trustee|executor|inherit|power of attorney|guardianship|medicaid|elder (?:law|care|abuse|financial)|\bheirs?\b|beneficiar/i],
  ['family', /divorc|custody|child support|alimony|spous|prenup|marital|parenting|adoption|paternity|domestic partner|\bparents?\b|\bchild(?:ren)?'?s? (?:support|live)|(?:restraining|protective|protection|peace) orders?/i],
  ['employment', /employ|\bfmla\b|wage|overtime|workplace|fired|terminat|severance|non-?compete|discriminat|retaliat|whistleblow|harass|\bada\b/i],
  ['workers', /workers.? comp|injured at work|work injur/i],
  ['injury', /injur|accident|crash|slip and fall|sue (?:a|my|your) (?:doctor|hospital)|wrongful death|dog bite|malpractice|negligen/i],
  ['criminal', /criminal|juvenile|\bcrimes?\b|\bjail\b|prison|\bguns?\b|firearm|weapon|self-defense|trespass|theft|burglary|\bdui\b|\bdwi\b|felony|misdemeanor|arrest|police|search warrant|probation|expung|record seal|sentenc|assault|drug|miranda|plea|bail|bond hearing|charg(?:e|es|ed)\b/i],
  ['realestate', /real estate|landlord|tenant|evict|lease|zoning|\bhoa\b|homeowners? association|deed|easement|title insurance|mortgage|foreclos|property line|construction (?:defect|contract|lien)|mechanic'?s lien|eminent domain/i],
  ['business', /business|\bllc\b|corporat|shareholder|partnership|contracts?\b|startup|franchise|trademark|copyright|patent|trade secret|merger|acquisition|fiduciary|privacy|\bai\b|artificial intelligence|cyber|securities|kickback|stark law|hipaa|licens(?:e|ing) board|board of (?:nursing|medicine)|regulat|compliance/i],
  ['disability', /social security|disability benefits|\bssdi?\b|veterans?\b|\bva\b/i],
  ['injury', /injur|accident|crash|collision|negligen|malpractice|slip and fall|premises|wrongful death|dog bite|insurance (?:claim|company|adjuster)|insurer|nursing home|product liability|lawsuit|liab/i],
  ['court', /court|litigat|lawsuit|appeal|arbitrat|mediat|evidence|discovery|deposition|statute of limitations/i],
];
export const TOPIC_LABEL = { injury: 'Injury', family: 'Family', criminal: 'Criminal', wills: 'Wills &amp; estates', employment: 'Employment', immigration: 'Immigration', business: 'Business', realestate: 'Real estate', bankruptcy: 'Bankruptcy', workers: 'Workers&rsquo; comp', tax: 'Tax', disability: 'Disability &amp; veterans', court: 'In court' };
export const topicOf = (t, x = '') => (TOPICS.find(([, r]) => r.test(t)) || TOPICS.find(([, r]) => r.test(x)) || [''])[0];

// p: { title, excerpt, city, firmName, publishedAt }. Returns { out: 'why not' } or { points }.
export function judge(p, now = Date.now()) {
  const t = String(p.title || '').replace(/\s+/g, ' ').trim(), x = tidyPreview(p.excerpt, t);
  const days = (now - Date.parse(String(p.publishedAt || '').replace(' ', 'T') + 'Z')) / 86400000;
  if (!(days <= MAX_AGE_DAYS)) return { out: 'old' };
  if (t.length < 24 || t.length > 120 || words(t) < 4) return { out: 'headline' };
  if (t === t.toUpperCase() || /[!|#]|\.{2}|\u2026|\b(?:blog|faq|untitled|copy of)\b/i.test(t)) return { out: 'headline' };
  if (SPANISH.test(t)) return { out: 'language' };
  if (AD.test(t.replace(PLAIN_ATTORNEY, ''))) return { out: 'ad' };
  if (CRASH.test(t)) return { out: 'crash' };
  if (FIRM_NEWS.test(t)) return { out: 'firm' };
  if (OFF_TOPIC.test(t)) return { out: 'off-topic' };
  const firm = String(p.firmName || '').toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 4 && !/^(?:attorneys?|lawyers?|group|office|offices|legal|associates|injury|family|defense|trial|estate|planning|accident|criminal)$/.test(w));
  if (firm.some((w) => t.toLowerCase().split(/[^a-z]+/).includes(w))) return { out: 'ad' };
  if (x.length < 110 || JUNK.test(x)) return { out: 'preview' };
  const topic = topicOf(t, x);
  if (!topic) return { out: 'off-topic' };
  let s = 50;
  // the city in the headline is there for a search engine; the state is there because the law differs
  const city = String(p.city || '').trim();
  if (city.length > 3 && !/^(?:washington|new york)$/i.test(city) && new RegExp(`\\b${city.replace(/[^\w\s]/g, '.')}\\b`, 'i').test(t)) s -= 20;
  if (/, (?:[A-Z]{2}|[A-Z][a-z]+)\b[?:]?(?:$| )/.test(t) && /\b(?:in|near|around) [A-Z]/.test(t)) s -= 20; // "... in Atlanta, GA?"
  if (/\bcount(?:y|ies)\b/i.test(t)) s -= 8;
  if (/\b(?:statistics|settlement (?:amounts?|value|calculator)|average settlement|worth|how much (?:is|can|does|will))\b/i.test(t)) s -= 9;
  if (EXCERPT_AD.test(x)) s -= 16;
  s -= Math.min(3, (x.match(CHATTER) || []).length) * 5;
  if (TEMPLATE.test(x)) s -= 5;
  if (STOCK_TITLE.test(t)) s -= 7;
  if (LAW.test(t)) s += 10;
  if (LAW.test(x)) s += 9;
  if (CHANGE.test(t)) s += 8;
  if (ASKS.test(t) && /\?$/.test(t)) s += 3;
  if (/\d/.test(x)) s += 4;
  s += x.length >= 260 ? 6 : x.length >= 170 ? 2 : -3;
  if (!isCut(x) && /[.!?]$/.test(x)) s += 1;
  return { points: Math.round(s * 10) / 10, topic };
}

// What a chosen article is worth today: its headline and preview, how new it is, and what was found when it was opened. -1: not good enough to show.
export function worth(c, now = Date.now()) {
  if (c.words === -1 || (c.words > 0 && c.words < MIN_WORDS)) return -1;
  const days = (now - Date.parse(String(c.publishedAt || '').replace(' ', 'T') + 'Z')) / 86400000;
  if (!(days <= MAX_AGE_DAYS)) return -1;
  const read = !c.words ? -6 : Math.min(14, (c.sources || 0) * 2) + (c.words >= 900 ? 3 : 0) + (c.words >= 1400 ? 2 : 0);
  return c.points + Math.max(0, 12 * (1 - days / 365)) + read;
}
export const MAX_READ_BONUS = 19 + 12; // the most an unread article can still gain

// Two headlines that ask the same thing, whatever the state: "Statute of limitations in Ohio" and "... in Texas".
const STATE_WORDS = new Set(Object.values(STATES).flatMap((s) => s.toLowerCase().split(' ')));
const FILLER = new Set('a an and are as at be before by can case claim claims do does for from get how i if in into is it law laws legal many my need new of on or our out should state the their to under up us what when where which who why will with without you your after about that this vs s t key does long much guide rights works work happens happen mean means file filing'.split(' '));
const signature = (t) => new Set(String(t).toLowerCase().replace(/['\u2019]s?\b/g, '').split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !FILLER.has(w) && !STATE_WORDS.has(w) && !/^20\d\d$/.test(w)).map((w) => w.replace(/(?:ies|es|s|ing|ed)$/, '')));
const same = (a, b) => { let n = 0; for (const w of a) if (b.has(w)) n++; return n >= 2 ? n / (a.size + b.size - n) >= 0.6 : a.size + b.size <= 2 && n === 1; };
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };

// rows: [{ id, url, title, image, firmSlug, state, featured, points, topic, words, sources, publishedAt }]. Returns the ids on LawDB News.
// Featured firms come first (their articles are part of what they pay for), then every state gets its best few, then the best of the rest.
export function pick(rows, { total = PICKS, now = Date.now() } = {}) {
  const list = rows.map((r) => ({ ...r, w: worth(r, now), firm: hostOf(r.url) || r.firmSlug })).filter((r) => r.featured || r.w >= STATE_FLOOR).sort((a, b) => b.w - a.w || b.id - a.id);
  const out = new Set(), firms = new Map(), states = new Map(), topics = new Map(), pics = new Set(), titles = [];
  const add = (m, k) => m.set(k, (m.get(k) || 0) + 1);
  const take = (r, { perFirm, limits = true }) => {
    if (out.size >= total || out.has(r.id) || (firms.get(r.firm) || 0) >= perFirm) return;
    if (limits && ((states.get(r.state) || 0) >= total * STATE_SHARE || (topics.get(r.topic) || 0) >= total * TOPIC_SHARE)) return;
    const pic = imageKey(r.image), sig = signature(r.title);
    if (pics.has(pic) || titles.some((t) => same(sig, t))) return;
    out.add(r.id); add(firms, r.firm); add(states, r.state); add(topics, r.topic); pics.add(pic); titles.push(sig);
  };
  for (const r of list) if (r.featured) take(r, { perFirm: PER_FIRM_FEATURED, limits: false });
  const first = new Map();
  for (const r of list) if (!r.featured && r.w >= STATE_FLOOR && (first.get(r.state) || 0) < STATE_FIRST) { const n = out.size; take(r, { perFirm: PER_FIRM }); if (out.size > n) add(first, r.state); }
  for (const r of list) if (!r.featured && r.w >= FLOOR) take(r, { perFirm: PER_FIRM });
  return out;
}
