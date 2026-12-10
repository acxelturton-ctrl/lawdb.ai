// The research quality score (0-100) and what to do with a profile because of it.
// What counts is what was VERIFIED, never what a firm claims. A firm that publishes no case results is not marked down for it (see `cases`): missing information
// is listed separately from negative findings (conflicts, rules the draft broke). The score never overrides a critical contradiction.
import { DEFAULTS } from './constants.js';
import { isCritical } from './claims.js';

const step = (n, ...pts) => { let p = 0; for (const [min, v] of pts) if (n >= min) p = v; return p; };

// claims: verified claims; facts: { homeOk, pageTypes: Set of the page types that were read, pageTypesFound: Set of those the site links to }; validation: result of validateProfile or null
export function scoreResearch({ claims, conflicts = [], validation = null, facts = {} }) {
  const of = (...kinds) => claims.filter((c) => kinds.includes(c.kind));
  const n = (...kinds) => of(...kinds).length;
  const missing = [], negative = [];
  const parts = {};

  // identity and official website (15)
  const hasAddress = of('office', 'headquarters').length > 0;
  parts.identity = { max: 15, points: (n('firm_name') ? 3 : 0) + (facts.homeOk ? 4 : 0) + (hasAddress ? 4 : 0) + (n('phone', 'email') ? 4 : 0) };
  if (!n('firm_name')) missing.push('the firm\'s name as it writes it');
  if (!hasAddress) missing.push('a verified office address');
  if (!n('phone', 'email')) missing.push('a verified phone number or email');

  // practice areas (20): the areas, and what the firm actually does in them
  parts.practice = { max: 20, points: step(n('practice_area'), [1, 5], [3, 8], [5, 10]) + step(n('service'), [1, 4], [4, 7], [8, 10]) };
  if (!n('practice_area')) missing.push('practice areas');
  if (n('service') < 2) missing.push('what the firm does in each practice area');

  // attorneys (15)
  parts.attorneys = { max: 15, points: step(n('attorney'), [1, 6], [3, 9]) + (n('attorney_role') ? 3 : 0) + (n('attorney_education', 'attorney_bar') ? 3 : 0) };
  if (!n('attorney')) missing.push('a verified attorney roster');

  // geography (10)
  parts.geography = { max: 10, points: (of('office').length ? 5 : 0) + (n('geography') ? 5 : 0) };
  if (!n('geography')) missing.push('where the firm practices (states, cities or courts)');

  // history (10)
  parts.history = { max: 10, points: (n('founded_year') ? 6 : 0) + (n('history', 'founder') ? 4 : 0) };
  if (!n('founded_year')) missing.push('the year the firm was founded');

  // cases (15): only counted when the firm publishes results at all
  const results = of('case_result');
  const casesApplicable = results.length > 0 || !!facts.pageTypes?.has?.('results');
  parts.cases = { max: casesApplicable ? 15 : 0, points: casesApplicable ? Math.min(15, step(results.length, [1, 8], [3, 12]) + (results.some((c) => c.basis === 'independent') ? 3 : 0)) : 0, applicable: casesApplicable };
  if (!casesApplicable) missing.push('(no published case results found: not counted against the firm)');

  // independent verification (10): facts that come from a bar, a court record or an independent publication
  const independent = claims.filter((c) => c.basis === 'independent').length;
  parts.independent = { max: 10, points: step(independent, [1, 4], [3, 7], [6, 10]) };
  if (!independent) missing.push('independent confirmation (state bar, court records, independent publications)');

  // completeness and readability (5)
  const stats = validation?.stats;
  parts.completeness = { max: 5, points: validation ? (validation.ok ? 3 : 0) + (stats && stats.overviewWords >= 200 && stats.overviewWords <= 350 ? 1 : 0) + (stats && stats.faqs >= 5 ? 1 : 0) : 0 };

  for (const c of conflicts) negative.push(`sources disagree about ${c.kind.replace(/_/g, ' ')}${isCritical(c.kind) ? ' (critical)' : ''}`);
  if (validation && !validation.ok) negative.push(`${validation.errors.length} sentences broke the evidence rules`);

  const earned = Object.values(parts).reduce((a, p) => a + p.points, 0);
  const possible = Object.values(parts).reduce((a, p) => a + p.max, 0);
  const score = possible ? Math.round((earned / possible) * 100) : 0;
  return { score, earned, possible, parts, missing, negative, casesApplicable };
}

export function thresholds(settings = {}) {
  const num = (k) => (Number.isFinite(Number(settings[k])) && settings[k] !== '' && settings[k] != null ? Number(settings[k]) : DEFAULTS[k]);
  return { auto: num('score_auto'), review: num('score_review'), min: num('score_min'), autopublish: num('autopublish') === 1 };
}

// 'auto_publish' | 'needs_review' | 'needs_research' | 'insufficient'
export function decide({ score, conflicts = [], validation = null }, t = thresholds()) {
  if (score < t.min) return { action: 'insufficient', why: 'not enough verified research' };
  // a critical disagreement between sources is a person's decision, whatever the score is (even a low one: more reading will not settle it)
  const critical = conflicts.filter((c) => isCritical(c.kind));
  if (critical.length) return { action: 'needs_review', why: `a critical conflict (${[...new Set(critical.map((c) => c.kind))].join(', ')}) needs a person, whatever the score` };
  if (score < t.review) return { action: 'needs_research', why: 'more research needed' };
  if (validation && !validation.ok) return { action: 'needs_review', why: 'some sentences were removed or flagged by the evidence rules' };
  if (conflicts.length) return { action: 'needs_review', why: 'sources disagree on a detail' };
  if (score >= t.auto && t.autopublish) return { action: 'auto_publish', why: 'passes every rule' };
  return { action: 'needs_review', why: score >= t.auto ? 'meets the automatic bar; automatic publishing is switched off' : 'ready for a person to review' };
}
