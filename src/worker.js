// LawDB Worker. Static pages are served by Cloudflare directly; only /api/* reaches this code.
//
// src/lib/      shared helpers (http, crypto, auth, email, audit, firm-edit)
// src/routes/   public.js (no login), auth.js (sign in/out), account.js (firm owners), admin.js (admins only)

import * as bookCall from './routes/book-call.js';
import * as calls from './routes/calls.js';
import { runCallJobs } from './lib/calls.js';
import { mailNow } from './lib/email.js';
import * as homeNews from './routes/home-news.js';
import * as ai from './routes/ai.js';
import * as network from './routes/network.js';
import { json, HttpError, assertSameOrigin } from './lib/http.js';
import * as pub from './routes/public.js';
import { mapPoints } from './routes/map.js';
import * as auth from './routes/auth.js';
import * as admin from './routes/admin.js';
import { whereAmI } from './routes/whereami.js';
import * as account from './routes/account.js';
import { livePreview } from './routes/live-edit.js';
import * as stripe from './routes/stripe.js';
import * as dyn from './routes/dynamic.js';
import { firmPage } from './routes/firm-page.js';
import { reportPage } from './routes/report-page.js';
import { serveImage } from './routes/images.js';
import { newsPage } from './routes/news-page.js';
import { newFirmsPage } from './routes/new-firms-page.js';
import { nightly } from './lib/backup.js';
import { hourly } from './lib/hourly.js';
import { searchNightly } from './lib/gsc.js';
import { feedBatch } from './lib/feeds.js';
import { processAlerts } from './lib/marketplace-alerts.js';
import { shortenSlugs } from './lib/handle-slug.js';
import { isFirmRoot } from './lib/reserved-paths.js';
import { legacyRedirect } from './lib/redirects.js';
import { storyPage, storySitemap } from './routes/story-page.js';
import { firmSitemap } from './routes/firm-sitemap.js';
import { hubPage, hubSitemap } from './routes/hub-page.js';
import { parseHubPath } from './lib/hubs.js';
import { topicPage } from './routes/topic-page.js';
import { parseTopicPath } from './topics/index.js';
import { lawyerSitemap } from './routes/lawyer-sitemap.js';
import { lawyerPage } from './routes/lawyer-page.js';
import * as social from './routes/social.js';
import * as ratings from './routes/ratings.js';
import * as invite from './routes/invite.js';
import * as stats from './routes/stats.js';
import * as projects from './routes/projects.js';
import * as outreach from './routes/outreach.js';
import * as marketplace from './routes/marketplace.js';
import * as jobs from './routes/jobs.js';
import { jobsFinderTick } from './lib/jobs-found.js';
import { newsTick } from './lib/news-curate.js';

const route = (method, pattern, handler) => ({
  method,
  handler,
  regex: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'),
});

// Static files that are now served from the database (the static copies are the fallback).
const DATA_FILES = {
  '/firms_data.json': dyn.firmsJson,
  '/blog_data.json': dyn.blogJson,
  '/firms_hours.json': dyn.hoursJson,
};

