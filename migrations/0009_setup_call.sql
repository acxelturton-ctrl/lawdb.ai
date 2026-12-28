-- When a member's call with LawDB starts (UTC), if they booked one on the site. One person, one call: it covers every firm they asked to manage. Only the time is kept, so the
-- account can say "your call is booked" and Approvals can show who still has to be called (src/lib/setup-call.js, src/routes/book-call.js).
ALTER TABLE users ADD COLUMN call_at TEXT;
