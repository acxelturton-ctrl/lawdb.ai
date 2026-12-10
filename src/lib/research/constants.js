// The AI Firm Intelligence Engine: the words and numbers every part of it shares.
// Nothing in src/lib/research/ is imported by the Worker's public pages yet (they will read firm_profiles in a later phase), so none of this runs for a visitor.

// Bump these when the prompts or the output shape change. They are stored with every claim batch and profile, so old work can be told from new,
// and a page is only re-extracted when its text changed OR the extraction prompt did.
export const EXTRACT_VERSION = 'extract-1';
export const WRITE_VERSION = 'write-1';

// Which model does which stage. The cheapest model that does the job: reading a page and copying facts out of it is a small task, writing a profile that has to
// stay inside the facts is the harder one. Override with RESEARCH_MODEL_EXTRACT / RESEARCH_MODEL_WRITE.
export const MODELS = { extract: 'claude-haiku-5-5', write: 'claude-sonnet-5-5' };

// US dollars per million tokens, from the published price list (Haiku 5.5 is cheaper up to 100,000 tokens of prompt; our prompts are always below that).
export const PRICES = {
  'claude-haiku-5-5': { in: 0.10, out: 0.50 },
  'claude-sonnet-5-5': { in: 2.00, out: 10.00 },
  'claude-opus-5-5': { in: 4.00, out: 20.00 },
};
// millionths of a dollar for these token counts (an unknown model is priced like the dearest one, so a mistake can only over-count)
export function costMicros(model, tokensIn, tokensOut) {
  const p = PRICES[model] || PRICES['claude-opus-5-5'];
  return Math.round(tokensIn * p.in + tokensOut * p.out);   // $/M tokens x tokens = millionths of a dollar
}

// ---- sources
export const SOURCE_CATEGORIES = ['firm_site', 'attorney_page', 'state_bar', 'court_record', 'directory', 'news', 'press_release', 'other'];
// 1 official (the firm itself, a bar, a court) | 2 independent professional | 3 other public information
export const TIER_OF = { firm_site: 1, attorney_page: 1, state_bar: 1, court_record: 1, press_release: 1, directory: 2, news: 3, other: 3 };
export const BASIS_OF = { firm_site: 'firm', attorney_page: 'firm', press_release: 'firm', state_bar: 'independent', court_record: 'independent', directory: 'third_party', news: 'third_party', other: 'third_party' };

// ---- claims
// single: only one true value can exist for the same subject, so two different values are a conflict for a person to look at.
export const CLAIM_KINDS = {
  firm_name: { single: true },
  founded_year: { single: true },
  founder: {},
  headquarters: { single: true },
  office: {},
  phone: {},
  email: {},
  attorney: {},
  attorney_role: { single: true, bySubject: true },
  attorney_education: { bySubject: true },
  attorney_bar: { bySubject: true },
  practice_area: {},
  service: {},
  client_type: {},
  geography: {},
  award: {},
  membership: {},
  history: {},
  case_result: {},
  fee: {},
  process: {},
};
export const KINDS = Object.keys(CLAIM_KINDS);
export const CLIENT_TYPES = ['individuals', 'families', 'employees', 'employers', 'consumers', 'businesses', 'corporations', 'property owners', 'plaintiffs', 'defendants', 'government entities'];

// ---- the settings a person can change (site_settings keys are 'research.' + name)
export const DEFAULTS = {
  autopublish: 0,        // 0 = every profile waits for a person; 1 = a profile that passes every rule may publish itself
  score_auto: 90,
  score_review: 75,
  score_min: 50,
  daily_cap_usd: 25,
  monthly_cap_usd: 250,
  max_pages: 14,         // pages read per firm (the crawl budget); more only when important pages are still undiscovered
  max_pages_hard: 24,
  concurrency: 3,        // firms processed at once
  llm_concurrency: 4,    // model calls in flight at once
  host_pause_ms: 1500,   // between two requests to the same website
  recheck_days: 90,      // a researched firm is looked at again after this long (change detection decides whether anything is redone)
};

export const OVERVIEW_WORDS = { min: 200, max: 350 };
export const FAQ_COUNT = { min: 5, max: 8 };