const ROUTES = [
  // Answers 503 when the database cannot be read, so an uptime monitor pointed here sees real outages.
  route('GET', '/api/health', async ({ env }) => {
    try {
      await env.DB.prepare('SELECT 1').first();
      return json({ ok: true, db: true, time: new Date().toISOString() }, 200, { 'cache-control': 'no-store' });
    } catch (err) {
      console.error('health check: database unreachable', err);
      return json({ ok: false, db: false }, 503, { 'cache-control': 'no-store' });
    }
  }),

  route('GET', '/api/firms', pub.listFirms),
  route('GET', '/api/map', mapPoints),
  route('GET', '/api/whereami', whereAmI),
  route('GET', '/api/totals', pub.totals),
  route('GET', '/api/book-call/times', bookCall.times),
  route('POST', '/api/book-call', bookCall.make),
  route('GET', '/api/firms/:slug', pub.getFirm),
  route('GET', '/api/blog', pub.listBlog),
  route('GET', '/api/search-index', dyn.searchIndexJson),
  route('GET', '/api/home-news', homeNews.homeNewsApi),
  route('GET', '/api/home-slider', homeNews.homeSliderApi),
  route('GET', '/api/local-news', homeNews.localNewsApi),
  route('GET', '/api/news-cards.css', homeNews.newsCardsCss),
  route('GET', '/api/news-cards.js', homeNews.newsCardsJs),
  route('POST', '/api/ai/match', ai.match),
  route('POST', '/api/leads', pub.createLead),
  route('GET', '/api/openings', calls.openings),
  route('GET', '/api/calls/:slug', calls.times),
  route('POST', '/api/calls/:slug', calls.make),
  route('GET', '/api/call/:token', calls.callGet),
  route('GET', '/api/call/:token/calendar.ics', calls.callCalendar),
  route('POST', '/api/call/:token/:act', calls.callDo),
  route('GET', '/api/firm-call/:token', calls.firmCallGet),
  route('POST', '/api/firm-call/:token/:act', calls.firmCallDo),
  route('POST', '/api/a', stats.collect),

  route('GET', '/api/marketplace/form', marketplace.form),
  route('POST', '/api/marketplace/inquiry', marketplace.inquiry),
  route('GET', '/api/account/firms/:slug/marketplace', marketplace.firmGet),
  route('PUT', '/api/account/firms/:slug/marketplace', marketplace.firmSave),
  route('GET', '/api/account/firms/:slug/marketplace/feed', marketplace.firmFeed),
  route('GET', '/api/account/firms/:slug/marketplace/unlocked', marketplace.firmUnlocked),
  route('GET', '/api/account/firms/:slug/marketplace/ledger', marketplace.firmLedger),
  route('POST', '/api/account/firms/:slug/marketplace/leads/:id/unlock', marketplace.firmUnlock),
  route('POST', '/api/account/firms/:slug/marketplace/leads/:id/report', marketplace.firmReport),
  route('GET', '/api/admin/marketplace', marketplace.adminOverview),
  route('PATCH', '/api/admin/marketplace', marketplace.adminSettings),
  route('GET', '/api/admin/marketplace/leads', marketplace.adminLeads),
  route('PATCH', '/api/admin/marketplace/leads/:id', marketplace.adminDecide),
  route('GET', '/api/admin/marketplace/reports', marketplace.adminReports),
  route('PATCH', '/api/admin/marketplace/reports/:id', marketplace.adminResolve),
  route('POST', '/api/admin/marketplace/test-lead', marketplace.adminTestLead),
  route('POST', '/api/admin/marketplace/credit', marketplace.adminCredit),

  route('POST', '/api/stripe/webhook', stripe.webhook),

  route('POST', '/api/auth/request-link', auth.requestLink),
  route('POST', '/api/auth/verify', auth.verify),
  route('POST', '/api/auth/login', auth.login),
  route('POST', '/api/auth/password', auth.setPassword),
  route('POST', '/api/auth/invite-accept', invite.accept),
  route('POST', '/api/auth/logout', auth.logout),
  route('POST', '/api/auth/logout-all', auth.logoutAll),
  route('GET', '/api/auth/me', auth.me),

  route('GET', '/api/admin/stats', admin.stats),
  route('GET', '/api/admin/signin-check', admin.signinInfo),
  route('GET', '/api/admin/lawyers', admin.lawyersList),
  route('GET', '/api/admin/lawyers/:slug', admin.lawyerGet),
  route('PATCH', '/api/admin/lawyers/:slug', admin.lawyerSave),
  route('GET', '/api/admin/lawyer-photos', admin.lawyerPhotos),
  route('GET', '/api/admin/lawyer-photos/preview', admin.lawyerPhotoPreview),
  route('POST', '/api/admin/lawyer-photos/decide', admin.lawyerPhotosDecide),
  route('GET', '/api/admin/logo-queue', admin.logoQueue),
  route('GET', '/api/admin/logo-preview', admin.logoPreview),
  route('GET', '/api/admin/firms/:slug/logo-candidates', admin.logoCandidates),
  route('POST', '/api/admin/firms/:slug/logo-from-url', admin.logoAccept),
  route('GET', '/api/admin/leads', admin.listLeads),
  route('PATCH', '/api/admin/leads/:id', admin.updateLead),
  route('GET', '/api/admin/jobs', jobs.adminList),
  route('PATCH', '/api/admin/jobs/:id', jobs.adminSet),
  route('GET', '/api/admin/firms', admin.listFirms),
  route('GET', '/api/admin/firms/:slug', admin.getFirm),
  route('GET', '/api/admin/firms/:slug/analytics', admin.firmAnalyticsReport),
  route('POST', '/api/admin/firms/:slug/trial', admin.trialGrant),
  route('PUT', '/api/admin/firms/:slug/slug', admin.firmRename),
  route('POST', '/api/admin/firms/:slug/merge', admin.firmMerge),
  route('PUT', '/api/admin/firms/:slug/location', admin.firmLocationLink),
  route('DELETE', '/api/admin/firms/:slug/location', admin.firmLocationUnlink),
  route('GET', '/api/admin/firms/:slug/verification', admin.verificationGet),
  route('PUT', '/api/admin/firms/:slug/verification', admin.verificationSet),
  route('DELETE', '/api/admin/firms/:slug/verification', admin.verificationRemove),
  route('DELETE', '/api/admin/firms/:slug/trial', admin.trialEnd),
  route('GET', '/api/admin/firms/:slug/calls', calls.adminGet),
  route('PUT', '/api/admin/firms/:slug/calls', calls.adminSave),
  route('GET', '/api/admin/trials', admin.trialsList),
  route('POST', '/api/admin/firms', admin.createFirm),
  route('POST', '/api/admin/firms/import', admin.importFirms),
  route('GET', '/api/admin/geocode', admin.geocodeAddress),
  route('PATCH', '/api/admin/firms/:slug', admin.updateFirm),
  route('POST', '/api/admin/firms/:slug/invite', invite.create),
  route('GET', '/api/admin/firms/:slug/invites', invite.list),
  route('GET', '/api/admin/members', admin.listMembers),
  route('PATCH', '/api/admin/members/:id', admin.decideMember),
  route('GET', '/api/admin/audit', admin.listAudit),
  route('POST', '/api/admin/audit/:id/revert', admin.revertEdit),
  route('GET', '/api/admin/payments', admin.paymentsList),
  route('POST', '/api/admin/payments/:id/assign', admin.paymentsAssign),
  route('POST', '/api/admin/payments/:id/dismiss', admin.paymentsDismiss),
  route('GET', '/api/admin/traffic', stats.adminReport),
  route('GET', '/api/admin/traffic.csv', stats.adminCsv),
  route('GET', '/api/admin/projects', projects.listProjects),
  route('POST', '/api/admin/projects', projects.createProject),
  route('PATCH', '/api/admin/projects/:id', projects.updateProject),
  route('DELETE', '/api/admin/projects/:id', projects.deleteProject),
  route('GET', '/api/admin/outreach', outreach.listOutreach),
  route('POST', '/api/admin/outreach', outreach.createOutreach),
  route('PATCH', '/api/admin/outreach/:id', outreach.updateOutreach),
  route('DELETE', '/api/admin/outreach/:id', outreach.deleteOutreach),
  route('GET', '/api/admin/journal', projects.journalGet),
  route('POST', '/api/admin/journal/rebuild', projects.journalRebuild),
  route('PATCH', '/api/admin/journal/:day', projects.journalNote),
  route('GET', '/api/admin/search', admin.searchGet),
  route('POST', '/api/admin/search/run', admin.searchRun),
  route('POST', '/api/admin/search/inspect', admin.searchInspect),
  route('GET', '/api/admin/collect', admin.collectGet),
  route('POST', '/api/admin/collect', admin.collectRun),
  route('POST', '/api/admin/collect/lawyers', admin.collectLawyers),
  route('GET', '/api/admin/news', admin.newsGet),
  route('PATCH', '/api/admin/news', admin.newsSettings),
  route('GET', '/api/admin/alerts', admin.alertsGet),
  route('PUT', '/api/admin/alerts', admin.alertsSave),
  route('GET', '/api/admin/firms/:slug/feed', admin.feedGet),
  route('PATCH', '/api/admin/firms/:slug/feed', admin.feedUpdate),
  route('POST', '/api/admin/firms/:slug/feed/refresh', admin.feedRefresh),
  route('GET', '/api/admin/firms/:slug/images', admin.imagesList),
  route('POST', '/api/admin/firms/:slug/images', admin.imagesAdd),
  route('DELETE', '/api/admin/firms/:slug/images/:id', admin.imagesRemove),
  route('GET', '/api/admin/users', admin.listUsers),
  route('PATCH', '/api/admin/users/:id', admin.setUserDisabled),
  route('POST', '/api/admin/backup', admin.backupNow),

  route('GET', '/api/account/me', account.me),
  route('GET', '/api/account/search', account.search),
  route('POST', '/api/account/claims', account.claim),
  route('POST', '/api/account/firms', account.createListing),
  route('GET', '/api/account/firms/:slug', account.getFirm),
  route('PATCH', '/api/account/firms/:slug', account.updateFirm),
  route('GET', '/api/account/firms/:slug/live-preview', livePreview),
  route('GET', '/api/account/firms/:slug/locations', account.locationsGet),
  route('POST', '/api/account/firms/:slug/locations', account.locationAdd),
  route('GET', '/api/account/firms/:slug/calls', calls.ownerGet),
  route('PUT', '/api/account/firms/:slug/calls', calls.ownerSave),
  route('POST', '/api/account/firms/:slug/calls/:id/:act', calls.ownerDo),
  route('GET', '/api/account/firms/:slug/leads', account.listLeads),
  route('GET', '/api/account/firms/:slug/leads.csv', account.exportLeads),
  route('GET', '/api/account/firms/:slug/plan', account.planGet),
  route('GET', '/api/account/firms/:slug/network', network.get),
  route('PATCH', '/api/account/firms/:slug/network', network.save),
  route('GET', '/api/account/firms/:slug/network/facets', network.facets),
  route('GET', '/api/account/firms/:slug/network/search', network.search),
  route('POST', '/api/account/firms/:slug/network/ask', network.ask),
  route('POST', '/api/account/firms/:slug/network/connections', network.connect),
  route('PATCH', '/api/account/firms/:slug/network/connections/:id', network.decide),
  route('POST', '/api/account/firms/:slug/network/blocks', network.block),
  route('DELETE', '/api/account/firms/:slug/network/blocks/:other', network.unblock),
  route('POST', '/api/account/firms/:slug/network/reports', network.report),
  route('GET', '/api/admin/network/reports', network.adminReports),
  route('PATCH', '/api/admin/network/reports/:id', network.adminReview),
  route('PATCH', '/api/admin/network/firms/:slug', network.adminSuspend),
  route('GET', '/api/account/firms/:slug/analytics', account.analytics),
  route('GET', '/api/account/firms/:slug/analytics.csv', account.analyticsCsvDownload),
  route('POST', '/api/account/firms/:slug/trial', account.trialStart),
  route('GET', '/api/account/firms/:slug/verification', account.verificationGet),
  route('POST', '/api/account/firms/:slug/verification', account.verificationRequest),
  route('PATCH', '/api/account/firms/:slug/reports', account.reportsSwitch),
  route('GET', '/api/account/firms/:slug/feed', account.feedGet),
  route('PATCH', '/api/account/firms/:slug/feed', account.feedUpdate),
  route('POST', '/api/account/firms/:slug/feed/refresh', account.feedRefresh),
  route('GET', '/api/account/firms/:slug/images', account.imagesList),
  route('POST', '/api/account/firms/:slug/images', account.imagesAdd),
  route('DELETE', '/api/account/firms/:slug/images/:id', account.imagesRemove),
  route('GET', '/api/account/firms/:slug/jobs', jobs.ownerList),
  route('POST', '/api/account/firms/:slug/jobs', jobs.ownerCreate),
  route('PATCH', '/api/account/firms/:slug/jobs/:id', jobs.ownerUpdate),
  route('DELETE', '/api/account/firms/:slug/jobs/:id', jobs.ownerRemove),
  route('PATCH', '/api/account/leads/:id', account.updateLead),
  route('PATCH', '/api/account/profile', account.updateProfile),
  route('GET', '/api/cities', account.cities),
  route('GET', '/api/account/avatar', account.avatarGet),
  route('PUT', '/api/account/avatar', account.avatarSet),
  route('DELETE', '/api/account/avatar', account.avatarRemove),
  route('POST', '/api/account/photo-offer', account.photoOffer),
  route('GET', '/api/account/cover', account.coverGet),
  route('PUT', '/api/account/cover', account.coverSet),
  route('DELETE', '/api/account/cover', account.coverRemove),
  route('GET', '/api/firms/:slug/ratings', ratings.list),
  route('POST', '/api/account/ratings', ratings.rate),
  route('GET', '/api/account/ratings', ratings.mine),
  route('DELETE', '/api/account/ratings/:slug', ratings.remove),
  route('GET', '/api/admin/reviews', ratings.adminList),
  route('PATCH', '/api/admin/reviews/:userId/:slug', ratings.adminDecide),
  route('GET', '/api/auth/providers', auth.providers),
  route('GET', '/api/auth/google/start', auth.oauthStart('google')),
  route('GET', '/api/auth/google/callback', auth.oauthCallback('google')),
  route('GET', '/api/auth/linkedin/start', auth.oauthStart('linkedin')),
  route('GET', '/api/auth/linkedin/callback', auth.oauthCallback('linkedin')),
  route('GET', '/api/social/status', social.status),
  route('POST', '/api/account/follow', social.follow),
  route('DELETE', '/api/account/follow/:slug', social.unfollow),
  route('GET', '/api/account/following', social.following),
  route('GET', '/api/account/feed', social.feed),
  route('GET', '/api/account/network', social.network),
  route('GET', '/api/account/notifications', social.notifications),
  route('POST', '/api/account/feed/seen', social.feedSeen),
  route('GET', '/api/account/saved', social.savedList),
  route('POST', '/api/account/saved', social.save),
  route('DELETE', '/api/account/saved/:id', social.unsave),
];

