// The firm owner's profile editor, redesigned to work on the page itself: the firm's real profile page (drawn by the same renderer visitors get, in a frame) with its name,
// description, practice areas, contact details, cover and logo editable in place, a bar on top (Save, Discard, Desktop/Phone, View live page), and a Settings drawer that
// holds everything else (the old form: booking link, inquiry email, social profiles, languages, offices, opening hours, lawyers, plan). Like a WordPress page builder.
//   The page in the frame (account/live-frame.js) tells this file what changed; this file saves it with the same PATCH /api/account/firms/:slug the old form used,
//   so every rule the server had (what an owner may change, what a Basic firm may not) still holds. Pictures upload from inside the frame, as before.
// SECURITY: everything is put in with text nodes or element properties, never innerHTML. Messages are only taken from this site's own frame.

import { h, api, note } from '/admin/ui.js';
import { profileEditor } from '/admin/profile-editor.js';

const FIELDS = ['name', 'about', 'phone', 'website', 'address', 'tags'];
const LABEL = { name: 'name', about: 'description', phone: 'phone', website: 'website', address: 'address', tags: 'practice areas' };
// which part of Settings a pencil in the page opens: the words in that card's heading
const SECTION = { hours: 'Opening hours', glance: 'Good to know', offices: 'Address', profiles: 'Website & Blog', photos: 'Profile Images', lawyers: 'Lawyers', booking: 'Website & Blog' };

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const svg = (d) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', '18'); s.setAttribute('height', '18'); s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '1.9'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round'); s.setAttribute('aria-hidden', 'true'); const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', d); s.appendChild(p); return s; };
const ICON = {
  back: 'M15 5l-7 7 7 7',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  desktop: 'M3 5h18v11H3zM8 20h8M12 16v4',
  phone: 'M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2',
  ext: 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
  close: 'M6 6l12 12M18 6L6 18',
};

