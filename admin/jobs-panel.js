// The admin's Jobs tab: every job posting, newest first, with Hide (takes it off the board and its page, and the firm cannot bring it back) and Restore. Postings go live the moment a
// firm posts them, so this is where a scam or a mistake is taken down. Text only, never HTML.
import { h, api, when, note } from './ui.js';

export async function viewJobsAdmin() {
  const out = h('div');
  const list = h('div', { class: 'card' });
  let status = '';
  const load = async () => {
    const data = await api('GET', `/api/admin/jobs${status ? `?status=${status}` : ''}`);
    const pictureOff = (j) => {
      const b = h('button', { type: 'button' }, 'Remove picture');
      b.addEventListener('click', async () => { b.disabled = true; try { await api('PATCH', `/api/admin/jobs/${j.id}`, { image: '' }); await load(); } catch (err) { out.replaceChildren(note('msg-err', err.message)); b.disabled = false; } });
      return b;
    };
    const act = (j, to, label) => {
      const b = h('button', { type: 'button' }, label);
      b.addEventListener('click', async () => { b.disabled = true; try { await api('PATCH', `/api/admin/jobs/${j.id}`, { status: to }); await load(); } catch (err) { out.replaceChildren(note('msg-err', err.message)); b.disabled = false; } });
      return b;
    };
    list.replaceChildren(...(data.jobs.length ? data.jobs.map((j) => h('div', { class: 'audit' },
      h('div', null, h('b', null, j.title), ' ', h('span', { class: 'muted' }, `${j.firmName}${j.featured ? ' (Featured)' : ''} · ${j.state} · posted ${when(j.postedAt)}`)),
      h('div', { class: 'muted' }, String(j.description).slice(0, 220) + (j.description.length > 220 ? '…' : '')),
      h('div', { class: 'muted' }, `Apply: ${[j.applyUrl, j.applyEmail].filter(Boolean).join(' · ')}`),
      h('div', { class: 'muted' }, j.imageUrl ? `Picture: ${j.imageUrl}` : 'No picture'),
      h('div', { class: 'row' }, h('a', { href: j.path, target: '_blank', rel: 'noopener' }, 'View'), j.status === 'hidden' ? act(j, 'live', 'Restore') : act(j, 'hidden', 'Hide'), j.imageUrl ? pictureOff(j) : null)))
      : [h('p', { class: 'muted' }, 'No jobs yet.')]));
  };
  const pick = h('select', { 'aria-label': 'Show', onchange: (e) => { status = e.target.value; load(); } }, [['', 'All'], ['live', 'Live now'], ['closed', 'Closed'], ['hidden', 'Hidden by you']].map(([v, t]) => h('option', { value: v }, t)));
  await load();
  return h('div', null, h('h1', null, 'Jobs'), h('p', { class: 'muted' }, 'Postings from firms. They go live as soon as a firm posts, so look here for anything that should not be on the board.'), h('p', null, pick), out, list);
}
