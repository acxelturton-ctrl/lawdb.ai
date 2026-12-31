// The owner dashboard's home screen: a short "get started" list for someone who has just signed up, then cards (My firm, Analytics, Marketplace, Feed) on the firm's own numbers, and the icons for the sidebar.
// SECURITY: everything that comes from the server is inserted as text nodes (h()), never as HTML. The page's content security policy refuses style
// attributes, so nothing here sets one: sizes and colours come from /account/dash.css, and the one drawing that needs a number (the ring) uses SVG attributes.
import { h, api, note, lockIcon, STATES } from '/admin/ui.js';
import { sampleReport, trendChart, deltaChip } from '/admin/firm-analytics.js';
import { callAhead, callTime } from '/account/setup-call.js';

const NS = 'http://www.w3.org/2000/svg';
const sv = (tag, attrs, ...kids) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) if (v != null && v !== false) el.setAttribute(k, v);
  for (const kid of kids.flat()) if (kid) el.append(kid);
  return el;
};

// Small line drawings (24 x 24, drawn with a 1.8 stroke in the colour of the text around them).
const ICONS = {
  home: ['M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z'],
  chart: ['M4 20V10M10 20V4M16 20v-7M22 20H2'],
  mail: ['M4 5h16v14H4z', 'M4 7l8 6 8-6'],
  phone: ['M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A15 15 0 0 1 4 5a1 1 0 0 1 1-1z'],
  tag: ['M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z', 'M7.5 7.5h.01'],
  building: ['M4 21V5l8-3 8 3v16', 'M9 21v-5h6v5', 'M8 9h2M14 9h2M8 13h2M14 13h2'],
  card: ['M3 6h18v12H3z', 'M3 10h18', 'M7 15h3'],
  user: ['M12 4.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z', 'M5 20c0-4 3-6 7-6s7 2 7 6'],
  help: ['M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z', 'M9.5 9a2.5 2.5 0 0 1 5 0c0 1.5-2.5 2-2.5 3.5', 'M12 17h.01'],
  megaphone: ['M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1z', 'M15 9a4 4 0 0 1 0 6', 'M18 6a8 8 0 0 1 0 12'],
  people: ['M16 20v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1', 'M9.5 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z', 'M21 20v-1a4 4 0 0 0-3-3.9', 'M16 4.1a3.5 3.5 0 0 1 0 6.8'],
  bookmark: ['M6 3h12v18l-6-4.5L6 21z'],
  briefcase: ['M3 8h18v12H3z', 'M9 8V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3', 'M3 13h18'],
  plus: ['M12 5v14M5 12h14'],
  cursor: ['M5 3l14 7-6 2-2 6z'],
  check: ['M5 12.5l4.5 4.5L19 7.5'],
  arrow: ['M5 12h14', 'M13 6l6 6-6 6'],
  menu: ['M4 6h16M4 12h16M4 18h16'],
  external: ['M14 4h6v6', 'M20 4l-9 9', 'M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5'],
};
export function icon(name, size = 18) {
  return sv('svg', { viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', class: 'dx-ic' },
    (ICONS[name] || []).map((d) => sv('path', { d })));
}

const num = (n) => Number(n || 0).toLocaleString('en-US');
const where = (m) => `${m.city}, ${STATES[m.state] || m.state}`;
const logoSrc = (m) => (m.logo ? (/^(https?:)?\//.test(m.logo) ? m.logo : `/${m.logo}`) : '');
const initialsOf = (name) => (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const shortDate = (utc) => { const d = new Date(String(utc).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(String(utc)) ? '' : 'Z')); return isNaN(d) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); };
const planLabel = (m) => (m.trialEnds ? 'Featured, free month' : m.featured ? 'Featured' : 'Basic');

const head = (title, extra) => h('div', { class: 'dxc-head' }, h('h2', null, title), extra || null);
const more = (href, label) => h('a', { class: 'dxc-more', href }, label, icon('arrow', 15));
const loading = () => h('p', { class: 'dxc-loading' }, 'Loading…');
const logoTile = (m) => { const src = logoSrc(m); return h('span', { class: 'dxc-logo' }, src ? h('img', { src, alt: '', loading: 'lazy' }) : initialsOf(m.name)); };

// ---------------------------------------------------------------- My firm
function ring(score) {
  const r = 46, c = 2 * Math.PI * r;
  return h('div', { class: 'dxr', role: 'img', 'aria-label': `Profile ${score} percent complete` },
    sv('svg', { viewBox: '0 0 112 112', width: 112, height: 112, 'aria-hidden': 'true' },
      sv('circle', { cx: 56, cy: 56, r, fill: 'none', stroke: '#e5e5e5', 'stroke-width': 10 }),
      sv('circle', { cx: 56, cy: 56, r, fill: 'none', stroke: '#c9a050', 'stroke-width': 10, 'stroke-linecap': 'round', 'stroke-dasharray': `${((c * Math.max(0, Math.min(100, score))) / 100).toFixed(1)} ${c.toFixed(1)}`, transform: 'rotate(-90 56 56)' })),
    h('b', { class: 'dxr-n' }, `${score}%`));
}

function firmCard(m) {
  const s = m.strength;
  const rows = [...((s && s.done) || []).slice(0, 2).map((t) => ({ t, done: true })), ...((s && s.todo) || []).map((i) => ({ t: i.label, pts: i.points, done: false }))].slice(0, 4);
  const live = m.firmStatus === 'live';
  return h('section', { class: 'dxc dxc-firm' },
    head('My firm', h('span', { class: 'badge' + (m.featured ? ' featured' : '') }, planLabel(m))),
    h('div', { class: 'dxc-id' }, logoTile(m), h('div', null, h('b', { class: 'dxc-name' }, m.name), h('span', { class: 'dxc-where' }, where(m)))),
    s ? h('div', { class: 'dxc-prof' }, ring(s.score),
      h('ul', { class: 'dxc-checks' }, rows.length ? rows.map((r) => h('li', { class: r.done ? 'on' : '' }, h('span', { class: 'dxc-tick', 'aria-hidden': 'true' }, r.done ? icon('check', 13) : null), h('a', { href: `#edit/${m.slug}` }, r.t), r.pts ? h('em', null, `+${r.pts}`) : null))
        : [h('li', { class: 'on' }, h('span', { class: 'dxc-tick', 'aria-hidden': 'true' }, icon('check', 13)), 'Everything is filled in')])) : null,
    h('a', { class: 'dxc-btn', href: `#edit/${m.slug}` }, 'Edit my profile', icon('arrow', 16)),
    !m.featured && live ? h('div', { class: 'dxc-up' }, h('p', null, lockIcon(14), 'Featured adds your logo, photos, your own booking link and the analytics dashboard.'), h('a', { href: `#stats/${m.slug}` }, 'Try it free for 30 days')) : null,
    h('div', { class: 'dxc-pub' }, h('b', null, 'Your public listing'),
      h('div', { class: 'dxc-pubrow' }, logoTile(m), h('div', null, h('span', { class: 'dxc-pubname' }, m.name), h('span', { class: 'dxc-where' }, live ? 'Live on LawDB' : 'Not public yet')),
        live ? h('a', { class: 'dxc-view', href: `/${m.slug}`, target: '_blank', rel: 'noopener', 'aria-label': 'View my public listing' }, 'View', icon('external', 14)) : null)));
}

// ---------------------------------------------------------------- Analytics
function tile(label, ic, n, chip, sub) {
  return h('div', { class: 'dxk' }, h('span', { class: 'dxk-l' }, icon(ic, 16), label), h('b', null, num(n)), chip || null, sub ? h('small', null, sub) : null);
}
function analyticsCard(m, base) {
  const body = h('div', { class: 'dxc-body' }, loading());
  api('GET', `${base}/analytics?days=30`).then((d) => {
    if (d.locked) {
      const s = d.summary;
      const box = h('div', { class: 'fa-chart dxc-chart', 'aria-hidden': 'true', inert: true });
      trendChart(box, sampleReport(30), 'views', 190);
      body.replaceChildren(
        h('div', { class: 'dxk-row' }, tile('Page views', 'chart', s.views, null, 'last 30 days'), tile('Visitors', 'people', s.visitors, null, 'last 30 days'), tile('Button clicks', 'cursor', s.clicks, null, 'last 30 days'), tile('Inquiries', 'mail', s.inquiries, null, 'last 30 days')),
        h('div', { class: 'dxc-stage' }, h('div', { class: 'dxc-faded' }, h('h3', null, 'Page views trend', h('span', { class: 'dxc-pill' }, 'Sample')), box),
          h('div', { class: 'dxc-veil' }, h('span', { class: 'dxc-lock' }, lockIcon(14), 'Featured'), h('b', null, 'See a daily chart, every button click and where your visitors come from'),
            h('a', { class: 'dxc-btn', href: `#stats/${m.slug}` }, d.plan.trialAvailable ? 'Start my free month' : 'See what Featured shows', icon('arrow', 16)))),
        h('ul', { class: 'dxc-perks' }, ['A daily chart of views, visitors and clicks', 'Every call, message and website click counted', 'Where your visitors came from', 'A weekly summary email'].map((t) => h('li', null, h('span', { class: 'dxc-tick on', 'aria-hidden': 'true' }, icon('check', 13)), t))));
      return;
    }
    const r = d.report, t = r.totals, p = r.previous, ch = (k) => deltaChip(r.change[k], t[k], p[k]);
    const box = h('div', { class: 'fa-chart dxc-chart' });
    body.replaceChildren(
      h('div', { class: 'dxk-row' }, tile('Page views', 'chart', t.views, ch('views')), tile('Visitors', 'people', t.visitors, ch('visitors')), tile('Button clicks', 'cursor', t.clicks, ch('clicks')), tile('Inquiries', 'mail', t.inquiries, ch('inquiries'))),
      h('h3', { class: 'dxc-sub' }, 'Page views trend'), box,
      ...(r.since === null ? [h('p', { class: 'dxc-hint' }, 'Nothing counted yet. Numbers appear within a minute of the first visit.')] : []));
    trendChart(box, r, 'views', 190);
  }).catch((err) => body.replaceChildren(note('msg-err', err.message)));
  return h('section', { class: 'dxc dxc-analytics' }, head('Analytics', h('span', { class: 'dxc-pill' }, 'Last 30 days')), body, more(`#stats/${m.slug}`, 'Open full analytics'));
}

// ---------------------------------------------------------------- Marketplace
// The marketplace itself has its own page; the card says what it is and takes the firm there.
const MARKET_STEPS = [['Open a lead', 'See who needs a lawyer near you'], ['Unlock it', 'Pay only for the ones you want'], ['Call them first', 'Junk? Report it and we look into it']];
function marketCard(m) {
  return h('section', { class: 'dxc dxc-market' }, head('Marketplace'),
    h('div', { class: 'dxc-body' },
      h('p', { class: 'dxc-lead' }, 'People looking for a lawyer, ready when you are'),
      h('p', { class: 'dxc-hint' }, 'New inquiries from people in your area appear in the Marketplace. Open one, unlock it, and call them first.'),
      h('ol', { class: 'dxc-steps' }, MARKET_STEPS.map(([t, s], i) => h('li', null, h('span', { class: 'dxc-n' }, String(i + 1)), h('div', null, h('b', null, t), h('small', null, s))))),
      h('a', { class: 'dxc-btn', href: `#marketplace/${m.slug}` }, 'Open the Marketplace', icon('arrow', 16))));
}

// ---------------------------------------------------------------- Feed
function feedCard() {
  const body = h('div', { class: 'dxc-body' }, loading());
  api('GET', '/api/account/feed').then(async ({ stories }) => {
    if (stories.length) return body.replaceChildren(h('ul', { class: 'dxf-list' }, stories.slice(0, 4).map((s) => h('li', null, h('a', { href: s.href },
      h('span', { class: 'dxm-ic' }, icon('megaphone', 16)),
      h('span', { class: 'dxf-what' }, h('span', { class: 'dxf-top' }, h('b', null, s.firm.name), h('small', null, s.publishedAt ? shortDate(s.publishedAt) : '')), h('span', { class: 'dxf-title' }, s.title)))))));
    const following = (await api('GET', '/api/account/following')).firms.length;
    body.replaceChildren(h('div', { class: 'dxm-empty' }, icon('megaphone', 22), h('b', null, following ? 'No stories yet' : 'Follow firms to fill your feed'),
      h('small', null, following ? 'The firms you follow have not published anything yet. New stories appear here.' : 'See the latest articles from the firms you follow.'),
      following ? null : h('a', { class: 'dxc-btn alt', href: '#network' }, 'Find firms to follow', icon('arrow', 16))));
  }).catch((err) => body.replaceChildren(note('msg-err', err.message)));
  return h('section', { class: 'dxc dxc-feed' }, head('Feed'), body, more('#feed', 'View all updates'));
}

// ---------------------------------------------------------------- the screen
// A short list for someone who has just signed up: each step is done or one click away, so there is never a question of what to do next.
function startList({ user, mine, pending }) {
  const m = mine[0];
  const steps = [
    ['Create your account', 'Done', true, null],
    ['Find or add your firm', pending ? (callAhead(user) ? `Your request is waiting for approval. Your setup call: ${callTime(user.callAt)}` : 'Your request is waiting for approval. Want a hand meanwhile? The call is free') : 'Search the directory and claim your listing, or add it if it is not there', !!mine.length || pending, mine.length || (pending && callAhead(user)) ? null : pending ? ['#setup', 'Book your free setup call'] : ['#find', 'Find or add my firm']],
    ['Fill in your profile', 'Add a description, practice areas, hours and photos', !!(m && m.strength && m.strength.score >= 70), m ? [`#edit/${m.slug}`, 'Edit my profile'] : null],
    ['Choose when clients can book a call', 'Free. They pick a time, and you get their name and number', !!(m && m.callState && m.callState !== 'off'), m ? [`#calls/${m.slug}`, 'Choose my call times'] : null],
    ['Start your free month', 'Featured is free for 30 days, with no card needed', !!(m && m.featured), m && !m.featured ? [`#stats/${m.slug}`, 'See what Featured adds'] : null],
  ];
  const done = steps.filter((s) => s[2]).length;
  return h('section', { class: 'dxc dxh-start' },
    head('Get started', h('span', { class: 'dxc-pill' }, `${done} of ${steps.length} done`)),
    h('ol', { class: 'dxs-list' }, steps.map(([t, d, ok, go], i) => h('li', { class: ok ? 'done' : '' },
      h('span', { class: 'dxs-n', 'aria-hidden': 'true' }, ok ? icon('check', 14) : String(i + 1)),
      h('div', null, h('b', null, t), h('small', null, d)),
      go ? h('a', { class: 'dxc-btn', href: go[0] }, go[1], icon('arrow', 16)) : null))));
}

// ctx: { user, mine (approved firms), pending (waiting for approval), slug (the firm shown), onPick(slug) }
export function viewDashboard({ user, mine, pending, slug, onPick }) {
  const first = (user.name || '').trim().split(/\s+/)[0];
  const m = mine.find((x) => x.slug === slug) || mine[0];
  const hello = h('div', null, h('h1', null, first ? (m ? `Welcome back, ${first}` : `Welcome, ${first}`) : 'Welcome'),
    h('p', { class: 'dxh-sub' }, m ? `Here is how ${m.name} is doing.` : 'Run your firm\u2019s listing on LawDB.'));
  const pick = mine.length > 1 ? h('label', { class: 'dxh-pick' }, h('span', null, 'Firm'), h('select', { 'aria-label': 'Choose a firm', onchange: (e) => onPick(e.target.value) }, mine.map((x) => h('option', { value: x.slug, selected: x.slug === m.slug }, x.name)))) : null;
  const top = h('div', { class: 'dxh-head' }, hello, pick);

  if (!m) return h('div', { class: 'dxh' }, top, startList({ user, mine, pending }), h('div', { class: 'dxh-grid' }, feedCard()));
  const base = `/api/account/firms/${encodeURIComponent(m.slug)}`;
  const grid = h('div', { class: 'dxh-grid' }, firmCard(m), analyticsCard(m, base), marketCard(m), feedCard());
  // a booked call that is waiting comes before everything else
  const waiting = m.newCalls ? h('a', { class: 'cl-now', href: `#calls/${m.slug}` }, icon('phone', 20), h('span', null, h('b', null, m.newCalls === 1 ? 'Someone booked a call with you' : `${m.newCalls} people booked a call with you`), h('small', null, 'Confirm it so they know you\u2019ll call.')), icon('arrow', 16)) : null;
  const incomplete = !(m.featured && m.strength && m.strength.score >= 70);
  return h('div', { class: 'dxh' }, top, waiting, incomplete ? startList({ user, mine, pending }) : null, grid);
}
