// How every email from LawDB looks (the owner, 28 December 2026: professional, calm and customized to the firm): the logo, one large serif headline, short text, one gold button, plain white.
// Built from tables and inline styles, because Gmail and Outlook ignore most of a stylesheet. The words are in email.js and call-text.js.
//   frame({ title, body, preview, why, call })  the whole email. call: 'big' | 'line' | 'foot' | '' (the invitation to book a call: see bookCall)
import { logoLook, coverLook } from './logo-look.js';
import { STATES } from './us.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const SITE = 'https://lawdb.ai'; // pictures always come from the live site, so an email sent from a test copy still shows them
const SERIF = "'Source Serif 4',Georgia,'Times New Roman',serif", SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";
const INK = '#2a2a2a', MUTE = '#5f5f5f', GOLD = '#c9a050', LINE = '#e8e8e8';
const TABLE = 'role="presentation" cellpadding="0" cellspacing="0"';

// ---- pieces. `p`, `title` and `list` take HTML: escape anything that came from a person before passing it in.
export const title = (html) => `<h1 style="margin:0 0 18px;font:400 32px/1.2 ${SERIF};letter-spacing:-.3px;color:${INK}">${html}</h1>`;
export const heading = (html) => `<h2 style="margin:26px 0 6px;font:400 21px/1.3 ${SERIF};color:${INK}">${html}</h2>`;
export const p = (html) => `<p style="margin:0 0 18px;font:16px/1.6 ${SANS};color:${INK}">${html}</p>`;
export const strong = (text) => `<b style="font-weight:600">${esc(text)}</b>`;
export const small = (text) => `<p style="margin:0 0 14px;font:13.5px/1.55 ${SANS};color:${MUTE}">${esc(text)}</p>`;
export const link = (href, label) => `<a href="${esc(href)}" style="color:${INK};text-decoration:underline;text-decoration-color:${GOLD};text-underline-offset:3px">${esc(label)}</a>`;
export const button = (href, label) =>
  `<table ${TABLE} style="margin:8px 0 26px"><tr><td bgcolor="${GOLD}" style="border-radius:10px;background:${GOLD}"><a href="${esc(href)}" style="display:inline-block;padding:15px 26px;font:600 16px/1.2 ${SANS};color:${INK};text-decoration:none">${esc(label)}</a></td></tr></table>`;
export const box = (html, pad = '18px 20px') =>
  `<table ${TABLE} width="100%" style="margin:6px 0 24px;border:1px solid ${LINE};border-radius:14px;border-collapse:separate;overflow:hidden"><tr><td style="padding:${pad}">${html}</td></tr></table>`;
const rule = `<div style="height:1px;background:${LINE};margin:14px 0;font-size:0;line-height:0">&nbsp;</div>`;

// Rows with a gold mark on the left: a number for steps, a tick for what somebody gets. items: [title, detail]
export function rows(items, { numbered = false } = {}) {
  return `<table ${TABLE} width="100%" style="margin:0 0 20px">${items.map(([t, d], i) => {
    const edge = i < items.length - 1 ? `border-bottom:1px solid ${LINE};` : '';
    return `<tr><td width="36" valign="top" style="padding:13px 0;${edge}font:${numbered ? `400 21px/1.2 ${SERIF}` : `600 16px/1.4 ${SANS}`};color:${GOLD}">${numbered ? i + 1 : '&#10003;'}</td><td style="padding:13px 0;${edge}"><div style="font:600 15.5px/1.4 ${SANS};color:${INK}">${esc(t)}</div>${d ? `<div style="font:14.5px/1.5 ${SANS};color:${MUTE}">${esc(d)}</div>` : ''}</td></tr>`;
  }).join('')}</table>`;
}
export const bullets = (items) => rows(items.map((t) => [t, '']));

// Facts under each other: [label, value]
export const facts = (lines) => box(lines.map(([k, v], i) => `<div style="${i ? 'margin-top:12px;' : ''}font:13px/1.4 ${SANS};color:${MUTE}">${esc(k)}</div><div style="font:16px/1.5 ${SANS};color:${INK}">${esc(v).replace(/\n/g, '<br>')}</div>`).join(''));

// A person's message to a firm: who they are, how to reach them, and their words.
export function messageCard({ name, email, phone, message }) {
  const reach = [email && link(`mailto:${email}`, email), phone && link(`tel:${String(phone).replace(/[^\d+]/g, '')}`, phone)].filter(Boolean).join(' &nbsp;&middot;&nbsp; ');
  return box(`${name ? `<div style="font:600 16.5px/1.35 ${SANS};color:${INK}">${esc(name)}</div>` : ''}${reach ? `<div style="font:14.5px/1.6 ${SANS};color:${MUTE}">${reach}</div>` : ''}${message ? `${name || reach ? rule : ''}<div style="font:16px/1.6 ${SANS};color:${INK}">${esc(message).replace(/\n/g, '<br>')}</div>` : ''}`, '20px');
}

