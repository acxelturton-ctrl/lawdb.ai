// The photo behind the words on the jobs pages: on each "Hiring now" slide, and across the top of a job (its own page and the sheet over the board). In this order:
//   1. a picture chosen for the job itself (firm_jobs.image_url), with the firm credited;
//   2. the firm's own cover photo from its LawDB page, with the firm credited, when the firm uploaded it here, or when a person has looked at it (PHOTOS below). The covers read from firms'
//      websites are often a logo, a billboard or a card full of words, and words on words cannot be read, so a firm that is not on the list gets number 3;
//   3. one of LawDB's own photos, picked by the kind of law and never twice in one banner.
// A photo that does not load is swapped for number 3 in the browser, so there is always something behind the words.

// Looked at on 28 December 2026: a real photo, with no logo or advertising words in the way.
const PHOTOS = new Set(('mancusocarey-ct habbaspilaw ramagelawgroup mannlaw liebatlaw dubinlaw welcomelawfirm lieserskaff conboyinjurylaw tankolaw wilsongoodmanlawgroup kalbaughpfundmessersmith coanpaytonpayne ' +
  'rozaslaw reaperickettbreddan kirkerdavisatx garanlucowmillerpc podhurstorseckpa murphyaustinadamsschoenfeld millertasho hunnicuttlaw cartermariolawfirm gardiner-kuch-weisberg bowdenlaw dorfnelsonzauderer ' +
  'gavvllaw bolandaarabp bowditchlaw harnessip wangerjoneshelsleypc hutchisonsteffen').split(' '));

export const HOUSE = ['employment-team.jpg', 'family-consultation.jpg', 'business-meeting.jpg', 'firm-library-view.jpg', 'litigation-scales.jpg', 'criminal-consultation.jpg', 'hero-photo.webp'].map((f) => `/images/${f}`);
const BY_PRACTICE = { family: 1, business: 2, realestate: 3, litigation: 4, injury: 4, criminal: 5, employment: 0 };

const web = (u) => (typeof u === 'string' && /^https:\/\/[^\s"'<>]+$/.test(u) ? u : '');
const uploaded = (u) => (/^img\/[0-9a-f]{24}$/.test(u || '') ? `/${u}` : '');

// j: a job with imageUrl, cover (the firm's heroImage), firmSlug, practice, id. taken: the photos already on this page.
// -> { src, own: true when it is the firm's, spare: the LawDB photo to use when src does not load }
export function coverOf(j, taken = new Set()) {
  const first = BY_PRACTICE[j.practice] ?? (Number(j.id) || 0) % HOUSE.length;
  let spare = HOUSE[first];
  for (let i = 0; i < HOUSE.length; i++) { const h = HOUSE[(first + i) % HOUSE.length]; if (!taken.has(h)) { spare = h; break; } }
  // image_url '' means the firm switched its picture off, and that goes for its cover too
  const own = web(j.imageUrl) || (j.imageUrl === '' ? '' : uploaded(j.cover) || (PHOTOS.has(j.firmSlug) ? web(j.cover) : ''));
  if (!own) taken.add(spare);
  return { src: own || spare, own: !!own, spare };
}
