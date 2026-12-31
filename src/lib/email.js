import { audit } from './audit.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Transactional email through Brevo (sender info@lawdb.ai is verified there).
export async function sendMail(env, { to, subject, text, html, replyTo }) {
  const recipients = [].concat(to).filter(Boolean);
  if (!recipients.length) return;
  // Local development: do not send, leave a trace the tests (and a developer) can read.
  if (env.DEV_ECHO_LINK === '1') return audit(env, null, 'mail.dev', 'email', recipients.join(','), { subject });
  const apiKey = (env.BREVO_API_KEY || '').trim(); // tolerate a stray space or newline from pasting
  if (!apiKey) throw new Error('BREVO_API_KEY secret is missing or empty');
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': apiKey, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: { name: env.MAIL_FROM_NAME || 'LawDB', email: env.MAIL_FROM_EMAIL || 'info@lawdb.ai' },
      to: recipients.map((email) => ({ email })),
      subject,
      ...(replyTo ? { replyTo: { email: replyTo } } : {}),
      htmlContent: html,
      textContent: text,
    }),
  });
  if (!res.ok) {
    // Brevo explains itself, e.g. {"code":"unauthorized","message":"Key not found"}. Never includes our key.
    let why = '';
    try {
      const body = await res.json();
      why = body.message || body.code || '';
    } catch {}
    throw new Error(`Brevo ${res.status}: ${String(why).slice(0, 200)}`);
  }
}

// Can this server send mail at all? (The Brevo key is a Cloudflare secret; local development echoes links instead.) The sign-in page uses it to say so
// honestly instead of promising an email that cannot be sent.
export const emailConfigured = (env) => env.DEV_ECHO_LINK === '1' || !!(env.BREVO_API_KEY || '').trim();

// Sends now and answers whether it went, for a caller that tries again (src/lib/calls.js). A failure is logged, never thrown.
export const mailNow = (env, message) =>
  sendMail(env, message).then(() => true, async (err) => {
    console.error('mail failed', err);
    await audit(env, null, 'mail.failed', 'email', [].concat(message.to).join(','), { subject: message.subject, error: String(err.message || err).slice(0, 300) });
    return false;
  });

// Fire-and-forget: a mail problem is written to the audit log (Activity tab) and never blocks the action.
export const mailInBackground = (env, exec, message) =>
  exec(
    sendMail(env, message).catch((err) => {
      console.error('mail failed', err);
      return audit(env, null, 'mail.failed', 'email', [].concat(message.to).join(','), { subject: message.subject, error: String(err.message || err).slice(0, 300) });
    })
  );

const button = (link, label) =>
  `<p><a href="${esc(link)}" style="background:#e2bd6a;color:#142434;padding:12px 20px;border-radius:6px;text-decoration:none;display:inline-block">${esc(label)}</a></p>`;
const small = (text) => `<p style="color:#586170;font-size:13px">${esc(text)}</p>`;

export function loginEmail(link) {
  return {
    subject: 'Your LawDB sign-in link',
    text: `Use this link to sign in to LawDB. It works once and expires in 15 minutes.\n\n${link}\n\nIf you did not ask for this, you can ignore this email.`,
    html: `<p>Use this button to sign in to LawDB. The link works once and expires in 15 minutes.</p>${button(link, 'Sign in to LawDB')}${small('If you did not ask for this, you can ignore this email.')}`,
  };
}

export const sendLoginEmail = (env, to, link) => sendMail(env, { to, ...loginEmail(link) });

// The link behind "Create account" with a password: opening it confirms the address and finishes creating the account.
export function confirmEmail(link) {
  return {
    subject: 'Confirm your email to finish creating your LawDB account',
    text: `Use this link to confirm your email address and finish creating your LawDB account. It works once and expires in 15 minutes.\n\n${link}\n\nIf you did not ask for this, you can ignore this email and no account will be created.`,
    html: `<p>Use this button to confirm your email address and finish creating your LawDB account. The link works once and expires in 15 minutes.</p>${button(link, 'Confirm my email')}${small('If you did not ask for this, you can ignore this email and no account will be created.')}`,
  };
}

