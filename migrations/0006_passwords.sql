-- Sign in with a password, besides the emailed link and Google / LinkedIn.
-- users.password_hash: "pbkdf2-sha256$<iterations>$<salt>$<hash>" (see src/lib/password.js); NULL for people who have never set one.
-- login_tokens.pw_hash: a password chosen on the Create account form is held here, already hashed, until the emailed link is opened. Only then is the account created.
-- login_tokens.purpose: 'reset' marks a "Forgot password" link, which sends the person to the set-a-new-password screen after signing in.
-- login_attempts: failed password sign-ins, for the lock-out (per email address and per visitor address). Rows are deleted after a day.
ALTER TABLE users ADD COLUMN password_hash TEXT;
ALTER TABLE users ADD COLUMN password_changed_at TEXT;
ALTER TABLE login_tokens ADD COLUMN pw_hash TEXT;
ALTER TABLE login_tokens ADD COLUMN purpose TEXT;
CREATE TABLE login_attempts (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  kind       TEXT NOT NULL CHECK (kind IN ('email', 'ip')),
  key_hash   TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_login_attempts ON login_attempts (kind, key_hash, created_at);
