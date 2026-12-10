// The owner dashboard's Jobs screen: post an opening, edit it, close it, renew it, remove it. The rules (and the limits for Basic and Featured) are enforced by the server
// (src/lib/jobs.js); this screen only shows them. SECURITY: everything from the server is inserted as text nodes (h()), never as HTML, and nothing here sets a style attribute (the
// page's content security policy refuses them).
import { h, api, note } from '/admin/ui.js';

const ROLES = { lawyer: 'Attorney', student: 'Law student or intern', paralegal: 'Paralegal', clerk: 'Law clerk', assistant: 'Legal assistant', other: 'Other role' };
const EMPLOYMENT = { full_time: 'Full-time', part_time: 'Part-time', contract: 'Contract', internship: 'Internship' };
const WORKPLACE = { onsite: 'In the office', hybrid: 'Hybrid', remote: 'Remote' };
const PRACTICE = { traffic: 'Traffic', criminal: 'Criminal', family: 'Family', injury: 'Personal injury', realestate: 'Real estate', wills: 'Wills and estates', business: 'Business', employment: 'Employment', immigration: 'Immigration', litigation: 'Litigation' };
const STATE = { live: 'Live', expired: 'Ended', closed: 'Closed', hidden: 'Taken down' };
const day = (utc) => { const d = new Date(String(utc).replace(' ', 'T') + 'Z'); return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); };

const select = (name, map, value, blank) => h('select', { name }, blank ? h('option', { value: '' }, blank) : null, Object.entries(map).map(([k, v]) => h('option', { value: k, selected: k === value }, v)));
const label = (text, el, hint) => h('label', { class: 'jb-f' }, h('span', null, text), el, hint ? h('small', { class: 'muted' }, hint) : null);

// One form for a new job and for an edit. job: the job being edited, or null.
function jobForm(slug, job, done, cancel) {
  const v = job || {};
  const title = h('input', { name: 'title', type: 'text', maxlength: 100, required: true, value: v.title || '', placeholder: 'For example: Associate lawyer, real estate' });
  const role = select('role', ROLES, v.role || 'lawyer');
  const employment = select('employment', EMPLOYMENT, v.employment || 'full_time');
  const workplace = select('workplace', WORKPLACE, v.workplace || 'onsite');
  const practice = select('practice', PRACTICE, v.practice || '', 'Not specific');
  const description = h('textarea', { name: 'description', rows: 9, maxlength: 5000, required: true, placeholder: 'What the job is, what you are looking for, and what the firm offers. Plain text, no links or email addresses (those go in "How to apply").' }, v.description || '');
  const count = h('small', { class: 'muted' }, '');
  const upd = () => { count.textContent = `${description.value.trim().length} of 5,000 characters (at least 80)`; };
  description.addEventListener('input', upd); upd();
  const salaryMin = h('input', { name: 'salaryMin', type: 'number', min: 0, step: 1, inputmode: 'numeric', value: v.salaryMin ?? '', placeholder: 'From' });
  const salaryMax = h('input', { name: 'salaryMax', type: 'number', min: 0, step: 1, inputmode: 'numeric', value: v.salaryMax ?? '', placeholder: 'To (optional)' });
  const unit = select('salaryUnit', { year: 'a year', hour: 'an hour' }, v.salaryUnit || 'year');
  const applyUrl = h('input', { name: 'applyUrl', type: 'text', inputmode: 'url', maxlength: 300, value: v.applyUrl || '', placeholder: 'https://yourfirm.ca/careers' });
  const applyEmail = h('input', { name: 'applyEmail', type: 'email', maxlength: 120, value: v.applyEmail || '', placeholder: 'careers@yourfirm.ca' });
  const msg = h('div');
  const save = h('button', { class: 'primary', type: 'submit' }, job ? 'Save changes' : 'Post this job');
  const form = h('form', { class: 'card jb-form', novalidate: true }, h('h2', null, job ? 'Edit this job' : 'Post a job'),
    label('Job title', title),
    h('div', { class: 'jb-two' }, label('Role', role), label('Type', employment)),
    h('div', { class: 'jb-two' }, label('Where you work', workplace), label('Area of law', practice)),
    label('Description', description, null), count,
    h('fieldset', { class: 'jb-f' }, h('legend', null, 'Pay (optional, but jobs with pay get more applicants)'), h('div', { class: 'jb-three' }, salaryMin, salaryMax, unit)),
    h('fieldset', { class: 'jb-f' }, h('legend', null, 'How to apply (a link, an email, or both)'), applyUrl, applyEmail),
    h('p', { class: 'muted' }, 'Applications go straight to you. LawDB does not collect them. Law societies restrict advertising claims such as "best" or "top-rated": please leave them out.'),
    msg, h('div', { class: 'row' }, save, h('button', { type: 'button', onclick: cancel }, 'Cancel')));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    msg.replaceChildren();
    save.disabled = true;
    const body = { title: title.value, role: role.value, employment: employment.value, workplace: workplace.value, practice: practice.value, description: description.value,
      salaryMin: salaryMin.value, salaryMax: salaryMax.value, salaryUnit: salaryMin.value || salaryMax.value ? unit.value : '', applyUrl: applyUrl.value, applyEmail: applyEmail.value };
    try {
      if (job) await api('PATCH', `/api/account/firms/${encodeURIComponent(slug)}/jobs/${job.id}`, body);
      else await api('POST', `/api/account/firms/${encodeURIComponent(slug)}/jobs`, body);
      done();
    } catch (err) { msg.replaceChildren(note('msg-err', err.message)); save.disabled = false; }
  });
  return form;
}