// "Forgot password": the link signs the person in and opens the screen where they choose a new one.
export function resetEmail(link) {
  return {
    subject: 'Reset your LawDB password',
    text: `Use this link to choose a new LawDB password. It works once and expires in 15 minutes.\n\n${link}\n\nIf you did not ask for this, you can ignore this email. Your password has not changed.`,
    html: `<p>Use this button to choose a new LawDB password. The link works once and expires in 15 minutes.</p>${button(link, 'Choose a new password')}${small('If you did not ask for this, you can ignore this email. Your password has not changed.')}`,
  };
}

export function inviteEmail(link, { firmName, days }) {
  return {
    subject: `Your ${firmName} profile on LawDB is ready`,
    text: `Hello,\n\nAs we discussed, your firm's profile on LawDB.ai is ready for you to manage. Use this link to sign in and edit ${firmName}: your description, practice areas, hours, photos and more.\n\n${link}\n\nThe link works once and expires in ${days} days. After the first time you can sign in with Google or LinkedIn using this same email address.\n\nIf you were not expecting this, you can ignore this email.`,
    html: `<p>As we discussed, your firm's profile on LawDB.ai is ready for you to manage. Use the button below to sign in and edit <b>${esc(firmName)}</b>: your description, practice areas, hours, photos and more.</p>${button(link, 'Open my profile')}${small(`The link works once and expires in ${days} days. After the first time you can sign in with Google or LinkedIn using this same email address. If you were not expecting this, you can ignore this email.`)}`,
  };
}

export function newSignupEmail(origin, { email, name }) {
  const link = `${origin}/admin/`;
  return {
    subject: `New LawDB sign-up: ${email}`,
    text: `${name ? `${name}, ` : ''}${email} just created a LawDB account.\n\nSee all accounts: ${link}`,
    html: `<p>${name ? `<b>${esc(name)}</b>, ` : ''}${esc(email)} just created a LawDB account.</p>${button(link, 'Open LawDB admin')}`,
  };
}

export function newClaimEmail(origin, { email, contactName, jobTitle, firmName, city, isNew, auto }) {
  const link = `${origin}/admin/#approvals`;
  const who = `${contactName}${jobTitle ? ` (${jobTitle})` : ''}, ${email}`;
  if (auto) {
    // No action needed: the person's work email is on the firm's own website, so the claim was approved at once. This is the paper trail.
    return {
      subject: `Claimed automatically: ${firmName}`,
      text: `${who} now manages ${firmName}, ${city}. Their email is on the firm's own website domain, so no approval was needed.\n\nIf this looks wrong, you can remove them here: ${link}`,
      html: `<p><b>${esc(contactName)}</b>${jobTitle ? ` (${esc(jobTitle)})` : ''}, ${esc(email)} now manages ${esc(firmName)}, ${esc(city)}. Their email is on the firm's own website domain, so no approval was needed.</p><p>If this looks wrong, you can remove them in LawDB admin.</p>${button(link, 'Open LawDB admin')}`,
    };
  }
  const what = isNew ? `wants to list a new firm: ${firmName}, ${city}` : `wants to manage: ${firmName}, ${city}`;
  return {
    subject: `Approval needed: ${firmName}`,
    text: `${who} ${what}.\n\nReview it (one tap to approve or reject): ${link}`,
    html: `<p><b>${esc(contactName)}</b>${jobTitle ? ` (${esc(jobTitle)})` : ''}, ${esc(email)} ${esc(what)}.</p>${button(link, 'Review in LawDB admin')}`,
  };
}

