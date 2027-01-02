// What a firm's card on the Find, state and city pages says besides its name and hours (as on lawdb.ca, after Zocdoc's results):
//  - say: one or two whole sentences from a client, for a FEATURED firm, taken from the testimonials the firm posts on its own website, by the same rules as
//    "What clients say" on its profile (clientWords in src/render/firm-page.js). The card says where the words are from.
//  - know: the languages spoken there, for every firm whose profile lists them.
// Sent with GET /api/openings (src/routes/calls.js).
import { cleanDetails } from './details.js';
import { clientWords } from '../render/firm-page.js';

export const QUOTE_MAX = 142;

// Which words a card may carry. The state bars restrict advertising that talks about results, compares lawyers or plays on emotion (ABA Model Rule 7.1 and the states' own versions), so the card
// takes sentences about the service itself, and a testimonial with none gives no quote. The profile still shows it in full, with its note.
const HYPE = /\b(?:pain|suffer\w*|heal\w*|trauma\w*|afraid|intimidat\w*|nightmare|hell|devastat\w*|settle\w*|recover\w*|fought|fights?|maximum|dollars?|compensat\w*|results?|outcomes?|success\w*|w[io]n|victor\w*|verdicts?|awarded|dismissed|dropped|guarantee\w*|best|amazing|incredible|outstanding|awesome|excellent|phenomenal|exceptional|expert\w*|speciali\w*|absolutely|apart|better|unmatched|unparalleled|easiest|fastest|100 ?%)(?![\w-])|top-notch|\$ ?\d|#1|&#?\w+;|["\u201c\u201d\u2605@]/i;
const SERVICE = [/\bexplain/i, /\bclear/i, /\brespon(?:sive|d)/i, /\brepl(?:y|ied)/i, /\bprompt/i, /\beasy\b/i, /\bstress-free/i, /\b(?:updated|up to date|informed)\b/i, /\blisten/i, /\bhelpful/i, /\bcommunicat/i, /\bpatient\b/i, /\brespectful/i, /\bprofessional/i, /\bavailab/i, /\bon time\b/i, /\b(?:reasonabl|fair)/i, /\bknowledgeable/i, /\bthorough/i, /\bfollow[- ]?ups?\b/i, /\bpleasure\b/i, /\bcalled me back/i];
// "Karina Rangel" -> "Karina R.": a card is seen by many more people than the page it came from
const shortName = (a) => {
  const w = String(a || '').split(' ').filter(Boolean);
  if (w.length > 1 && w[0].length === 1 && w[1][0].toUpperCase() === w[0]) w.shift(); // an avatar's initial in front of the name: "M Milagro Gonzalez"
  return w.length > 1 ? `${w[0]} ${w.at(-1)[0].toUpperCase()}.` : (w[0] || '').length > 1 ? w[0] : '';
};

// One or two sentences next to each other, whole, that fit; the ones that say most about the service first.
export function quoteOf(firm) {
  if (!firm.featured) return null;
  let best = null;
  clientWords(firm).forEach((c, n) => {
    const parts = c.text.match(/[^.!?\u2026]+[.!?\u2026]+(?=\s|$)/g) || [];
    const fit = parts.map((p) => p.trim()).map((p) => (/^\p{Lu}/u.test(p) && /[^.][.!?]$/.test(p) && !p.includes('..') && !HYPE.test(p) ? p : ''));
    fit.forEach((p, i) => [p, p && fit[i + 1] ? `${p} ${fit[i + 1]}` : ''].forEach((t) => {
      if (t.length < 45 || t.length > QUOTE_MAX) return;
      const score = SERVICE.filter((r) => r.test(t)).length * 2 + (/\brecommend/i.test(t) ? 1 : 0) - n / 10 - Math.abs(t.length - 110) / 200;
      if (score > 0 && (!best || score > best.score)) best = { score, t, a: shortName(c.author) };
    }));
  });
  return best && { t: best.t, a: best.a };
}
const and = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}` : l[0]);
export function knowOf(details) {
  const d = cleanDetails(details);
  if (!d || Object.keys(d).length < 2) return []; // the profile's "At a glance" needs two facts, and the card says no more than the profile
  const langs = [...new Set((d.languages || []).map((l) => (l === 'Persian' ? 'Farsi' : l)))].filter((l) => l !== 'English');
  if (!langs.length) return [];
  const all = `Speaks ${and(langs)}`;
  return [all.length <= 30 || langs.length < 3 ? all : `Speaks ${langs[0]} and ${langs.length - 1} more`]; // one line on a phone
}
export async function cardFacts(env) {
  const { results } = await env.DB.prepare(`SELECT slug, featured, json_extract(data, '$.details') AS details, CASE WHEN featured = 1 THEN json_extract(data, '$.testimonials') END AS words
    FROM firms WHERE status = 'live' AND (featured = 1 OR json_array_length(data, '$.details.languages') > 0)`).all();
  const say = {}, know = {}, read = (v) => { try { return v ? JSON.parse(v) : undefined; } catch { return undefined; } };
  for (const r of results) {
    const q = quoteOf({ featured: !!r.featured, testimonials: read(r.words) }), k = knowOf(read(r.details));
    if (q) say[r.slug] = q;
    if (k.length) know[r.slug] = k;
  }
  return { say, know };
}
