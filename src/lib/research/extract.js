// Stage 2: read one page and copy facts out of it as claims.
// The model only COPIES: each claim carries the sentence it came from, and nothing is kept unless that sentence is really on the page (src/lib/research/claims.js).
import { KINDS, CLIENT_TYPES, BASIS_OF, TIER_OF } from './constants.js';
import { supportReason, fingerprint, valueText } from './claims.js';

export const CLAIM_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['claims'],
  properties: {
    claims: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['kind', 'subject', 'value', 'quote'],
        properties: {
          kind: { type: 'string', enum: KINDS },
          subject: { type: 'string' },
          value: { type: 'string' },
          quote: { type: 'string' },
        },
      },
    },
  },
};

export const EXTRACT_SYSTEM = `You read one web page from a law firm's website and copy facts out of it. You never add anything that is not written on the page.

For every fact write: kind, subject, value, quote.
- quote: the exact words from the page that state the fact, copied character for character (up to about 300 characters). If you cannot copy a sentence that states it, do not report the fact.
- value: the fact in plain words, using only names, numbers and places that are in the quote.
- subject: who or what it is about (an attorney's full name, a practice area, an office name); use "" for facts about the firm as a whole.

Kinds:
- firm_name: the firm's name as it writes it. founded_year: the year it was founded, only if the page says so. founder: a founding attorney named as a founder. headquarters: the main office as "City, ST" if the page says it is the main or headquarters office.
- office: a physical office. value is JSON {"label":"","address":"","city":"","state":"","zip":"","phone":""} with only what the page gives. Never make an office out of a list of cities the firm "serves".
- phone, email: contact details of the firm or an office (subject = the office, if named).
- attorney: a person the page lists as an attorney or lawyer of the firm (value = full name). attorney_role: their title (subject = name, value = title). attorney_education: a degree or school (subject = name). attorney_bar: a state bar admission or court admission (subject = name, value = "State bar, year" only as stated).
- practice_area: an area of law the firm says it practices (value = the area). service: what the firm actually does for clients in that area, in words from the page (subject = the practice area, value = one specific type of matter or help). client_type: who the firm says it represents; use only these words: ${CLIENT_TYPES.join(', ')}.
- geography: states, cities or courts the firm says it serves or is admitted in, or whether it says it serves clients nationwide or remotely.
- award, membership: a recognition or an association the page says the firm or an attorney has (subject = the person, or "" for the firm). Report it as the page words it.
- history: a dated or documented milestone in the firm's history.
- case_result: a specific published result. value is JSON {"case":"","court":"","year":"","outcome_type":"settlement|judgment|verdict|dismissal|ruling|other","amount":"","role":"","class_action":false}; amount only if the page gives it; role = what the firm did, as the page says. Do not call a settlement a judgment.
- fee: how the firm charges (contingency, hourly, flat fee, free consultation) and for which practice area, only if stated.
- process: how the firm works with clients (consultations, remote meetings, intake) as stated.

Rules: report only what this page states. Do not infer, guess, summarise vague marketing ("aggressive advocates", "decades of experience") or report testimonials as facts about the firm. If the page has nothing useful, return {"claims":[]}.`;

const MAX_CHARS = 48000;   // about 12,000 tokens of page; longer pages are read in pieces

export function chunkText(text, size = MAX_CHARS) {
  if (text.length <= size) return [text];
  const out = []; let i = 0;
  while (i < text.length) {
    let end = Math.min(text.length, i + size);
    if (end < text.length) { const cut = text.lastIndexOf('\n', end); if (cut > i + size / 2) end = cut; }
    out.push(text.slice(i, end));
    i = end;
  }
  return out.slice(0, 4);   // never more than four pieces of one page
}

// page: { url, type, title, text }. Returns { claims: [{ ...claim, status, reject_reason, fingerprint, basis }], usage }.
export async function extractClaims(llm, firm, page, { category = 'firm_site' } = {}) {
  const claims = [], seen = new Set(); let cost = 0, tin = 0, tout = 0;
  for (const piece of chunkText(page.text)) {
    const user = `Firm: ${firm.name}${firm.city ? `, ${firm.city}` : ''}${firm.state ? `, ${firm.state}` : ''}\nPage: ${page.url}\nPage type: ${page.type}\n\n--- PAGE TEXT ---\n${piece}`;
    const { json, usage } = await llm.json({ stage: 'extract', system: EXTRACT_SYSTEM, user, schema: CLAIM_SCHEMA, maxTokens: 8000, effort: 'low' });
    cost += usage.cost; tin += usage.in; tout += usage.out;
    for (const c of json.claims || []) {
      const claim = { kind: c.kind, subject: String(c.subject || '').trim(), value: String(c.value || '').trim(), quote: String(c.quote || '').trim() };
      claim.fingerprint = fingerprint(claim);
      if (seen.has(claim.fingerprint)) continue;
      seen.add(claim.fingerprint);
      const why = supportReason(claim, page.text);
      // attorneys listed on a page other than the firm's own team pages are only "mentioned": record them, but they cannot say the person works there now
      claims.push({ ...claim, basis: BASIS_OF[category] || 'third_party', tier: TIER_OF[category] || 3, status: why ? 'rejected' : 'verified', reject_reason: why || null });
    }
  }
  return { claims, usage: { in: tin, out: tout, cost } };
}
export { valueText };