// offerCall: they have not booked a setup call yet, so the approval offers it once more
export function decisionEmail(origin, { firmName, approved, offerCall = false, calls = false }) {
  const link = `${origin}/account/`, call = `${origin}/account/#setup`, times = `${origin}/account/#calls`;
  const booking = calls ? 'Your call times are on: clients can book a call with you now. We email you each one to confirm.' : 'Clients can book a call with you too, free. Choose the days and hours that suit you:';
  return approved
    ? {
        subject: `You can now manage ${firmName} on LawDB`,
        text: `Your request was approved. You can now edit ${firmName} and see its inquiries here:\n\n${link}\n\n${booking}\n${times}${offerCall ? `\n\nWant a hand with your page? Book a free 30-minute setup call:\n${call}` : ''}`,
        html: `<p>Your request was approved. You can now edit <b>${esc(firmName)}</b> and see its inquiries.</p>${button(link, 'Open my dashboard')}<p>${booking} <a href="${times}">${calls ? 'See my calls' : 'Choose my call times'}</a></p>${offerCall ? `<p style="margin-top:24px">Want a hand with your page? <a href="${call}">Book a free 30-minute setup call</a> and we will go through it with you.</p>` : ''}`,
      }
    : {
        subject: `About your request for ${firmName} on LawDB`,
        text: `We could not approve your request for ${firmName}. If you think this is a mistake, reply to this email or write to info@lawdb.ai.`,
        html: `<p>We could not approve your request for <b>${esc(firmName)}</b>. If you think this is a mistake, reply to this email or write to info@lawdb.ai.</p>`,
      };
}

// Sent once, when an account is created (by email link, Google or LinkedIn).
export function welcomeEmail(origin, { name }) {
  const link = `${origin}/account/#profile`;
  const hi = name ? `Hi ${name.split(/\s+/)[0]},` : 'Hi,';
  const things = [
    'Follow law firms and see their latest stories in your own feed',
    'Save the stories you want to come back to',
    'Rate firms you have worked with, to help others choose',
    'Claim or manage your firm\'s listing, if you are a lawyer',
  ];
  return {
    subject: 'Welcome to LawDB: your member account is active',
    text: `${hi}\n\nYour LawDB member account is active. Continue setting up your profile here:\n${link}\n\nWhat you can do with LawDB:\n${things.map((t) => '- ' + t).join('\n')}\n\nHave questions? Just reply to this email.\n\nThe LawDB team`,
    html: `<p>${esc(hi)}</p><p>Your LawDB member account is active, and you can now use LawDB to follow law firms, save stories and build your profile.</p>` +
      `<div style="border-left:4px solid #c9a050;background:#fff;padding:12px 16px;margin:16px 0"><b>Continue setting up your profile</b><br>Add your name and tell us who you are, so firms and other members recognize you.</div>` +
      `${button(link, 'Continue setting up your profile')}<p style="margin-top:24px"><b>What you can do with LawDB</b></p><ul>${things.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` +
      `<p style="color:#586170">Have questions? Just reply to this email.</p>`,
  };
}

export function leadEmail(origin, firmName, lead) {
  const link = `${origin}/account/#leads`;
  const lines = [
    ['Name', lead.name], ['Email', lead.email], ['Phone', lead.phone], ['Message', lead.message],
  ].filter(([, v]) => v);
  return {
    subject: `New inquiry for ${firmName}`,
    text: `Someone contacted ${firmName} through LawDB.\n\n${lines.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\nAll inquiries: ${link}`,
    html: `<p>Someone contacted <b>${esc(firmName)}</b> through LawDB.</p><table cellpadding="4" style="border-collapse:collapse">${lines
      .map(([k, v]) => `<tr><td style="color:#586170;vertical-align:top">${esc(k)}</td><td>${esc(v).replace(/\n/g, '<br>')}</td></tr>`)
      .join('')}</table>${button(link, 'Open my inquiries')}`,
  };
}

