// The admin's Lawyers tab: find a lawyer, write a clean description (the bio), set the title and practice areas, and give the lawyer a page of their own.
// What is saved is what the lawyer's page (/lawyers/<slug>) shows. Text only, never HTML; no style attributes (the page's security policy refuses them).
import { h, api, note } from './ui.js';

const BIO_MAX_PARAS = 8, BIO_MAX_PARA = 1500;
const fmtDate = (t) => { const d = new Date(String(t).replace(' ', 'T') + 'Z'); return isNaN(d) ? '' : d.toLocaleDateString('en-US', { dateStyle: 'medium' }); };

export async function viewLawyersAdmin() {
  let q = '', show = 'all', next = null, busy = false, openSlug = null;
  const counts = h('p', { class: 'muted' });
  const list = h('div', { class: 'card lw-list' });
  const more = h('div', { class: 'row' });
  const editor = h('div', { class: 'card lw-edit', hidden: true });
  const msg = h('div', { role: 'status', 'aria-live': 'polite' });

  const row = (l) => h('button', { type: 'button', 'data-slug': l.slug, class: 'lw-row' + (l.slug === openSlug ? ' on' : ''), onclick: () => openLawyer(l.slug) },
    h('span', { class: 'lw-who' }, h('b', null, l.name), h('small', null, [l.title, l.firmName, `${l.city}, ${l.state}`].filter(Boolean).join(' · '))),
    h('span', { class: 'lw-tags' }, l.hasBio ? h('span', { class: 'badge featured' }, 'Description') : h('span', { class: 'badge' }, 'None yet'), l.pageOn ? h('span', { class: 'badge new' }, 'Page') : null));

  async function load(reset) {
    if (busy) return; busy = true;
    try {
      if (reset) { next = null; list.replaceChildren(h('p', { class: 'muted' }, 'Loading…')); }
      const d = await api('GET', `/api/admin/lawyers?show=${show}&q=${encodeURIComponent(q)}&after=${next || 0}`);
      counts.textContent = `${d.counts.total.toLocaleString('en-US')} lawyers · ${d.counts.written.toLocaleString('en-US')} with a description · ${d.counts.pages.toLocaleString('en-US')} with a profile page`;
      if (reset) list.replaceChildren();
      d.lawyers.forEach((l) => list.append(row(l)));
      if (!list.children.length) list.replaceChildren(h('p', { class: 'muted' }, 'No lawyers match.'));
      next = d.next;
      more.replaceChildren(...(next ? [h('button', { type: 'button', onclick: () => load(false) }, 'Show more')] : []));
    } catch (err) { msg.replaceChildren(note('msg-err', err.message)); } finally { busy = false; }
  }

  async function openLawyer(slug) {
    openSlug = slug;
    list.querySelectorAll('.lw-row').forEach((b) => b.classList.remove('on'));
    editor.hidden = false; editor.replaceChildren(h('p', { class: 'muted' }, 'Loading…'));
    try { draw((await api('GET', `/api/admin/lawyers/${encodeURIComponent(slug)}`)).lawyer); editor.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    catch (err) { editor.replaceChildren(note('msg-err', err.message)); }
  }

  function draw(l) {
    const title = h('input', { type: 'text', id: 'lw-title', maxlength: 60, value: l.title, placeholder: 'Partner, Associate, Of Counsel…' });
    const areas = h('input', { type: 'text', id: 'lw-areas', value: l.areas.join(', '), placeholder: 'Personal Injury, Car Accidents, Wrongful Death' });
    const bio = h('textarea', { id: 'lw-bio', rows: 12, 'aria-describedby': 'lw-bio-hint', placeholder: 'Write two or three short paragraphs: who this lawyer is, the kind of work they do, and who they help, in plain words. Leave a blank line between paragraphs.' });
    bio.value = l.bio;
    const meter = h('p', { class: 'muted', id: 'lw-bio-hint' });
    const preview = h('div', { class: 'lw-preview' });
    const page = h('input', { type: 'checkbox', id: 'lw-page', checked: l.pageOn });
    const save = h('button', { type: 'button', class: 'primary' }, 'Save');
    const out = h('div', { role: 'status', 'aria-live': 'polite' });

    const paras = () => bio.value.replace(/\r/g, '').split(/\n{2,}/).map((p) => p.replace(/\s+/g, ' ').trim()).filter(Boolean);
    function refresh() {
      const p = paras(), longest = p.reduce((m, x) => Math.max(m, x.length), 0);
      const bad = p.length > BIO_MAX_PARAS || longest > BIO_MAX_PARA || /<\s*\/?\s*[a-z!]/i.test(bio.value);
      meter.textContent = `${p.length} paragraph${p.length === 1 ? '' : 's'} (up to ${BIO_MAX_PARAS}), longest ${longest} of ${BIO_MAX_PARA} characters. Plain text; a blank line starts a new paragraph. No rankings ("best", "#1"), promises of results or contact details.`;
      meter.className = bad ? 'msg-err' : 'muted';
      save.disabled = bad;
      preview.replaceChildren(...(p.length ? [h('b', null, 'How it reads'), ...p.map((t) => h('p', null, t))] : [h('p', { class: 'muted' }, 'With no description, the page shows a short text LawDB writes from the lawyer\'s listed facts.')]));
    }
    bio.addEventListener('input', refresh); refresh();

    save.addEventListener('click', async () => {
      save.disabled = true; out.replaceChildren(note('', 'Saving…'));
      try {
        const body = { bio: bio.value, title: title.value, areas: areas.value };
        if (page.checked !== l.pageOn) body.page = page.checked;
        const r = await api('PATCH', `/api/admin/lawyers/${encodeURIComponent(l.slug)}`, body);
        draw(r.lawyer);
        const o = editor.querySelector('.lw-out');
        if (o) o.replaceChildren(note('msg-ok', r.lawyer.pageOn ? 'Saved. The page shows it within about five minutes.' : 'Saved. This lawyer has no page of their own yet, so turn on "Profile page" to show it.'), ...(r.warnings || []).map((w) => note('msg-err', w)));
        const rowEl = [...list.querySelectorAll('.lw-row')].find((b) => b.dataset.slug === l.slug);
        if (rowEl) rowEl.replaceWith(row({ slug: r.lawyer.slug, name: r.lawyer.name, title: r.lawyer.title, firmName: r.lawyer.firmName, city: r.lawyer.city, state: r.lawyer.state, hasBio: !!r.lawyer.bio, pageOn: r.lawyer.pageOn }));
        const c = (await api('GET', '/api/admin/lawyers?limit=1')).counts;
        counts.textContent = `${c.total.toLocaleString('en-US')} lawyers · ${c.written.toLocaleString('en-US')} with a description · ${c.pages.toLocaleString('en-US')} with a profile page`;
      } catch (err) { out.replaceChildren(note('msg-err', err.message)); save.disabled = false; }
    });

    editor.replaceChildren(
      h('div', { class: 'row spread' },
        h('div', { class: 'row' }, l.photo ? h('img', { class: 'lw-photo', src: l.photo, alt: '', width: 56, height: 56 }) : null, h('div', null, h('h2', null, l.name), h('p', { class: 'muted' }, [l.firmName, `${l.city}, ${l.state}`].filter(Boolean).join(' · ')))),
        h('button', { type: 'button', onclick: () => { editor.hidden = true; openSlug = null; list.querySelectorAll('.lw-row').forEach((b) => b.classList.remove('on')); } }, 'Close')),
      h('div', { class: 'ed-field' }, h('label', { for: 'lw-title' }, 'Title'), title),
      h('div', { class: 'ed-field' }, h('label', { for: 'lw-areas' }, 'Practice areas (separate with commas)'), areas),
      h('div', { class: 'ed-field' }, h('label', { for: 'lw-bio' }, 'Description'), bio, meter),
      preview,
      h('div', { class: 'ed-field' }, h('label', { class: 'row', for: 'lw-page' }, page, h('span', null, 'Profile page: show this lawyer\'s own page at ', h('b', null, `lawdb.ai/lawyers/${l.slug}`))),
        h('p', { class: 'muted' }, l.pageOn ? `The page is on${l.pageUntil ? ` until ${fmtDate(l.pageUntil)}` : ''}. Untick to take it down.` : 'The page is off, so only the card on the firm\'s Lawyers tab shows. Ticking gives the lawyer a page for a year.')),
      h('div', { class: 'row' }, save, l.pageOn ? h('a', { href: `/lawyers/${l.slug}`, target: '_blank', rel: 'noopener' }, 'View page') : null, h('a', { href: l.firmSlug ? `/${l.firmSlug}` : '#', target: '_blank', rel: 'noopener', hidden: !l.firmSlug }, 'View firm')),
      h('div', { class: 'lw-out' }), out);
  }

  const search = h('input', { type: 'search', 'aria-label': 'Search lawyers', placeholder: 'Search by name, firm or city' });
  let timer = null;
  search.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { q = search.value.trim(); load(true); }, 250); });
  const filter = h('select', { 'aria-label': 'Show', onchange: (e) => { show = e.target.value; load(true); } }, [['all', 'All lawyers'], ['none', 'No description yet'], ['written', 'Has a description'], ['page', 'Has a profile page']].map(([v, t]) => h('option', { value: v }, t)));

  await load(true);
  return h('div', null, h('h1', null, 'Lawyers'),
    h('div', { class: 'card' }, h('p', { class: 'muted' }, 'Write a clean description for each lawyer. It appears on the lawyer\'s own page. Until a lawyer has a page (the Lawyer plan, or one you give here), only their name, title and photo show on the firm\'s Lawyers tab.'), counts,
      h('div', { class: 'row' }, search, filter)),
    msg, editor, list, more);
}
