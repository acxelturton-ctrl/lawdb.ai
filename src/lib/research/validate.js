// Stage 6: check a written profile against the facts it was written from. Deterministic: no model is asked whether the model's own work is right.
// Every sentence must cite verified facts, and every number and name in it must be in the facts it cites (or be the firm's own name or place).
// Rejected: invented attorneys, practice areas without a fact, awards or results without a fact, "nationwide" without a fact, a settlement called a judgment, restricted wording.
import { hasRestrictedClaim } from '../content-rules.js';
import { norm, numbersIn, namesIn } from './text.js';
import { OVERVIEW_WORDS, FAQ_COUNT } from './constants.js';

const BANNED = /\b(leading|premier|renowned|elite|expert|experts|expertise in|unparalleled|aggressive|top[- ]tier|highly[- ]rated|award[- ]winning|proven track record|second to none|most trusted|unmatched|dedicated advocates?|results[- ]driven|passionate)\b/i;
const NATIONWIDE = /\b(nationwide|nationally|all 50 states|across the (country|nation|united states)|throughout the (country|nation|united states)|national (practice|firm|reach))\b/i;
const OUTCOME = /\b(settle[sd]?|settlements?|judg(e)?ments?|verdicts?|jury|awarded|recovered|recoveries|won)\b/i;
const FIRM_WORDS = /\b(the firm|the firm's|firm's|our|we|us|their attorneys)\b/i;
const FILL = /\bin today's (world|society|legal)|when you need|look no further|you deserve\b/i;