export function leadDigestEmail(origin, { firmName, week, fresh, featured }) {
  const link = `${origin}/account/#leads`;
  const n = (c, w) => `${c} ${c === 1 ? w : w + 's'}`;
  const pitch = featured
    ? `${fresh} ${fresh === 1 ? 'is' : 'are'} still marked new. Open your dashboard to reply, add notes or export them.`
    : `Featured firms are listed above Basic firms in their city and case type, and read and manage inquiries in a dashboard, with notes, filters and a spreadsheet export. Your inquiry emails keep coming either way.`;
  return {
    subject: `${firmName}: ${n(week, 'inquiry').replace('inquirys', 'inquiries')} on LawDB this week`,
    text: `${firmName} received ${n(week, 'inquiry').replace('inquirys', 'inquiries')} through LawDB in the last 7 days.\n\n${pitch}\n\n${featured ? 'Open your inquiries' : 'See your plan'}: ${link}`,
    html: `<p><b>${esc(firmName)}</b> received <b>${esc(n(week, 'inquiry').replace('inquirys', 'inquiries'))}</b> through LawDB in the last 7 days.</p><p>${esc(pitch)}</p>${button(link, featured ? 'Open my inquiries' : 'See my plan')}`,
  };
}

// LawDB Marketplace waitlist: a thank-you to the firm, and a note to the admin (the entry is also in the admin's leads list as form "marketplace-waitlist").
export function marketplaceWaitlistEmail(origin, { name, firm }) {
  const hi = name ? `Hi ${name.split(/\s+/)[0]},` : 'Hi,';
  return {
    subject: 'You are on the LawDB Marketplace list',
    text: `${hi}\n\nThank you. ${firm ? firm + ' is' : 'You are'} on the waiting list for LawDB Marketplace, where verified law firms preview legal inquiries and unlock the ones that fit their practice. Joining is free and you pay only when you unlock an inquiry.\n\nWe will email you once when Marketplace opens, and only then. Nothing is sent by text message. You can reply to this email at any time to be taken off the list.\n\nMore about Marketplace: ${origin}/marketplace\n\nThe LawDB team`,
    html: `<p>${esc(hi)}</p><p>Thank you. ${firm ? '<b>' + esc(firm) + '</b> is' : 'You are'} on the waiting list for <b>LawDB Marketplace</b>, where verified law firms preview legal inquiries and unlock the ones that fit their practice. Joining is free and you pay only when you unlock an inquiry.</p>` +
      `<p>We will email you once when Marketplace opens, and only then. Nothing is sent by text message. Reply to this email at any time to be taken off the list.</p>${button(origin + '/marketplace', 'About LawDB Marketplace')}<p style="color:#586170">The LawDB team</p>`,
  };
}

export function marketplaceWaitlistAdminEmail(origin, { name, email, firm, state, areas }) {
  const link = `${origin}/admin/#leads`;
  const lines = [['Firm', firm], ['Contact', `${name} <${email}>`], ['State', state], ['Practice areas', areas]].filter(([, v]) => v);
  return {
    subject: `Marketplace waitlist: ${firm || email}`,
    text: `A firm joined the LawDB Marketplace waiting list.\n\n${lines.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\nAll entries: ${link}`,
    html: `<p>A firm joined the LawDB Marketplace waiting list.</p><table cellpadding="4">${lines.map(([k, v]) => `<tr><td style="color:#586170;vertical-align:top">${esc(k)}</td><td>${esc(v)}</td></tr>`).join('')}</table>${button(link, 'Open the admin')}`,
  };
}

