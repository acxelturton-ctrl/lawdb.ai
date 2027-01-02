# SEO audit, lawdb.ai (4 December 2026)

Method: fetched robots.txt and the four sitemaps from the live site, then 46 pages (all 21 listed site pages, 25 random firms from `sitemap-firms.xml`, plus tab pages) and checked status, title, description, canonical, h1 count, robots tags, structured data, og:image, image alt text and word count.

## Healthy
- Every sampled page returns 200, has one h1, a self canonical, `lang`, viewport, structured data (except `/new-firms`, fixed below), and 800+ words on firm pages. No stray noindex. No duplicate titles or descriptions.
- robots.txt blocks only admin, account, api and email previews, and lists every sitemap. `sitemap-firms.xml` holds 8,135 firm URLs.

## Fixed in this branch
| Page | Problem | Fix |
|---|---|---|
| Firm `/lawyers` and `/articles` tabs | Titles 72–75 characters, descriptions 167–176 (cut off in results) | Title drops the town, then the site name, to stay near 60; description cut at a whole word under 158 (`tabMeta` in `src/render/firm-tabs.js`) |
| `/wills-estate-lawyers` | Title 67 characters | Falls back to "Wills, Trusts & Probate Lawyers" when the long form is over 62 (`scripts/build-case-pages.mjs`) |
| `/list-your-firm` | Description 221 characters | Rewritten to 153 |
| `/news`, `/new-firms` | No og:image or twitter card, so shared links show no picture | Added the default share image, site name and card type |
| `/new-firms` | No structured data | Added `CollectionPage` markup |

## Not fixed, and why
1. **No state or city landing pages.** `/florida`, `/texas`, `/florida/miami` and similar return 404. `docs/US-PLAN.md` lists "State and city hub pages" as step 2, not yet built. This is the biggest SEO gap: searches like "divorce lawyer Miami" need a page that targets them. The lawdb.ca site has city hubs; the same approach should be adapted. A real build, not a fix.
2. **`sitemap-lawyers.xml` and `sitemap-news.xml` are empty.** By design: they list only paid lawyers' pages and Featured firms' stories. Nothing is wrong, but it means those pages are not offered to search engines yet.
3. **Practice-area pages are not linked to city or state pages** (because those pages do not exist), so authority cannot flow from the guides to the firm listings by city.
4. **robots.txt lists both the sitemap index and each child sitemap.** Harmless; one index entry would be tidier.
5. **Search Console is not connected for lawdb.ai in this repository** (no nightly sitemap submission or page inspection like lawdb.ca has). Worth adding once the hub pages exist.

# Second pass (2 January 2027)

17 live page types and 14 firms checked. Status, canonicals, alt text and structured data were healthy. Fixed:

| Page | Problem | Fix |
|---|---|---|
| Firm pages (about 3,500) | Most shared one filler description; some stopped at an initial ("founded by George S.") | The opening of the firm's own profile, cut at a word (`metaFromAbout`). The title names the main field: "Dunk Law Firm \| Personal Injury Lawyers in Houston, TX" (`firmTitle`) |
| State and city pages | Two h1s and two share pictures | One of each |
| State, city and practice pages | "Family Law Lawyers"; descriptions cut off mid-sentence | The words people type (`PRACTICE_PEOPLE`); short descriptions with the count and the main cities |
| Lawyer pages | Titles near 100 characters, descriptions of 200 | Near 65 and 155 |
| Truck, car and DUI lawyers | New | One full page for each subject, in the sitemap and linked from its practice pages and from stories. The state versions were thin and now redirect to it |

Stories from firms that are not Featured stay out of search on purpose: the article belongs to the firm's own site.