export default {
  // Cloudflare cron triggers: 07:17 UTC housekeeping, blogs and backup; 07:37 UTC Google Search Console (sitemap and page checks); every 5 minutes the blog finder, the marketplace alerts and the booked calls (confirmations that ran out, reminders);
  // at 7 past every hour the free months (ending and warning) and the weekly owner reports.
  // They are separate runs so each stays within the platform's limit on outgoing requests.
  async scheduled(event, env, ctx) {
    if (!env.DB) return; // preview mode: nothing to run without a database
    ctx.waitUntil(event.cron === '37 7 * * *' ? searchNightly(env).catch((err) => console.error('search console run failed', err))
      : event.cron === '*/5 * * * *' ? Promise.all([feedBatch(env).catch((err) => console.error('blog finder run failed', err)), processAlerts(env).catch((err) => console.error('marketplace alerts failed', err)),
        runCallJobs(env, { origin: env.SITE_ORIGIN || 'https://lawdb.ai', mail: (m) => mailNow(env, m) }).catch((err) => console.error('calls run failed', err))])
      // every minute: the address shortener (only does anything while the owner has switched it on) and, two minutes past every fifth minute, the jobs finder (one firm's website a run).
      // In the other minutes the next few articles are looked at for LawDB News (src/lib/news-curate.js). They share this trigger because the account allows only so many cron triggers; each run has its own limit on outgoing requests.
      : event.cron === '* * * * *' ? Promise.all([shortenSlugs(env).catch((err) => console.error('address shortening failed', err)), new Date(event.scheduledTime).getUTCMinutes() % 5 === 2 ? jobsFinderTick(env).catch((err) => console.error('jobs finder run failed', err)) : newsTick(env, new Date(event.scheduledTime).getUTCMinutes()).catch((err) => console.error('news picks run failed', err))])
      : event.cron === '7 * * * *' ? hourly(env).catch((err) => console.error('hourly run failed', err))
      : nightly(env));
  },

  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';
    // Preview mode: until the database is connected (wrangler.jsonc), serve the plain static pages and answer the API with a clear message.
    if (!env.DB) {
      if (path.startsWith('/api/')) return json({ error: 'Preview mode: the database is not connected yet.' }, 503);
      return env.ASSETS.fetch(request);
    }
    try {
      if (!path.startsWith('/api/')) {
        // Only GET/HEAD reach here for site content; everything else is passed to the static files.
        if (request.method !== 'GET' && request.method !== 'HEAD') return env.ASSETS.fetch(request);
        // Google Search Console ownership file: answered directly (no redirect to an address without .html, which Google's check may not follow).
        if (path === '/google2ac42884da01fc7b.html') return new Response('google-site-verification: google2ac42884da01fc7b.html', { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=3600', 'x-content-type-options': 'nosniff' } });
        const moved = legacyRedirect(url); // old addresses go to the clean one, permanently
        if (moved) return moved;
        const handler = DATA_FILES[path] || (path === '/report-listing' ? reportPage : path === '/news' ? newsPage : parseTopicPath(path) ? topicPage : path === '/new-firms' ? newFirmsPage : path === '/jobs' || path.startsWith('/jobs/') ? jobs.jobsPage : path === '/sitemap-jobs.xml' ? jobs.jobsSitemap : path === '/sitemap-news.xml' ? storySitemap : path === '/sitemap-firms.xml' ? firmSitemap : path === '/sitemap-hubs.xml' ? hubSitemap : path === '/sitemap-lawyers.xml' ? lawyerSitemap : path.startsWith('/lawyers/') ? lawyerPage : path.startsWith('/news/') ? storyPage : path.startsWith('/img/') ? serveImage : path.startsWith('/firms/') ? firmPage : isFirmRoot(path) ? firmPage : parseHubPath(path) ? hubPage : dyn.page);
        return await handler({ request, env, ctx });
      }
      const method = request.method === 'HEAD' ? 'GET' : request.method;
      if (method !== 'GET') assertSameOrigin(request);

      let pathMatched = false;
      for (const r of ROUTES) {
        const m = path.match(r.regex);
        if (!m) continue;
        pathMatched = true;
        if (r.method !== method) continue;
        return await r.handler({ request, env, url, params: m.groups || {}, exec: (p) => ctx.waitUntil(p) });
      }
      throw new HttpError(pathMatched ? 405 : 404, pathMatched ? 'Method not allowed' : 'Not found');
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message }, err.status);
      console.error('API error', err);
      return json({ error: 'Internal error' }, 500);
    }
  },
};