// A copy of every form submission for the site's admin(s): the form, the firm it was for (if any), who was told, and what was sent. The admin Leads tab has the same entries.
export function leadAdminCopyEmail(origin, { form, firmName, firmSlug, firmPhone, passOn, ownersNotified, name, email, phone, message }) {
  const link = `${origin}/admin/#leads`;
  const lines = [['Form', form], ['Firm', firmName ? `${firmName} (${origin}/${firmSlug})` : null], ['Firm owners emailed', firmName ? (ownersNotified ? String(ownersNotified) : 'none: nobody manages this firm yet') : null], ['Firm phone', passOn ? firmPhone : null], ['Name', name], ['Email', email], ['Phone', phone], ['Message', message]].filter(([, v]) => v);
  // nobody at the firm can be told: this copy is the only one, so it asks the admin to pass it on
  const why = passOn ? `Nobody at ${firmName} manages its LawDB page, so the firm has not been told. Please pass this on: ${firmPhone ? 'call the firm and ask' : 'ask the firm'} where to send it, then set it to Contacted in Leads.` : '';
  return {
    subject: passOn ? `Please pass on: a message for ${firmName}` : `New ${form === 'firm-profile' ? 'inquiry' : form + ' form'}${firmName ? ` for ${firmName}` : ''}`,
    text: `${why ? why + '\n\n' : ''}${lines.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\nAll entries: ${link}`,
    html: `${why ? `<p>${esc(why)}</p>` : ''}<table cellpadding="4" style="border-collapse:collapse">${lines.map(([k, v]) => `<tr><td style="color:#586170;vertical-align:top">${esc(k)}</td><td>${esc(v).replace(/\n/g, '<br>')}</td></tr>`).join('')}</table>${button(link, 'Open the Leads list')}`,
  };
}

export function reportEmail(origin, { slug, reason, name, email, message }) {
  const link = `${origin}/admin/#leads`;
  const firm = slug ? `${origin}/${slug}` : '(no firm given)';
  const lines = [['Listing', firm], ['Reason', reason], ['From', `${name} <${email}>`], ['Details', message]].filter(([, v]) => v);
  return {
    subject: `Listing reported${slug ? ': ' + slug : ''}`,
    text: `A visitor reported a listing.\n\n${lines.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\nReview it in the admin: ${link}`,
    html: `<p>A visitor reported a listing.</p><table cellpadding="4">${lines.map(([k, v]) => `<tr><td style="color:#586170;vertical-align:top">${esc(k)}</td><td>${esc(v).replace(/\n/g, '<br>')}</td></tr>`).join('')}</table>${button(link, 'Open the admin')}`,
  };
}

// A member's rating comment is waiting for the admin to approve it (comments are checked before they appear).
export function commentEmail(origin, { slug, firmName, stars, comment }) {
  const link = `${origin}/admin/#reviews`;
  return {
    subject: `Rating comment to review: ${firmName || slug}`,
    text: `A LawDB member left a ${stars}-star rating with a comment for ${firmName || slug}. It stays hidden until you approve it.\n\n"${comment}"\n\nApprove or reject it in the admin: ${link}`,
    html: `<p>A LawDB member left a <b>${stars}-star</b> rating with a comment for <a href="${esc(origin)}/${esc(slug)}">${esc(firmName || slug)}</a>. It stays hidden until you approve it.</p><blockquote style="border-left:3px solid #c9a050;margin:12px 0;padding:4px 12px;color:#142434">${esc(comment)}</blockquote><p><a href="${esc(link)}">Approve or reject it in the admin</a></p>`,
  };
}

// What a Featured firm gets, as the site does it today (the same list the owner's plan card shows).
const FEATURED_GETS = [
  'A page that is yours to customize: your own booking link, and your logo, cover and photos',
  'Listed above Basic firms in search results for your city and case type, with a Featured Partner card at the top of the Find results',
  'First in the live search box, with a gold Featured badge',
  'A gold pin on the map, and a gold tick and Featured badge on your profile',
  'Listed first among nearby firms on other firms\' profiles and story pages',
  'A page for every office: each office gets its own page, in its own city and on the map, and the one plan covers them all',
  'An analytics dashboard: page views, visitors, which buttons were clicked, where visitors came from, their devices and regions, with trends and a spreadsheet export',
  'LawDB Connect, a members-only network to find and connect with law firms in other cities and states',
  'An inquiries dashboard with filters, private notes, one-tap reply and a spreadsheet export',
  'A Featured badge on your stories in LawDB News, a LawDB page search engines can find for each article, and higher placement in the home page news strip',
];