export function liveEditor({ slug, data, base, flash }) {
  const saved = () => ({ name: data.firm.name || '', about: (data.firm.about || '').trim(), phone: data.firm.phone || '', website: data.firm.website || '', address: data.firm.address || '', tags: Array.isArray(data.firm.tags) ? data.firm.tags : [] });
  const pending = {}; // field -> the value the owner typed, only while it differs from what is saved
  let drawerData = data;
  let drawerNode = null;
  const titleName = h('b', null, data.firm.name || slug);

  // ---- top bar
  const state = h('span', { class: 'le-state' }, 'No changes yet');
  const msg = h('div', { class: 'le-msg', role: 'status', 'aria-live': 'polite' });
  const save = h('button', { class: 'primary', type: 'button', disabled: true }, 'Save changes');
  const discard = h('button', { type: 'button', class: 'linkish', hidden: true }, 'Discard');
  const frame = h('iframe', { class: 'le-frame', title: 'Your firm profile, as visitors see it', src: `${base}/live-preview`, referrerpolicy: 'same-origin' });
  const stage = h('div', { class: 'le-stage' }, frame);
  const setMsg = (kind, text) => msg.replaceChildren(text ? note(kind, text) : '');
  const count = () => Object.keys(pending).length;

  function refreshBar() {
    const n = count();
    save.disabled = n === 0;
    discard.hidden = n === 0;
    state.className = 'le-state' + (n ? ' dirty' : '');
    state.textContent = n ? `${n} unsaved change${n === 1 ? '' : 's'}: ${Object.keys(pending).map((k) => LABEL[k]).join(', ')}` : 'No changes yet';
  }

  function onChange(field, value) {
    if (!FIELDS.includes(field)) return;
    const was = saved()[field];
    const v = typeof value === 'string' ? (field === 'about' ? value.trim() : value.trim()) : value;
    if (same(v, was)) delete pending[field]; else pending[field] = v;
    refreshBar();
  }

  async function doSave() {
    const payload = {};
    for (const [k, v] of Object.entries(pending)) payload[k] = v;
    if (!Object.keys(payload).length) return;
    save.disabled = true; state.textContent = 'Saving…'; setMsg('', '');
    try {
      const res = await api('PATCH', base, payload);
      await afterSave(res.changed && res.changed.length ? 'Saved. The public page updates within about a minute.' : 'No changes to save.');
    } catch (err) {
      setMsg('msg-err', err.message);
      refreshBar();
    }
  }
  // after anything was saved (on the page, or in the Settings drawer): read the firm again, redraw the page in the frame, and rebuild the drawer from the fresh data
  async function afterSave(message) {
    const fresh = await api('GET', base);
    Object.assign(data, fresh);
    drawerData = data;
    for (const k of Object.keys(pending)) delete pending[k];
    titleName.textContent = data.firm.name || slug;
    frame.src = `${base}/live-preview`;
    if (drawerNode) buildDrawer();
    refreshBar();
    setMsg(message ? 'msg-ok' : '', message || '');
  }
  save.addEventListener('click', doSave);
  discard.addEventListener('click', () => { for (const k of Object.keys(pending)) delete pending[k]; setMsg('', ''); refreshBar(); frame.src = `${base}/live-preview`; });

  // ---- Desktop / Phone
  const view = (kind, ic, label) => h('button', { type: 'button', class: 'le-view' + (kind === 'desktop' ? ' on' : ''), 'aria-pressed': String(kind === 'desktop'), title: label, 'aria-label': label, onclick: () => setView(kind) }, svg(ic));
  const bDesk = view('desktop', ICON.desktop, 'Desktop view'), bPhone = view('phone', ICON.phone, 'Phone view');
  function setView(kind) {
    stage.classList.toggle('phone', kind === 'phone');
    bDesk.classList.toggle('on', kind === 'desktop'); bDesk.setAttribute('aria-pressed', String(kind === 'desktop'));
    bPhone.classList.toggle('on', kind === 'phone'); bPhone.setAttribute('aria-pressed', String(kind === 'phone'));
  }

  // ---- Settings drawer: the old editor, for everything that is not on the page itself
  const drawerBody = h('div', { class: 'le-drawer-body' });
  const drawer = h('aside', { class: 'le-drawer', hidden: true, 'aria-label': 'Profile settings' },
    h('div', { class: 'le-drawer-head' }, h('b', null, 'Profile settings'), h('button', { type: 'button', class: 'le-x', 'aria-label': 'Close settings', onclick: () => closeDrawer() }, svg(ICON.close))),
    drawerBody);
  const scrim = h('div', { class: 'le-scrim', hidden: true, onclick: () => closeDrawer() });

  function buildDrawer() {
    drawerNode = profileEditor({
      mode: 'owner', data: drawerData, base,
      // a save in the drawer saves what the form holds, then the page in the frame redraws; the drawer is built again from fresh data
      onSaved: async (m) => { try { await afterSave(m); } catch (err) { setMsg('msg-err', err.message); } },
    });
    drawerBody.replaceChildren(drawerNode);
  }
  function openDrawer(section) {
    if (count()) { setMsg('msg-err', 'Save or discard your changes to the page first, then open Settings.'); return false; }
    setMsg('', '');
    if (!drawerNode) buildDrawer();
    drawer.hidden = false; scrim.hidden = false; document.body.classList.add('le-drawer-open');
    if (section) setTimeout(() => jumpTo(section), 60);
    return true;
  }
  function closeDrawer() { drawer.hidden = true; scrim.hidden = true; document.body.classList.remove('le-drawer-open'); }
  function jumpTo(section) {
    const words = SECTION[section]; if (!words || !drawerNode) return;
    const heads = [...drawerNode.querySelectorAll('.ed-card > h2, details.ed-collapse > summary')];
    const hit = heads.find((n) => n.textContent.trim().toLowerCase().includes(words.toLowerCase()));
    if (!hit) return;
    const box = hit.closest('details'); if (box) box.open = true;
    hit.scrollIntoView({ behavior: 'smooth', block: 'start' });
    const card = hit.closest('.ed-card') || hit.closest('details');
    if (card) { card.classList.add('le-flash'); setTimeout(() => card.classList.remove('le-flash'), 1800); }
  }
  const settingsBtn = h('button', { type: 'button', class: 'le-settings', onclick: () => (drawer.hidden ? openDrawer() : closeDrawer()) }, svg(ICON.gear), h('span', null, 'Settings'));

  // ---- messages from the page in the frame
  const onMessage = (e) => {
    if (e.origin !== location.origin || e.source !== frame.contentWindow || !e.data || e.data.lw !== true) return;
    const m = e.data;
    if (m.type === 'ready') frame.classList.add('ready');
    else if (m.type === 'change') onChange(m.field, m.value);
    else if (m.type === 'jump') openDrawer(m.section);
    else if (m.type === 'plan') { if (openDrawer()) setTimeout(() => { const d = drawerNode && drawerNode.querySelector('details.ed-plan'); if (d) { d.open = true; d.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, 80); }
    else if (m.type === 'notice') setMsg(m.kind === 'err' ? 'msg-err' : 'msg-ok', m.text);
    else if (m.type === 'uploaded') { setMsg('msg-ok', 'Saved. The picture is on your page now.'); frame.src = `${base}/live-preview`; }
  };
  window.addEventListener('message', onMessage);
  // leaving with unsaved changes asks first
  const guard = (e) => { if (count()) { e.preventDefault(); e.returnValue = ''; } };
  window.addEventListener('beforeunload', guard);
  const stop = () => { window.removeEventListener('message', onMessage); window.removeEventListener('beforeunload', guard); document.body.classList.remove('le-drawer-open', 'le-live'); window.removeEventListener('hashchange', stop); };
  window.addEventListener('hashchange', stop);

  const handle = data.handle || slug;
  const isLive = data.status === 'live';
  const bar = h('header', { class: 'le-bar' },
    h('a', { class: 'le-back', href: '#firms', title: 'Back to my firms', onclick: (e) => { if (count() && !confirm('You have unsaved changes. Leave without saving?')) e.preventDefault(); } }, svg(ICON.back), h('span', null, 'My firms')),
    h('div', { class: 'le-title' }, titleName, h('span', { class: 'le-sub' }, `lawdb.ai/${handle}`, ' · ', data.firm.featured ? 'Featured' : 'Basic')),
    h('div', { class: 'le-views', role: 'group', 'aria-label': 'Preview size' }, bDesk, bPhone),
    h('div', { class: 'le-actions' }, state, discard,
      isLive && h('a', { class: 'le-live', href: `/${handle}`, target: '_blank', rel: 'noopener' }, h('span', null, 'View live page'), svg(ICON.ext)),
      settingsBtn, save));
  const hint = h('p', { class: 'le-hint' }, 'This is your page, as visitors see it. Click anything outlined in gold to change it. Nothing goes live until you press Save.');
  document.body.classList.add('le-live');
  const root = h('div', { class: 'le-wrap' }, bar, h('div', { class: 'le-sub-bar' }, hint, msg), stage, scrim, drawer);
  if (flash) setMsg('msg-ok', flash);
  refreshBar();
  return root;
}
