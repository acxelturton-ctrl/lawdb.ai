/* LawDB map: Google-Maps-style results view (bottom sheet on phones, list panel on desktop).
   Loaded after the page's own script. It takes over ensureMap / applyMapTheme / renderMap /
   focusFirmOnMap and rebuilds the results layout around the existing `firms`, `showResults`
   and filter state, so every page that has the Find Your Lawyer results can share it. */
(function(){
  'use strict';
  if(typeof maplibregl === 'undefined' || typeof ensureMap !== 'function' || typeof showResults !== 'function') return;

  var SRC = (document.currentScript && document.currentScript.getAttribute('src')) || 'lawdb-map.js';
  var ROOT = SRC.replace(/lawdb-map\.js.*$/, '');
  var REDUCED = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var MQ = window.matchMedia('(max-width: 899px)');
  function isMobile(){ return MQ.matches; }

  /* ------------------------------------------------------------ helpers */
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  function $(id){ return document.getElementById(id); }
  function km(a, b, c, d){
    var R = 6371, t = Math.PI / 180, dLa = (c - a) * t, dLo = (d - b) * t;
    var x = Math.sin(dLa/2) * Math.sin(dLa/2) + Math.cos(a*t) * Math.cos(c*t) * Math.sin(dLo/2) * Math.sin(dLo/2);
    return 2 * R * Math.asin(Math.sqrt(x));
  }
  // map-style.js: loaded once, from the same folder as this script; the map still draws (plain style) if it cannot be loaded
  var styleLoad = null;
  function styleScript(){
    if(window.LawdbMapStyle) return Promise.resolve();
    if(!styleLoad) styleLoad = new Promise(function(res){
      var s = document.createElement('script'); s.src = ROOT + 'map-style.js?v=2'; s.onload = s.onerror = function(){ res(); }; document.head.appendChild(s);
    });
    return styleLoad;
  }
  // distances are worked out in km and shown in miles
  function fmtMi(d){ var m = d / 1.609344; return m < 0.1 ? 'under 0.1 mi' : (m < 10 ? m.toFixed(1) : Math.round(m)) + ' mi'; }

  var LAWYERS = {
    traffic: 'Traffic ticket lawyers', criminal: 'Criminal defense lawyers', family: 'Family lawyers',
    injury: 'Personal injury lawyers', realestate: 'Real estate lawyers', wills: 'Wills & estates lawyers',
    business: 'Business lawyers', employment: 'Employment lawyers', immigration: 'Immigration lawyers', litigation: 'Litigation lawyers'
  };
  var AREA = {
    traffic: 'Traffic', criminal: 'Criminal defense', family: 'Family law', injury: 'Personal injury', realestate: 'Real estate',
    wills: 'Wills & estates', business: 'Business law', employment: 'Employment', immigration: 'Immigration', litigation: 'Litigation'
  };
  function areaName(id, prov){
    return AREA[id] || (typeof caseLabel === 'function' ? caseLabel(id, prov) : id);
  }
  function lawyersLabel(id, prov){
    return LAWYERS[id] || ((typeof caseLabel === 'function' ? caseLabel(id, prov) : id) + ' lawyers');
  }
  function firmArea(f){
    if(selectedCase && f.caseTypes && f.caseTypes.indexOf(selectedCase) >= 0) return areaName(selectedCase, f.state);
    if(f.caseTypes && f.caseTypes.length) return areaName(f.caseTypes[0], f.state);
    return 'Law firm';
  }
  /* "near a spot" (find-lawyers page only): the firms closest to a town with no firm of its own, or to the person: { lat, lng, label, me } */
  function nearSel(){ return (typeof selectedNear !== 'undefined' && selectedNear) ? selectedNear : null; }
  function setNear(v){ if(typeof selectedNear !== 'undefined') selectedNear = v; }
  function placeLabel(short){
    var nr = nearSel();
    if(nr) return 'Closest to ' + (nr.me ? 'you' : nr.label);
    if(selectedCityName) return selectedCityName + ', ' + selectedState;
    if(selectedRegion && typeof REGION_LABEL !== 'undefined' && REGION_LABEL[selectedRegion]) return REGION_LABEL[selectedRegion];
    var pv = (typeof STATE_LABEL !== 'undefined' && STATE_LABEL[selectedState]) || 'the United States';
    return short ? pv : 'All of ' + pv;
  }

  /* ------------------------------------------------------------ hours */
  var hours = null, hoursP = null;
  var TZ = {"AL": "America/Chicago", "AK": "America/Anchorage", "AZ": "America/Phoenix", "AR": "America/Chicago", "CA": "America/Los_Angeles", "CO": "America/Denver", "CT": "America/New_York", "DE": "America/New_York", "DC": "America/New_York", "FL": "America/New_York", "GA": "America/New_York", "HI": "Pacific/Honolulu", "ID": "America/Boise", "IL": "America/Chicago", "IN": "America/Indiana/Indianapolis", "IA": "America/Chicago", "KS": "America/Chicago", "KY": "America/New_York", "LA": "America/Chicago", "ME": "America/New_York", "MD": "America/New_York", "MA": "America/New_York", "MI": "America/Detroit", "MN": "America/Chicago", "MS": "America/Chicago", "MO": "America/Chicago", "MT": "America/Denver", "NE": "America/Chicago", "NV": "America/Los_Angeles", "NH": "America/New_York", "NJ": "America/New_York", "NM": "America/Denver", "NY": "America/New_York", "NC": "America/New_York", "ND": "America/Chicago", "OH": "America/New_York", "OK": "America/Chicago", "OR": "America/Los_Angeles", "PA": "America/New_York", "RI": "America/New_York", "SC": "America/New_York", "SD": "America/Chicago", "TN": "America/Chicago", "TX": "America/Chicago", "UT": "America/Denver", "VT": "America/New_York", "VA": "America/New_York", "WA": "America/Los_Angeles", "WV": "America/New_York", "WI": "America/Chicago", "WY": "America/Denver"};
  var DAYN = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  function loadHours(){
    if(hoursP) return hoursP;
    hoursP = fetch(ROOT + 'firms_hours.json').then(function(r){ return r.json(); }).then(function(j){ hours = j; return j; }).catch(function(){ hours = {}; return hours; });
    return hoursP;
  }
  function nowIn(tz){
    try {
      var parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', hour: 'numeric', minute: 'numeric', hour12: false }).formatToParts(new Date());
      var o = {}; parts.forEach(function(p){ o[p.type] = p.value; });
      return { d: { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 }[o.weekday], m: (+o.hour % 24) * 60 + (+o.minute) };
    } catch(e){ var n = new Date(); return { d: n.getDay() || 7, m: n.getHours() * 60 + n.getMinutes() }; }
  }
  function toMin(v){ if(typeof v === 'number') return v; var p = String(v).split(':'); return +p[0] * 60 + (+p[1] || 0); }
  function fmtT(v){ var t = toMin(v), h = Math.floor(t / 60) % 24, m = t % 60, ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12; return h + (m ? ':' + ('0' + m).slice(-2) : '') + ' ' + ap; }
  function openInfo(f){
    var h = hours && hours[f.slug]; if(!h) return null;
    var n = nowIn(TZ[f.state] || 'America/New_York'), today = h[n.d] || [], i, r;
    for(i = 0; i < today.length; i++){ r = today[i]; if(n.m >= toMin(r[0]) && n.m < toMin(r[1])) return { open: true, text: 'Closes ' + fmtT(r[1]) }; }
    for(i = 0; i < today.length; i++){ r = today[i]; if(toMin(r[0]) > n.m) return { open: false, text: 'Opens ' + fmtT(r[0]) }; }
    for(i = 1; i <= 7; i++){
      var nd = ((n.d - 1 + i) % 7) + 1;
      if(h[nd] && h[nd].length) return { open: false, text: 'Opens ' + (i === 1 ? 'tomorrow' : DAYN[nd]) + ' ' + fmtT(h[nd][0][0]) };
    }
    return { open: false, text: 'Closed' };
  }

  /* ------------------------------------------------------------ state */
  var base = [], view = [];
  var PER = 10, page = 1, viewSig = '', lastSlots = 0;
  var F = { feat: false, top: false, rev: false, open: false, sort: 'rec' };
  /* Booking and ways to pay: /api/openings says which firms have call times open and how each firm says clients can pay (only what the firm itself ticked).
     The first chip asks "How would you like to pay?"; firms that offer it are listed first and nobody is hidden, because most firms have not said. */
  var PAYS = [['free', 'Free first call', 'Talk to a lawyer before you pay anything'], ['aid', 'Legal aid', 'You have low income and may qualify'], ['win', 'Only if I win', 'Mostly injury cases'],
    ['flat', 'Flat fee', 'One price, agreed before you start'], ['plan', 'Payment plan', 'Spread the cost over a few months'], ['regular', 'I can pay a regular rate', 'Show me every firm'], ['unsure', 'I\u2019m not sure yet', 'Show me every firm']];
  var PAY_SAID = { free: 'Free first call', aid: 'Legal aid', win: 'Only pay if you win', flat: 'Flat fee', plan: 'Payment plan' };
  var openOf = {}, paysOf = {}, sayOf = {}, knowOf = {}, extra = null, payWant = '', payYes = 0;
  function loadExtra(){
    return extra || (extra = fetch('/api/openings').then(function(r){ return r.ok ? r.json() : {}; }).then(function(d){ openOf = d.firms || {}; paysOf = d.pay || {}; sayOf = d.say || {}; knowOf = d.know || {}; }).catch(function(){}));
  }
  function paysFor(f){ return paysOf[f.slug] || []; }
  function payFirst(v){
    var yes = v.filter(function(f){ return paysFor(f).indexOf(F.pay) >= 0; });
    payYes = yes.length;
    return featFirst(yes).concat(featFirst(v.filter(function(f){ return yes.indexOf(f) < 0; })));
  }
  function wantPay(k){
    payWant = PAYS.some(function(p){ return p[0] === k; }) ? k : '';
    F.pay = PAY_SAID[payWant] ? payWant : '';
    try { if(payWant) sessionStorage.setItem('lw_pay', payWant); else sessionStorage.removeItem('lw_pay'); } catch(e){}
  }
  (function(){ var k = ''; try { k = new URLSearchParams(location.search).get('pay') || sessionStorage.getItem('lw_pay') || ''; } catch(e){} if(k) wantPay(k); })();
  function askPay(){
    var d = document.createElement('dialog'); d.className = 'gm-pay'; d.setAttribute('aria-label', 'How would you like to pay?');
    d.innerHTML = '<div class="gm-pay-top"><b>How would you like to pay?</b><button type="button" data-shut aria-label="Close">&times;</button></div>' + PAYS.map(function(p){
      return '<button type="button" class="gm-pay-o' + (p[0] === payWant ? ' on' : '') + '" data-pay="' + p[0] + '"><b>' + esc(p[1]) + '</b><small>' + esc(p[2]) + '</small></button>';
    }).join('') + (payWant ? '<button type="button" class="gm-pay-clear" data-pay="">Clear my choice</button>' : '');
    function shut(){ d.close(); d.remove(); }
    d.addEventListener('click', function(e){
      if(e.target === d || e.target.closest('[data-shut]')) return shut();
      var b = e.target.closest('[data-pay]'); if(!b) return;
      wantPay(b.dataset.pay); shut(); areaB = null; hideArea(); viewSig = '';
      loadExtra().then(function(){ apply(false); scrollEl.scrollTop = 0; });
    });
    document.body.appendChild(d); d.showModal();
  }
  function dayText(iso, tz, o){ o.timeZone = tz; try { return new Intl.DateTimeFormat('en-US', o).format(new Date(iso)); } catch(e){ return ''; } }
  function openHtml(f, prof){
    var c = openOf[f.slug]; if(!c) return '';
    return '<div class="gm-open"><span>Next call: <b>' + esc(dayText(c.n, c.z, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })) + '</b></span><div class="gm-days">' + c.d.map(function(d){
      return '<a href="' + esc(prof + '#book=' + d[0]) + '">' + esc(dayText(d[0] + 'T12:00:00Z', 'UTC', { weekday: 'short', month: 'short', day: 'numeric' })) + '<small>' + d[1] + (d[1] === 1 ? ' time' : ' times') + '</small></a>';
    }).join('') + '</div></div>';
  }
  var areaB = null, sel = null, userPos = null, mapOK = false, userMoved = false, sheetState = 'peek', nearOrigin = false;
  var app, panel, scrollEl, listEl, selEl, mapWrap, areaBtn, locBtn;

  /* ------------------------------------------------------------ icons */
  var IC = {
    search: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#5f5f5f" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>',
    x: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#5f5f5f" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    call: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/></svg>',
    dir: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M3 11l19-9-9 19-2-8-8-2z"/></svg>',
    web: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18"/></svg>',
    prof: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h6"/></svg>',
    share: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12v7a1 1 0 001 1h14a1 1 0 001-1v-7"/><path d="M16 6l-4-4-4 4"/><path d="M12 2v13"/></svg>',
    chev: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>',
    back: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg>',
    prev: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
    next: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>',
    tick: '<svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 13l4 4L19 7"/></svg>',
    loc: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#2a2a2a" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="3.2"/><circle cx="12" cy="12" r="7.5"/><path d="M12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3"/></svg>',
    redo: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.6-6.4"/><path d="M21 3v6h-6"/></svg>',
    pinS: '<svg class="gm-pin" width="14" height="14" viewBox="0 0 24 24" fill="#e2bd6a" aria-hidden="true"><path d="M12 22s-7-6.4-7-12a7 7 0 0 1 14 0c0 5.6-7 12-7 12zm0-9.2a2.8 2.8 0 1 0 0-5.6 2.8 2.8 0 0 0 0 5.6z"/></svg>',
    pinG: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#c9a050" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.4"/></svg>',
    sliders: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></svg>',
    plus: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#2a2a2a" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    minus: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#2a2a2a" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14"/></svg>',
    clock: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    go: '<svg class="gm-go" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>'
  };

  /* ------------------------------------------------------------ item markup */
  function initials(name){
    var w = String(name || '').replace(/[^A-Za-zÀ-ſ ]/g, ' ').split(/\s+/).filter(function(x){ return x && !/^(the|and|of|law|llp)$/i.test(x); });
    return ((w[0] || name || '?').charAt(0) + ((w[1] || '').charAt(0))).toUpperCase();
  }
  function thumb(f){
    // the firm's own logo sits on its initials, so a logo that cannot load leaves the initials, never a broken-image icon;
    // lawdb.ai stores logos as full web addresses, so only a plain path gets the site root put in front
    var lu = f.logoUrl || (f.type === 'logo' && f.src ? (/^(https?:|\/)/.test(f.src) ? f.src : ROOT + f.src) : '');
    if(lu){
      return '<div class="gm-i-thumb mono">' + esc(initials(f.name)) +
        '<img src="' + esc(lu) + '" alt="' + esc(f.name) + ' logo" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()" style="background:' + (f.dark ? '#2a2a2a' : '#fff') + '"></div>';
    }
    return '<div class="gm-i-thumb mono">' + esc(initials(f.name)) + '</div>';
  }
  function itemHtml(f, detail){
    var oi = openInfo(f), dist = userPos ? ' · ' + fmtMi(km(userPos.lat, userPos.lng, f.lat, f.lng)) : '';
    var pct = Math.max(0, Math.min(100, (f.rating || 0) / 5 * 100));
    var prof = ROOT + (f.handle || f.slug), slots = openHtml(f, prof), said = paysFor(f), know = knowOf[f.slug] || [], say = detail ? null : sayOf[f.slug];
    return '<article class="gm-item' + (f.featured ? ' is-feat' : '') + (sel && sel.slug === f.slug && !detail ? ' is-sel' : '') + '" data-slug="' + esc(f.slug) + '">' +
      thumb(f) +
      '<div class="gm-i-main">' +
        (f.featured ? '<span class="gm-i-badge"><i>' + IC.tick + '</i>Featured</span>' : '') +
        '<h3 class="gm-i-name"><a href="' + esc(prof) + '">' + esc(f.name) + '</a></h3>' +
        (f.rating > 0 ? '<div class="gm-i-rate"><b>' + f.rating.toFixed(1) + '</b><span class="gm-stars" style="--p:' + pct + '%" aria-hidden="true">★★★★★</span><span>(' + f.count + ')</span></div>' : '') +
        '<div class="gm-i-meta">' + esc(firmArea(f)) + ' · ' + esc(f.city) + dist + '</div>' +
        (f.address ? '<div class="gm-i-addr">' + IC.pinS + '<span>' + esc(f.address) + '</span></div>' : '') +
        (oi ? '<div class="gm-i-hours"><span class="' + (oi.open ? 'o' : 'c') + '">' + (oi.open ? 'Open' : 'Closed') + '</span> · ' + esc(oi.text) + '</div>' : '') +
        (said.length || know.length ? '<div class="gm-i-pay">' + said.map(function(k){ return '<span' + (k === F.pay ? ' class="on"' : '') + '>' + esc(PAY_SAID[k]) + '</span>'; }).join('') + know.map(function(k){ return '<span>' + esc(k) + '</span>'; }).join('') + '</div>' : '') +
      '</div>' + (detail ? '' : IC.go) +
      // a client's words, on a Featured firm's card (src/lib/card-facts.js): one the firm publishes on its own website, and it says so
      (say ? '<div class="gm-i-say"><small>A client, on the firm\u2019s website</small><p>\u201c' + esc(say.t) + '\u201d' + (say.a ? ' <span>' + esc(say.a) + '</span>' : '') + ' <a href="' + esc(prof) + '#cmH" aria-label="Read more comments about ' + esc(f.name) + '">See more</a></p></div>' : '') + slots +
      (slots && !detail ? '</article>' : '<div class="gm-i-acts">' +
        (f.phone ? '<a class="gm-act pri" href="tel:' + esc(f.phone) + '">' + IC.call + 'Call</a>' : '') +
        '<a class="gm-act" href="' + esc(f.dirUrl) + '" target="_blank" rel="noopener">' + IC.dir + 'Directions</a>' +
        (f.website ? '<a class="gm-act" href="' + esc(f.website) + '" target="_blank" rel="' + (f.featured ? 'noopener sponsored' : 'noopener nofollow') + '">' + IC.web + 'Website</a>' : '') +
      '</div></article>');
  }
  /* the firm's Featured lawyers (f.fl, from /firms_data.json): each has a pin of their own and a page of their own */
  function lawyersHtml(f){
    if(!f.fl || !f.fl.length) return '';
    return '<div class="gm-sel-lawyers"><b>Featured lawyers</b>' + f.fl.map(function(l){ return '<a href="' + esc(ROOT + (l.a || l.s.replace(/-/g, ''))) + '">' + esc(l.n) + '</a>'; }).join('') + '</div>';
  }
  /* The firm sheet (13 December 2026, the owner, after Google Maps: tap a pin, swipe up): the card and its buttons on top (that is what peeks), then tabs: Overview (about,
     hours, contact, areas of law), Lawyers (the firm's Featured lawyers, only when there are some) and Reviews (the Google rating and a link to the reviews). On a phone a bar
     with Call, Directions and Request a consultation stays along the bottom once the sheet is open. */
  var selTab = 'ov';
  var DAYF = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  // The Overview's sections are closed until tapped (the owner, 13 December 2026: "I don't want all of them to be expanded like that, I want to click to expand them"). Each shows a
  // one-line peek and opens to the full thing; what was opened is remembered while the page stays open, so it does not shut again on the next firm.
  var accOpen = {};
  function acc(key, title, peek, body){
    return '<details class="gm-acc" data-acc="' + key + '"' + (accOpen[key] ? ' open' : '') + '><summary><span class="gm-acc-h"><b>' + esc(title) + '</b>' + (peek ? '<small>' + esc(peek) + '</small>' : '') + '</span>' + IC.chev + '</summary><div class="gm-acc-b">' + body + '</div></details>';
  }
  var DAY3 = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  // "Mon–Fri 9 AM – 5 PM · Sat 10 AM – 2 PM": the days that share hours are joined, closed days are left out
  function hoursPeek(h){
    var segs = [], cur = null, d, r, key;
    for(d = 1; d <= 7; d++){
      r = h[d] || [];
      key = r.length ? r.map(function(x){ return fmtT(x[0]) + ' – ' + fmtT(x[1]); }).join(', ') : '';
      if(key && cur && cur.key === key && cur.to === d - 1) cur.to = d;
      else { cur = key ? { from: d, to: d, key: key } : null; if(cur) segs.push(cur); }
    }
    if(!segs.length) return 'Closed all week';
    var out = segs.slice(0, 2).map(function(g){
      var days = g.from === g.to ? DAY3[g.from] : g.to - g.from === 1 ? DAY3[g.from] + ' & ' + DAY3[g.to] : DAY3[g.from] + '–' + DAY3[g.to];
      return days + ' ' + g.key;
    }).join(' · ');
    return segs.length > 2 ? out + ' · more' : out;
  }
  /* Hours: the week, with today marked. The card above the tabs already says "Open" or "Closed" and when it changes, so the sheet only adds what the card cannot: every day. */
  function hoursHtml(f){
    var h = hours && hours[f.slug];
    if(!h || !openInfo(f)) return '<p class="gm-muted gm-nohrs">Hours are not listed. Please call to confirm.</p>';
    var today = nowIn(TZ[f.state] || 'America/New_York').d, rows = '';
    for(var d = 1; d <= 7; d++){
      var r = h[d] || [];
      rows += '<li' + (d === today ? ' class="now" aria-current="date"' : '') + '><span>' + DAYF[d] + (d === today ? ' <i>Today</i>' : '') + '</span><span>' + (r.length ? r.map(function(x){ return fmtT(x[0]) + ' – ' + fmtT(x[1]); }).join(', ') : 'Closed') + '</span></li>';
    }
    return '<div class="gm-hrs"><ul>' + rows + '</ul><p class="gm-muted">Hours are as published online. Please call to confirm.</p></div>';
  }
  /* Nearby firms to compare with: the nearest ones that also handle this firm's main area of law (within 40 km), up to three: Featured firms first (they carry the Featured label), then the nearest.
     With fewer than two of the same kind, the nearest firms of any kind within 15 km. */
  function nearbyFirms(f){
    var main = (f.caseTypes || [])[0], same = [], any = [], i, g, d;
    for(i = 0; i < base.length; i++){
      g = base[i]; if(g.slug === f.slug || !isFinite(g.lat) || !isFinite(g.lng)) continue;
      d = km(f.lat, f.lng, g.lat, g.lng); if(d > 40) continue;
      if(main && (g.caseTypes || []).indexOf(main) >= 0) same.push({ g: g, d: d });
      if(d <= 15) any.push({ g: g, d: d });
    }
    var byD = function(a, b){ return (b.g.featured ? 1 : 0) - (a.g.featured ? 1 : 0) || a.d - b.d; };
    if(same.length >= 2) return { title: 'Other ' + areaName(main, f.state).toLowerCase() + ' firms nearby', list: same.sort(byD).slice(0, 3) };
    return any.length ? { title: 'Other firms nearby', list: any.sort(byD).slice(0, 3) } : null;
  }
  // under 150 m it just says they share the block
  function fmtNear(d){ return d < 0.15 ? 'Same block' : fmtMi(d) + ' away'; }
  function nearbyHtml(f){
    var n = nearbyFirms(f); if(!n) return '';
    var far = Math.max.apply(null, n.list.map(function(x){ return x.d; })), peek = n.list.length + (n.list.length === 1 ? ' firm' : ' firms') + ' within ' + (far < 1.6 ? 'a mile' : fmtMi(far));
    return acc('near', n.title, peek, '<div class="gm-nbs">' + n.list.map(function(x){
      var g = x.g, pct = Math.max(0, Math.min(100, (g.rating || 0) / 5 * 100));
      return '<button type="button" class="gm-nb" data-pick="' + esc(g.slug) + '">' + thumb(g).replace('gm-i-thumb', 'gm-nb-thumb gm-i-thumb') +
        '<span class="gm-nb-t"><b>' + esc(g.name) + '</b>' +
        '<small>' + (g.rating > 0 ? '<i class="gm-nb-r">' + g.rating.toFixed(1) + '</i><span class="gm-stars" style="--p:' + pct + '%" aria-hidden="true">★★★★★</span> (' + g.count + ') · ' : '') + fmtNear(x.d) + (g.featured ? ' · <em>Featured</em>' : '') + '</small></span>' + IC.go + '</button>';
    }).join('') + '</div>');
  }
  /* The Overview shows what the card above the tabs does not already say. The card has the name, rating, main area and city, the full address, open or closed, and the Call, Directions
     and Website buttons, so none of those are repeated here (the owner, 13 December 2026: "it's very similar information"). What it adds: every area of law, the week's hours, and
     nearby firms to compare with. */
  function overviewHtml(f){
    var prof = ROOT + (f.handle || f.slug), names = (f.caseTypes || []).slice(0, 8).map(function(c){ return areaName(c, f.state); });
    var tags = names.map(function(n){ return '<span>' + esc(n) + '</span>'; }).join(''), h = hours && hours[f.slug];
    return (tags ? acc('areas', 'Areas of law', names.join(' · '), '<div class="gm-sel-tags">' + tags + '</div>') : '') +
      acc('hours', 'Hours', h && openInfo(f) ? hoursPeek(h) : 'Not listed', hoursHtml(f)) +
      nearbyHtml(f) +
      '<div class="gm-ov-acts"><a class="gm-act pri gm-ov-req" href="' + esc(prof + '#contact') + '">Request a consultation</a><a class="gm-act" href="' + esc(prof) + '">' + IC.prof + 'View full profile</a>' +
        '<button type="button" class="gm-act" data-share="' + esc(prof) + '" data-name="' + esc(f.name) + '">' + IC.share + '<span>Share</span></button></div>';
  }
  function lawyersPane(f){
    return '<div class="gm-lws">' + f.fl.map(function(l){
      return '<a class="gm-lw" href="' + esc(ROOT + (l.a || l.s.replace(/-/g, ''))) + '"><span class="gm-lw-i">' + esc(initials(l.n)) + '</span><span><b>' + esc(l.n) + '</b><small>Featured lawyer</small></span>' + IC.go + '</a>';
    }).join('') + '</div>';
  }
  function reviewsPane(f){
    var pct = Math.max(0, Math.min(100, (f.rating || 0) / 5 * 100));
    return '<div class="gm-rv"><div class="gm-rv-big"><b>' + f.rating.toFixed(1) + '</b><span class="gm-stars" style="--p:' + pct + '%" aria-hidden="true">★★★★★</span><small>' + f.count + ' Google review' + (f.count === 1 ? '' : 's') + '</small></div>' +
      '<p class="gm-muted">The rating and the number of reviews are from Google.</p>' +
      (f.mapsUrl ? '<a class="gm-act" href="' + esc(f.mapsUrl) + '" target="_blank" rel="noopener">Read the reviews on Google</a>' : '') + '</div>';
  }
  function detailHtml(f){
    var prof = ROOT + (f.handle || f.slug), lw = !!(f.fl && f.fl.length);
    var tabs = [['ov', 'Overview']].concat(lw ? [['lw', 'Lawyers']] : [], f.rating > 0 ? [['rv', 'Reviews']] : []); // no Reviews tab while Google ratings are switched off
    if(!tabs.some(function(t){ return t[0] === selTab; })) selTab = 'ov';
    return '<div class="gm-sel-top"><div class="gm-sel-bar"><button class="gm-sel-back" type="button" data-back>' + IC.back + 'All results</button></div>' + itemHtml(f, true) + '</div>' +
      '<div class="gm-tabs" role="tablist" aria-label="About this firm">' + tabs.map(function(t){
        return '<button type="button" role="tab" class="gm-tab' + (t[0] === selTab ? ' on' : '') + '" data-tab="' + t[0] + '" aria-selected="' + (t[0] === selTab) + '">' + t[1] + '</button>';
      }).join('') + '</div>' +
      '<section class="gm-pane" data-pane="ov"' + (selTab === 'ov' ? '' : ' hidden') + '>' + overviewHtml(f) + '</section>' +
      (lw ? '<section class="gm-pane" data-pane="lw"' + (selTab === 'lw' ? '' : ' hidden') + '>' + lawyersPane(f) + '</section>' : '') +
      '<section class="gm-pane" data-pane="rv"' + (selTab === 'rv' ? '' : ' hidden') + '>' + reviewsPane(f) + '</section>' +
      '<div class="gm-actbar">' + (f.phone ? '<a class="gm-act pri" href="tel:' + esc(f.phone) + '">' + IC.call + 'Call</a>' : '') +
        '<a class="gm-act" href="' + esc(f.dirUrl) + '" target="_blank" rel="noopener">' + IC.dir + 'Directions</a>' +
        '<a class="gm-act' + (f.phone ? '' : ' pri') + '" href="' + esc(prof + '#contact') + '">Request consultation</a></div>';
  }
  /* Share: the phone's own share sheet where there is one, otherwise the link is copied. The address shared is the firm's page on LawDB, nothing about the person sharing. */
  function shareFirm(btn){
    var url = new URL(btn.dataset.share, location.href).href, name = btn.dataset.name || 'Law firm', lab = btn.querySelector('span');
    var done = function(t){ if(lab){ var old = lab.textContent; lab.textContent = t; setTimeout(function(){ lab.textContent = old; }, 1800); } };
    if(navigator.share){ navigator.share({ title: name + ' on LawDB', url: url }).catch(function(){}); return; }
    if(navigator.clipboard && navigator.clipboard.writeText){ navigator.clipboard.writeText(url).then(function(){ done('Link copied'); }, function(){ done('Copy the address bar'); }); }
    else done('Copy the address bar');
  }
  function syncTabs(){
    var ts = selEl.querySelectorAll('[data-tab]'), ps = selEl.querySelectorAll('[data-pane]'), i;
    for(i = 0; i < ts.length; i++){ var on = ts[i].dataset.tab === selTab; ts[i].classList.toggle('on', on); ts[i].setAttribute('aria-selected', on ? 'true' : 'false'); }
    for(i = 0; i < ps.length; i++) ps[i].hidden = ps[i].dataset.pane !== selTab;
  }

  /* ------------------------------------------------------------ filtering */
  function inB(f){ return f.lng >= areaB.getWest() && f.lng <= areaB.getEast() && f.lat >= areaB.getSouth() && f.lat <= areaB.getNorth(); }
  // Featured firms are always at the top, whatever the list is sorted by; the chosen order applies inside each group (as on lawdb.ca)
  function featFirst(v){ return v.filter(function(f){ return f.featured; }).concat(v.filter(function(f){ return !f.featured; })); }
  function computeView(){
    var v = base.filter(function(f){
      if(F.feat && !f.featured) return false;
      if(F.top && !(f.rating >= 4.5)) return false;
      if(F.rev && !(f.count >= 40)) return false;
      if(F.open){ var oi = openInfo(f); if(!oi || !oi.open) return false; }
      if(areaB && !inB(f)) return false;
      return true;
    });
    if(F.sort === 'top') v.sort(function(a, b){ return (b.rating - a.rating) || (b.count - a.count); });
    else if(F.sort === 'rev') v.sort(function(a, b){ return b.count - a.count; });
    else if(F.sort === 'near'){
      var c = userPos || (mapOK ? { lat: map.getCenter().lat, lng: map.getCenter().lng } : null);
      if(c) v.sort(function(a, b){ return km(c.lat, c.lng, a.lat, a.lng) - km(c.lat, c.lng, b.lat, b.lng); });
    }
    view = v = F.pay ? payFirst(v) : featFirst(v);
    var sig = v.map(function(f){ return f.slug; }).join('|');
    if(sig !== viewSig){ viewSig = sig; page = 1; }
  }

  /* ------------------------------------------------------------ panel rendering */
  var SORTS = [['rec', 'Recommended'], ['top', 'Highest rated'], ['rev', 'Most reviewed'], ['near', 'Nearest']];
  function sortName(){ for(var i = 0; i < SORTS.length; i++) if(SORTS[i][0] === F.sort) return SORTS[i][1]; return 'Recommended'; }

  /* ------------------------------------------------------------ page bar */
  // A fixed number of slots (first page, last page, "..." and the pages around the current one) so the bar never changes width as you page.
  function pageItems(cur, total, slots){
    function range(a, b){ var r = []; for(var i = a; i <= b; i++) r.push(i); return r; }
    if(total <= slots) return range(1, total);
    if(cur <= slots - 3) return range(1, slots - 2).concat([0, total]);
    if(cur >= total - slots + 4) return [1, 0].concat(range(total - slots + 3, total));
    var mid = slots - 4, from = cur - Math.floor((mid - 1) / 2);
    return [1, 0].concat(range(from, from + mid - 1), [0, total]);
  }
  function pageSlots(){
    var w = listEl ? listEl.clientWidth : 0;
    return w ? Math.max(5, Math.min(10, Math.floor((w - 48) / (isMobile() ? 37 : 33)) - 2)) : 7;
  }
  function pagerHtml(pages){
    if(pages < 2) return '';
    lastSlots = pageSlots();
    var h = '<nav class="gm-pager" aria-label="Result pages">' +
      '<button type="button" class="gm-pg gm-pg-arrow" data-pg="' + (page - 1) + '" aria-label="Previous page"' + (page === 1 ? ' disabled' : '') + '>' + IC.prev + '</button>';
    pageItems(page, pages, lastSlots).forEach(function(p){
      h += p === 0 ? '<span class="gm-pg-gap" aria-hidden="true">&hellip;</span>'
        : '<button type="button" class="gm-pg gm-pg-n' + (p === page ? ' on' : '') + '" data-pg="' + p + '" aria-label="Page ' + p + '"' + (p === page ? ' aria-current="page"' : '') + '>' + p + '</button>';
    });
    return h + '<button type="button" class="gm-pg gm-pg-arrow" data-pg="' + (page + 1) + '" aria-label="Next page"' + (page === pages ? ' disabled' : '') + '>' + IC.next + '</button></nav>';
  }

  function queryText(){
    var what = selectedCase ? lawyersLabel(selectedCase, selectedState) : 'Lawyers', nr = nearSel();
    return nr ? what + ' near ' + (nr.me ? 'you' : nr.label) : what + ' in ' + placeLabel(true);
  }
  function renderQuery(){
    var q = $('gmQ'); if(!q) return;
    var t = queryText();
    if(document.activeElement !== q) q.value = t;
    q.title = t;
  }
  function renderPanel(){
    var pages = Math.max(1, Math.ceil(view.length / PER));
    if(page > pages) page = pages;
    $('gmCount').textContent = view.length + ' lawyer' + (view.length === 1 ? '' : 's') + (areaB ? ' in this area' : '');
    $('gmSub').innerHTML = (areaB ? 'Showing the current map area · <button type="button" id="gmAll">Show all</button>' : esc(placeLabel()) + (view.length && view[0].featured && !view[view.length - 1].featured ? ' · Featured first' : '')) + (pages > 1 ? ' · <span class="gm-pgno">Page ' + page + ' of ' + pages + '</span>' : '');
    $('gmSortName').textContent = sortName();
    var note = '';
    if(F.open) note = '<p class="gm-note">Only firms with listed hours are shown. Hours are as published online, so please call to confirm.</p>';
    if(F.pay && view.length) note += '<p class="gm-note">' + (payYes ? (payYes === 1 ? 'One firm here offers' : payYes + ' firms here offer') + ' this: <b>' + esc(PAY_SAID[F.pay]) + '</b>. Listed first.' : 'No firm in this list has told us it offers this yet: <b>' + esc(PAY_SAID[F.pay]) + '</b>. Ask when you call.') + '</p>';
    var html;
    if(!base.length){ html = ''; }
    else if(!view.length){
      html = '<div class="gm-empty">' + (areaB ? 'No lawyers match in this part of the map.<br>Zoom out or move the map, then search again.' : 'No lawyers match these filters.') +
        '<br><button type="button" data-reset>' + (areaB ? 'Show all in ' + esc(placeLabel()) : 'Clear filters') + '</button></div>';
    } else {
      var from = (page - 1) * PER;
      html = view.slice(from, page * PER).map(function(f, i){ return (F.pay && payYes && from + i === payYes ? '<p class="gm-note gm-rest">Other firms here. Ask them how you can pay.</p>' : '') + itemHtml(f); }).join('') + pagerHtml(pages);
    }
    listEl.innerHTML = note + html;
    var lb = $('listBody'); if(lb) lb.style.display = base.length ? 'none' : '';
    syncChips();
    if(window.lawdbLocalNews) window.lawdbLocalNews.sync(); // the news under the map follows the place and the practice area (/local-news.js)
  }
  function renderSel(){
    if(!sel){ selEl.hidden = true; selEl.innerHTML = ''; app.classList.remove('has-sel'); document.body.classList.remove('gm-has-sel'); return; }
    selEl.innerHTML = detailHtml(sel); selEl.hidden = false; app.classList.add('has-sel'); document.body.classList.add('gm-has-sel');
  }

  /* ------------------------------------------------------------ chips */
  function chipHtml(k, label, extra){ return '<button type="button" class="gm-chip" data-k="' + k + '"' + (extra || '') + '>' + label + '</button>'; }
  function buildChips(){
    var anyRated = base.some(function(f){ return f.rating > 0; });
    var h = '<button type="button" class="gm-chip gm-chip-pay" data-payask aria-haspopup="dialog">How would you like to pay?</button>' + chipHtml('feat', 'Featured') + (anyRated ? chipHtml('top', 'Top rated') + chipHtml('rev', '40+ reviews') : '') + chipHtml('open', 'Open now') + '<span class="gm-chip-sep"></span>';
    (typeof CASE_TYPES !== 'undefined' ? CASE_TYPES : []).forEach(function(c){
      h += '<button type="button" class="gm-chip" data-case="' + esc(c.id) + '">' + esc(areaName(c.id, selectedState)) + '</button>';
    });
    $('gmChips').innerHTML = h;
  }
  var shownCase, tappedCase = false;
  function syncChips(){
    var box = $('gmChips'), chips = box.querySelectorAll('.gm-chip');
    for(var i = 0; i < chips.length; i++){
      if(chips[i].hasAttribute('data-payask')){ // the question, or the answer once there is one
        var ans = PAYS.filter(function(p){ return p[0] === payWant; })[0];
        chips[i].textContent = ans ? ans[1] : 'How would you like to pay?'; chips[i].classList.toggle('on', !!ans); chips[i].setAttribute('aria-label', 'How would you like to pay?' + (ans ? ' ' + ans[1] : ''));
        continue;
      }
      var c = chips[i], on = c.dataset.k ? !!F[c.dataset.k] : (c.dataset.case === selectedCase);
      c.classList.toggle('on', on); c.setAttribute('aria-pressed', on ? 'true' : 'false');
      if(c.dataset.case) c.textContent = areaName(c.dataset.case, selectedState);
    }
    /* a practice area chosen by a link or the search box can sit off to the right: bring it into view, once per choice */
    if(selectedCase !== shownCase){
      shownCase = selectedCase;
      var act = selectedCase && box.querySelector('.gm-chip[data-case].on');
      var ask = box.querySelector('[data-payask]');
      if(act && ask && !tappedCase){ box.insertBefore(act, ask.nextSibling); box.scrollLeft = 0; } // chosen by a link or the search box: next to the question about paying, so both are in view
      else if(act){ var bx = box.getBoundingClientRect(), cr = act.getBoundingClientRect(); if(cr.right > bx.right - 30 || cr.left < bx.left) box.scrollLeft += cr.left - bx.left - 24; }
    }
  }

  /* ------------------------------------------------------------ apply + draw */
  function apply(refit){
    computeView(); renderPanel();
    if(sel && !view.some(function(f){ return f.slug === sel.slug; }) && !base.some(function(f){ return f.slug === sel.slug; })) clearSel(true);
    drawMap(refit);
  }
  function props(f, i){
    var prio = (f.featured ? 0 : 10) - (f.rating || 0) - Math.min(f.count || 0, 500) / 1000;
    return { idx: i, name: f.name, featured: f.featured ? 1 : 0, prio: prio,
      sub: (f.rating > 0 ? '★ ' + f.rating.toFixed(1) + ' (' + f.count + ') · ' : '') + firmArea(f),
      rate: f.rating > 0 ? '★ ' + f.rating.toFixed(1) + ' (' + f.count + ')' : firmArea(f) }; // rate: the one short line under a spotlight firm's name (the area while ratings are hidden)
  }
  var SPOT = 5; // how many Basic firms keep their name on the map at every zoom
  function fc(list){ return { type: 'FeatureCollection', features: list }; }
  function pt(f, p){ return { type: 'Feature', geometry: { type: 'Point', coordinates: [f.lng, f.lat] }, properties: p }; }
  function drawMap(refit){
    if(!mapOK) return;
    mapDataList = view.slice();
    var b = [], ft = [], tp = [];
    var lp = [];
    // the SPOTLIGHT: the first SPOT Basic firms of the list (Featured firms already carry their name) keep their name on the map at every zoom, the way Google Maps names its best
    // results. They leave the clustered source, so a bubble never swallows them, and they follow the list: sort by Nearest and the nearest five are named.
    var spot = {}, nSpot = 0;
    for(var q = 0; q < view.length && nSpot < SPOT; q++){ if(!view[q].featured){ spot[q] = 1; nSpot++; } }
    view.forEach(function(f, i){
      (f.featured ? ft : spot[i] ? tp : b).push(pt(f, props(f, i)));
      // each Featured lawyer of a Featured firm gets a pin of their own, standing in a row to the LEFT of the firm's pin (its name is on the right), four to a row, at the same spot: the
      // offset is in screen pixels, so it is the same at every zoom, and the firm's pin, which is drawn above them, is never covered
      if(f.featured && f.fl) f.fl.forEach(function(l, k){
        lp.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [f.lng, f.lat] }, properties: { idx: i, name: l.n, off: [-(52 + 36 * (k % 4)), -38 * Math.floor(k / 4)] } });
      });
    });
    try { map.getSource('firms').setData(fc(b)); map.getSource('firms-feat').setData(fc(ft)); map.getSource('firms-top').setData(fc(tp)); map.getSource('lawyers').setData(fc(lp)); } catch(e){}
    hideSelLabel();
    setSelSource();
    if(refit) fitView();
  }
  function pad(){
    var m = isMobile();
    return m ? { top: 50, bottom: 214 + 40, left: 40, right: 70 } : { top: 60, bottom: 60, left: 60, right: 90 };
  }
  /* Frame the person (or the town searched) and the few firms really near them. One far-off firm must not drag the view out, and a block of
     offices must not zoom the map in to rooftops: the view is at least about a kilometre across and never closer than street level. */
  function fitAround(o, list, animate){
    if(!mapOK) return;
    var ds = list.map(function(f){ return { f: f, d: km(o.lat, o.lng, f.lat, f.lng) }; }).sort(function(a, b){ return a.d - b.d; });
    var lim = ds.length ? Math.max(2, ds[0].d * 2.2 + 1.5) : 0;
    var w = o.lng, e = o.lng, s = o.lat, n = o.lat;
    ds.filter(function(x){ return x.d <= lim; }).slice(0, 6).forEach(function(x){ w = Math.min(w, x.f.lng); e = Math.max(e, x.f.lng); s = Math.min(s, x.f.lat); n = Math.max(n, x.f.lat); });
    var minLat = 0.006, minLng = minLat / Math.max(0.2, Math.cos(o.lat * Math.PI / 180));
    if(n - s < minLat){ var mla = (n + s) / 2; s = mla - minLat / 2; n = mla + minLat / 2; }
    if(e - w < minLng){ var mln = (e + w) / 2; w = mln - minLng / 2; e = mln + minLng / 2; }
    userMoved = false;
    var cam = null;
    try { cam = map.cameraForBounds([[w, s], [e, n]], { padding: pad() }); } catch(x){}
    var dur = animate && !REDUCED ? 700 : 0;
    if(!cam){ map.easeTo({ center: [o.lng, o.lat], zoom: 12, duration: dur }); return; }
    map.easeTo({ center: cam.center, zoom: Math.max(4.5, Math.min(cam.zoom, 15)), duration: dur });
  }
  // the firms within maxKm of the middle (the median position) of the list; all of them when that would leave none
  function withoutStrays(list, maxKm){
    if(list.length < 3) return list;
    var la = list.map(function(f){ return f.lat; }).sort(function(a, b){ return a - b; }), lo = list.map(function(f){ return f.lng; }).sort(function(a, b){ return a - b; });
    var m = list.length >> 1, mLat = la[m], mLng = lo[m];
    var near = list.filter(function(f){ return km(mLat, mLng, f.lat, f.lng) <= maxKm; });
    return near.length ? near : list;
  }
  function fitView(pts){
    if(!mapOK) return;
    if(nearOrigin && userPos && !pts){ fitAround(userPos, view, false); return; }
    pts = pts || view;
    if(!pts.length) return;
    if(pts.length === 1){ map.jumpTo({ center: [pts[0].lng, pts[0].lat], zoom: 13 }); return; }
    var cityPts = selectedCityName ? pts.filter(function(f){ return f.city === selectedCityName; }) : [];
    var regionPts = selectedRegion ? pts.filter(function(f){ return f.region === selectedRegion; }) : [];
    var use = cityPts.length ? cityPts : (regionPts.length ? regionPts : pts);
    // One pin in the wrong place (a firm saved with another city's coordinates) must not decide where the page opens. Zooming to a city or a region ignores any pin far from the middle of the others
    // (40 km for a city, 100 km for a region); a whole state or the whole country is left alone.
    if(cityPts.length || regionPts.length) use = withoutStrays(use, cityPts.length ? 40 : 100);
    var w = Infinity, e = -Infinity, s = Infinity, n = -Infinity;
    use.forEach(function(f){ w = Math.min(w, f.lng); e = Math.max(e, f.lng); s = Math.min(s, f.lat); n = Math.max(n, f.lat); });
    userMoved = false;
    map.fitBounds([[w, s], [e, n]], { padding: pad(), maxZoom: cityPts.length ? 14 : 12, duration: 450 });
  }
  function setSelSource(){
    if(!mapOK) return;
    try {
      var s = map.getSource('firm-sel');
      var pr = sel ? props(sel, -1) : null; if(pr) pr.featured = sel.featured ? 1 : 0;
      s.setData(sel ? fc([pt(sel, pr)]) : fc([]));
    } catch(e){}
    hideSelLabel();
  }

  /* ------------------------------------------------------------ selection */
  function select(f, fromMap){
    if(!sel || sel.slug !== f.slug) selTab = 'ov';
    sel = f; renderSel(); setSelSource();
    var vi = view.indexOf(f);
    if(vi >= 0 && Math.floor(vi / PER) + 1 !== page){ page = Math.floor(vi / PER) + 1; renderPanel(); }
    var items = listEl.querySelectorAll('.gm-item');
    for(var i = 0; i < items.length; i++) items[i].classList.toggle('is-sel', items[i].dataset.slug === f.slug);
    scrollEl.scrollTop = 0;
    if(isMobile()) setState('sel');
    if(mapOK){
      var off = isMobile() ? [0, -Math.round(Math.max(120, (selTopH() + 26) / 2))] : [0, 0];
      var opts = { center: [f.lng, f.lat], zoom: Math.max(map.getZoom(), 13), offset: off, duration: REDUCED ? 0 : 500 };
      userMoved = false; map.easeTo(opts);
    }
    hideArea();
  }
  function clearSel(silent){
    if(!sel) return;
    sel = null; renderSel(); setSelSource();
    var items = listEl.querySelectorAll('.gm-item.is-sel');
    for(var i = 0; i < items.length; i++) items[i].classList.remove('is-sel');
    if(!silent && isMobile()) setState('peek');
  }

  /* ------------------------------------------------------------ bottom sheet (phones) */
  var curTy = 0;
  // what peeks above the bottom of the screen when a firm is picked: the card and its buttons (the tabs and the rest are below the fold until the sheet is pulled up)
  function selTopH(){ var t = selEl.querySelector('.gm-sel-top'); return (t ? t.offsetHeight : selEl.offsetHeight) + 0; }
  function snaps(){
    var H = panel.offsetHeight, A = app.clientHeight;
    var selVis = 26 + (selEl.hidden ? 0 : selTopH()) + 6;
    return { full: 0, half: Math.max(0, H - Math.round(A * 0.5)), peek: Math.max(0, H - 214), sel: Math.max(0, H - selVis) };
  }
  function setTy(ty, animate){
    var H = panel.offsetHeight;
    curTy = ty;
    panel.classList.toggle('anim', !!animate && !REDUCED);
    panel.style.setProperty('--gm-ty', ty + 'px');
    app.style.setProperty('--gm-vis', Math.max(0, H - ty) + 'px');
  }
  function setState(name, instant){
    sheetState = name;
    app.dataset.state = name; panel.dataset.state = name;
    /* fully open on a phone: the heading steps aside so the list gets the screen */
    var wide = isMobile() && name === 'full';
    if(document.body.classList.contains('gm-full') !== wide){ document.body.classList.toggle('gm-full', wide); if(wide) window.scrollTo(0, 0); sizeApp(true); }
    if(!isMobile()){ panel.style.removeProperty('--gm-ty'); return; }
    var S = snaps();
    setTy(S[name] != null ? S[name] : S.peek, !instant);
  }
  function setupSheet(){
    var drag = null;
    panel.addEventListener('touchstart', function(e){
      if(!isMobile() || e.touches.length !== 1) return;
      if(sheetState === 'full' && scrollEl.contains(e.target)) return;
      var t = e.touches[0];
      drag = { y0: t.clientY, ty0: curTy, moving: false, ly: t.clientY, lt: Date.now(), v: 0 };
    }, { passive: true });
    panel.addEventListener('touchmove', function(e){
      if(!drag) return;
      var y = e.touches[0].clientY, dy = y - drag.y0;
      if(!drag.moving){ if(Math.abs(dy) < 8) return; drag.moving = true; panel.classList.remove('anim'); }
      if(e.cancelable) e.preventDefault();
      var S = snaps(), lo = 0, hi = sheetState === 'sel' ? S.sel + 90 : S.peek;
      var ty = Math.min(hi, Math.max(lo, drag.ty0 + dy));
      var now = Date.now(), dt = Math.max(1, now - drag.lt);
      drag.v = (y - drag.ly) / dt; drag.ly = y; drag.lt = now;
      setTy(ty, false);
    }, { passive: false });
    function end(){
      if(!drag) return;
      var d = drag; drag = null;
      if(!d.moving) return;
      var S = snaps(), proj = curTy + d.v * 220;
      var names = sel ? ['sel', 'full'] : ['peek', 'half', 'full'];
      if(sel && proj > S.sel + 70){ clearSel(); return; }
      var best = names[0], bd = 1e9;
      names.forEach(function(nm){ var dd = Math.abs(S[nm] - proj); if(dd < bd){ bd = dd; best = nm; } });
      setState(best);
    }
    panel.addEventListener('touchend', end);
    panel.addEventListener('touchcancel', end);
    $('gmGrab').addEventListener('click', function(){
      if(!isMobile()) return;
      var order = sel ? ['sel', 'full'] : ['peek', 'half', 'full'];
      var i = order.indexOf(sheetState);
      setState(order[(i + 1) % order.length]);
    });
  }

  /* ------------------------------------------------------------ search-this-area pill */
  function showArea(){ if(areaBtn && !sel) areaBtn.hidden = false; }
  function hideArea(){ if(areaBtn) areaBtn.hidden = true; }

  /* ------------------------------------------------------------ locate me */
  var toastT;
  function toast(msg){
    var t = $('gmToast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toastT); toastT = setTimeout(function(){ t.hidden = true; }, 4200);
  }
  function updateMe(){
    if(!mapOK) return;
    try { map.getSource('me').setData(fc(userPos ? [pt({ lng: userPos.lng, lat: userPos.lat }, {})] : [])); } catch(e){}
  }
  function locate(){
    if(!navigator.geolocation){ toast('Location isn\u2019t available in this browser.'); return; }
    locBtn.classList.add('busy');
    navigator.geolocation.getCurrentPosition(function(p){
      locBtn.classList.remove('busy'); locBtn.classList.add('on');
      var here = { lat: p.coords.latitude, lng: p.coords.longitude };
      if(p.coords.accuracy > 5000) toast('Your phone shared an approximate location (about ' + Math.round(p.coords.accuracy / 1609) + ' miles). Search your town if this looks off.');
      // Searching "near" a town and then tapping locate: the search becomes "near you" and the list is rebuilt around the person.
      if(nearSel()){
        setNear({ lat: here.lat, lng: here.lng, label: 'you', prov: null, me: true });
        try { var nu = new URL(location.href); nu.searchParams.set('near', 'me'); history.replaceState({}, '', nu); } catch(e){}
        showResults(true); return;
      }
      userPos = here; nearOrigin = false;
      updateMe();
      F.sort = 'near'; areaB = null; hideArea();
      computeView(); renderPanel(); drawMap(false);
      if(sel) { renderSel(); }
      if(mapOK) fitAround(userPos, view, true);
      if(isMobile() && !sel) setState('peek');
    }, function(){
      locBtn.classList.remove('busy');
      toast('Location not shared. Allow location access in your browser to find lawyers near you.');
    }, { enableHighAccuracy: false, timeout: 9000, maximumAge: 120000 });
  }

  /* ------------------------------------------------------------ basemap */
  // The basemap is OpenFreeMap's "bright" style, which is drawn like Google Maps: pale land, white roads with a grey edge, green parks
  // and blue water. Only its points of interest are hidden, so the lawyers' pins are the only markers on the map.
  applyMapTheme = function(){
    (map.getStyle().layers || []).forEach(function(l){
      if(/^poi|^airport|aeroway/.test(l.id)){ try { map.setLayoutProperty(l.id, 'visibility', 'none'); } catch(e){} }
    });
  };

  /* ------------------------------------------------------------ pins */
  var LAWYER_PIN = '#ffffff'; // the Featured lawyer's pin: white with a gold edge and a gold dot, not black (the owner, 13 December 2026); the colour is only here
  var PIN_PX = 4; // pins are drawn at 4x (4K-sharp) and shown at pixelRatio 4, so they stay crisp on dense screens and when the map scales them
  function pinImage(fill, stroke, scale, gold, dot){
    var W = Math.round(34 * scale), H = Math.round(46 * scale);
    var c = document.createElement('canvas'); c.width = W * PIN_PX; c.height = H * PIN_PX;
    var x = c.getContext('2d'); x.scale(PIN_PX * scale, PIN_PX * scale); x.imageSmoothingQuality = 'high';
    x.shadowColor = 'rgba(42,42,42,0.35)'; x.shadowBlur = 1.5 * PIN_PX; x.shadowOffsetY = 0.75 * PIN_PX;
    x.beginPath(); x.moveTo(17, 44);
    x.bezierCurveTo(17, 44, 3, 28, 3, 16.5); x.arc(17, 16.5, 14, Math.PI, 0, false); x.bezierCurveTo(31, 28, 17, 44, 17, 44); x.closePath();
    // the Featured pin is a bright, light gold; the other pins keep the colour they are given
    var body = fill;
    if(gold){ body = x.createLinearGradient(0, 2, 0, 44); body.addColorStop(0, '#f8e3a0'); body.addColorStop(0.5, '#f2cf68'); body.addColorStop(1, '#e8b93f'); }
    x.fillStyle = body; x.fill(); x.shadowColor = 'transparent'; x.lineWidth = 1.4; x.strokeStyle = gold ? (fill === '#e2bd6a' ? '#fffdf8' : '#d9a82f') : stroke; x.stroke();
    if(gold){
      // the LawDB database-stack mark in white straight on the gold pin (no maple leaf, no disc)
      x.fillStyle = '#ffffff';
      x.beginPath(); x.ellipse(17, 12.6, 6.2, 2.5, 0, 0, Math.PI * 2); x.fill();
      x.beginPath(); x.moveTo(10.8, 12.6); x.lineTo(10.8, 20.4); x.ellipse(17, 20.4, 6.2, 2.5, 0, Math.PI, 0, true); x.lineTo(23.2, 12.6); x.closePath(); x.fill();
      // the two gold rings between the discs, clipped to the stack so their ends do not poke out of its sides
      x.save(); x.beginPath(); x.rect(10.8, 10, 12.4, 14); x.clip();
      x.strokeStyle = '#eec45a'; x.lineWidth = 1; x.beginPath(); x.ellipse(17, 15.4, 6.2, 2.4, 0, 0, Math.PI); x.stroke();
      x.beginPath(); x.ellipse(17, 18.1, 6.2, 2.4, 0, 0, Math.PI); x.stroke(); x.restore();
    } else {
      x.beginPath(); x.arc(17, 16.5, 5.2, 0, Math.PI * 2); x.fillStyle = dot || '#ffffff'; x.fill();
    }
    return { width: W * PIN_PX, height: H * PIN_PX, data: x.getImageData(0, 0, W * PIN_PX, H * PIN_PX).data };
  }
  // The other (non-Featured) pins are plain gold circles with a white dot, in the same bright gold as the Featured pin. Same canvas width as the teardrop, so the same icon sizes apply.
  function circleImage(scale, edge){
    var W = Math.round(34 * scale), H = W;
    var c = document.createElement('canvas'); c.width = W * PIN_PX; c.height = H * PIN_PX;
    var x = c.getContext('2d'); x.scale(PIN_PX * scale, PIN_PX * scale); x.imageSmoothingQuality = 'high';
    x.shadowColor = 'rgba(42,42,42,0.35)'; x.shadowBlur = 1.5 * PIN_PX; x.shadowOffsetY = 0.75 * PIN_PX;
    var body = x.createLinearGradient(0, 3, 0, 31); body.addColorStop(0, '#f8e3a0'); body.addColorStop(0.5, '#f2cf68'); body.addColorStop(1, '#e8b93f');
    x.beginPath(); x.arc(17, 17, 13, 0, Math.PI * 2); x.fillStyle = body; x.fill();
    x.shadowColor = 'transparent'; x.lineWidth = 1.6; x.strokeStyle = edge; x.stroke();
    x.beginPath(); x.arc(17, 17, 5.2, 0, Math.PI * 2); x.fillStyle = '#ffffff'; x.fill();
    return { width: W * PIN_PX, height: H * PIN_PX, data: x.getImageData(0, 0, W * PIN_PX, H * PIN_PX).data };
  }
  var FONTS = null;
  function pickFonts(){
    if(FONTS) return FONTS;
    var bold = null, reg = null, any = null;
    try {
      map.getStyle().layers.forEach(function(l){
        var f = l.layout && l.layout['text-font'];
        if(Array.isArray(f) && typeof f[0] === 'string'){
          if(!any) any = f;
          if(!bold && /Bold/i.test(f[0])) bold = f;
          if(!reg && /Regular/i.test(f[0])) reg = f;
        }
      });
    } catch(e){}
    FONTS = { bold: bold, reg: reg || any, any: any };
    return FONTS;
  }
  function textField(feat, two, key){
    var F2 = pickFonts(), nm = { 'font-scale': 1, 'text-color': '#2a2a2a' }, sb = { 'font-scale': 0.88, 'text-color': '#5f5f5f' };
    if(F2.bold) nm['text-font'] = ['literal', F2.bold];
    if(F2.reg) sb['text-font'] = ['literal', F2.reg];
    if(!two) return ['format', ['get', 'name'], nm];
    return ['format', ['get', 'name'], nm, '\n', {}, ['get', key || 'sub'], sb];
  }
  // A name label sits ABOVE its pin, centred (the way Google Maps does it). The label layers are added BELOW the pin layers: the map places the top layer first, so the pins are placed first and a
  // name that would land on a pin or on another name is simply left off (better-rated and Featured firms win). A Basic firm's name drops to the side of its circle when there is no room above it.
  // A Featured firm's name is ALWAYS shown (it ignores collisions, but other names make room for it) and is drawn over the circles and pins, and so is the selected firm's (o.sel), whatever the zoom.
  // o.two: name and rating on two lines (o.sub: which property the second line reads, 'sub' by default); o.min / o.max: the zoom range the layer is shown in; o.up: how far above the point the name's bottom edge sits, in ems (a number, or a zoom expression).
  var LABELS = {}; // layer id -> its own filter, so the selected firm can be taken out of the plain labels (its own label is drawn by firm-sel-label)
  function labelLayer(id, source, feat, filter, o){
    o = o || {};
    var always = feat || o.sel, up = o.up != null ? o.up : -0.9;
    var F2 = pickFonts(), lay = {
      'text-field': textField(feat, o.two !== false, o.sub), 'text-size': 12, 'text-anchor': 'bottom', 'text-offset': ['literal', [0, 0]], 'text-justify': 'center',
      'text-max-width': 9, 'text-optional': !always, 'text-allow-overlap': !!always, 'text-ignore-placement': !!o.sel, 'text-padding': 3, 'symbol-sort-key': ['get', 'prio']
    };
    lay['text-offset'] = typeof up === 'number' ? [0, up] : up;
    // a Basic firm: above its circle, or to the right / left of it when there is no room above (the edge of the screen, another pin)
    var flip = { 'text-variable-anchor-offset': ['bottom', [0, up], 'right', [1, 0], 'left', [-1, 0]], 'text-justify': 'auto' };
    var font = F2.reg || F2.any; if(font) lay['text-font'] = font;
    var def = { id: id, type: 'symbol', source: source, layout: lay,
      paint: { 'text-color': '#2a2a2a', 'text-halo-color': 'rgba(255,255,255,0.95)', 'text-halo-width': always ? 2.6 : 1.8,
        'text-opacity': (always || o.two) ? 1 : ['interpolate', ['linear'], ['zoom'], 11, 0, 12, 1] } };
    if(filter) def.filter = filter;
    if(o.min != null) def.minzoom = o.min;
    if(o.max != null) def.maxzoom = o.max;
    var plain = { 'text-anchor': lay['text-anchor'], 'text-offset': lay['text-offset'], 'text-justify': lay['text-justify'] };
    if(!always){ delete lay['text-anchor']; delete lay['text-offset']; for(var k in flip) lay[k] = flip[k]; }
    try { map.addLayer(def); } catch(e){}
    if(!map.getLayer(id)){ for(var k2 in flip) delete lay[k2]; for(var k3 in plain) lay[k3] = plain[k3]; try { map.addLayer(def); } catch(e){} }
    if(!map.getLayer(id)){ lay['text-field'] = o.two === false ? ['get', 'name'] : ['concat', ['get', 'name'], '\n', ['get', o.sub || 'sub']]; map.addLayer(def); }
    if(!o.sel) LABELS[id] = filter || null;
  }
  // take the selected firm out of the plain name layers (it has its own, always-on name)
  function hideSelLabel(){
    if(!mapOK) return;
    var idx = -1;
    var list = (typeof mapDataList !== 'undefined' && mapDataList) || [];
    if(sel) for(var i = 0; i < list.length; i++){ if(list[i] === sel || list[i].slug === sel.slug){ idx = i; break; } }
    Object.keys(LABELS).forEach(function(id){
      var f = ['!=', ['get', 'idx'], idx];
      try { if(map.getLayer(id)) map.setFilter(id, LABELS[id] ? ['all', LABELS[id], f] : f); } catch(e){}
    });
  }
  function install(){
    if(map.getSource('firms')) return;
    var empty = fc([]);
    map.addSource('firms', { type: 'geojson', data: empty, cluster: true, clusterRadius: 46, clusterMaxZoom: 10 });
    map.addSource('firms-feat', { type: 'geojson', data: empty });
    map.addSource('firms-top', { type: 'geojson', data: empty }); // the spotlight firms: not clustered
    map.addSource('lawyers', { type: 'geojson', data: empty });
    map.addSource('firm-sel', { type: 'geojson', data: empty });
    map.addSource('me', { type: 'geojson', data: empty });
    var IM = { 'gm-pin-gold': ['#e2bd6a', '#ffffff', 1.12, true], 'gm-pin-sel-gold': ['#c9a050', '#c9a050', 1.5, true] };
    var IC2 = { 'gm-pin': [1, '#ffffff'], 'gm-pin-sel': [1.35, '#d9a82f'], 'gm-pin-lawyer': [0.9, '#ffffff'], 'gm-pin-top': [1.15, '#c9a050'] };
    Object.keys(IC2).forEach(function(k){ if(!map.hasImage(k)) map.addImage(k, circleImage(IC2[k][0], IC2[k][1]), { pixelRatio: PIN_PX }); });
    Object.keys(IM).forEach(function(k){ if(!map.hasImage(k)) map.addImage(k, pinImage(IM[k][0], IM[k][1], IM[k][2], IM[k][3], IM[k][4]), { pixelRatio: PIN_PX }); });
    var font = pickFonts(), tf = font.bold || font.any;
    var size = ['interpolate', ['linear'], ['zoom'], 8, 0.4, 13, 0.58]; // small pins, like Google's
    var notCluster = ['!', ['has', 'point_count']];

    map.addLayer({ id: 'firm-cluster-halo', type: 'circle', source: 'firms', filter: ['has', 'point_count'],
      paint: { 'circle-color': '#e6d4a4', 'circle-opacity': 0.5, 'circle-blur': 0.9, 'circle-radius': ['step', ['get', 'point_count'], 25, 5, 30, 15, 36] } });
    map.addLayer({ id: 'firm-cluster', type: 'circle', source: 'firms', filter: ['has', 'point_count'],
      paint: { 'circle-color': '#f2cf68', 'circle-radius': ['step', ['get', 'point_count'], 17, 5, 21, 15, 26], 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 3 } });
    map.addLayer({ id: 'firm-cluster-core', type: 'circle', source: 'firms', filter: ['has', 'point_count'],
      paint: { 'circle-color': '#f4ecd8', 'circle-radius': ['step', ['get', 'point_count'], 12, 5, 16, 15, 21], 'circle-translate': [0, -1.5], 'circle-blur': 0.5 } });
    var cl = { 'text-field': ['get', 'point_count_abbreviated'], 'text-size': 13, 'text-allow-overlap': true };
    if(tf) cl['text-font'] = tf;
    map.addLayer({ id: 'firm-cluster-count', type: 'symbol', source: 'firms', filter: ['has', 'point_count'], layout: cl, paint: { 'text-color': '#2a2a2a' } });

    // names first (they are under the pins; see labelLayer), then the pins. Zoomed out a Basic firm shows only its name (one line, so more of them fit), from street level its name and rating.
    labelLayer('firm-label', 'firms', false, notCluster, { two: false, min: 11, max: 15 });
    labelLayer('firm-label-2', 'firms', false, notCluster, { two: true, min: 15 });

    map.addLayer({ id: 'firm-pin', type: 'symbol', source: 'firms', filter: notCluster,
      layout: { 'icon-image': 'gm-pin', 'icon-size': size, 'icon-anchor': 'center', 'icon-allow-overlap': true, 'symbol-sort-key': ['get', 'prio'] } });

    // the spotlight firms: a slightly larger circle with a deeper gold edge, and a name and rating above it that is placed BEFORE every other name (this layer is above them) and that
    // only gives way to another spotlight name, so the best of the list are always named
    map.addLayer({ id: 'firm-top-pin', type: 'symbol', source: 'firms-top',
      layout: { 'icon-image': 'gm-pin-top', 'icon-size': size, 'icon-anchor': 'center', 'icon-allow-overlap': true, 'symbol-sort-key': ['get', 'prio'] } });
    labelLayer('firm-top-label', 'firms-top', false, null, { two: true, sub: 'rate', min: 8, up: ['interpolate', ['linear'], ['zoom'], 8, ['literal', [0, -1.15]], 13, ['literal', [0, -1.5]]] });

    // a Featured lawyer's own pin: white with a gold edge and dot; only from street level, where a firm's lawyers can be told apart (zoomed out it
    // was clutter). It sits above the Basic firms' pins and under the Featured firm's: the LawDB pin is in front of every other pin and dot on the map
    map.addLayer({ id: 'lawyer-pin', type: 'symbol', source: 'lawyers', minzoom: 15,
      layout: { 'icon-image': 'gm-pin-lawyer', 'icon-size': 0.5, 'icon-offset': ['array', 'number', 2, ['get', 'off']], 'icon-anchor': 'center', 'icon-allow-overlap': true } });

    // Featured firms: the gold LawDB pin, a little larger than the others. There is no glow around it any more (it made the map busy); the pin and its name stand out on their own.
    map.addLayer({ id: 'firm-feat-pin', type: 'symbol', source: 'firms-feat',
      layout: { 'icon-image': 'gm-pin-gold', 'icon-size': ['interpolate', ['linear'], ['zoom'], 8, 0.58, 13, 0.76], 'icon-anchor': 'bottom', 'icon-allow-overlap': true } });
    // a Featured firm's name sits above its teardrop (about 30px tall zoomed out, 40px close up) is never dropped, and is drawn over every circle and pin: words are on top of the bubbles
    labelLayer('firm-feat-label', 'firms-feat', true, null, { two: true, min: 9, up: ['interpolate', ['linear'], ['zoom'], 8, ['literal', [0, -2.75]], 13, ['literal', [0, -3.6]]] });

    // the selected firm: a Featured firm keeps the gold teardrop (bigger); any other firm's circle just grows
    map.addLayer({ id: 'firm-pin-sel', type: 'symbol', source: 'firm-sel', filter: ['!=', ['get', 'featured'], 1],
      layout: { 'icon-image': 'gm-pin-sel', 'icon-size': 0.7, 'icon-anchor': 'center', 'icon-allow-overlap': true } });
    map.addLayer({ id: 'firm-pin-sel-gold', type: 'symbol', source: 'firm-sel', filter: ['==', ['get', 'featured'], 1],
      layout: { 'icon-image': 'gm-pin-sel-gold', 'icon-size': 0.7, 'icon-anchor': 'bottom', 'icon-allow-overlap': true } });
    // the selected firm's name, above its pin, on top of everything and at every zoom
    labelLayer('firm-sel-label', 'firm-sel', false, ['!=', ['get', 'featured'], 1], { two: true, sel: true, up: -1.9 });
    labelLayer('firm-sel-label-feat', 'firm-sel', true, ['==', ['get', 'featured'], 1], { two: true, sel: true, up: -4.4 });
    hideSelLabel();


    // the person's own dot is under every pin (a pin is never hidden behind it)
    map.addLayer({ id: 'me-halo', type: 'circle', source: 'me', paint: { 'circle-radius': 20, 'circle-color': '#e2bd6a', 'circle-opacity': 0.2 } }, 'firm-pin');
    map.addLayer({ id: 'me-dot', type: 'circle', source: 'me', paint: { 'circle-radius': 7.5, 'circle-color': '#e2bd6a', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2.5 } }, 'firm-pin');

    // Pins and numbered bubbles that would sit on top of each other: under a Featured firm's pin the bubble is hidden (the Featured pin stands alone); a spotlight firm's pin
    // is hidden instead, so a bubble of 26 firms is never lost to one name. The bubbles are read from the SOURCE, not from what is drawn: reading what is drawn made a hidden
    // bubble look "not there", so it was shown again, then hidden again, and it blinked for ever (24 December 2026).
    var CL_LAYERS = ['firm-cluster-halo', 'firm-cluster', 'firm-cluster-core', 'firm-cluster-count'], hiddenKey = '|';
    function hideOverlaps(){
      try {
        var at = function(f){ return map.project(f.geometry.coordinates); };
        var near = function(a, b){ return Math.abs(a.x - b.x) < 30 && Math.abs(a.y - b.y) < 30; };
        var seen = {}, cls = map.querySourceFeatures('firms', { filter: ['has', 'point_count'] }).filter(function(c){ var id = c.properties.cluster_id; return seen[id] ? false : (seen[id] = true); })
          .map(function(c){ return { id: c.properties.cluster_id, p: at(c) }; });
        var feat = map.querySourceFeatures('firms-feat').map(at), ids = [], tops = [];
        cls = cls.filter(function(c){ if(!feat.some(function(p){ return near(p, c.p); })) return true; ids.push(c.id); return false; });
        map.querySourceFeatures('firms-top').forEach(function(f){ var p = at(f), i = f.properties.idx; if(tops.indexOf(i) < 0 && cls.some(function(c){ return near(p, c.p); })) tops.push(i); });
        var num = function(a, b){ return a - b; }, key = ids.sort(num).join(',') + '|' + tops.sort(num).join(',');
        if(key === hiddenKey) return;
        hiddenKey = key;
        CL_LAYERS.forEach(function(id){ map.setFilter(id, ids.length ? ['all', ['has', 'point_count'], ['!', ['in', ['get', 'cluster_id'], ['literal', ids]]]] : ['has', 'point_count']); });
        LABELS['firm-top-label'] = tops.length ? ['!', ['in', ['get', 'idx'], ['literal', tops]]] : null;
        map.setFilter('firm-top-pin', LABELS['firm-top-label']);
        hideSelLabel(); // puts the names' filters back together: these, and the selected firm's
      } catch(e){}
    }
    map.on('idle', hideOverlaps);
    map.on('moveend', hideOverlaps);

    var tapLayers = ['firm-pin', 'firm-label', 'firm-label-2', 'firm-top-pin', 'firm-top-label', 'firm-feat-pin', 'firm-feat-label', 'lawyer-pin', 'firm-pin-sel', 'firm-pin-sel-gold'];
    function pick(e){
      var f = e.features && e.features[0]; if(!f) return;
      var rec = mapDataList[f.properties.idx]; if(rec) select(rec, true);
    }
    ['firm-pin', 'firm-label', 'firm-label-2', 'firm-top-pin', 'firm-top-label', 'firm-feat-pin', 'firm-feat-label', 'lawyer-pin'].forEach(function(id){
      map.on('click', id, pick);
      map.on('mouseenter', id, function(){ map.getCanvas().style.cursor = 'pointer'; });
      map.on('mouseleave', id, function(){ map.getCanvas().style.cursor = ''; });
    });
    map.on('click', 'firm-cluster', function(e){
      var f = e.features && e.features[0]; if(!f) return;
      var src = map.getSource('firms'), go = function(z){ map.easeTo({ center: f.geometry.coordinates, zoom: Math.min(z + 0.4, 15), duration: REDUCED ? 0 : 450 }); };
      try { var r = src.getClusterExpansionZoom(f.properties.cluster_id); if(r && r.then) r.then(go); else src.getClusterExpansionZoom(f.properties.cluster_id, function(er, z){ if(!er) go(z); }); } catch(er){}
    });
    map.on('mouseenter', 'firm-cluster', function(){ map.getCanvas().style.cursor = 'pointer'; });
    map.on('mouseleave', 'firm-cluster', function(){ map.getCanvas().style.cursor = ''; });
    map.on('click', function(e){
      var hit = map.queryRenderedFeatures(e.point, { layers: tapLayers.concat(['firm-cluster']) });
      if(!hit.length){ clearSel(); if(isMobile() && (sheetState === 'half' || sheetState === 'full')) setState('peek'); }
    });
    map.on('dragstart', function(){ if(isMobile() && (sheetState === 'half' || sheetState === 'full')) setState(sel ? 'sel' : 'peek'); });
    map.on('moveend', function(e){
      if(e && e.originalEvent && !sel){ userMoved = true; if(base.length) showArea(); }
    });
  }

  /* ------------------------------------------------------------ map creation */
  ensureMap = function(){
    if(mapReady) return mapReady;
    // the green, Google-style look comes from map-style.js (the Find page loads it; a city page loads it here the first time the map is asked for)
    var styleP = styleScript().then(function(){ return window.LawdbMapStyle ? window.LawdbMapStyle.load('bright') : null; });
    mapReady = styleP.then(function(styleObj){ return new Promise(function(resolve, reject){
      var settled = false;
      var timer = setTimeout(function(){ if(!settled){ settled = true; reject(new Error('Map load timed out')); } }, 12000);
      try {
        map = new maplibregl.Map({
          container: 'map', style: styleObj || 'https://tiles.openfreemap.org/styles/bright', center: [-91, 31.5], zoom: 4.6,
          attributionControl: false, dragRotate: false, touchPitch: false, pitchWithRotate: false, maxZoom: 18.5
        });
        map.touchZoomRotate.disableRotation();
        map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');
        map.on('load', function(){
          if(settled) return; settled = true; clearTimeout(timer);
          try { applyMapTheme(); } catch(e){ console.warn('Map theme skipped:', e); }
          var ld = $('mapLoading'); if(ld){ ld.style.opacity = 0; setTimeout(function(){ if(ld.parentNode) ld.remove(); }, 300); }
          resolve();
        });
        map.on('error', function(e){
          var msg = e && e.error && String(e.error.message || e.error);
          if(msg && /AJAXError|cloned|style/i.test(msg) && !settled){ settled = true; clearTimeout(timer); reject(e.error); }
        });
      } catch(err){ if(!settled){ settled = true; clearTimeout(timer); reject(err); } }
    }); }).catch(function(err){ console.error('Map failed to initialize:', err); showMapError(); throw err; });
    return mapReady;
  };

  /* ------------------------------------------------------------ page hooks */
  renderMap = async function(list){
    base = (list || []).slice();
    // the search "near a spot": the spot is where distances are measured from, and the nearest firm is listed first
    var nr = nearSel();
    if(nr){ userPos = { lat: nr.lat, lng: nr.lng }; nearOrigin = true; F.sort = 'near'; locBtn.classList.toggle('on', !!nr.me); }
    else if(nearOrigin){ nearOrigin = false; userPos = null; if(F.sort === 'near') F.sort = 'rec'; locBtn.classList.remove('on'); }
    areaB = null; hideArea(); clearSel(true); userMoved = false; page = 1; viewSig = '';
    buildChipsOnce(); renderQuery(); sizeApp(true);
    computeView(); renderPanel();
    if(isMobile()) setState('peek', true);
    loadExtra().then(function(){ if(F.pay){ viewSig = ''; computeView(); } renderPanel(); if(sel) renderSel(); });
    loadHours().then(function(){ if(F.open) computeView(); renderPanel(); if(sel) renderSel(); if(mapOK) drawMap(false); });
    await ensureMap();
    install(); mapOK = true; updateMe();
    drawMap(true);
    try { map.resize(); setTimeout(function(){ map.resize(); if(!userMoved && !sel && !areaB && !pendingSlug) fitView(); }, 220); } catch(e){}
    if(pendingSlug){
      var pf = base.filter(function(x){ return x.slug === pendingSlug; })[0]; pendingSlug = null;
      if(pf) select(pf);
    }
    if(pendingLocate){ pendingLocate = false; locate(); }
    try {
      var uu = new URL(location.href);
      if(selectedCase) uu.searchParams.set('case', selectedCase); else uu.searchParams.delete('case');
      uu.searchParams.delete('firm'); history.replaceState({}, '', uu);
    } catch(e){}
  };
  focusFirmOnMap = async function(slug){
    var f = base.filter(function(x){ return x.slug === slug; })[0] || firms.filter(function(x){ return x.slug === slug; })[0];
    if(!f) return;
    select(f);
  };
  openFeaturedPopup = function(f){ select(f); };


  /* ------------------------------------------------------------ search bar */
  var pendingSlug = null, pendingLocate = false;
  var IS_FIND = /find-lawyers/.test(location.pathname);
  var KW = {
    traffic: ['traffic ticket', 'traffic', 'ticket', 'speeding', 'demerit', 'stunt driving'],
    criminal: ['criminal', 'charge', 'charges', 'defense', 'defense', 'dui', 'impaired', 'assault', 'bail'],
    family: ['family', 'divorce', 'custody', 'separation', 'child support', 'spousal'],
    injury: ['personal injury', 'injury', 'injured', 'accident', 'car accident', 'slip and fall', 'whiplash'],
    realestate: ['real estate', 'house', 'home', 'closing', 'condo', 'property', 'mortgage'],
    wills: ['wills', 'will', 'estate', 'estates', 'probate', 'power of attorney', 'poa', 'inheritance'],
    business: ['business', 'corporate', 'commercial', 'incorporation', 'contract'],
    employment: ['employment', 'wrongful dismissal', 'dismissal', 'labor', 'labor', 'severance', 'workplace', 'harassment'],
    immigration: ['immigration', 'visa', 'citizenship', 'refugee', 'sponsorship', 'work permit'],
    litigation: ['litigation', 'lawsuit', 'sue', 'civil', 'dispute']
  };
  var PROVS = {"alabama": "AL", "al": "AL", "alaska": "AK", "ak": "AK", "arizona": "AZ", "az": "AZ", "arkansas": "AR", "ar": "AR", "california": "CA", "ca": "CA", "colorado": "CO", "co": "CO", "connecticut": "CT", "ct": "CT", "delaware": "DE", "de": "DE", "district of columbia": "DC", "dc": "DC", "florida": "FL", "fl": "FL", "georgia": "GA", "ga": "GA", "hawaii": "HI", "hi": "HI", "idaho": "ID", "id": "ID", "illinois": "IL", "il": "IL", "indiana": "IN", "in": "IN", "iowa": "IA", "ia": "IA", "kansas": "KS", "ks": "KS", "kentucky": "KY", "ky": "KY", "louisiana": "LA", "la": "LA", "maine": "ME", "me": "ME", "maryland": "MD", "md": "MD", "massachusetts": "MA", "ma": "MA", "michigan": "MI", "mi": "MI", "minnesota": "MN", "mn": "MN", "mississippi": "MS", "ms": "MS", "missouri": "MO", "mo": "MO", "montana": "MT", "mt": "MT", "nebraska": "NE", "ne": "NE", "nevada": "NV", "nv": "NV", "new hampshire": "NH", "nh": "NH", "new jersey": "NJ", "nj": "NJ", "new mexico": "NM", "nm": "NM", "new york": "NY", "ny": "NY", "north carolina": "NC", "nc": "NC", "north dakota": "ND", "nd": "ND", "ohio": "OH", "oh": "OH", "oklahoma": "OK", "ok": "OK", "oregon": "OR", "or": "OR", "pennsylvania": "PA", "pa": "PA", "rhode island": "RI", "ri": "RI", "south carolina": "SC", "sc": "SC", "south dakota": "SD", "sd": "SD", "tennessee": "TN", "tn": "TN", "texas": "TX", "tx": "TX", "utah": "UT", "ut": "UT", "vermont": "VT", "vt": "VT", "virginia": "VA", "va": "VA", "washington": "WA", "wa": "WA", "west virginia": "WV", "wv": "WV", "wisconsin": "WI", "wi": "WI", "wyoming": "WY", "wy": "WY", "washington dc": "DC", "d c": "DC", "washington d c": "DC"};
  var STOP = /\b(lawyers?|attorneys?|law firms?|firms?|a|an|the|in|for|near|me|nearby|my|need|find|i|looking|to|get)\b/g;
  function norm(x){ return String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim(); }
  function hasW(n, w){ return (' ' + n + ' ').indexOf(' ' + w + ' ') >= 0; }
  var CITIES = null;
  function cities(){
    if(CITIES) return CITIES;
    CITIES = (typeof CITY_INDEX !== 'undefined' ? CITY_INDEX : []).map(function(c){ return { c: c, n: norm(c.name), p: c.state, k: c.k || 0 }; });
    CITIES.sort(function(a, b){ return b.n.length - a.n.length; });
    return CITIES;
  }
  function parseQ(q){
    var n = norm(q), r = { n: n, city: null, prov: null, kase: null, near: /\b(near me|nearby|close to me|around me)\b/.test(n) }, rest = n;
    var at = window.LawdbWhere(q, cities()); // the shared reader in suggest.js
    r.city = at.city ? at.city.c : null; r.prov = at.city ? null : at.prov;
    at.words.forEach(function(w){ rest = (' ' + rest + ' ').replace(' ' + w + ' ', ' ').trim(); });
    var best = 0;
    Object.keys(KW).forEach(function(id){ KW[id].forEach(function(w){ if(w.length > best && hasW(rest, w)){ r.kase = id; best = w.length; } }); });
    if(r.kase) KW[r.kase].forEach(function(w){ rest = (' ' + rest + ' ').replace(' ' + w + ' ', ' ').trim(); });
    r.tail = rest.replace(STOP, ' ').replace(/\s+/g, ' ').trim();
    return r;
  }
  function curTarget(){
    if(selectedCityName){ var c = cities().filter(function(x){ return x.c.name === selectedCityName && x.c.state === selectedState; })[0]; if(c) return { city: c.c }; }
    return { prov: selectedState };
  }
  function tgtLabel(t){
    if(t.city) return t.city.name + ', ' + t.city.state;
    if(t.prov) return (typeof STATE_LABEL !== 'undefined' && STATE_LABEL[t.prov]) || t.prov;
    return placeLabel(true);
  }
  function combo(kase, t, extra){
    var what = kase ? lawyersLabel(kase, t.city ? t.city.state : (t.prov || selectedState)) : 'Lawyers';
    return { kind: 'combo', icon: kase ? 'search' : 'pin', main: what + ' in ' + tgtLabel(t), sub: extra || (kase ? 'Practice area' : 'All practice areas'),
      t: { caseId: kase || null, city: t.city || null, prov: t.prov || null } };
  }
  /* towns with no firm of their own: places.json is fetched the first time a few letters are typed */
  var placesP = null, placesReady = false;
  function loadPlacesLib(){
    if(placesP) return placesP;
    placesP = new Promise(function(res, rej){
      function go(){ window.LawdbPlaces.load(ROOT).then(function(){ placesReady = true; res(); }, rej); }
      if(window.LawdbPlaces) return go();
      var sc = document.createElement('script'); sc.src = ROOT + 'lawdb-places.js?v=2'; sc.onload = go; sc.onerror = function(){ rej(new Error('places')); };
      document.head.appendChild(sc);
    }).catch(function(){ placesP = null; });
    return placesP;
  }
  /* the brain of the site's search box (LawdbSearch in suggest.js, loaded before this script): firms and lawyers by name, one row per firm with its offices, spelling, everyday words, and
     practice areas the map has no filter for. Built the first time the box is used. */
  var brain = null, brainP = null;
  function loadBrain(){
    if(brainP) return brainP;
    brainP = ensureAllFirms().then(function(){
      brain = window.LawdbSearch(firms);
      return fetch(ROOT + 'api/search-index').then(function(r){ return r.ok ? r.json() : null; }).then(function(ix){ if(ix) brain.learn(ix); }).catch(function(){});
    }).catch(function(){ brainP = null; });
    return brainP;
  }
  function named(bp, add){
    var weak = brain.weakNames(bp), town = bp.kase || bp.topic || bp.lang ? brain.town(bp) : null, fh = weak ? [] : brain.byName(bp);
    if(town && fh.length && fh[0].s >= 2) fh = [];
    brain.byPerson(bp).filter(function(h){ return h.sure || (!weak && h.off === 0 && !fh.length); }).slice(0, 4).forEach(function(h){
      add({ kind: 'lawyer', id: h.f.slug + h.l.n, icon: 'person', main: h.l.n, sub: (h.l.t || 'Lawyer') + ' · ' + h.f.name + ', ' + h.f.city, t: { href: ROOT + h.l.h } });
    });
    fh.slice(0, 4).forEach(function(e){
      var f = e.f, of = f.of, at = of && e.at && e.at.length === 1 ? e.at[0] : null, spot = function(o){ return o.s ? { slug: o.s } : { href: ROOT + o.a }; };
      add({ kind: 'firm', id: f.slug, icon: 'firm', main: f.name, sub: at ? at.c + ', ' + at.p + ' · 1 of ' + of.length + ' offices' : of ? 'Law firm · ' + of.length + ' offices' : 'Law firm · ' + f.city + ', ' + f.state, t: at ? spot(at) : { slug: f.slug } });
      if(of && !at) of.slice(0, 6).forEach(function(o, i){ add({ kind: 'office', id: f.slug + i, main: o.c + (o.p ? ', ' + o.p : ''), t: spot(o) }); });
    });
  }
  // "bankruptcy lawyer in Tampa", "Spanish speaking lawyer": the map has no such filter, so the firms themselves
  function listed(bp, add){
    var here = selectedCityName ? cities().filter(function(x){ return x.c.name === selectedCityName && x.c.state === selectedState; })[0] : null, ask = { topic: bp.topic, lang: bp.lang, kase: bp.kase, city: bp.city, prov: bp.prov };
    if(!bp.city && !bp.prov){ if(here) ask.city = { c: here.c.name, p: here.c.state }; else ask.prov = selectedState; }
    var town = brain.town(bp), l = brain.listed(ask, town); if(!l) return;
    l.list.slice(0, 6).forEach(function(f){ add({ kind: 'firm', id: f.slug, icon: 'firm', main: f.name, sub: (bp.topic ? brain.topicLabel(bp.topic) : 'Speaks ' + bp.lang) + ' · ' + f.city + ', ' + f.state, t: { slug: f.slug } }); });
  }
  function suggestions(q){
    var bp = null;
    if(brain && q){ if(placesReady) brain.places = true; bp = brain.parse(q); if(bp.fixed) q = bp.fixed; }
    var items = [], seen = {}, p = parseQ(q), cur = curTarget(), offices = 0;
    if(bp){ p.kase = bp.kase; p.tail = bp.rest; if(!bp.q) bp = null; }
    function add(it){ if(it.kind === 'office') offices++; var k = it.kind + '|' + (it.id || it.main); if(seen[k]) return; seen[k] = 1; items.push(it); }
    var nearIt = function(kase){ return { kind: 'near', icon: 'near', main: 'Lawyers near me', sub: 'Use my location', t: { near: true, caseId: kase || selectedCase || null } }; };
    if(!p.n){
      add(nearIt());
      (typeof CASE_TYPES !== 'undefined' ? CASE_TYPES : []).forEach(function(c){ add(combo(c.id, cur)); });
      return items.slice(0, 9);
    }
    if(p.near) add(nearIt(p.kase));
    var tgt = p.city ? { city: p.city } : (p.prov ? { prov: p.prov } : cur);
    if(p.kase) add(combo(p.kase, tgt));
    if(bp && (bp.topic || bp.lang)) listed(bp, add);
    if(p.city || p.prov) add(combo(null, tgt, 'All practice areas'));
    if(p.city && !p.kase){ (typeof CASE_TYPES !== 'undefined' ? CASE_TYPES : []).slice(0, 5).forEach(function(c){ add(combo(c.id, tgt)); }); }
    var tail = p.tail;
    if(tail.length >= 2 && !(p.city && !p.tail)){
      cities().filter(function(c){ return c.n.indexOf(tail) === 0 || c.n.indexOf(' ' + tail) >= 0; }).slice(0, 4).forEach(function(c){
        add(combo(p.kase, { city: c.c }, p.kase ? 'Practice area' : 'City'));
      });
      if(!p.kase && !(bp && (bp.topic || bp.lang))) Object.keys(KW).forEach(function(id){
        if(KW[id].some(function(w){ return w.indexOf(tail) === 0; }) || norm(AREA[id]).indexOf(tail) === 0) add(combo(id, tgt));
      });
      Object.keys(PROVS).forEach(function(k){ if(k.length > 3 && k.indexOf(tail) === 0) add(combo(p.kase, { prov: PROVS[k] }, 'State')); });
      if(placesReady && tail.length >= 3 && !p.city){
        window.LawdbPlaces.suggest(tail, 6).filter(function(pl){
          return !cities().some(function(c){ return c.c.name === pl.name && c.c.state === pl.prov; });
        }).slice(0, 3).forEach(function(pl){
          add({ kind: 'place', icon: 'pin', main: pl.label, sub: (p.kase ? lawyersLabel(p.kase, pl.prov) : 'Lawyers') + ' nearest to ' + pl.name, t: { place: pl, caseId: p.kase || null } });
        });
      }
    }
    if(bp){
      var before = items.length; named(bp, add);
      if(items.length > before && !(p.kase && (p.city || p.prov))) items = items.slice(before).concat(items.slice(0, before)); // a firm or a lawyer that was named comes first
    }
    return items.slice(0, 9 + offices);
  }
  var SUGICO = {
    search: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#5f5f5f" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>',
    pin: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#5f5f5f" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>',
    near: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#e2bd6a" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="3.2"/><circle cx="12" cy="12" r="7.5"/><path d="M12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3"/></svg>',
    firm: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#5f5f5f" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18M5 21V8l7-4 7 4v13M9 21v-6h6v6"/></svg>',
    person: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#5f5f5f" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="3.5"/><path d="M5 20c0-4 3-6 7-6s7 2 7 6"/></svg>'
  };
  var sugItems = [], sugIdx = -1;
  function drawSug(){
    var box = $('gmSug'), q = $('gmQ').value;
    var val = (document.activeElement === $('gmQ') && q === queryText()) ? '' : q;
    sugItems = suggestions(val); sugIdx = -1;
    if(!sugItems.length){
      box.innerHTML = '<div class="gm-sug-empty">No match yet. Try a city or a practice area, like <b>car accident lawyer in Miami</b>.</div>';
    } else {
      box.innerHTML = (val ? '' : '<div class="gm-sug-h">Try</div>') + sugItems.map(function(it, i){
        if(it.kind === 'office') return (sugItems[i - 1].kind === 'office' ? '' : '<div class="gm-offs">') + '<div class="gm-sug-i gm-off" role="option" id="gmSug' + i + '" data-i="' + i + '">' + esc(it.main) + '</div>' + (sugItems[i + 1] && sugItems[i + 1].kind === 'office' ? '' : '</div>');
        return '<div class="gm-sug-i" role="option" id="gmSug' + i + '" data-i="' + i + '"><span class="gm-sug-ico">' + SUGICO[it.icon] + '</span><span class="gm-sug-t"><b>' + esc(it.main) + '</b><small>' + esc(it.sub) + '</small></span></div>';
      }).join('');
    }
    box.hidden = false; $('gmTop').classList.add('searching');
  }
  function closeSug(){ var b = $('gmSug'); if(b) b.hidden = true; var t = $('gmTop'); if(t) t.classList.remove('searching'); sugIdx = -1; }
  function markSug(){
    var rows = $('gmSug').querySelectorAll('.gm-sug-i');
    for(var i = 0; i < rows.length; i++) rows[i].classList.toggle('on', i === sugIdx);
    if(rows[sugIdx]) rows[sugIdx].scrollIntoView({ block: 'nearest' });
  }
  function chooseSug(it){
    if(!it) return;
    closeSug(); $('gmQ').blur();
    go(it.t);
  }
  function go(t){
    if(t.href){ location.href = t.href; return; } // a lawyer's own page
    var kase = Object.prototype.hasOwnProperty.call(t, 'caseId') ? t.caseId : selectedCase;
    if(t.place){
      var spot = { lat: t.place.lat, lng: t.place.lng, label: t.place.label, prov: t.place.prov, me: false };
      if(!IS_FIND || typeof selectedNear === 'undefined'){ location.href = ROOT + 'find-lawyers?near=' + encodeURIComponent(spot.label) + (kase ? '&case=' + encodeURIComponent(kase) : ''); return; }
      selectedNear = spot; selectedCase = kase; selectedState = spot.prov; selectedRegion = null; selectedCityName = null;
      try { var nu = new URL(location.href); nu.searchParams.set('near', spot.label); history.replaceState({}, '', nu); } catch(e){}
      showResults(true);
      return;
    }
    if(!t.near) setNear(null);
    if(t.near){
      if(kase !== selectedCase){ pendingLocate = true; selectedCase = kase; showResults(true); } else locate();
      return;
    }
    if(t.slug){
      var f = firms.filter(function(x){ return x.slug === t.slug; })[0]; if(!f) return;
      var path = typeof CITY_PAGE_MAP !== 'undefined' && CITY_PAGE_MAP[f.city + '|' + f.state];
      var inBase = base.filter(function(x){ return x.slug === f.slug; })[0];
      if(inBase){ select(inBase); return; }
      if(!IS_FIND && path && selectedCityName !== f.city){ location.href = ROOT + path + '?firm=' + encodeURIComponent(f.slug); return; }
      pendingSlug = f.slug; selectedCase = null; selectedState = f.state; selectedRegion = f.region; selectedCityName = f.city; showResults(true);
      return;
    }
    if(t.city){
      var key = t.city.name + '|' + t.city.state;
      var cp = typeof CITY_PAGE_MAP !== 'undefined' && CITY_PAGE_MAP[key];
      var same = selectedCityName === t.city.name && selectedState === t.city.state;
      if(cp && !same){ location.href = ROOT + cp + (kase ? '?case=' + encodeURIComponent(kase) : ''); return; }
      selectedCase = kase; selectedState = t.city.state; selectedRegion = t.city.region; selectedCityName = t.city.name; showResults(true);
      return;
    }
    if(t.prov){
      if(!IS_FIND){ location.href = ROOT + 'find-lawyers?state=' + t.prov + (kase ? '&case=' + encodeURIComponent(kase) : ''); return; }
      selectedCase = kase; selectedState = t.prov; selectedRegion = null; selectedCityName = null; showResults(true);
      return;
    }
    selectedCase = kase; showResults(true);
  }
  /* A city page or state hub carries only its own state's firms (LAWDB_SCOPE). The rest are fetched the first time the search box is used,
     so a firm from another state can still be found by name. */
  var allFirms = null;
  function ensureAllFirms(){
    if(typeof LAWDB_SCOPE === 'undefined') return typeof loadFirms === 'function' ? Promise.resolve(loadFirms()) : Promise.resolve();
    if(allFirms) return allFirms;
    allFirms = fetch(ROOT + 'firms_data.json').then(function(r){ return r.json(); }).then(function(list){
      var have = {}; firms.forEach(function(f){ have[f.slug] = f; });
      list.forEach(function(f){
        if(have[f.slug]){ if(f.of) have[f.slug].of = f.of; if(f.om) have[f.slug].om = f.om; return; } // which listings are one firm: only the whole list knows
        f.dirUrl = 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(f.address || f.name).replace(/%20/g, '+');
        firms.push(f);
      });
      if(typeof indexCities === 'function') indexCities(firms);
      CITIES = null;
    }).catch(function(){ allFirms = null; });
    return allFirms;
  }
  function wireSearch(){
    var q = $('gmQ'), box = $('gmSug');
    q.addEventListener('focus', function(){ typing = true; setTimeout(function(){ try { q.select(); } catch(e){} }, 0); drawSug(); if(isMobile() && !sel) setState('peek'); loadBrain().then(function(){ if(document.activeElement === q) drawSug(); }); });
    q.addEventListener('input', function(){ drawSug(); if(q.value.length >= 3 && !placesReady) loadPlacesLib().then(function(){ if(document.activeElement === q) drawSug(); }); });
    q.addEventListener('blur', function(){ setTimeout(function(){ typing = false; closeSug(); renderQuery(); sizeApp(true); }, 160); });
    q.addEventListener('keydown', function(e){
      var n = sugItems.length;
      if(e.key === 'ArrowDown'){ e.preventDefault(); if(box.hidden) drawSug(); sugIdx = n ? (sugIdx + 1) % n : -1; markSug(); }
      else if(e.key === 'ArrowUp'){ e.preventDefault(); sugIdx = n ? (sugIdx <= 0 ? n - 1 : sugIdx - 1) : -1; markSug(); }
      else if(e.key === 'Enter'){
        e.preventDefault();
        var it = sugItems[sugIdx >= 0 ? sugIdx : 0];
        if(!it){ drawSug(); return; }
        chooseSug(it);
      }
      else if(e.key === 'Escape'){ closeSug(); q.blur(); }
    });
    box.addEventListener('mousedown', function(e){ e.preventDefault(); });
    box.addEventListener('click', function(e){ var r = e.target.closest('.gm-sug-i'); if(r) chooseSug(sugItems[+r.dataset.i]); });
    $('gmX').addEventListener('mousedown', function(e){ e.preventDefault(); });
    $('gmX').addEventListener('click', function(){
      if(document.activeElement === q || q.value){ q.value = ''; q.focus(); drawSug(); }
      else { q.focus(); }
    });
    $('gmSearchBtn').addEventListener('click', function(){ q.focus(); });
  }
  (function(){
    var u = new URLSearchParams(location.search);
    if(!IS_FIND){
      var c = u.get('case'); if(c && typeof CASE_TYPES !== 'undefined' && CASE_TYPES.some(function(x){ return x.id === c; })) selectedCase = c;
    }
    var fs = u.get('firm'); if(fs) pendingSlug = fs;
  })();

  /* fit the whole app into what is left of the screen below the page header/intro */
  var lastW = 0, lastH = 0;
  /* true while the results search box has focus: the phone keyboard shrinks the visible viewport, and that must not resize the map */
  var typing = false;
  function sizeApp(force){
    if(!app) return;
    if(typing && !force) return;
    var vh = (window.visualViewport && window.visualViewport.height) || window.innerHeight, vw = window.innerWidth;
    if(!force && vw === lastW && Math.abs(vh - lastH) < 120) return;
    lastW = vw; lastH = vh;
    var top = app.getBoundingClientRect().top + (window.pageYOffset || 0);
    var h = Math.round(vh - Math.min(top, vh * 0.45) - (isMobile() ? 6 : 58));
    app.style.setProperty('--gm-h', Math.max(isMobile() ? 480 : 560, Math.min(h, 920)) + 'px');
    // a picked firm stays in whichever of its two states it is in (peeking, or pulled up to the whole sheet); it used to be forced back to the peek on every resize, which
    // is why the sheet could not be held open once the firm sheet became taller than its card
    if(isMobile()) setState(sel ? (sheetState === 'full' ? 'full' : 'sel') : sheetState === 'sel' ? 'peek' : sheetState, true);
    if(mapOK) map.resize();
  }
  /* ------------------------------------------------------------ DOM build */
  var chipsBuilt = false;
  function buildChipsOnce(){ if(!chipsBuilt){ buildChips(); chipsBuilt = true; } }

  /* the heading block above the search: an eyebrow, the page's own h1 (its place in gold italic) and one line under it. City and state pages
     already have their h1 in a .city-hero, which is kept as it is for search engines and only styled; the Find page gets its own. */
  function buildHead(wrap, before){
    var head = document.querySelector('.city-hero');
    if(!head){
      head = document.createElement('header'); head.className = 'gm-head';
      head.innerHTML = '<h1>Trusted legal help,<span class="gm-brk"></span> <em>near you.</em></h1><p>Search by location, practice area or firm name. Every firm shows its address, phone and what it handles.</p>';
      wrap.insertBefore(head, before);
    } else {
      var h1 = head.querySelector('h1'), m = h1 && !h1.querySelector('em') && h1.textContent.match(/^(Find a Lawyer in )(.+)$/i);
      if(m) h1.innerHTML = esc(m[1]) + '<em>' + esc(m[2]) + '</em>';
    }
    head.classList.add('gm-head');
    var eb = document.createElement('div'); eb.className = 'gm-eyebrow'; eb.textContent = 'Find a lawyer';
    head.insertBefore(eb, head.firstChild);
  }

  function build(){
    var wrap = document.querySelector('.results-wrap'), stack = document.querySelector('.content-stack'), card = document.querySelector('.map-card');
    if(!wrap || !stack || !card) return false;
    document.body.classList.add('gm-on');
    app = document.createElement('div'); app.className = 'gm-app'; app.id = 'gmApp'; app.dataset.state = 'peek';
    app.innerHTML =
      '<div class="gm-mapwrap" id="gmMapWrap">' +
        '<button type="button" class="gm-area" id="gmArea" hidden>' + IC.pinG + 'Search this area</button>' +
        '<div class="gm-ctrls" id="gmCtrls">' +
          '<div class="gm-zoom"><button type="button" class="gm-zbtn" id="gmZin" aria-label="Zoom in">' + IC.plus + '</button><button type="button" class="gm-zbtn" id="gmZout" aria-label="Zoom out">' + IC.minus + '</button></div>' +
          '<button type="button" class="gm-loc" id="gmLoc" aria-label="Show lawyers near my location">' + IC.loc + '</button>' +
        '</div>' +
        '<div class="gm-toast" id="gmToast" role="status" hidden></div>' +
      '</div>' +
      '<aside class="gm-panel" id="gmPanel" aria-label="Law firm results">' +
        '<button type="button" class="gm-grab" id="gmGrab" aria-label="Expand or collapse results"><span></span></button>' +
        '<div class="gm-phead"><div><b id="gmCount"></b><small id="gmSub"></small></div>' +
          '<div class="gm-sortwrap"><button type="button" class="gm-sortbtn" id="gmSort" aria-haspopup="true" aria-expanded="false"><span class="gm-sortlbl">Sort:</span><span id="gmSortName">Recommended</span> ' + IC.chev + '</button>' +
          '<div class="gm-menu" id="gmMenu" role="menu" hidden></div></div></div>' +
        '<div class="gm-scroll" id="gmScroll"><div class="gm-sel" id="gmSel" hidden></div><div class="gm-list" id="gmList"></div></div>' +
      '</aside>';
    /* heading, then the search pill with the filters beside it, then the map card */
    buildHead(wrap, stack);
    var bar = document.createElement('div'); bar.className = 'gm-top'; bar.id = 'gmTop';
    bar.innerHTML =
      '<div class="gm-searchwrap"><div class="gm-search" role="search"><button type="button" class="gm-sbtn" id="gmSearchBtn" aria-label="Search">' + IC.search + '</button>' +
        '<input class="gm-q" id="gmQ" type="text" inputmode="search" enterkeyhint="search" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Search a city or type of lawyer" aria-label="Search lawyers by city or practice area" role="combobox" aria-expanded="false" aria-controls="gmSug">' +
        '<button type="button" class="gm-x" id="gmX" aria-label="Clear search">' + IC.x + '</button>' +
        '<button type="button" class="gm-filter" id="gmFilter" aria-label="Choose a type of lawyer">' + IC.sliders + '</button></div>' +
        '<div class="gm-sug" id="gmSug" role="listbox" hidden></div></div>' +
      '<div class="gm-chips" id="gmChips" role="group" aria-label="Filters"></div>';
    wrap.insertBefore(bar, stack);
    wrap.insertBefore(app, stack);
    mapWrap = $('gmMapWrap'); panel = $('gmPanel'); scrollEl = $('gmScroll'); listEl = $('gmList'); selEl = $('gmSel'); areaBtn = $('gmArea'); locBtn = $('gmLoc');
    mapWrap.insertBefore(card, mapWrap.firstChild);
    var note = $('stateNote'); if(note) scrollEl.insertBefore(note, selEl);
    var lb = $('listBody'); if(lb) scrollEl.appendChild(lb);
    var h2 = document.querySelector('.map-col h2'); if(h2) h2.textContent = 'On the map';

    /* sort menu */
    var menu = $('gmMenu');
    function drawMenu(){
      menu.innerHTML = SORTS.map(function(s){
        return '<button type="button" role="menuitemradio" data-sort="' + s[0] + '" aria-checked="' + (F.sort === s[0]) + '">' + s[1] + '</button>';
      }).join('');
    }
    $('gmSort').addEventListener('click', function(e){
      e.stopPropagation(); drawMenu();
      var open = menu.hidden; menu.hidden = !open; this.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    menu.addEventListener('click', function(e){
      var b = e.target.closest('button[data-sort]'); if(!b) return;
      F.sort = b.dataset.sort; menu.hidden = true; $('gmSort').setAttribute('aria-expanded', 'false');
      if(F.sort === 'near' && !userPos && !mapOK) F.sort = 'rec';
      apply(false); scrollEl.scrollTop = 0;
    });
    document.addEventListener('click', function(){ menu.hidden = true; $('gmSort').setAttribute('aria-expanded', 'false'); });

    /* chips */
    $('gmChips').addEventListener('click', function(e){
      var c = e.target.closest('.gm-chip'); if(!c) return;
      if(c.hasAttribute('data-payask')){ askPay(); return; }
      if(c.dataset.case){ tappedCase = true; selectedCase = selectedCase === c.dataset.case ? null : c.dataset.case; showResults(true); return; }
      var k = c.dataset.k; F[k] = !F[k];
      if(k === 'open' && F.open && !hours){ loadHours().then(function(){ apply(true); }); syncChips(); return; }
      areaB = null; hideArea();
      apply(true);
    });

    wireSearch();

    /* area + locate */
    areaBtn.addEventListener('click', function(){
      if(!mapOK) return;
      areaB = map.getBounds(); hideArea(); userMoved = false;
      apply(false); scrollEl.scrollTop = 0;
      if(isMobile() && !sel) setState('half');
    });
    locBtn.addEventListener('click', locate);
    $('gmZin').addEventListener('click', function(){ if(mapOK) map.zoomIn({ duration: REDUCED ? 0 : 250 }); });
    $('gmZout').addEventListener('click', function(){ if(mapOK) map.zoomOut({ duration: REDUCED ? 0 : 250 }); });
    $('gmFilter').addEventListener('mousedown', function(e){ e.preventDefault(); });
    $('gmFilter').addEventListener('click', function(){ var q = $('gmQ'); if(document.activeElement !== q) q.focus(); q.value = ''; drawSug(); });

    /* list / selection delegation */
    function onItem(e){
      var pg = e.target.closest && e.target.closest('[data-pg]');
      if(pg){
        var n = +pg.dataset.pg;
        if(!pg.disabled && n >= 1 && n !== page){
          page = n; renderPanel(); scrollEl.scrollTop = 0;
          var on = e.detail === 0 && listEl.querySelector('.gm-pg-n.on'); if(on) on.focus({ preventScroll: true });
        }
        return;
      }
      if(e.target.closest('[data-back]')){ clearSel(); return; }
      var tb = e.target.closest('[data-tab]'); if(tb && selEl.contains(tb)){ selTab = tb.dataset.tab; syncTabs(); return; }
      var pk = e.target.closest('[data-pick]');
      if(pk && selEl.contains(pk)){ for(var q = 0; q < base.length; q++) if(base[q].slug === pk.dataset.pick){ select(base[q], false); break; } return; }
      var sh = e.target.closest('[data-share]');
      if(sh && selEl.contains(sh)){ shareFirm(sh); return; }
      if(e.target.closest('[data-reset]')){
        if(areaB){ areaB = null; apply(true); }
        else { F.feat = F.top = F.rev = F.open = false; wantPay(''); apply(true); }
        return;
      }
      if(e.target.closest('#gmAll')){ areaB = null; apply(true); return; }
    }
    panel.addEventListener('click', onItem);
    panel.addEventListener('toggle', function(e){ var d = e.target; if(d && d.dataset && d.dataset.acc) accOpen[d.dataset.acc] = d.open; }, true);

    setupSheet();
    var rt; window.addEventListener('resize', function(){ if(typing) return; clearTimeout(rt); rt = setTimeout(function(){ sizeApp(false); if(mapOK) map.resize(); if(view.length > PER && pageSlots() !== lastSlots) renderPanel(); }, 120); });
    window.addEventListener('orientationchange', function(){ setTimeout(function(){ sizeApp(true); }, 250); });
    var onMQ = function(){ setState(sheetState === 'sel' && !sel ? 'peek' : sheetState, true); if(mapOK) setTimeout(function(){ map.resize(); }, 50); };
    if(MQ.addEventListener) MQ.addEventListener('change', onMQ); else if(MQ.addListener) MQ.addListener(onMQ);
    return true;
  }

  /* an earlier version of the page may already have started its own map: restart cleanly */
  if(mapReady){ try { map.remove(); } catch(e){} map = null; mapReady = null; }
  if(!build()) return;
  sizeApp(true); setState('peek', true);
  var res = $('results');
  if(res && res.classList.contains('active')){
    try { showResults(true); } catch(e){}
  }
})();
