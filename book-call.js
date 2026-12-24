/* The Book a call page (book-a-call.html, book-call.css).
   1. The progress tracker: Get Started, Benefits, Create, Schedule fill in as the cards scroll past, and Booked! fills in only when a call is booked.
   2. The calendar is Calendly (the account behind data-url on #bkCal). Its script is loaded when the Schedule card is about to be seen, not on every visit, and a person who is
      signed in has their email filled in. If Calendly does not load, the card says so and links to it.
   3. Calendly tells the page when a call is booked (a message from calendly.com): the tracker completes, and the Booked card opens. */
(function () {
  'use strict';
  var track = document.getElementById('bkTrack');
  if (!track) return;

  var CAL_ORIGIN = 'https://calendly.com';
  var steps = [].slice.call(track.querySelectorAll('.bk-step'));
  var secs = [].slice.call(document.querySelectorAll('.bk-sec[data-step]')).filter(function (s) { return s.id !== 'bk-booked'; });
  var fill = document.getElementById('bkFill');
  var live = document.getElementById('bkLive');
  var bookedCard = document.getElementById('bk-booked');
  var host = document.getElementById('bkCal');
  var wait = document.getElementById('bkCalWait');
  var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var reached = 0, booked = false, queued = false;

  // ---- the tracker: every step up to the furthest card seen is ticked; Booked! waits for a booking
  function paint() {
    var top = booked ? 4 : reached;
    steps.forEach(function (li, i) {
      li.classList.toggle('is-done', i <= top);
      li.classList.toggle('is-now', i === top);
      var b = li.querySelector('button');
      if (i === top) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
    });
    fill.style.width = (top / 4 * 100) + '%';
  }
  function measure() {
    queued = false;
    if (booked) return;
    var line = track.getBoundingClientRect().bottom + window.innerHeight * 0.25, next = reached;
    secs.forEach(function (s, i) { if (s.getBoundingClientRect().top <= line && i > next) next = i; });
    if (next !== reached) { reached = next; paint(); }
  }
  function schedule() { if (!queued) { queued = true; window.requestAnimationFrame(measure); } }
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);

  // a step is a link to its card
  track.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('button[data-go]') : null;
    if (!b || (b.hasAttribute('data-booked') && !booked)) return;
    var target = document.getElementById(b.getAttribute('data-go'));
    if (!target) return;
    if (target.id === 'bk-schedule') startCalendar();
    target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  });

  // ---- the calendar
  var started = false;
  function fail() {
    if (!wait) return;
    wait.hidden = false;
    wait.innerHTML = 'The calendar did not load. <a href="' + host.getAttribute('data-url') + '" target="_blank" rel="noopener">Open it in a new tab</a>.';
  }
  function loadWidget() {
    return new Promise(function (resolve, reject) {
      if (window.Calendly) return resolve();
      var s = document.createElement('script');
      s.src = 'https://assets.calendly.com/assets/external/widget.js';
      s.async = true;
      s.onload = function () { window.Calendly ? resolve() : reject(new Error('no Calendly')); };
      s.onerror = function () { reject(new Error('script')); };
      document.head.appendChild(s);
    });
  }
  function whoIsHere() {
    return fetch('/api/auth/me', { credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { return (j && j.user && typeof j.user.email === 'string') ? j.user.email : ''; })
      .catch(function () { return ''; });
  }
  function startCalendar() {
    if (started || !host) return;
    started = true;
    Promise.all([loadWidget(), whoIsHere()]).then(function (r) {
      // the page's own colours, and no cookie banner inside the calendar (this page has its own consent line)
      var url = host.getAttribute('data-url') + '?hide_gdpr_banner=1&background_color=ffffff&text_color=2a2a2a&primary_color=2a2a2a';
      window.Calendly.initInlineWidget({ url: url, parentElement: host, prefill: r[1] ? { email: r[1] } : {}, utm: { utmSource: 'lawdb.ai', utmMedium: 'book-a-call' } });
      if (wait) wait.hidden = true;
    }).catch(fail);
    window.setTimeout(function () { if (!host.querySelector('iframe')) fail(); }, 15000);
  }
  var scheduleCard = document.getElementById('bk-schedule');
  if (scheduleCard && 'IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (list) {
      if (list.some(function (x) { return x.isIntersecting; })) { io.disconnect(); startCalendar(); }
    }, { rootMargin: '900px 0px' });
    io.observe(scheduleCard);
  } else {
    startCalendar();
  }

  // ---- a booking: Calendly posts a message to the page when the invitee confirms
  function onBooked() {
    if (booked) return;
    booked = true;
    reached = 4;
    if (bookedCard) bookedCard.hidden = false;
    var b = track.querySelector('[data-booked]');
    if (b) b.setAttribute('aria-disabled', 'false');
    paint();
    if (live) live.textContent = 'You are booked. Check your email for the invite and the meeting details.';
  }
  window.addEventListener('message', function (e) {
    if (e.origin !== CAL_ORIGIN) return;
    var d = e.data;
    if (d && typeof d.event === 'string' && d.event === 'calendly.event_scheduled') onBooked();
  });

  paint();
  measure();
})();
