# Ecosystem brief: audit against the code (Day 1)

Checked 3 December 2026 against `lawdb.ca` (repo `Lawdb`, master) and `lawdb.ai` (this repo, main). Read-only; nothing was changed to produce this.
"Exists" means the code is there and tests cover it; it does not mean it has been judged good enough.

| Brief item | lawdb.ca | lawdb.ai | Gap |
|---|---|---|---|
| P0 natural-language matching, keyword fallback, reasons from real fields | Exists (`src/lib/ai-match.js`, tests) | Exists (`src/lib/ai-match.js`, `test-ai-match.mjs`) | Weights configurable? Not checked. 20-query acceptance set not written. |
| P0 consent-based intake, consent record with text, version, time | Marketplace path stores it (`consentRecord`); direct firm enquiries (`/api/leads`) store the shared-wider tick only | Marketplace path stores version, text, time, hashed IP | Confirm direct firm enquiries record consent text and version. |
| P0 AI intake summary for firms | Missing | Missing (only a deterministic public summary for marketplace leads) | Needs a decision on the AI provider and what is redacted before building. |
| P0 firm-scoped inbox, server-side checks, tested | Exists; smoke tests show another owner gets 403 on read, export and status change | Marketplace routes tested (`test-marketplace-routes.mjs`) | Add the same direct-request isolation test for `lawdb.ai` firm enquiries. |
| P0 status workflow (6 statuses) | 4 statuses: new, contacted, closed, spam | Same 4 | Add Reviewing, Consultation scheduled, Not a fit; migrate the stored values. |
| P0 Basic firms can use the inbox | No: reading and managing enquiries is a Featured benefit (Basic firms get email only) | Check | Business decision: keep as a paid benefit or open to all. |
| P0 dashboard profile editing, audit log | Exists | Exists | None found. |
| Notification email works | Healthy: no failures in 30 days | Broken since at least 26 Nov: `BREVO_API_KEY` secret was missing. Domain records added 3 Dec; key set; first send not yet seen | Confirm a send; add an alert when sends fail (the admin banner exists but nobody was watching it). |
| P1 plans and entitlements | Exists: Featured firm $199, individual lawyer plans, Stripe | Exists | Brief's Free/79/199/349/Custom ladder conflicts with live prices. Decide first. |
| P1 professional network | Missing | Exists as LawDB Connect (`src/lib/network.js`): Featured firms, opt-in, connection requests | Decide whether `lawdb.ca` gets the same. |
| P1 vendor marketplace | Missing (no vendor code or pages) | Missing | Not started anywhere. |
| Retention and deletion | Exists: enquiries kept 12 months, nightly housekeeping | Marketplace details cleared on expiry | Abandoned intake drafts: not checked. |
| Rollback | Not documented in the repo | Not documented | Cloudflare Workers version rollback and D1 point-in-time restore are the available tools. Write the steps down. |

## Decisions needed from the owner before building more
1. Which site leads (`lawdb.ca` is Canadian privacy law, `lawdb.ai` is US state bars).
2. Whether the brief's price ladder replaces the live plans.
3. Whether Basic firms get the inbox.
4. Which AI provider may see inquiry text, and what is stripped first (needed before any intake summary).
5. Whether the professional network goes to `lawdb.ca`.

## What can be built now without those decisions
- The six-status workflow and its migration (both sites).
- A direct-request tenant-isolation test for `lawdb.ai` firm enquiries.
- A failed-email alert (admin banner already exists; add a push to the owner when sends fail).
- The 20-query matching acceptance set.
