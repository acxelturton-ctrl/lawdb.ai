-- AI Firm Intelligence Engine: the research layer. Additive only: nothing here changes an existing table, and every table hangs off firms.slug.
--
-- Evidence and prose are kept apart on purpose:
--   research_sources  the pages the engine read (address, kind, when, a hash of what it said). The page text itself is NOT kept in the database.
--   research_claims   one fact each, with the sentence from the page that supports it (quote). Only a claim whose quote was found in the page is "verified".
--   firm_profiles     the written profile, one row per version. Every sentence in it cites claim ids; the writer is only ever given verified claims.
--   firm_research     one row per firm: where its research stands (the admin table reads this alone).
--   research_jobs     the queue. One open job per firm and kind (a partial unique index), so asking twice never does the work twice.
--   research_usage    tokens and money per day and model, which the daily and monthly spending limits read. Money is in millionths of a dollar (integers, no rounding drift).
--
-- Settings live in site_settings (key research.*): autopublish (0/1, default 0), score_auto (90), score_review (75), score_min (50), daily_cap_usd, monthly_cap_usd, max_pages (per firm), concurrency.
-- An approved profile is never replaced by a worse one: a new version only becomes the live one when a person approves it (or, if autopublish is on, when it passes every rule).

CREATE TABLE research_jobs (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  firm_slug     TEXT NOT NULL REFERENCES firms (slug) ON DELETE CASCADE,
  kind          TEXT NOT NULL DEFAULT 'full' CHECK (kind IN ('full', 'refresh', 'regenerate')),
  status        TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'done', 'failed', 'cancelled')),
  stage         TEXT,                                  -- the last stage that finished: discover | extract | verify | write | validate
  priority      INTEGER NOT NULL DEFAULT 0,            -- higher runs first
  attempts      INTEGER NOT NULL DEFAULT 0,
  max_attempts  INTEGER NOT NULL DEFAULT 3,
  not_before    TEXT,                                  -- a failed job waits (backoff) until this time
  locked_by     TEXT,                                  -- which runner has it
  locked_at     TEXT,                                  -- a lock older than 30 minutes is taken as a crashed runner and the job is given back
  requested_by  TEXT,                                  -- 'bulk' | 'schedule' | 'change' | an admin's email
  pages_fetched INTEGER NOT NULL DEFAULT 0,
  pages_reused  INTEGER NOT NULL DEFAULT 0,            -- pages whose text had not changed, so they were not read (or paid for) again
  searches      INTEGER NOT NULL DEFAULT 0,
  tokens_in     INTEGER NOT NULL DEFAULT 0,
  tokens_out    INTEGER NOT NULL DEFAULT 0,
  cost_micros   INTEGER NOT NULL DEFAULT 0,
  error         TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  started_at    TEXT,
  finished_at   TEXT
);
-- one open job per firm and kind: enqueueing again while one is waiting or running does nothing
CREATE UNIQUE INDEX research_jobs_open ON research_jobs (firm_slug, kind) WHERE status IN ('queued', 'running');
CREATE INDEX research_jobs_queue ON research_jobs (status, priority DESC, id);