// To the admins when a firm asks to be verified.
export function verificationRequestEmail(origin, { firmName, slug, society, registrant, email }) {
  const link = `${origin}/admin/#firms/edit/${slug}`;
  return {
    subject: `Verification requested: ${firmName}`,
    text: `${email} asked LawDB to verify ${firmName}.\n\nThey named ${registrant} as registered with the ${society}. Look the lawyer up in the society's public directory, then record what you checked: ${link}`,
    html: `<p><b>${esc(email)}</b> asked LawDB to verify <b>${esc(firmName)}</b>.</p><p>They named <b>${esc(registrant)}</b> as registered with the ${esc(society)}. Look the lawyer up in the society's public directory, then record what you checked.</p>${button(link, 'Open the firm')}`,
  };
}

// To the firm's owners when the admin has verified it.
export function verifiedEmail(origin, { firmName, slug }) {
  const link = `${origin}/${slug}`;
  return {
    subject: `${firmName} is now Verified by LawDB`,
    text: `We checked ${firmName} and it is now Verified by LawDB. Your page shows a Verified badge, the date, what we checked and a link to the state bar's own directory. It is not an endorsement, and it does not say anything about your work.\n\nSee your page (it can take a few hours to update): ${link}`,
    html: `<p>We checked <b>${esc(firmName)}</b> and it is now <b>Verified by LawDB</b>. Your page shows a Verified badge, the date, what we checked and a link to the state bar's own directory. It is not an endorsement, and it does not say anything about your work.</p>${button(link, 'See my page')}${small('It can take a few hours for the badge to appear on your page.')}`,
  };
}

export function featuredOnEmail(origin, { firmName }) {
  const link = `${origin}/account/`;
  return {
    subject: `${firmName} is now Featured on LawDB`,
    text: `Thank you. Your payment went through and ${firmName} is now a Featured listing. Here is what it includes:\n\n${FEATURED_GETS.map((g) => `- ${g}`).join('\n')}\n\nManage your listing: ${link}`,
    html: `<p>Thank you. Your payment went through and <b>${esc(firmName)}</b> is now a <b>Featured</b> listing. Here is what it includes:</p><ul>${FEATURED_GETS.map((g) => `<li>${esc(g)}</li>`).join('')}</ul>${button(link, 'Open my dashboard')}`,
  };
}

export function featuredOffEmail(origin, { firmName }) {
  const link = `${origin}/account/`;
  return {
    subject: `${firmName}: Featured listing ended`,
    text: `The Featured subscription for ${firmName} has ended, so the listing is back to Basic. You can upgrade again any time from your dashboard: ${link}`,
    html: `<p>The Featured subscription for <b>${esc(firmName)}</b> has ended, so the listing is back to Basic. You can upgrade again any time.</p>${button(link, 'Open my dashboard')}`,
  };
}

// ---- the free month and the weekly report
const longDate = (d) => new Date(String(d).replace(' ', 'T') + 'Z').toLocaleDateString('en-US', { dateStyle: 'long', timeZone: 'America/New_York' });
const times = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export function trialStartedEmail(origin, { firmName, slug, endsAt }) {
  const link = `${origin}/account/#stats/${slug}`;
  return {
    subject: `${firmName}: your free month of Featured has started`,
    text: `${firmName} is Featured on LawDB until ${longDate(endsAt)}. No card was needed and nothing will be charged. When the month is over the listing goes back to Basic unless you choose to subscribe.\n\nHere is what you have now:\n\n${FEATURED_GETS.map((g) => `- ${g}`).join('\n')}\n\nAnd your own analytics: page views, visitors, which buttons were clicked and where visitors came from.\n\nSee your analytics: ${link}`,
    html: `<p><b>${esc(firmName)}</b> is <b>Featured</b> on LawDB until <b>${esc(longDate(endsAt))}</b>. No card was needed and nothing will be charged. When the month is over the listing goes back to Basic unless you choose to subscribe.</p><p>Here is what you have now:</p><ul>${FEATURED_GETS.map((g) => `<li>${esc(g)}</li>`).join('')}</ul><p>And your own <b>analytics</b>: page views, visitors, which buttons were clicked and where visitors came from.</p>${button(link, 'See my analytics')}`,
  };
}

