-- Booking a call with a law firm on LawDB (as on lawdb.ca since 30 December 2026).
-- Any firm somebody manages can turn it on, Basic or Featured. `settings` holds its hours (JSON, checked by cleanTimes in src/lib/call-times.js).
CREATE TABLE firm_calls (
  firm_slug  TEXT PRIMARY KEY REFERENCES firms (slug) ON DELETE CASCADE,
  state      TEXT NOT NULL DEFAULT 'on' CHECK (state IN ('on', 'paused', 'held')),  -- held: two calls were missed; only an admin turns it on again
  settings   TEXT NOT NULL DEFAULT '{}',
  since      TEXT NOT NULL DEFAULT (datetime('now')),                               -- missed calls count from here (moved forward by a call that took place, or by the admin)
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- One booked call. The person's name, email, phone and words are only in `leads`, so they are cleared with it after 12 months.
CREATE TABLE calls (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  lead_id      INTEGER NOT NULL UNIQUE REFERENCES leads (id) ON DELETE CASCADE,
  firm_slug    TEXT NOT NULL REFERENCES firms (slug) ON DELETE CASCADE,
  token        TEXT NOT NULL UNIQUE,                    -- the secret in the person's link
  firm_token   TEXT NOT NULL UNIQUE,                    -- the secret in the firm's link
  status       TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'confirmed', 'moved', 'declined', 'expired', 'cancelled', 'done', 'missed')),
  slot_start   TEXT NOT NULL,                           -- UTC, 'YYYY-MM-DD HH:MM:SS'
  slot_end     TEXT NOT NULL,
  tz           TEXT NOT NULL,                           -- the firm's time zone
  area         TEXT NOT NULL DEFAULT 'other',           -- the area of law, or 'other'
  pay          TEXT,                                    -- how the person would like to pay (src/lib/pay.js)
  confirm_by   TEXT NOT NULL,                           -- the firm confirms before this, or the person is offered another time
  nudge_at     TEXT NOT NULL,                           -- halfway there the firm is reminded once
  confirmed_at TEXT,
  changes      INTEGER NOT NULL DEFAULT 0,              -- how often the person chose another time (3 at most)
  nudged       INTEGER NOT NULL DEFAULT 0,
  reminded24   INTEGER NOT NULL DEFAULT 0,
  reminded1    INTEGER NOT NULL DEFAULT 0,
  asked        INTEGER NOT NULL DEFAULT 0,              -- "did they call you?"
  owe_firm     TEXT,                                    -- an email still owed to the firm / the person: written down before it is sent, cleared once it went
  owe_person   TEXT,
  owe_tries    INTEGER NOT NULL DEFAULT 0,
  owe_next     TEXT,                                    -- when to try again
  firm_told    INTEGER NOT NULL DEFAULT 0,              -- 1 = an email about this time reached our mail service: only then can an unanswered call count against the firm
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_calls_firm ON calls (firm_slug, status, slot_start);
CREATE INDEX idx_calls_due ON calls (status, slot_start);
CREATE INDEX idx_calls_owed ON calls (owe_next) WHERE owe_next IS NOT NULL;
CREATE UNIQUE INDEX uq_calls_slot ON calls (firm_slug, slot_start) WHERE status IN ('waiting', 'confirmed');

-- What a firm chose while signing up (its call hours and how clients can pay), kept with its request and used when the request is approved.
ALTER TABLE firm_members ADD COLUMN call_setup TEXT;
