# AI Firm Intelligence Engine

Researches a law firm's own website, keeps the facts it finds **with the sentence they came from**, and writes a profile that is only allowed to say what those facts say.
Phase 2a (this change) is the engine itself, run by hand on a small set of firms. Nothing it produces is public: the Worker does not import any of it yet.

## The rule everything else follows
The model never decides what is true. It copies facts out of a page and writes sentences about copied facts. Code checks both.

1. **Extraction** (`extract.js`, a small model): each fact comes with a quote. `claims.js` checks the quote is really on the page, and that every number and name in the fact is in the quote. A fact that fails is stored as `rejected` with the reason, never shown to the writer.
2. **Conflicts** (`claims.js`): two sources giving different founding years, or different amounts for one case, mark both facts `conflicting`. Neither is used until a person decides. A critical conflict (founding year, awards, case results, attorney credentials) always needs a person, whatever the score.
3. **Writing** (`write.js`, a stronger model): given only the verified facts, numbered. Every sentence lists the fact numbers it rests on.
4. **Validation** (`validate.js`, no model): every sentence must cite verified facts; every number, year and name must be in those facts; no invented attorneys or practice areas; no "nationwide" without a fact that says so; a settlement is never called a judgment; a class action recovery is never credited to one attorney; attorneys are only ever "listed on the firm's website", never "currently" at the firm; no restricted bar-advertising wording (same test as owner text) and no promotional wording. A draft that fails goes back once with the reasons; whatever still fails is cut out. The profile that is saved is always clean.
5. **Score** (`score.js`): 0-100 from what was verified (identity 15, practice areas 20, attorneys 15, geography 10, history 10, cases 15, independent confirmation 10, readability 5). A firm that publishes no case results is not marked down: those 15 points leave the total. Missing information is listed separately from negative findings. Thresholds are settings.

## Where things live
| | |
|---|---|
| `migrations/0009_firm_research.sql` | `research_jobs` (queue), `research_sources`, `research_claims`, `firm_profiles` (versions), `firm_offices`, `firm_research` (one row per firm for the admin table), `research_usage` (money). Additive only. |
| `src/lib/research/` | `fetcher` (polite, robots.txt, no workarounds), `discover` (crawl budget), `extract`, `claims`, `write`, `validate`, `score`, `llm` (the only code that knows the SDK; spend limits), `store`, `db` (local SQLite or live D1 over HTTP), `pipeline` (one firm, start to finish). |
| `scripts/research-run.mjs` | queue firms and work through them: `--enqueue`, `--run`, `--status`, `--show SLUG`. |
| `scripts/research-pilot-pick.mjs` | picks a spread of firms for a pilot. |
| `scripts/test-research.mjs` | 80+ checks with a pretend website and a pretend model. Part of `npm run check`. |

## Settings (`site_settings`, key `research.<name>`)
`autopublish` (0; a profile never publishes itself until this is 1), `score_auto` 90, `score_review` 75, `score_min` 50, `daily_cap_usd` 25, `monthly_cap_usd` 250, `max_pages` 14, `max_pages_hard` 24, `concurrency` 3, `llm_concurrency` 4, `host_pause_ms` 1500, `recheck_days` 90.

## Running the pilot (nothing touches the live site)
```bash
node scripts/research-pilot-pick.mjs --firms firms_data.json > pilot.json
node scripts/research-run.mjs --local pilot.sqlite --firms firms_data.json --enqueue-file pilot.json
ANTHROPIC_API_KEY=... node scripts/research-run.mjs --local pilot.sqlite --run
node scripts/research-run.mjs --local pilot.sqlite --status
node scripts/research-run.mjs --local pilot.sqlite --show some-firm-slug
```
Models: Haiku 5.5 reads pages, Sonnet 5.5 writes (override with `RESEARCH_MODEL_EXTRACT` / `RESEARCH_MODEL_WRITE`). Cost is counted per call from the token prices in `constants.js` and stops the run at the daily or monthly limit.

## Behaviour to know
- **Idempotent.** One open job per firm and kind (a unique index). A page whose text did not change is not read by the model again. A crashed runner's job is given back after 30 minutes. A failed job retries after 15, 30 minutes, then stays failed for a person.
- **Never overwrites an approved profile.** A new run saves a new version. Only a person (or, with `autopublish` on, a profile that passes every rule and does not score lower than the live one) makes it live.
- **Reads only the firm's own site** in this phase. It names itself (`LawDB-Research`), obeys robots.txt and crawl-delay, pauses between requests to one site, skips PDFs and testimonial pages, and treats a 403 as "no".

## Not built yet (later phases)
Search and third-party sources (bar records, CourtListener, directories); rendering JavaScript-only sites (some firm sites return almost no text without a browser, and are marked thin); storing page text in R2; the admin dashboard; showing profiles on public pages and the SEO/structured-data work; change detection and scheduled re-research; a GitHub Actions workflow for large runs; the sentence-by-sentence second check against the sources; duplicate-content checks across firms.
