// The free setup call offered after a firm lists (account/setup-call.js): when it is, kept in users.call_at (migration 0009). Every read and write here is allowed to fail on its own:
// an account, an approval or a booking never breaks because the time of a call could not be read or kept.
export const callAtOf = async (env, userId) => {
  try { return (await env.DB.prepare('SELECT call_at FROM users WHERE id = ?').bind(userId).first())?.call_at || ''; } catch (err) { console.error('reading the time of a call failed', err); return ''; }
};
// email -> the start of the call, for the people on the Approvals screen
export const callsByEmail = async (env) => {
  try { return new Map((await env.DB.prepare('SELECT email, call_at FROM users WHERE call_at IS NOT NULL').all()).results.map((r) => [r.email, r.call_at])); } catch (err) { console.error('reading the calls failed', err); return new Map(); }
};
export const keepCall = async (env, email, start) => {
  try { await env.DB.prepare('UPDATE users SET call_at = ? WHERE email = ?').bind(start, email).run(); } catch (err) { console.error('keeping the time of a call failed', err); }
};