// An inquiry on the Lead Marketplace: only what a firm may see before it unlocks it.
export const inquiryCard = ({ area, place, urgency, summary, price }) =>
  box(`<div style="font:600 16.5px/1.35 ${SANS};color:${INK}">${esc(area)}</div><div style="font:14px/1.5 ${SANS};color:${MUTE}">${esc([place, urgency].filter(Boolean).join(' \u00b7 '))}</div>${rule}<div style="font:16px/1.6 ${SANS};color:${INK}">${esc(summary)}</div><div style="margin-top:12px;font:600 14px/1.4 ${SANS};color:${INK}">${esc(price)}</div>`, '20px');

// Numbers side by side, two to a row (three when there are three): [number, label]
export function numbers(items) {
  const three = items.length === 3, per = three ? 3 : 2;
  const cell = ([n, l], i) => `<td width="${three ? 33 : 50}%" valign="top" style="padding:14px 0 ${three || i > 1 ? 4 : 14}px;${!three && i < 2 && items.length > 2 ? `border-bottom:1px solid ${LINE};` : ''}"><div style="font:400 30px/1.15 ${SERIF};color:${INK}">${esc(n)}</div><div style="font:14px/1.45 ${SANS};color:${MUTE};padding-right:10px">${esc(l)}</div></td>`;
  let out = '';
  for (let i = 0; i < items.length; i += per) out += `<tr>${items.slice(i, i + per).map((x, j) => cell(x, i + j)).join('')}</tr>`;
  return box(`<table ${TABLE} width="100%">${out}</table>`, '6px 20px 12px');
}

