// The admin's Alerts tab: who is emailed when someone signs up, claims or lists a firm, sends a report and so on.
// The admins always get these; addresses added here get them too. Receiving them gives no access to the admin.
import { h, api, note } from './ui.js';

export async function viewAlertsAdmin() {
  const data = await api('GET', '/api/admin/alerts');
  const out = h('div');
  const box = h('textarea', { id: 'alert-emails', rows: 4, placeholder: 'name@example.com', 'aria-label': 'Alert email addresses' });
  box.value = data.emails.join('\n');
  const save = h('button', { type: 'button', class: 'btn' }, 'Save');
  save.addEventListener('click', async () => {
    const emails = box.value.split(/[\s,;]+/).map((e) => e.trim()).filter(Boolean);
    save.disabled = true;
    try {
      const r = await api('PUT', '/api/admin/alerts', { emails });
      box.value = r.emails.join('\n');
      out.replaceChildren(note('msg-ok', r.emails.length ? `Saved. ${r.emails.length} address${r.emails.length === 1 ? '' : 'es'} will get the alerts.` : 'Saved. Only the admins get the alerts.'));
    } catch (err) { out.replaceChildren(note('msg-err', err.message)); }
    save.disabled = false;
  });
  const fixed = [...new Set([...data.admins, ...data.fromEnv])];
  return h('div', { class: 'card' },
    h('h2', null, 'Alert emails'),
    h('p', { class: 'muted' }, 'These addresses are emailed when someone signs up, claims or lists a firm, sends a report, or a payment needs attention. One address per line, up to ' + data.max + '.'),
    h('label', { for: 'alert-emails' }, 'Also send alerts to'),
    box,
    h('div', { class: 'row' }, save),
    out,
    h('p', { class: 'muted' }, fixed.length ? 'Always included (set in Cloudflare): ' + fixed.join(', ') : 'No admin address is set in Cloudflare.'),
    h('p', { class: 'muted' }, 'An address here only receives the emails. It does not get any access to the admin.'),
  );
}
