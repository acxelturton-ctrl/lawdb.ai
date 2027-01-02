# Making a page about one kind of case

One strong page for the whole country. Do not make a version for each state: where the law differs, put a state menu on the page.

The pages in `src/topics` (first one: `/truck-accident-lawyers`) are written from what the firms on LawDB have published, and then checked. How:

1. **Gather.** Run this on D1 with the subject's words and save the result as `posts.json`:
   `SELECT json_group_array(json_array(p.id, p.firm_slug, f.state, p.url, p.title, substr(p.published_at,1,10))) FROM firm_posts p JOIN firms f ON f.slug = p.firm_slug AND f.status = 'live' WHERE p.title LIKE '%truck%'`
2. **Study.** `node --no-warnings tools/topic-study/study.mjs posts.json out "truck|18-wheeler"`. It opens the articles, counts them and lists the ones to read first. Read ten or more of those to the end. Note what nearly every firm says, what only a few know, and where they disagree.
3. **Check.** Every number, date and rule goes on the page only with its source (the regulation, the court opinion, the agency's own report). When firms disagree, the source wins: one firm's blog said Missouri had cut its deadline to two years, and the statute still says five.
4. **Write** `src/topics/<topic>.js`. What makes a page worth having:
   - something to do (look up, work out, tap), not a wall of text;
   - the thing most articles leave out;
   - short, plain sentences. No "navigating the complex process", no "it is important to note", no heading that could sit on any page;
   - never a firm's sentences. Link to its article instead;
   - nothing a state bar would stop: no "best", no results, no promises. Say what Featured means.
5. **Draw** one picture that does a job. `art/` has the three made so far. No stock art, and no real company's name.
6. Add the page to `src/topics/index.js` and `src/lib/reserved-paths.js`, link to it from its parent page, and run `npm run check`.