-- category: firm_site | attorney_page | state_bar | court_record | directory | news | press_release | other
-- tier: 1 official (the firm's own site, bars, courts) | 2 independent professional (directories, legal press) | 3 other public information
CREATE TABLE research_sources (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  firm_slug     TEXT NOT NULL REFERENCES firms (slug) ON DELETE CASCADE,
  url           TEXT NOT NULL,
  domain        TEXT NOT NULL,
  title         TEXT,
  category      TEXT NOT NULL DEFAULT 'firm_site',
  tier          INTEGER NOT NULL DEFAULT 1,
  page_type     TEXT,                                  -- about | team | attorney | practice | results | news | contact | locations | faq | fees | home | other
  published_at  TEXT,
  accessed_at   TEXT NOT NULL DEFAULT (datetime('now')),
  http_status   INTEGER,
  content_hash  TEXT,                                  -- of the page text: an unchanged hash means nothing new to read
  r2_key        TEXT,                                  -- where the page text is kept, when it is kept (not in this database)
  extracted_hash TEXT,                                 -- the hash that claims were last extracted from; equal to content_hash = nothing to redo
  extract_version TEXT,                                -- the prompt version that extracted them
  job_id        INTEGER REFERENCES research_jobs (id) ON DELETE SET NULL,
  UNIQUE (firm_slug, url)
);
CREATE INDEX research_sources_firm ON research_sources (firm_slug);

-- kind: firm_name | founded_year | founder | headquarters | office | phone | email | attorney | attorney_role | attorney_education | attorney_bar | practice_area | service | client_type | geography | award | membership | history | case_result | fee | process
-- subject: who or what the claim is about (an attorney's name, a practice area, an office label), so claims about the same thing can be compared
-- value: the fact in plain words (a JSON object for case_result and office)
-- basis: firm (the firm says it about itself) | independent (a bar, a court record, an independent publication) | third_party (reported by someone else)
-- status: verified (its quote was found in the page it came from) | unverified | conflicting (another source disagrees: needs a person) | rejected (the quote or its details were not in the page)
CREATE TABLE research_claims (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  firm_slug     TEXT NOT NULL REFERENCES firms (slug) ON DELETE CASCADE,
  source_id     INTEGER NOT NULL REFERENCES research_sources (id) ON DELETE CASCADE,
  job_id        INTEGER REFERENCES research_jobs (id) ON DELETE SET NULL,
  kind          TEXT NOT NULL,
  subject       TEXT NOT NULL DEFAULT '',
  value         TEXT NOT NULL,
  quote         TEXT NOT NULL,
  basis         TEXT NOT NULL DEFAULT 'firm' CHECK (basis IN ('firm', 'independent', 'third_party')),
  status        TEXT NOT NULL DEFAULT 'unverified' CHECK (status IN ('verified', 'unverified', 'conflicting', 'rejected')),
  conflict_key  TEXT,                                  -- claims that disagree share one
  reject_reason TEXT,
  fingerprint   TEXT NOT NULL,                         -- kind + subject + value, normalised: the same fact from the same page is stored once
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (source_id, fingerprint)
);
CREATE INDEX research_claims_firm ON research_claims (firm_slug, status);

-- status: draft | needs_review | approved | published | rejected | superseded
-- content: JSON of sections, each sentence with the claim ids it rests on. seo: JSON (title, meta description, short description, categories).
-- score: 0-100; score_detail: JSON (points per part, what is missing, what is negative); flags: JSON (conflicts, validator findings)
-- model / prompt_version: what wrote it, so a profile can be regenerated or audited later
CREATE TABLE firm_profiles (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  firm_slug      TEXT NOT NULL REFERENCES firms (slug) ON DELETE CASCADE,
  version        INTEGER NOT NULL,
  status         TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'needs_review', 'approved', 'published', 'rejected', 'superseded')),
  content        TEXT NOT NULL,
  seo            TEXT,
  score          INTEGER NOT NULL DEFAULT 0,
  score_detail   TEXT,
  flags          TEXT,
  model          TEXT,
  prompt_version TEXT,
  job_id         INTEGER REFERENCES research_jobs (id) ON DELETE SET NULL,
  approved_by    TEXT,
  approved_at    TEXT,
  published_at   TEXT,
  created_at     TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (firm_slug, version)
);
CREATE INDEX firm_profiles_firm ON firm_profiles (firm_slug, status);

-- the offices the research found and verified (never made up from a service-area mention)
CREATE TABLE firm_offices (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  firm_slug     TEXT NOT NULL REFERENCES firms (slug) ON DELETE CASCADE,
  label         TEXT,
  address       TEXT,
  city          TEXT,
  state         TEXT,
  zip           TEXT,
  phone         TEXT,
  website       TEXT,
  practice_areas TEXT,                                 -- JSON array
  claim_id      INTEGER REFERENCES research_claims (id) ON DELETE SET NULL,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX firm_offices_firm ON firm_offices (firm_slug);

-- where each firm stands: the admin table reads this and nothing else
-- research_status: none | queued | running | researched | failed
-- publication: none | draft | needs_review | approved | published
CREATE TABLE firm_research (
  firm_slug       TEXT PRIMARY KEY REFERENCES firms (slug) ON DELETE CASCADE,
  research_status TEXT NOT NULL DEFAULT 'none',
  publication     TEXT NOT NULL DEFAULT 'none',
  score           INTEGER,
  source_count    INTEGER NOT NULL DEFAULT 0,
  claim_count     INTEGER NOT NULL DEFAULT 0,
  profile_id      INTEGER REFERENCES firm_profiles (id) ON DELETE SET NULL,   -- the latest version
  live_profile_id INTEGER REFERENCES firm_profiles (id) ON DELETE SET NULL,   -- the one shown on the public page, if any
  last_job_id     INTEGER REFERENCES research_jobs (id) ON DELETE SET NULL,
  last_researched_at TEXT,
  next_due_at     TEXT,
  site_hash       TEXT,                                -- a hash of the pages the last run read: a change means a re-research is worth doing
  updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX firm_research_status ON firm_research (research_status, publication);

-- what was spent, per day and model (the daily and monthly limits add these up)
CREATE TABLE research_usage (
  day         TEXT NOT NULL,                           -- YYYY-MM-DD (UTC)
  model       TEXT NOT NULL,
  requests    INTEGER NOT NULL DEFAULT 0,
  tokens_in   INTEGER NOT NULL DEFAULT 0,
  tokens_out  INTEGER NOT NULL DEFAULT 0,
  cost_micros INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, model)
);
