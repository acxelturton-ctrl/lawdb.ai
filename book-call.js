/* The Book a call page (book-a-call.html, book-call.css), the same page as lawdb.ca's.
   1. The progress bar: a step lights up when its card reaches the upper part of the screen, and "Booked!" only when Calendly says a time was booked.
   2. The calendar is the owner's Calendly (data-url on #bkCal). Its script is loaded when the calendar is about to be seen, not on every visit; somebody signed in has their email
      filled in; and it grows to fit, so it does not scroll inside the page. If it does not load, the card links to it. */
(function () {
  'use strict';
  var ids = ['start', 'benefits', 'setup', 'schedule'];
  var cards = ids.map(function (i) { return document.getElementById(i); });
  var fill = document.getElementById('bkFill'), host = document.getElementById('bkCal'), wait = document.getElementById('bkWait'), done = document.getElementById('booked');
  if (!fill || !host || !cards[3]) return;
  var dots = [].slice.call(document.querySelectorAll('.bk-bar li')), booked = false, queued = false;

  function draw() {
    queued = false;
    var line = window.innerHeight * 0.45, now = 0, part = 0, tops = cards.map(function (c) { return c.getBoundingClientRect().top; });
    for (var i = 1; i < tops.length; i++) if (tops[i] <= line) now = i;
    if (now < 3) part = Math.max(0, Math.min(0.85, (line - tops[now]) / (tops[now + 1] - tops[now])));
    dots.forEach(function (d, n) {
      d.classList.toggle('on', booked || n <= now);
      var a = d.querySelector('a');
      if (a) { if (!booked && n === now) a.setAttribute('aria-current', 'step'); else a.removeAttribute('aria-current'); }
    });
    fill.style.setProperty('--p', booked ? 1 : (0.1 + 0.2 * (now + part) - 0.02) / 0.96);
  }
  function later() { if (!queued) { queued = true; window.requestAnimationFrame(draw); } }
  window.addEventListener('scroll', later, { passive: true });
  window.addEventListener('resize', later);
  draw();

  // ---- the calendar
  var started = false;
  function fail() {
    if (!wait || host.querySelector('iframe')) return;
    wait.hidden = false;
    wait.textContent = 'The calendar did not load. Use the link below to open it in a new tab.';
  }
  function widget() {
    return new Promise(function (resolve, reject) {
      if (window.Calendly) return resolve();
      var s = document.createElement('script');
      s.src = 'https://assets.calendly.com/assets/external/widget.js';
      s.async = true;
      s.onload = function () { if (window.Calendly) resolve(); else reject(new Error('no Calendly')); };
      s.onerror = function () { reject(new Error('script')); };
      document.head.appendChild(s);
    });
  }
  function visitor() {
    return fetch('/api/auth/me', { credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { return (j && j.user && typeof j.user.email === 'string') ? j.user.email : ''; })
      .catch(function () { return ''; });
  }
  function start() {
    if (started) return;
    started = true;
    Promise.all([widget(), visitor()]).then(function (r) {
      window.Calendly.initInlineWidget({
        url: host.getAttribute('data-url') + '?hide_event_type_details=1&hide_gdpr_banner=1&background_color=ffffff&text_color=2a2a2a&primary_color=c9a050',
        parentElement: host, prefill: r[1] ? { email: r[1] } : {}, utm: { utmSource: 'lawdb.ai', utmMedium: 'book-a-call' }
      });
      if (wait) wait.hidden = true;
    }).catch(fail);
    window.setTimeout(fail, 15000);
  }
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (list) { if (list.some(function (x) { return x.isIntersecting; })) { io.disconnect(); start(); } }, { rootMargin: '1200px 0px' });
    io.observe(host);
  } else start();

  window.addEventListener('message', function (e) {
    if (e.origin !== 'https://calendly.com' || !e.data || typeof e.data.event !== 'string') return;
    if (e.data.event === 'calendly.page_height') {
      var h = parseInt((e.data.payload || {}).height, 10);
      if (h) host.style.height = Math.max(560, Math.min(1500, h)) + 'px';
    }
    if (e.data.event === 'calendly.event_scheduled' && !booked) {
      booked = true; done.hidden = false; draw();
      done.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
      done.focus({ preventScroll: true });
    }
  });
})();
