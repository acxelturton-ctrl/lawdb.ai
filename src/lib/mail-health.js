// Is the email key working? The hourly cron asks Brevo (no email is sent) whether the key is accepted and the sender address is one it will send from.
// Why: when the key was missing, every email failed for over a week and nobody noticed, because an email problem can only be reported by email.
// A failure is written to the Activity log every hour it lasts (`mail.health_failed`) and the admin Overview shows a banner while the latest check failed.
// The first good check after a failure writes `mail.health_ok`, which clears the banner. Nothing here ever throws.
import { audit } from './audit.js';

const API = 'https://api.brevo.com/v3';

// Returns { ok: true } or { ok: false, error }. The error never contains the key.
export async function checkMail(env, fetchFn = fetch) {
  if (env.DEV_ECHO_LINK === '1') return { ok: true, skipped: true };
  const key = (env.BREVO_API_KEY || '').trim();
  if (!key) return { ok: false, error: 'BREVO_API_KEY secret is missing or empty' };
  const get = (path) => fetchFn(`${API}${path}`, { headers: { 'api-key': key, accept: 'application/json' } });
  try {
    const account = await get('/account');
    if (account.status === 401 || account.status === 403) return { ok: false, error: `Brevo rejected the API key (HTTP ${account.status})` };
    if (!account.ok) return { ok: false, error: `Brevo account check answered HTTP ${account.status}` };
    // The sender must be a verified sender (or on an authenticated domain). A key that cannot list senders is not a failure of its own.
    const senders = await get('/senders');
    if (senders.ok) {
      const list = (await senders.json().catch(() => ({}))).senders || [];
      const from = String(env.MAIL_FROM_EMAIL || 'info@lawdb.ai').toLowerCase();
      const row = list.find((s) => String(s.email || '').toLowerCase() === from);
      if (!row) {
        const domain = from.split('@')[1];
        const dom = await get('/senders/domains');
        const domains = dom.ok ? ((await dom.json().catch(() => ({}))).domains || []) : null;
        const authed = domains && domains.some((d) => String(d.domain_name || '').toLowerCase() === domain && d.authenticated);
        if (domains && !authed) return { ok: false, error: `The sender ${from} is not a verified sender in Brevo, and ${domain} is not an authenticated domain` };
      } else if (row.active === false) return { ok: false, error: `The sender ${from} is not active in Brevo (verify it in Senders, domains & dedicated IPs)` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: `Could not reach Brevo: ${String(err.message || err).slice(0, 120)}` };
  }
}

// The hourly job. `fetchFn` is for tests.
export async function mailHealth(env, fetchFn = fetch) {
  const result = await checkMail(env, fetchFn);
  const last = await env.DB.prepare("SELECT action FROM audit_log WHERE action IN ('mail.health_failed','mail.health_ok') ORDER BY id DESC LIMIT 1").first();
  if (!result.ok) await audit(env, null, 'mail.health_failed', 'system', 'mail', { error: result.error });
  else if (last?.action === 'mail.health_failed') await audit(env, null, 'mail.health_ok', 'system', 'mail', {});
  return result;
}

// What the Overview shows: the latest failed check, or null when the latest check was good (or none has run yet).
export async function mailBroken(env) {
  const row = await env.DB.prepare("SELECT action, at, detail FROM audit_log WHERE action IN ('mail.health_failed','mail.health_ok') ORDER BY id DESC LIMIT 1").first();
  if (!row || row.action !== 'mail.health_failed') return null;
  let error = '';
  try { error = JSON.parse(row.detail || '{}').error || ''; } catch { error = ''; }
  return { at: row.at, error };
}
