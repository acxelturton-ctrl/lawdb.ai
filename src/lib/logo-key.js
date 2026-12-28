// The short name of a picture's address in the lists of logo and cover colours (its own file: scripts/build-logo-colors.mjs needs it before the lists exist).
// FNV-1a, 32 bits. The same function is in site.js.
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
export function logoKey(address) {
  try {
    const u = new URL(String(address), 'https://lawdb.ai/');
    return hash(u.hostname === 'lawdb.ai' ? u.pathname.slice(1) : u.href);
  } catch { return ''; }
}
