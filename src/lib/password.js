// Passwords: hashing, checking and the rules for a new one.
// PBKDF2 with SHA-256 through the platform's own crypto (Cloudflare Workers allow at most 100,000 iterations), a fresh random salt for every password.
// The stored text is "pbkdf2-sha256$<iterations>$<salt>$<hash>" (base64url), so the cost can be raised later and old hashes still check.
// A password is never logged, never put in an audit entry and never sent back.
const ITERATIONS = 100000;
const enc = new TextEncoder();

const b64 = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s) => Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function derive(password, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256));
}

export async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2-sha256$${ITERATIONS}$${b64(salt)}$${b64(await derive(password, salt, ITERATIONS))}`;
}

// Compares in constant time. A malformed stored value is simply "no".
export async function checkPassword(password, stored) {
  const [alg, it, salt, hash] = String(stored || '').split('$');
  const iterations = Number(it);
  if (alg !== 'pbkdf2-sha256' || !Number.isInteger(iterations) || iterations < 1000 || iterations > ITERATIONS || !salt || !hash) return false;
  let want, got;
  try { want = unb64(hash); got = await derive(String(password), unb64(salt), iterations); } catch { return false; }
  if (want.length !== got.length) return false;
  let diff = 0;
  for (let i = 0; i < got.length; i++) diff |= got[i] ^ want[i];
  return diff === 0;
}

// Run when the account does not exist or has no password, so a wrong email takes as long as a wrong password and the answer does not give the address away.
export async function spendTime(password) { await derive(String(password), new Uint8Array(16), ITERATIONS); }

export const MIN_LENGTH = 10;
export const MAX_LENGTH = 128;
const COMMON = new Set(['password', 'password1', 'password123', '1234567890', '12345678910', 'qwertyuiop', 'qwerty123456', 'iloveyou123', 'letmein1234', 'welcome1234', 'admin12345', 'lawyer12345', 'attorney123', 'lawdb12345', 'abcdefghij', '0123456789', '9876543210', 'qazwsxedcr', 'passw0rd123']);

// null when the password is acceptable, otherwise the sentence to show the person.
export function passwordProblem(password, email = '') {
  if (typeof password !== 'string') return 'Choose a password.';
  if (password.length < MIN_LENGTH) return `Use at least ${MIN_LENGTH} characters.`;
  if (password.length > MAX_LENGTH) return `Use at most ${MAX_LENGTH} characters.`;
  const p = password.toLowerCase();
  const local = String(email).toLowerCase().split('@')[0];
  if (COMMON.has(p) || /^(.)\1+$/.test(p)) return 'That password is too common. Choose something harder to guess.';
  if (String(email).toLowerCase() === p || (local.length >= 4 && p.includes(local))) return 'Do not use your email address in your password.';
  return null;
}
