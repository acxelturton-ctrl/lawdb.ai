// Claims: one fact each, with the sentence from the page that supports it.
// Two jobs here: (1) check a claim a model proposed against the page it says it came from (the evidence check), and (2) find claims that disagree with each other.
// A model is never trusted to say what a page says: a claim is "verified" only when its quote is really on the page and the details in its value are in that quote.
import { sha1, norm, quoteOnPage, numbersIn, namesIn } from './text.js';
import { CLAIM_KINDS, KINDS, CLIENT_TYPES } from './constants.js';

export const fingerprint = (c) => sha1([c.kind, norm(c.subject), norm(typeof c.value === 'string' ? c.value : JSON.stringify(c.value))].join('|'));
export const valueText = (v) => (typeof v === 'string' ? v : JSON.stringify(v));

const YEAR_MIN = 1800;
// Details that must appear in the quote for the claim to stand. Returns '' when the claim is supported, or the reason it is not.
export function supportReason(claim, pageText, { year = new Date().getFullYear() } = {}) {
  if (!KINDS.includes(claim.kind)) return 'unknown kind';
  const value = valueText(claim.value || '').trim(), quote = String(claim.quote || '').trim();
  if (!value) return 'empty value';
  if (quote.length < 12) return 'no quote';
  if (quote.length > 600) return 'quote too long';
  if (!quoteOnPage(quote, pageText)) return 'quote not on the page';
  const q = norm(quote);
  // every number in the value (a year, an amount, a count) must be in the quote
  for (const n of numbersIn(value)) if (!numbersIn(quote).includes(n)) return `number ${n} is not in the quote`;
  // every name in the value must be in the quote
  for (const name of namesIn(value)) {
    const parts = norm(name).split(' ').filter((w) => w.length > 2);
    if (parts.length && !parts.every((w) => q.includes(w))) return `"${name}" is not in the quote`;
  }
  if (claim.kind === 'client_type' && !CLIENT_TYPES.includes(norm(value))) return 'not one of the allowed client types';
  if (claim.kind === 'founded_year') {
    const y = Number(String(value).match(/\b(1[89]\d\d|20\d\d)\b/)?.[1]);
    if (!y || y < YEAR_MIN || y > year) return 'not a year';
  }
  if (claim.kind === 'phone' && !/\d{3}\D{0,3}\d{3}\D{0,3}\d{4}/.test(quote.replace(/\s/g, ''))) return 'no phone number in the quote';
  if (claim.kind === 'case_result') {
    let v; try { v = typeof claim.value === 'string' ? JSON.parse(claim.value) : claim.value; } catch { return 'case result is not structured'; }
    if (!v || !v.case || !v.outcome_type) return 'case result needs a case and an outcome type';
    if (!['settlement', 'judgment', 'verdict', 'dismissal', 'ruling', 'other'].includes(v.outcome_type)) return 'unknown outcome type';
    if (v.amount && !numbersIn(quote).includes(numbersIn(v.amount)[0])) return 'the amount is not in the quote';
  }
  return '';
}

// ---- conflicts
// Single-valued kinds (the year a firm was founded) with two different values from different places are a conflict. So are two different case amounts for the same case.
const keyOf = (c) => {
  const k = CLAIM_KINDS[c.kind] || {};
  if (k.single) return `${c.kind}|${k.bySubject ? norm(c.subject) : ''}`;
  if (c.kind === 'case_result') { try { const v = typeof c.value === 'string' ? JSON.parse(c.value) : c.value; return `case|${norm(v.case)}`; } catch { return ''; } }
  return '';
};
const compareValue = (c) => {
  if (c.kind === 'case_result') { try { const v = typeof c.value === 'string' ? JSON.parse(c.value) : c.value; return `${norm(v.outcome_type)}|${numbersIn(v.amount || '').join(',')}`; } catch { return norm(valueText(c.value)); } }
  if (c.kind === 'founded_year') return String(valueText(c.value).match(/\d{4}/)?.[0] || '');
  return norm(valueText(c.value));
};
// claims: verified claims [{ id, kind, subject, value, source_id }]. Returns [{ key, kind, ids, values }] for each group that disagrees.
export function findConflicts(claims) {
  const groups = new Map();
  for (const c of claims) {
    const k = keyOf(c);
    if (!k) continue;
    (groups.get(k) || groups.set(k, []).get(k)).push(c);
  }
  const out = [];
  for (const [key, list] of groups) {
    const values = [...new Set(list.map(compareValue))];
    if (values.length > 1) out.push({ key, kind: list[0].kind, ids: list.map((c) => c.id), values });
  }
  return out;
}
// What a conflict on this kind of fact means. A wrong founding year or award is embarrassing; a wrong settlement amount or attorney credential is a legal risk.
export const CRITICAL_KINDS = new Set(['case_result', 'attorney_bar', 'attorney_education', 'attorney_role', 'award', 'founded_year', 'founder', 'firm_name']);
export const isCritical = (kind) => CRITICAL_KINDS.has(kind);
