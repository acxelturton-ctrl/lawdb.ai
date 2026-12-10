// Stage 5: write the profile. The writer is given ONLY the verified claims (numbered) and must cite the numbers behind every sentence.
// What it writes is then checked sentence by sentence by src/lib/research/validate.js; the writer is never trusted either.
import { OVERVIEW_WORDS, FAQ_COUNT } from './constants.js';

const sentence = {
  type: 'object', additionalProperties: false, required: ['text', 'claims', 'explainer'],
  properties: { text: { type: 'string' }, claims: { type: 'array', items: { type: 'integer' } }, explainer: { type: 'boolean' } },
};
const sentences = { type: 'array', items: sentence };
export const PROFILE_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['overview', 'what_it_does', 'practice_areas', 'clients', 'attorneys', 'history', 'cases', 'working_with_clients', 'faqs', 'seo'],
  properties: {
    overview: sentences,
    what_it_does: sentences,
    practice_areas: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['name', 'sentences'], properties: { name: { type: 'string' }, sentences } } },
    clients: sentences,
    attorneys: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['name', 'sentences'], properties: { name: { type: 'string' }, sentences } } },
    history: sentences,
    cases: sentences,
    working_with_clients: sentences,
    faqs: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['question', 'answer'], properties: { question: { type: 'string' }, answer: sentences } } },
    seo: { type: 'object', additionalProperties: false, required: ['title', 'meta_description', 'short_description'], properties: { title: sentence, meta_description: sentence, short_description: sentence } },
  },
};

export const WRITE_SYSTEM = `You write a profile of a law firm for a legal directory, in the voice of a careful legal-industry publication. You are given a numbered list of FACTS that were checked against the firm's own pages. You may state only what those facts say.

Hard rules:
1. Every sentence you write lists the fact numbers it rests on in "claims". A sentence about the firm needs at least one. Never use a number that is not in the list.
2. Use only names, numbers, years, places and amounts that appear in the facts you cite. Do not add any others.
3. "explainer": true marks a short sentence that only explains what an area of law is or what a kind of case involves in general (for example "Wrongful termination claims can involve ..."). It must cite no facts, must not mention the firm, any person, place, year or amount, and there may be at most one or two per section. Everything else must cite facts and have explainer false.
4. Do not give legal advice. Do not write "best", "top", "leading", "premier", "expert", "specialist", "guaranteed", "award-winning" (state the award instead, if it is a fact), "aggressive", or any comparison with other firms. No superlatives.
5. Say where a claim comes from when it matters: what the firm says about itself ("The firm's website states ...") is different from what a bar or court record shows. Awards and rankings are the firm's own statement unless the fact says otherwise.
6. Attorneys: write only about people who are in the facts, and say they are "listed on the firm's website" - you cannot know that they work there today. Give no credential, school, year or bar admission that is not in a fact.
7. Case results: a settlement is not a judgment or a verdict; use the word the fact uses. Do not credit a class action recovery to one attorney. State amounts only as the fact gives them.
8. Offices and states served come only from the facts. A list of cities a firm "serves" is not an office. Say "nationwide" only if a fact says the firm serves clients nationwide.
9. If the facts do not cover a section, return it empty ([]). Never fill a gap with something plausible. A shorter true profile is better than a longer one with one invented line.
10. Plain, specific, readable English. No filler openings such as "In today's world". Do not repeat the same sentence shape.

Sections: overview (about ${OVERVIEW_WORDS.min}-${OVERVIEW_WORDS.max} words in total when the facts allow: who the firm is, background, main areas, where it works, typical clients, approach), what_it_does (what the firm actually does in plain language, with concrete examples of the problems it handles, only those in the facts), practice_areas (one entry per supported area: what it involves, what the firm handles in it, who seeks it), clients (who the firm represents), attorneys (one entry per person), history, cases (notable results, each with its source's wording of the outcome), working_with_clients (consultations, fees, process, remote meetings, only if stated), faqs (${FAQ_COUNT.min}-${FAQ_COUNT.max} useful questions whose answers come from the facts; fewer if the facts do not support that many), seo (title up to 60 characters, meta_description up to 155, short_description one or two sentences; each is a sentence object that cites facts; no keyword stuffing).`;

export function factsBlock(claims, sources) {
  const dom = new Map(sources.map((s) => [s.id, s.domain]));
  return claims.map((c) => `[${c.id}] ${c.kind}${c.subject ? ` | ${c.subject}` : ''} | ${typeof c.value === 'string' ? c.value : JSON.stringify(c.value)} | ${c.basis === 'firm' ? "the firm's own site" : c.basis === 'independent' ? 'independent record' : 'third party'} (${dom.get(c.source_id) || '?'})`).join('\n');
}

export async function writeProfile(llm, firm, claims, sources, { issues = [] } = {}) {
  const user = `Firm: ${firm.name}${firm.city ? `, ${firm.city}` : ''}${firm.state ? `, ${firm.state}` : ''}${firm.website ? `\nWebsite: ${firm.website}` : ''}\n\nFACTS:\n${factsBlock(claims, sources)}${issues.length ? `\n\nYour previous draft was rejected for these reasons. Fix every one, and remove any sentence you cannot support:\n- ${issues.slice(0, 25).join('\n- ')}` : ''}`;
  return llm.json({ stage: 'write', system: WRITE_SYSTEM, user, schema: PROFILE_SCHEMA, maxTokens: 16000, effort: 'medium' });
}
