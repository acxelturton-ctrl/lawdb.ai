// Google ratings are switched off on the whole site until the owner says otherwise (Dec 2026).
// To bring them back set SHOW_GOOGLE_RATINGS to true: the ratings and reviews stay in the database and the weekly refresh keeps running,
// they are only left out of every page, list, map and search result here at the source, so no page can print one by accident.
export const SHOW_GOOGLE_RATINGS = false;

// A firm's data object with its Google rating and reviews taken out (the same object when ratings are on).
export function withoutRatings(o) {
  if (SHOW_GOOGLE_RATINGS || !o || typeof o !== 'object') return o;
  o.rating = 0;
  o.count = 0;
  o.reviewCount = 0;
  o.review_count = 0;
  delete o.reviews;
  return o;
}