// capitalised words that need no source: the generic words of a law-firm text
const COMMON = new Set(['Law', 'Firm', 'Firms', 'Group', 'Associates', 'Offices', 'Office', 'Attorney', 'Attorneys', 'Lawyer', 'Lawyers', 'Bar', 'Court', 'Courts', 'Supreme', 'Federal', 'State', 'States', 'United', 'America', 'American', 'Association', 'County', 'City', 'Esq', 'Inc', 'LLC', 'LLP', 'PLLC', 'PA', 'PC', 'Counsel', 'Of', 'The', 'And', 'In', 'For', 'On', 'At', 'To', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday', 'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December', 'Q', 'FAQ'].map((w) => w.toLowerCase()));
const ABBR = { AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming', DC: 'District of Columbia' };

const wordsOf = (s) => String(s || '').trim().split(/\s+/).filter(Boolean).length;
const SECTIONS = [['overview', 'overview'], ['what_it_does', 'what the firm does'], ['clients', 'clients'], ['history', 'history'], ['cases', 'notable cases'], ['working_with_clients', 'working with clients']];

export function flatten(p) {
  const out = [];
  const add = (section, list) => { for (const s of list || []) out.push({ section, s }); };
  for (const [k, label] of SECTIONS) add(label, p[k]);
  for (const a of p.practice_areas || []) add(`practice area: ${a.name}`, a.sentences);
  for (const a of p.attorneys || []) add(`attorney: ${a.name}`, a.sentences);
  for (const f of p.faqs || []) add(`faq: ${f.question}`, f.answer);
  if (p.seo) for (const k of ['title', 'meta_description', 'short_description']) if (p.seo[k]) out.push({ section: `seo ${k}`, s: p.seo[k], seo: k });
  return out;
}

// firm: { name, city, state, website }; claims: the verified claims { id, kind, subject, value, quote, status }
export function validateProfile(profile, claims, firm) {
  const errors = [], warnings = [];
  const byId = new Map(claims.map((c) => [c.id, c]));
  const identity = norm([firm.name, firm.city, firm.state, ABBR[String(firm.state || '').toUpperCase()] || '', firm.website].join(' '));
  const err = (section, s, rule, message) => errors.push({ section, text: String(s?.text || '').slice(0, 120), rule, message, ref: s });
  const list = flatten(profile);
  const attorneyNames = claims.filter((c) => c.kind === 'attorney').map((c) => norm(c.value));
  const used = new Set(); let explainers = 0;
  const seen = new Set();

  for (const { section, s, seo } of list) {
    const text = String(s.text || '').trim();
    if (!text) { err(section, s, 'empty', 'empty sentence'); continue; }
    if (seen.has(norm(text))) err(section, s, 'duplicate', 'the same sentence appears twice');
    seen.add(norm(text));
    if (hasRestrictedClaim(text)) err(section, s, 'restricted', 'wording that state bar advertising rules restrict');
    if (BANNED.test(text)) err(section, s, 'banned_wording', `promotional wording ("${text.match(BANNED)[0]}")`);
    if (FILL.test(text)) err(section, s, 'filler', 'filler phrase');
    if (seo === 'title' && text.length > 70) err(section, s, 'seo_length', 'title is longer than 70 characters');
    else if (seo === 'title' && text.length > 60) warnings.push({ section, rule: 'seo_length', message: 'title is longer than 60 characters' });
    if (seo === 'meta_description' && text.length > 165) err(section, s, 'seo_length', 'meta description is longer than 165 characters');
    const cited = (s.claims || []).filter((id) => Number.isInteger(id));

    if (s.explainer) {
      explainers++;
      if (cited.length) err(section, s, 'explainer_cites', 'an explainer sentence must not cite facts');
      if (/\d|\$/.test(text)) err(section, s, 'explainer_specific', 'an explainer sentence must not contain numbers');
      if (FIRM_WORDS.test(text) || norm(text).includes(norm(firm.name))) err(section, s, 'explainer_firm', 'an explainer sentence must not talk about the firm');
      const body = text.replace(/^./, (c) => c.toLowerCase());
      const stray = (body.match(/\b[A-Z][a-z][A-Za-z'’-]*/g) || []).filter((w) => !COMMON.has(w.toLowerCase()));
      if (stray.length) err(section, s, 'explainer_names', `an explainer sentence must not name anything (${stray[0]})`);
      continue;
    }
    if (!cited.length) { err(section, s, 'uncited', 'sentence cites no facts'); continue; }
    const facts = [];
    for (const id of cited) {
      const c = byId.get(id);
      if (!c) { err(section, s, 'bad_citation', `cites fact ${id}, which is not a verified fact about this firm`); continue; }
      used.add(id); facts.push(c);
    }
    if (!facts.length) continue;
    const factText = norm(facts.map((c) => `${c.subject} ${typeof c.value === 'string' ? c.value : JSON.stringify(c.value)} ${c.quote}`).join(' '));
    const factNums = new Set(numbersIn(factText));
    for (const n of numbersIn(text)) if (!factNums.has(n)) { err(section, s, 'unsupported_number', `"${n}" is not in the facts it cites`); break; }
    const body = text.replace(/^./, (c) => c.toLowerCase());
    for (const name of namesIn(body)) {
      const parts = norm(name).split(' ').filter((w) => w.length > 1);
      const bad = parts.find((w) => !factText.includes(w) && !identity.includes(w) && !COMMON.has(w.replace(/\.$/, '')) && !/^[a-z]{1,3}\.?$/.test(w));
      if (bad) { err(section, s, 'unsupported_name', `"${name}" is not in the facts it cites`); break; }
    }
    if (NATIONWIDE.test(text) && !facts.some((c) => c.kind === 'geography' && NATIONWIDE.test(`${c.value} ${c.quote}`))) err(section, s, 'nationwide', 'claims nationwide service without a fact that says so');
    if (OUTCOME.test(text)) {
      const results = facts.filter((c) => c.kind === 'case_result');
      if (section !== 'seo' && !results.length && !facts.some((c) => ['award', 'history'].includes(c.kind) && OUTCOME.test(c.quote))) err(section, s, 'result_uncited', 'describes a result without citing a case result');
      const types = results.map((c) => { try { return (typeof c.value === 'string' ? JSON.parse(c.value) : c.value).outcome_type; } catch { return ''; } });
      if (/\bjudg(e)?ments?\b/i.test(text) && results.length && !types.some((t) => t === 'judgment')) err(section, s, 'outcome_type', 'calls a result a judgment when the fact does not');
      if (/\bverdicts?\b/i.test(text) && results.length && !types.some((t) => t === 'verdict')) err(section, s, 'outcome_type', 'calls a result a verdict when the fact does not');
      if (/\bsettle(d|s|ment|ments)?\b/i.test(text) && results.length && !types.some((t) => t === 'settlement')) err(section, s, 'outcome_type', 'calls a result a settlement when the fact does not');
      for (const c of results) {
        let v; try { v = typeof c.value === 'string' ? JSON.parse(c.value) : c.value; } catch { v = {}; }
        if (v.class_action) {
          if (numbersIn(text).length && !/\bclass\b|settlement fund/i.test(text)) err(section, s, 'class_action', 'a class action amount must be described as the class\'s recovery');
          if (attorneyNames.some((n) => n && norm(text).includes(n))) err(section, s, 'class_action', 'a class action recovery must not be credited to one attorney');
        }
      }
    }
    if (section.startsWith('attorney:') && /\b(currently|presently|now|today)\b/i.test(text)) err(section, s, 'attorney_current', 'cannot say an attorney currently works at the firm');
  }

  // structure: attorneys and practice areas must each have a fact
  for (const a of profile.attorneys || []) {
    if (!attorneyNames.includes(norm(a.name))) errors.push({ section: `attorney: ${a.name}`, text: a.name, rule: 'invented_attorney', message: 'this attorney is not in the verified facts', ref: a });
    else if (!(a.sentences || []).some((s) => /\b(listed|named|shown|identified|presented)\b[^.]*\b(firm'?s?|website|site|page)\b|\bon the firm'?s?\b/i.test(s.text))) errors.push({ section: `attorney: ${a.name}`, text: a.name, rule: 'attorney_attribution', message: 'must say the attorney is listed on the firm\'s website', ref: a });
  }
  const areas = claims.filter((c) => c.kind === 'practice_area').map((c) => norm(c.value));
  for (const a of profile.practice_areas || []) {
    const n = norm(a.name);
    if (!areas.some((v) => v === n || v.includes(n) || n.includes(v))) errors.push({ section: `practice area: ${a.name}`, text: a.name, rule: 'unsupported_practice_area', message: 'there is no verified fact for this practice area', ref: a });
  }

  const total = list.length;
  if (total && explainers / total > 0.25) errors.push({ section: 'profile', text: '', rule: 'too_many_explainers', message: 'more than a quarter of the sentences are uncited explainers' });
  const words = (profile.overview || []).reduce((n, s) => n + wordsOf(s.text), 0);
  if (words && (words < OVERVIEW_WORDS.min || words > OVERVIEW_WORDS.max)) warnings.push({ section: 'overview', rule: 'overview_length', message: `the overview is ${words} words (${OVERVIEW_WORDS.min}-${OVERVIEW_WORDS.max} wanted)` });
  const faqs = (profile.faqs || []).length;
  if (faqs && (faqs < FAQ_COUNT.min || faqs > FAQ_COUNT.max)) warnings.push({ section: 'faq', rule: 'faq_count', message: `${faqs} questions (${FAQ_COUNT.min}-${FAQ_COUNT.max} wanted)` });

  return { ok: errors.length === 0, errors, warnings, stats: { sentences: total, explainers, overviewWords: words, faqs, usedClaims: [...used] } };
}
export const issueLines = (v) => v.errors.map((e) => `${e.section}${e.text ? ` ("${e.text.slice(0, 70)}")` : ''}: ${e.message}`);

// Remove what failed the checks (a sentence, or a whole attorney or practice-area entry), so what is left is clean. Returns { profile, removed }.
export function pruneProfile(profile, validation) {
  const bad = new Set(validation.errors.map((e) => e.ref).filter(Boolean));
  const keep = (list) => (list || []).filter((s) => !bad.has(s));
  const out = { ...profile };
  for (const [k] of SECTIONS) out[k] = keep(profile[k]);
  out.practice_areas = (profile.practice_areas || []).filter((a) => !bad.has(a)).map((a) => ({ ...a, sentences: keep(a.sentences) })).filter((a) => a.sentences.length);
  out.attorneys = (profile.attorneys || []).filter((a) => !bad.has(a)).map((a) => ({ ...a, sentences: keep(a.sentences) })).filter((a) => a.sentences.length);
  out.faqs = (profile.faqs || []).map((f) => ({ ...f, answer: keep(f.answer) })).filter((f) => f.answer.length);
  if (profile.seo) { out.seo = { ...profile.seo }; for (const k of ['title', 'meta_description', 'short_description']) if (bad.has(profile.seo[k])) out.seo[k] = null; }
  return { profile: out, removed: validation.errors.length };
}
