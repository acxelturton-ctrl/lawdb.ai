// What stands behind a firm's logo, so it is shown in full with no white frame around it:
//  - a logo with a background of its own fills its whole badge, and the badge takes that colour;
//  - a light drawing with no background (white letters) goes on charcoal: on white it cannot be seen;
//  - every other logo stays on white.
// Known from a scan of the pictures (scripts/build-logo-colors.mjs), by the picture's address. A picture uploaded to LawDB later is looked at in the browser (site.js).
import { LOGO_COLORS } from './logo-colors.generated.js';

export const CHARCOAL = '#2a2a2a';
// FNV-1a, 32 bits. The same function is in site.js.
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
export function logoKey(address) {
  try {
    const u = new URL(String(address), 'https://lawdb.ai/');
    return hash(u.hostname === 'lawdb.ai' ? u.pathname.slice(1) : u.href);
  } catch { return ''; }
}
// { bg: '' or a colour, full: true when the logo brings the colour itself and fills the badge }
export function logoLook(f) {
  if (/^#[0-9a-fA-F]{6}$/.test(f?.logoBg || '')) return { bg: f.logoBg, full: true };
  if (f?.dark === true) return { bg: CHARCOAL, full: false };
  const src = f?.src || f?.logoUrl, k = src ? logoKey(src) : '', v = k && Object.hasOwn(LOGO_COLORS, k) ? LOGO_COLORS[k] : 0;
  return v === 1 ? { bg: CHARCOAL, full: false } : v ? { bg: `#${v}`, full: true } : { bg: '', full: false };
}
export const bgStyle = (l) => (l.bg ? ` style="background:${l.bg}"` : '');
