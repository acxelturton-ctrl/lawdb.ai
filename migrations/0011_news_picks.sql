-- LawDB News carries about 1,000 chosen articles, not every post the firms' blogs publish (src/lib/news-picks.js). One row for each article that could be chosen; the article itself stays
-- in firm_posts and on its firm's page whether it is chosen or not. Removing this table loses nothing but the choice, which the Worker makes again.
CREATE TABLE IF NOT EXISTS news_picks (
  post_id INTEGER PRIMARY KEY,         -- firm_posts.id
  points REAL NOT NULL,                -- what the headline and the preview earned
  topic TEXT NOT NULL DEFAULT '',      -- family, criminal, ...
  words INTEGER,                       -- length of the article itself: NULL not opened yet, 0 could not be read, -1 the page or its picture is gone
  sources INTEGER NOT NULL DEFAULT 0,  -- laws, rulings and official pages it names
  picked INTEGER NOT NULL DEFAULT 0    -- 1: on LawDB News
);
CREATE INDEX IF NOT EXISTS idx_news_picks_picked ON news_picks (picked) WHERE picked = 1;
CREATE INDEX IF NOT EXISTS idx_news_picks_unread ON news_picks (points) WHERE words IS NULL;
