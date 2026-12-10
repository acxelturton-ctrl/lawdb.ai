// What a job posting says in words, read into facts people look for first: the pay, and the experience asked for. Also the text of a posting laid out as headings, paragraphs and bullet
// lists, the same way for the job's page, the sheet over the board, the firm's Jobs tab and Google's markup (jobHtml). Pure functions, no database and no network.

const WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const toNum = (s) => { const t = String(s).toLowerCase(); return t in WORDS ? WORDS[t] : Number(t); };
const NUMW = '(?:\\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)';

// ---------------------------------------------------------------- experience
// "3 – 6 years of experience", "5+ years' experience", "a minimum of two years", "one to three years of related experience" -> { label: '3–6 years', years: 3 }.
// "Entry level", "no experience required" -> { label: 'Entry level', years: 0 }. null when the posting does not say.
// Left out: years that are the firm's own ("for over 40 years we have ..."): a number over 15, or a sentence that talks about the firm and never about the person.
export function experienceOf(text) {
  const t = String(text || '').replace(/ /g, ' ');
  const re = new RegExp(`\\b(${NUMW})\\s*(\\+|plus|or more|or greater)?\\s*(?:(?:[-–—]|to)\\s*(${NUMW})\\s*(\\+|plus|or more)?)?\\s*(?:years?|yrs?)\\b`, 'gi');
  for (const m of t.matchAll(re)) {
    const a = toNum(m[1]), b = m[3] ? toNum(m[3]) : null;
    if (!(a >= 0 && a <= 15) || (b != null && !(b >= a && b <= 25))) continue;
    const from = Math.max(t.lastIndexOf('\n', m.index), t.lastIndexOf('. ', m.index)), to = t.slice(m.index).search(/[.\n]/);
    const sentence = t.slice(from < 0 ? 0 : from, to < 0 ? t.length : m.index + to);
    if (!/experience/i.test(sentence)) continue;
    if (/\b(our|the firm|we have|we['’]ve|has been|have been|history|founded|established|serving)\b/i.test(sentence) && !/\b(candidate|applicants?|you|require[ds]?|minimum|at least|preferred|ideal|looking for|seeking|with)\b/i.test(sentence)) continue;
    const plus = m[2] || m[4] || /\b(at least|minimum|min\.|or more|plus)\b/i.test(t.slice(Math.max(0, m.index - 30), m.index + m[0].length + 25));
    const label = b != null ? `${a}–${b} years` : plus ? `${a}+ years` : `${a} ${a === 1 ? 'year' : 'years'}`;
    return { label, years: a };
  }
  if (/\b(entry[- ]level|no (prior |previous |legal )?experience (is )?(required|needed|necessary)|recent (law )?graduates?|new calls?)\b/i.test(t)) return { label: 'Entry level', years: 0 };
  return null;
}

// ---------------------------------------------------------------- pay
// A pay range or amount the posting states next to a word about pay: "$85,000 – $110,000 per year", "salary range of $70K to $90K", "$28 - $34 an hour". { min, max, unit } or nulls.
// Not read as pay: a bonus, an allowance, a fee, an amount "per month", or any amount with no word about pay near it.
const MONEY = /\$\s?(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)(\s?[kK])?(?:\s*(?:[-–—]|to|and)\s*\$?\s?(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)(\s?[kK])?)?/g;
export function salaryFromText(text) {
  const t = String(text || '').replace(/ /g, ' ');
  for (const m of t.matchAll(MONEY)) {
    const before = t.slice(Math.max(0, m.index - 90), m.index), after = t.slice(m.index + m[0].length, m.index + m[0].length + 60);
    if (/(bonus|signing|retention|referral|allowance|reimburs|tuition|dues|stipend|budget|insurance|donat|award|raise|fees?)\b[^.]{0,25}$/i.test(before.slice(-45))) continue;
    if (/^\s*(?:per|a|an|\/)\s*(month|week|day)\b/i.test(after)) continue;
    if (/^\s*(?:per hour|an hour|\/\s?h(?:ou)?r)?\s*for\s+(?:a total of\s+)?\d+/i.test(after) || /\b(assessments?|assignments?|trial|skills test|take-home|interview)\b/i.test(before.slice(-120))) continue; // "paid at $25/hr for 8 hours" is a paid test, not the job's wage
    if (!/(salary|compensation|wage|\bpay\b|paid|remuneration|range|hourly|per hour|an hour|\/\s?h(?:ou)?r|per year|a year|annual|base)/i.test(`${before.slice(-90)} ${after}`)) continue;
    const kk = (s, k) => Number(String(s).replace(/,/g, '')) * (k ? 1000 : 1);
    let lo = kk(m[1], m[2]), hi = m[3] ? kk(m[3], m[4]) : null;
    if (hi != null && m[4] && !m[2] && lo < 1000) lo *= 1000; // "$80 - $100k"
    const hourly = /^\s*(?:per|an?|\/)\s*h(?:ou)?r|hourly/i.test(after.slice(0, 40)) || (/hourly|per hour|an hour/i.test(before.slice(-40)) && lo < 500);
    const unit = hourly ? 'hour' : lo >= 20000 || (hi != null && hi >= 20000) ? 'year' : lo <= 200 ? 'hour' : null;
    if (!unit) continue;
    const [a, b] = unit === 'hour' ? [10, 500] : [20000, 1000000];
    if (!(lo >= a && lo <= b)) continue;
    const r = unit === 'hour' ? (x) => Math.round(x * 100) / 100 : Math.round; // an hourly wage keeps its cents
    return { min: r(lo), max: hi != null && hi >= lo && hi <= b ? r(hi) : null, unit };
  }
  return { min: null, max: null, unit: null };
}

// ---------------------------------------------------------------- laying the text out
const BULLET = /^[•·▪●◦]\s*|^[-–*]\s+/;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const isHeading = (l) => l.length <= 70 && l.split(/\s+/).length <= 9 && !/[.!?;,]$/.test(l);
// The posting's text (paragraphs separated by a blank line, bullet lines starting "• " or "- ") as HTML: <h3> for a short line on its own that introduces what follows, <p>, <ul><li>.
// Everything is escaped; only these four tags are ever written.
export function jobHtml(text) {
  const lines = String(text || '').replace(/\r/g, '').split('\n').map((l) => l.trim());
  const out = [];
  let para = [], list = [];
  const flushP = () => { if (para.length) { out.push('<p>' + para.map(esc).join('<br>') + '</p>'); para = []; } };
  const flushL = () => { if (list.length) { out.push('<ul>' + list.map((l) => '<li>' + esc(l) + '</li>').join('') + '</ul>'); list = []; } };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (!l) { flushP(); flushL(); continue; }
    if (BULLET.test(l)) { flushP(); list.push(l.replace(BULLET, '')); continue; }
    flushL();
    const prevBlank = i === 0 || !lines[i - 1] || BULLET.test(lines[i - 1]);
    const more = lines.slice(i + 1).some(Boolean);
    if (prevBlank && more && isHeading(l) && !para.length) { out.push('<h3>' + esc(l.replace(/:$/, '')) + '</h3>'); continue; }
    para.push(l);
  }
  flushP(); flushL();
  return out.join('');
}