// numbers: { views, clicks, inquiries } during the trial so far; price: "$89 / month"
export function trialEndingEmail(origin, { firmName, slug, endsAt, daysLeft, price, numbers }) {
  const link = `${origin}/account/#edit/${slug}`;
  const line = `So far: ${times(numbers.views, 'page view', 'page views')}, ${times(numbers.clicks, 'button click', 'button clicks')} and ${times(numbers.inquiries, 'inquiry', 'inquiries')}.`;
  return {
    subject: `${firmName}: your free month ends in ${times(daysLeft, 'day', 'days')}`,
    text: `Your free month of Featured for ${firmName} ends on ${longDate(endsAt)}.\n\n${line}\n\nTo keep the Featured listing and your analytics, subscribe from your dashboard (${price}, cancel any time). If you do nothing, the listing simply goes back to Basic. Nothing is charged.\n\nKeep Featured: ${link}`,
    html: `<p>Your free month of Featured for <b>${esc(firmName)}</b> ends on <b>${esc(longDate(endsAt))}</b>.</p><p>${esc(line)}</p><p>To keep the Featured listing and your analytics, subscribe from your dashboard (${esc(price)}, cancel any time). If you do nothing, the listing simply goes back to Basic. Nothing is charged.</p>${button(link, 'Keep Featured')}`,
  };
}

export function trialEndedEmail(origin, { firmName, slug, price, numbers }) {
  const link = `${origin}/account/#edit/${slug}`;
  const line = `During your free month: ${times(numbers.views, 'page view', 'page views')}, ${times(numbers.clicks, 'button click', 'button clicks')} and ${times(numbers.inquiries, 'inquiry', 'inquiries')}.`;
  return {
    subject: `${firmName}: your free month has ended`,
    text: `Your free month of Featured for ${firmName} has ended, so the listing is back to Basic. Your page and your inquiry emails carry on as before.\n\n${line}\n\nYou can come back to Featured, with the full analytics and inquiries dashboard, any time (${price}, cancel any time): ${link}`,
    html: `<p>Your free month of Featured for <b>${esc(firmName)}</b> has ended, so the listing is back to Basic. Your page and your inquiry emails carry on as before.</p><p>${esc(line)}</p><p>You can come back to Featured, with the full analytics and inquiries dashboard, any time (${esc(price)}, cancel any time).</p>${button(link, 'See my plan')}`,
  };
}

// The weekly "your week on LawDB". n: { views, previousViews, visitors, clicks, inquiries }; top: the most used button, or null.
export function weeklyReportEmail(origin, { firmName, slug, n, top, featured, trialDaysLeft, price }) {
  const link = `${origin}/account/#stats/${slug}`;
  const change = n.previousViews > 0 ? Math.round(((n.views - n.previousViews) / n.previousViews) * 100) : null;
  const trend = change === null ? '' : change === 0 ? ' (the same as the week before)' : ` (${change > 0 ? 'up' : 'down'} ${Math.abs(change)}% on the week before)`;
  const lines = [
    `${times(n.views, 'page view', 'page views')}${trend}`,
    `${times(n.visitors, 'visitor', 'visitors')}`,
    `${times(n.clicks, 'button click', 'button clicks')}${top ? `, most often: ${top.label.toLowerCase()} (${top.n})` : ''}`,
    `${times(n.inquiries, 'inquiry', 'inquiries')} through your page`,
  ];
  const pitch = featured
    ? (trialDaysLeft != null ? `Your free month of Featured has ${times(trialDaysLeft, 'day', 'days')} left. Subscribe from your dashboard (${price}) to keep the analytics and the Featured listing.` : '')
    : `On Basic you see the totals. Featured shows every button, where visitors came from, their devices and regions, and trends. Start a free month from your dashboard, no card needed.`;
  return {
    subject: `${firmName}: ${times(n.views, 'view', 'views')} on LawDB this week`,
    text: `Your week on LawDB, ${firmName} (last 7 days):\n\n${lines.map((l) => `- ${l}`).join('\n')}\n\n${pitch ? pitch + '\n\n' : ''}Open your dashboard: ${link}\n\nYou can turn this email off on the Analytics page of your dashboard.`,
    html: `<p>Your week on LawDB, <b>${esc(firmName)}</b> (last 7 days):</p><ul>${lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>${pitch ? `<p>${esc(pitch)}</p>` : ''}${button(link, featured ? 'Open my analytics' : 'Open my dashboard')}${small('You can turn this email off on the Analytics page of your dashboard.')}`,
  };
}