// The Jobs screen for one firm. firm: { slug, name }. upgradeHref: where "Try Featured" goes (the firm's page in the dashboard).
export async function viewJobs(firm, upgradeHref) {
  const base = `/api/account/firms/${encodeURIComponent(firm.slug)}/jobs`;
  const root = h('div');
  const status = h('div');
  const listBox = h('div');
  const formBox = h('div');
  let data;

  const act = async (fn) => { status.replaceChildren(); try { await fn(); await load(); } catch (err) { status.replaceChildren(note('msg-err', err.message)); } };
  const closeForm = () => formBox.replaceChildren();
  const openForm = (job) => { formBox.replaceChildren(jobForm(firm.slug, job, async () => { closeForm(); status.replaceChildren(note('msg-ok', job ? 'Saved.' : 'Your job is live on LawDB.')); await load(); }, closeForm)); formBox.scrollIntoView({ block: 'start' }); };

  const row = (j) => {
    const live = j.state === 'live';
    const when = live ? `Open until ${day(j.expiresAt)}` : j.state === 'expired' ? `Ended ${day(j.expiresAt)}` : j.state === 'hidden' ? 'LawDB took this down' : `Closed`;
    return h('div', { class: 'card jb-row' },
      h('div', { class: 'row spread' },
        h('div', null, h('b', null, j.title), h('div', { class: 'muted' }, [ROLES[j.role], EMPLOYMENT[j.employment], WORKPLACE[j.workplace]].filter(Boolean).join(' · ')), j.source === 'found' ? h('div', { class: 'muted' }, 'Found on your website. It stays up while your site shows it. Take it down here if it should not be on LawDB.') : null),
        h('span', { class: 'ed-pill' + (live ? ' on' : '') }, STATE[j.state] || j.state)),
      h('p', { class: 'muted' }, when),
      h('div', { class: 'row' },
        live || j.state === 'expired' || j.state === 'closed' ? h('a', { href: j.path, target: '_blank', rel: 'noopener' }, 'View') : null,
        j.state !== 'hidden' ? h('button', { type: 'button', onclick: () => openForm(j) }, 'Edit') : null,
        j.imageUrl && j.state !== 'hidden' ? h('button', { type: 'button', title: 'This job shows a picture from your website. This switches it off, and it stays off.', onclick: () => act(() => api('PATCH', `${base}/${j.id}`, { image: '' })) }, 'Remove picture') : null,
        live ? h('button', { type: 'button', onclick: () => act(() => api('PATCH', `${base}/${j.id}`, { status: 'closed' })) }, 'Close') : null,
        j.state === 'expired' || j.state === 'closed' ? h('button', { type: 'button', onclick: () => act(() => api('PATCH', `${base}/${j.id}`, { status: 'live' })) }, live ? 'Renew' : 'Post again') : null,
        live ? h('button', { type: 'button', onclick: () => act(() => api('PATCH', `${base}/${j.id}`, { status: 'live' })) }, 'Renew') : null,
        j.state !== 'hidden' ? h('button', { type: 'button', onclick: () => { if (confirm(j.source === 'found' ? 'Take this job down from LawDB? It was found on your website; it will not come back.' : 'Remove this job for good?')) act(() => api('DELETE', `${base}/${j.id}`)); } }, j.source === 'found' ? 'Take down' : 'Remove') : null));
  };

  async function load() {
    data = await api('GET', base);
    const p = data.plan;
    const full = p.openNow >= p.open;
    const plan = h('div', { class: 'card' },
      h('p', null, h('b', null, `${p.openNow} of ${p.open} open jobs`), p.featured ? ' (Featured)' : ' (free listing)', `. Each job stays up for ${p.days} days; renew it any time.`),
      !p.featured ? h('p', { class: 'muted' }, 'Featured firms can have up to 25 open jobs, each up for 60 days, and their jobs show first on the board. ', upgradeHref ? h('a', { href: upgradeHref }, 'Try Featured free for a week') : null) : null);
    listBox.replaceChildren(plan,
      data.jobs.length ? data.jobs.map(row) : h('div', { class: 'card' }, h('p', null, 'No jobs yet.'), h('p', { class: 'muted' }, 'Post one and it shows on the LawDB Jobs board and on a Jobs tab on your firm\'s page, free.')));
    postBtn.disabled = full;
    postBtn.title = full ? 'You have the most open jobs your plan allows. Close one first.' : '';
  }
  const postBtn = h('button', { class: 'primary', type: 'button', onclick: () => openForm(null) }, 'Post a job');
  root.append(h('div', { class: 'row spread' }, h('h2', null, `Jobs at ${firm.name}`), postBtn),
    h('p', { class: 'muted' }, 'Openings for attorneys, law students and interns, paralegals, clerks and other staff. They show on the public Jobs board (lawdb.ai/jobs) and on your firm\'s own Jobs tab, and can appear in Google job search.'),
    status, formBox, listBox);
  await load();
  return root;
}