// ---- the firm's own card: its logo (or initials), name and city, with its cover picture on top when `cover` is asked for and it has one
const absolute = (u) => { const s = String(u || ''); return /^https:\/\//.test(s) ? s : /^\/?(images|img)\//.test(s) ? `${SITE}/${s.replace(/^\//, '')}` : ''; };
const drawable = (u) => (u && !/\.svg(\?|$)/i.test(u) ? u : ''); // Gmail and Outlook do not draw SVG
export const initialsOf = (name) => String(name || '').replace(/\b(llp|inc|ltd|professional|corporation|corp|pc|p\.c\.)\b\.?/gi, '').split(/[\s&,.-]+/).filter((w) => /^[\p{L}\d]/u.test(w)).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || 'L';

export function firmCard(card, { status = '', cover = false } = {}) {
  if (!card?.name) return '';
  const logo = drawable(absolute(card.logo)), look = logo ? logoLook({ src: card.logo, logoBg: card.logoBg }) : null, pic = cover ? drawable(absolute(card.cover)) : '';
  const badge = logo
    ? `<td width="50" height="50" align="center" valign="middle" bgcolor="${look.bg || '#ffffff'}" style="width:50px;height:50px;border:1px solid ${LINE};border-radius:10px;background:${look.bg || '#ffffff'}"><img src="${esc(logo)}" width="${look.photo || look.full ? 50 : 42}" alt="" style="display:block;border:0;border-radius:${look.photo || look.full ? 9 : 0}px;max-height:50px"></td>`
    : `<td width="50" height="50" align="center" bgcolor="#3a3a3a" style="width:50px;height:50px;border-radius:10px;background:#3a3a3a;font:600 17px/50px ${SERIF};color:#ffffff">${esc((card.initials || initialsOf(card.name)).slice(0, 3).toUpperCase())}</td>`;
  const flat = pic ? coverLook(card.cover) : '';
  const top = pic ? `<table ${TABLE} width="100%"><tr><td height="130" bgcolor="${flat || '#ffffff'}" background="${esc(pic)}" style="height:130px;font-size:0;line-height:0;background-color:${flat || '#ffffff'};background-image:url('${esc(pic)}');background-size:${flat ? 'contain' : 'cover'};background-position:center;background-repeat:no-repeat">&nbsp;</td></tr></table>` : '';
  const row = `<table ${TABLE} width="100%"><tr><td width="64" valign="middle"><table ${TABLE}><tr>${badge}</tr></table></td><td valign="middle"><div style="font:600 16.5px/1.3 ${SANS};color:${INK}">${esc(card.name)}</div>${card.place ? `<div style="font:14px/1.4 ${SANS};color:${MUTE}">${esc(card.place)}</div>` : ''}</td>${status ? `<td align="right" valign="middle" style="white-space:nowrap;padding-left:10px;font:600 13px/1.2 ${SANS};color:${INK}"><span style="color:${GOLD}">&#9679;</span>&nbsp; ${esc(status)}</td>` : ''}</tr></table>`;
  return box(`${top}<div style="padding:16px 18px">${row}</div>`, '0');
}
// The card's facts, read from the database. An email is never held up by its decoration: any trouble gives no card.
export async function cardOf(env, slug) {
  try {
    const r = await env.DB.prepare("SELECT name, city, state, slug, json_extract(data,'$.type') AS type, json_extract(data,'$.src') AS src, json_extract(data,'$.logoUrl') AS remote, json_extract(data,'$.logoBg') AS logoBg, json_extract(data,'$.initials') AS initials, json_extract(data,'$.heroImage') AS cover FROM firms WHERE slug = ?").bind(slug).first();
    if (!r) return null;
    return { name: r.name, place: [r.city, STATES[r.state] || r.state].filter(Boolean).join(', '), path: `/${r.slug}`, logo: r.type === 'logo' ? r.src || r.remote || '' : '', logoBg: r.logoBg || '', initials: r.initials || '', cover: r.cover || '' };
  } catch (err) { console.error('email card failed', err); return null; }
}

// ---- Acxel, and the invitation to book a call. In every email to a firm (the owner: "attached to all of them", most of all when a firm becomes Featured); never in an email to a
// person who is looking for a lawyer, and never in the admin's own.
export const callLink = (origin, from) => `${origin}/book-a-call?utm_source=email&utm_medium=lawdb&utm_campaign=${encodeURIComponent(from)}`;
const face = (px) => `<img src="${SITE}/images/email/acxel-turton.jpg" width="${px}" height="${px}" alt="Acxel Turton" style="display:block;border:0;border-radius:50%">`;
export const sign = `<table ${TABLE} style="margin:6px 0 0"><tr><td width="60" valign="middle">${face(46)}</td><td valign="middle"><div style="font:600 15px/1.35 ${SANS};color:${INK}">Acxel Turton</div><div style="font:14px/1.4 ${SANS};color:${MUTE}">Founder, LawDB</div></td></tr></table>`;
export const callText = (href) => `Book a free 30-minute call with Acxel, the founder of LawDB: ${href}`;
export function bookCall(size, href, { head = 'Want more clients from LawDB?', text = '' } = {}) {
  if (size === 'big') {
    return `<table ${TABLE} width="100%" style="margin:6px 0 24px;border:2px solid ${GOLD};border-radius:14px;border-collapse:separate"><tr><td style="padding:22px 22px 0"><table ${TABLE}><tr><td width="66" valign="middle">${face(52)}</td><td valign="middle" style="font:400 22px/1.25 ${SERIF};color:${INK}">${esc(head)}</td></tr></table><div style="padding:14px 0 8px;font:16px/1.6 ${SANS};color:${INK}">${esc(text)}</div>${button(href, 'Book my free call')}</td></tr></table>`;
  }
  return `<table ${TABLE} width="100%" style="margin:10px 0 0;border-top:1px solid ${LINE}"><tr><td width="60" valign="middle" style="padding:20px 0 0">${face(46)}</td><td valign="middle" style="padding:20px 0 0"><div style="font:600 15px/1.4 ${SANS};color:${INK}">${esc(head)}</div><div style="font:15px/1.5 ${SANS};color:${INK}">${link(href, 'Book a free 30-minute call with me')}</div></td></tr></table>`;
}

// ---- the whole email
export function frame({ body, preview = '', why = '', foot = '', reply = true }) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="x-apple-disable-message-reformatting"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light only"><title>LawDB</title><style>@import url('https://fonts.googleapis.com/css2?family=Source+Serif+4:opsz,wght@8..60,400;8..60,600&display=swap');</style></head>` +
    `<body style="margin:0;padding:0;background:#ffffff;-webkit-text-size-adjust:100%">${preview ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#ffffff">${esc(preview)}</div>` : ''}` +
    `<table ${TABLE} width="100%" style="background:#ffffff"><tr><td align="center"><table ${TABLE} width="560" style="width:100%;max-width:560px"><tr><td align="left" style="padding:30px 26px 34px">` +
    `<a href="${SITE}/" style="text-decoration:none"><table ${TABLE} style="margin:0 0 32px"><tr><td valign="middle"><img src="${SITE}/images/logo-icon.png" width="34" height="33" alt="" style="display:block;border:0"></td><td valign="middle" style="padding-left:10px;font:700 21px/1 ${SANS};letter-spacing:-.3px;color:${INK}">LawDB<span style="color:${GOLD}">.ai</span></td></tr></table></a>` +
    body +
    `<div style="height:1px;background:${LINE};margin:28px 0 18px;font-size:0;line-height:0">&nbsp;</div>` +
    `<p style="margin:0 0 4px;font:13px/1.55 ${SANS};color:${MUTE}">LawDB, the US legal directory</p>` +
    `${why || reply ? `<p style="margin:0 0 4px;font:13px/1.55 ${SANS};color:${MUTE}">${esc([why, reply ? 'Questions? Just reply.' : ''].filter(Boolean).join(' '))}</p>` : ''}${foot}` +
    `</td></tr></table></td></tr></table></body></html>`;
}
// the quiet line under an account email that can go to anybody: a client, a student or a lawyer
export const footCall = (href) => `<p style="margin:0;font:13px/1.55 ${SANS};color:${MUTE}">Run a law firm? <a href="${esc(href)}" style="color:${MUTE};text-decoration:underline">Book a free call</a></p>`;