export function paymentReviewEmail(origin, { email, firmName }) {
  const link = `${origin}/admin/#payments`;
  return {
    subject: 'A Featured payment needs your review',
    text: `${email} paid for Featured (${firmName}), but we could not match the payment to an approved owner of that firm. Nothing was changed.\n\nReview it: ${link}`,
    html: `<p><b>${esc(email)}</b> paid for Featured (${esc(firmName)}), but we could not match the payment to an approved owner of that firm. Nothing was changed.</p>${button(link, 'Review the payment')}`,
  };
}

export function paymentFailedEmail(origin, { firmName }) {
  const link = `${origin}/account/`;
  return {
    subject: `Payment problem for ${firmName}`,
    text: `The latest Featured payment for ${firmName} did not go through. Stripe will try the card again. To update the card, open the billing page from your dashboard: ${link}`,
    html: `<p>The latest Featured payment for <b>${esc(firmName)}</b> did not go through. Stripe will try the card again. To update the card, open the billing page from your dashboard.</p>${button(link, 'Open my dashboard')}`,
  };
}

// ---------------------------------------------------------------- LawDB Connect
export function networkRequestEmail(origin, { toName, fromName, fromCity, fromState, person, message }) {
  const link = `${origin}/account/#pro`;
  const who = person ? `${person} at ${fromName}` : fromName;
  return {
    subject: `${fromName} would like to connect on LawDB Connect`,
    text: `${who} (${fromCity}, ${fromState}) asked to connect with ${toName} on LawDB Connect.${message ? `\n\nTheir note: "${message}"` : ''}\n\nAccepting shares your name and email with their contact person, and theirs with you. Declining shares nothing.\n\nAnswer the request: ${link}`,
    html: `<p><b>${esc(who)}</b> (${esc(fromCity)}, ${esc(fromState)}) asked to connect with <b>${esc(toName)}</b> on LawDB Connect.</p>${message ? `<p style="border-left:3px solid #e2bd6a;padding-left:12px">${esc(message)}</p>` : ''}${button(link, 'Answer the request')}${small('Accepting shares your name and email with their contact person, and theirs with you. Declining shares nothing.')}`,
  };
}
export function networkAcceptedEmail(origin, { askerName, otherName }) {
  const link = `${origin}/account/#pro`;
  return {
    subject: `${otherName} accepted your connection on LawDB`,
    text: `${otherName} accepted the request from ${askerName}. You can now see their contact person under Connections.\n\n${link}`,
    html: `<p><b>${esc(otherName)}</b> accepted the request from <b>${esc(askerName)}</b>. You can now see their contact person under Connections.</p>${button(link, 'Open Connections')}`,
  };
}
export function networkReportEmail(origin, { reporterName, reportedName, reportedSlug, reason, detail }) {
  const link = `${origin}/admin/#network`;
  return {
    subject: `LawDB Connect report: ${reportedName}`,
    text: `${reporterName} reported ${reportedName} (${reportedSlug}) for: ${reason}.${detail ? `\n\n"${detail}"` : ''}\n\nReview: ${link}`,
    html: `<p><b>${esc(reporterName)}</b> reported <b>${esc(reportedName)}</b> (${esc(reportedSlug)}) for: ${esc(reason)}.</p>${detail ? `<p style="border-left:3px solid #e2bd6a;padding-left:12px">${esc(detail)}</p>` : ''}${button(link, 'Review the report')}`,
  };
}
