// What an admin may write on a lawyer's profile: a clean description (the bio), a title and the practice areas. The page shows them through cleanLawyer
// (src/lib/lawyers.js), which has the same limits, so what is saved here is exactly what is shown: nothing is cut off silently.
import { HttpError } from './http.js';
import { hasRestrictedClaim } from './content-rules.js';

export const BIO_MAX_PARAS = 8;     // the page shows at most this many paragraphs
export const BIO_MAX_PARA = 1500;   // and this many characters in each
export const TITLE_MAX = 60;
export const AREAS_MAX = 12;
export const AREA_MAX = 60;
const MARKUP = /<\s*\/?\s*[a-z!]/i;

// "Plain text; a blank line starts a new paragraph." Returns the text as it will be stored (tidy spacing, paragraphs joined by one blank line), or '' to clear it.
export function cleanBio(input) {
  const raw = String(input ?? '').replace(/\r/g, '');
  if (MARKUP.test(raw)) throw new HttpError(422, 'Description: plain text only, please remove any HTML or formatting codes.');
  const paras = raw.split(/\n{2,}/).map((p) => p.replace(/\s+/g, ' ').trim()).filter(Boolean);
  if (paras.length > BIO_MAX_PARAS) throw new HttpError(422, `Description: at most ${BIO_MAX_PARAS} paragraphs (it has ${paras.length}).`);
  const long = paras.findIndex((p) => p.length > BIO_MAX_PARA);
  if (long >= 0) throw new HttpError(422, `Description: paragraph ${long + 1} is ${paras[long].length} characters; the most is ${BIO_MAX_PARA}. Split it with a blank line.`);
  return paras.join('\n\n');
}

export function cleanTitle(input) {
  const t = String(input ?? '').replace(/\s+/g, ' ').trim();
  if (t.length > TITLE_MAX) throw new HttpError(422, `Title: at most ${TITLE_MAX} characters.`);
  if (/[<>]/.test(t)) throw new HttpError(422, 'Title: plain text only.');
  return t;
}

export function cleanAreas(input) {
  const list = (Array.isArray(input) ? input : String(input ?? '').split(/[,\n]/)).map((a) => String(a).replace(/\s+/g, ' ').trim()).filter(Boolean);
  const seen = new Set();
  const out = [];
  for (const a of list) {
    if (a.length < 3 || a.length > AREA_MAX) throw new HttpError(422, `Practice areas: "${a.slice(0, 30)}" should be ${3} to ${AREA_MAX} characters.`);
    if (/[<>@]|https?:/i.test(a)) throw new HttpError(422, `Practice areas: "${a.slice(0, 30)}" has characters that are not allowed.`);
    if (!seen.has(a.toLowerCase())) { seen.add(a.toLowerCase()); out.push(a); }
  }
  if (out.length > AREAS_MAX) throw new HttpError(422, `Practice areas: at most ${AREAS_MAX}.`);
  return out;
}

// Wording that state bars restrict ("best", "#1", "top-rated", "guaranteed"). An admin is trusted, so this is a heads-up after saving, never a block.
export const claimWarnings = (...texts) => (texts.some((t) => hasRestrictedClaim(t)) ? ['The text has wording state bars restrict ("best", "#1", "top-rated", "guaranteed", "specialist"). It was saved; check it is accurate and allowed.'] : []);
