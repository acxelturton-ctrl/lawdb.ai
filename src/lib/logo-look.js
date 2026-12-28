// What stands behind a firm's logo, so it is shown in full with no white frame around it:
//  - a logo with a background of its own fills its whole badge, and the badge takes that colour;
//  - a light drawing with no background (white letters) goes on charcoal: on white it cannot be seen;
//  - every other logo stays on white.
// Known from a scan of the pictures (scripts/build-logo-colors.mjs), by the picture's address. A picture uploaded to LawDB later is looked at in the browser (site.js).
import { LOGO_COLORS, COVER_COLORS } from './logo-colors.generated.js';
import { logoKey } from './logo-key.js';
export { logoKey };

export const CHARCOAL = '#2a2a2a';
// { bg: '' or a colour, full: true when the logo brings the colour itself and fills the badge }
export function logoLook(f) {
  if (/^#[0-9a-fA-F]{6}$/.test(f?.logoBg || '')) return { bg: f.logoBg, full: true };
  if (f?.dark === true) return { bg: CHARCOAL, full: false };
  const src = f?.src || f?.logoUrl, k = src ? logoKey(src) : '', v = k && Object.hasOwn(LOGO_COLORS, k) ? LOGO_COLORS[k] : 0;
  return v === 1 ? { bg: CHARCOAL, full: false } : v ? { bg: `#${v}`, full: true } : { bg: '', full: false };
}
// A cover picture that is a flat graphic (a logo on one colour) is shown whole on that colour, never cut off like a photo: its colour, or '' for a photo.
export function coverLook(address) {
  const k = address ? logoKey(address) : '';
  return k && Object.hasOwn(COVER_COLORS, k) ? `#${COVER_COLORS[k]}` : '';
}
// the same, as the style of one <img> that fills its box
export const coverStyle = (address) => { const c = coverLook(address); return c ? `object-fit:contain;background:${c};` : ''; };
export const bgStyle = (l) => (l.bg ? ` style="background:${l.bg}"` : '');
