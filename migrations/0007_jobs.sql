-- Jobs: a firm's open positions (attorneys, law students and interns, paralegals, law clerks, legal assistants, other staff), shown on the public Jobs board (/jobs), on each job's own page
-- (/jobs/<title>-<id>, with schema.org JobPosting markup so Google for Jobs can show it) and on a Jobs tab on the firm's own page (/<slug>/jobs, only while it has a live job).
--
--   status       live (shown while expires_at is in the future) | closed (the firm took it down, or it filled) | hidden (an admin took it down; the firm cannot bring it back)
--   expires_at   a posting closes by itself: 30 days for a Basic firm, 60 for a Featured one (src/lib/plans.js); the firm can renew it
--   apply_url / apply_email   how to apply: at least one is given, and the firm's own website or inbox is where applications go (LawDB never collects them)
--   role         lawyer | student | paralegal | clerk | assistant | other
--   employment   full_time | part_time | contract | internship
--   workplace    onsite | hybrid | remote
--   practice     one of the case types the site already uses (traffic, criminal, family ...), optional
--   salary_*     whole dollars, optional; salary_unit is year or hour (Google shows pay when it is given)
--   source       'firm' (the firm posted it from its dashboard, the limits of src/lib/plans.js apply) or 'found' (the finder read it on the firm's own site: it does not count toward the firm's
--                limits, its apply link is the firm's own posting, and it fades out by itself when the firm's site stops showing it; src/lib/jobs-found.js)
--   image_url    the firm's own picture for a found job (an https address on the firm's website, shown from there with a credit, never copied). NULL = none; '' = switched off by the firm or an admin
--   experience   the experience a job asks for, read from its text when it is saved ("3–6 years", "Entry level"; NULL when the posting does not say)
-- The city and state are the firm's own (read from the firm when the page is drawn), so a job moves with the firm.
CREATE TABLE firm_jobs (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  firm_slug   TEXT NOT NULL REFERENCES firms (slug) ON DELETE CASCADE,
  title       TEXT NOT NULL,
  role        TEXT NOT NULL,
  employment  TEXT NOT NULL DEFAULT 'full_time',
  workplace   TEXT NOT NULL DEFAULT 'onsite',
  practice    TEXT,
  description TEXT NOT NULL,
  salary_min  INTEGER,
  salary_max  INTEGER,
  salary_unit TEXT,
  apply_url   TEXT,
  apply_email TEXT,
  status      TEXT NOT NULL DEFAULT 'live' CHECK (status IN ('live', 'closed', 'hidden')),
  created_by  INTEGER REFERENCES users (id) ON DELETE SET NULL,
  posted_at   TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at  TEXT NOT NULL,
  closed_at   TEXT,
  source      TEXT NOT NULL DEFAULT 'firm' CHECK (source IN ('firm', 'found')),
  image_url   TEXT,
  experience  TEXT
);
CREATE INDEX idx_jobs_firm ON firm_jobs (firm_slug, status);
CREATE INDEX idx_jobs_live ON firm_jobs (status, expires_at);
CREATE INDEX idx_jobs_apply ON firm_jobs (apply_url);

-- When each firm's website was last looked at for jobs, and what was there, so the finder takes the firms in turn (one every five minutes) and looks again after two weeks
-- (status: ok = a careers page was read, none = no careers page, blocked = robots.txt said no, error = the site did not answer).
CREATE TABLE job_scans (
  firm_slug   TEXT PRIMARY KEY REFERENCES firms (slug) ON DELETE CASCADE,
  checked_at  TEXT NOT NULL,
  status      TEXT NOT NULL,
  careers_url TEXT,
  found       INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_job_scans_due ON job_scans (checked_at);
