(function(){
  function setOpen(c,o){ c.classList.toggle('open',o); var t=c.querySelector('.ls-toggle'); if(t){ t.setAttribute('aria-expanded',o); t.textContent=o?'Close':'Send message'; } }
  document.addEventListener('click',function(e){
    var t=e.target.closest('.ls-toggle');
    if(t){ var c=t.closest('.lead-slim'); setOpen(c,!c.classList.contains('open')); return; }
    var a=e.target.closest('a[href^="#leadForm-"]');
    if(a){ var f=document.getElementById(a.getAttribute('href').slice(1)); var c2=f&&f.closest('.lead-slim'); if(c2){ e.preventDefault(); setOpen(c2,true); c2.scrollIntoView({behavior:'smooth',block:'center'}); } }
  });
})();

/* swipe-row arrows */
(function(){
  document.querySelectorAll('.lw-car').forEach(function(c){
    var t=c.querySelector('.lw-track'), p=c.querySelector('.lw-prev'), n=c.querySelector('.lw-next');
    if(!t||!p||!n) return;
    function upd(){ p.disabled=t.scrollLeft<4; n.disabled=t.scrollLeft+t.clientWidth>=t.scrollWidth-4; }
    p.addEventListener('click',function(){ t.scrollBy({left:-t.clientWidth*0.8,behavior:'smooth'}); });
    n.addEventListener('click',function(){ t.scrollBy({left:t.clientWidth*0.8,behavior:'smooth'}); });
    t.addEventListener('scroll',upd,{passive:true}); window.addEventListener('resize',upd); upd();
  });
})();

/* business hours: highlight today + open-now badge (firm's own timezone) */
(function(){
  var c=document.querySelector('.hours-card'); if(!c) return;
  try{
    var tz=c.getAttribute('data-tz')||'America/New_York';
    var parts=new Intl.DateTimeFormat('sv-SE',{timeZone:tz,weekday:'short',hour:'2-digit',minute:'2-digit',hour12:false}).formatToParts(new Date());
    var o={}; parts.forEach(function(p){o[p.type]=p.value;});
    var map={Mon:1,Tue:2,Wed:3,Thu:4,Fri:5,Sat:6,Sun:7};
    var d=map[o.weekday], mins=(parseInt(o.hour,10)%24)*60+parseInt(o.minute,10);
    var li=c.querySelector('li[data-d="'+d+'"]'); if(!li) return;
    li.classList.add('today');
    var open=false;
    (li.getAttribute('data-iv')||'').split(';').forEach(function(iv){
      if(!iv) return; var a=iv.split('-'), s=a[0].split(':'), e=a[1].split(':');
      var sm=+s[0]*60+(+s[1]), em=+e[0]*60+(+e[1]);
      if(mins>=sm && mins<em) open=true;
    });
    var st=c.querySelector('.hc-status'); st.hidden=false;
    st.textContent=open?'Open now':'Closed now'; if(!open) st.classList.add('off');
  }catch(e){}
})();

/* ===== polish pass: header shadow, scroll reveal, image fade, count-up ===== */
(function(){
  var reduce=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var hdr=document.querySelector('.site-header');
  function onScroll(){ var y=window.scrollY||0; if(hdr) hdr.classList.toggle('scrolled',y>8); }
  window.addEventListener('scroll',onScroll,{passive:true}); onScroll();
  if(reduce) return;
  /* image fade for lazy images that are not loaded yet */
  document.querySelectorAll('img[loading="lazy"]').forEach(function(im){
    if(im.complete) return; im.classList.add('lz');
    var done=function(){ im.classList.add('lz-in'); }; im.addEventListener('load',done); im.addEventListener('error',done);
  });
  /* scroll reveal (only things currently below the fold) */
  if(!('IntersectionObserver' in window)) return;
  var sel='.section-head,.case-tile,.compare-card,.pillar,.news-item,.cb-col,.about-stat,.lwa-h,.lwa-lede,.guide,.services,.from-firm,.map-embed,.nearby,.lead-slim,.feat-swipe .lw-car,.cta-box,.intro';
  var vh=window.innerHeight, els=[].slice.call(document.querySelectorAll(sel)).filter(function(e){ return e.getBoundingClientRect().top>vh*0.92 && !e.closest('.lw-track'); });
  if(!els.length) return;
  var io=new IntersectionObserver(function(es){ es.forEach(function(en){ if(en.isIntersecting){ en.target.classList.add('in'); io.unobserve(en.target); } }); },{threshold:0.08,rootMargin:'0px 0px -6% 0px'});
  els.forEach(function(e,i){ var sib=[].indexOf.call(e.parentNode.children,e); e.style.setProperty('--rvd',(Math.min(sib%4,3)*0.08)+'s'); e.classList.add('rv'); io.observe(e); });
  setTimeout(function(){ document.querySelectorAll('.rv:not(.in)').forEach(function(e){ var r=e.getBoundingClientRect(); if(r.top<window.innerHeight) e.classList.add('in'); }); },2500);
  /* hero stat count-up */
  var stats=document.querySelectorAll('.h3-stats b');
  if(stats.length){ stats.forEach(function(b){ var n=parseInt(b.textContent.replace(/\D/g,''),10); if(!n) return; var t0=null,dur=1100; b.textContent='0';
    function f(t){ if(!t0) t0=t; var p=Math.min(1,(t-t0)/dur); b.textContent=Math.round(n*(1-Math.pow(1-p,3))); if(p<1) requestAnimationFrame(f); else b.textContent=n; } requestAnimationFrame(f); }); }
})();
// Once someone has signed in on this device, the site shows the member side (avatar, account panel, phone tab bar).
(function(){ try{ if(localStorage.getItem('lawdb_in')!=='1') return;
  var swap=function(){ [].forEach.call(document.querySelectorAll('a[href="/account/"]'),function(a){ if(/^\s*Sign in\s*$/.test(a.textContent)) a.textContent='My account'; });
    var s=document.createElement('script'); s.src='/lw-app.js'; s.defer=true; document.head.appendChild(s); };
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',swap); else swap(); }catch(e){} })();

/* ===== Traffic counts (first-party, no cookies, no IP address or browser details kept; see the Privacy Policy) =====
   Sends nothing for anyone whose browser says Do Not Track / Global Privacy Control, nothing from the member and admin areas, and nothing from a browser the site owner has marked as theirs (lawdb_skip).
   Pages that run before this file loads queue their messages on window.lwq; they are sent from here. */
(function(){
  var queued = Array.isArray(window.lwq) ? window.lwq : [];
  var path = location.pathname.replace(/\/+$/,'') || '/';
  var mine = false; /* the site owner's own devices: a note in this browser, set when the admin area is opened on it (Traffic tab turns it off) */
  try{ mine = localStorage.getItem('lawdb_skip') === '1'; }catch(e){}
  var off = mine || navigator.doNotTrack === '1' || window.doNotTrack === '1' || navigator.globalPrivacyControl === true || /^\/(admin|account|api)(\/|$)/.test(path);
  function post(o){
    if(off || !o) return;
    try{
      var body = JSON.stringify(o);
      if(!(navigator.sendBeacon && navigator.sendBeacon('/api/a', new Blob([body], {type:'application/json'}))))
        fetch('/api/a', {method:'POST', headers:{'content-type':'application/json'}, body:body, keepalive:true});
    }catch(e){}
  }
  window.lwq = { push: post };
  queued.forEach(function(o){ post(o); });
  if(off) return;

  /* one page view; "fresh" marks the first page of a browser-tab visit (a note kept only in this tab, gone when it closes) */
  var host = '';
  try{ host = document.referrer ? new URL(document.referrer).hostname : ''; }catch(e){}
  if(host === location.hostname) host = '';
  var fresh;
  try{ fresh = sessionStorage.getItem('lw_s') ? 0 : 1; sessionStorage.setItem('lw_s','1'); }catch(e){ fresh = document.referrer && !host ? 0 : 1; }
  var utm = '';
  try{ utm = (new URLSearchParams(location.search).get('utm_source') || '').slice(0,30); }catch(e){}
  /* "v" marks the first look at a firm's page in this browser tab (a note kept only in this tab), so the firm's dashboard can count visitors, not just page views */
  var v = 0;
  var fmeta = document.querySelector('meta[name="lawdb-firm"]');
  var firmHome = !!fmeta && path === '/' + fmeta.getAttribute('content');   /* a firm's own page is lawdb.ai/<handle> */
  if(firmHome){
    try{ v = sessionStorage.getItem('lw_v:'+path) ? 0 : 1; sessionStorage.setItem('lw_v:'+path,'1'); }catch(e){ v = 1; }
  }
  post({ t:'pv', p:path, m: (window.innerWidth || screen.width) < 760 ? 1 : 0, s:fresh, r:host, u:utm, v:v });

  /* the clicks that matter on a firm page (each is counted for the firm's own dashboard) and the buttons that sell Featured */
  var NETS = { 'facebook.com':'facebook', 'fb.com':'facebook', 'instagram.com':'instagram', 'linkedin.com':'linkedin', 'x.com':'x', 'twitter.com':'x', 'youtube.com':'youtube', 'youtu.be':'youtube' };
  function net(href){
    try{ return NETS[new URL(href, location.href).hostname.split('.').slice(-2).join('.')] || ''; }catch(e){ return ''; }
  }
  function ev(name){ post({ t:'ev', e:name, p:path }); }
  var onFirm = firmHome;
  document.addEventListener('click', function(e){
    var el = e.target && e.target.closest ? e.target.closest('a,button') : null;
    if(!el) return;
    var href = el.getAttribute('href') || '';
    if(el.hasAttribute('data-follow')) return ev('follow');
    if(el.hasAttribute('data-claim')) return ev('claim');
    if(/plan=featured/.test(href)) return ev('cta-featured');
    if(/^\/list-your-firm/.test(href)) return ev('cta-list');
    if(el.classList.contains('li-book')) return ev(el.classList.contains('li-book-off') ? 'book-locked' : 'book');
    if(/^tel:/i.test(href)) return ev('call');
    if(!onFirm && !el.closest('.li-actions')) return;
    if(/^mailto:/i.test(href)) return ev('email');
    if(el.hasAttribute('data-open-contact')) return ev('message');
    if(el.hasAttribute('data-lawdb-rating')) return ev('rate');
    if(el.hasAttribute('data-story') || el.closest('.lw-bc,.article-teaser,.from-firm') ) return ev('blog');
    if(el.classList.contains('read-link')) return ev('blog');
    if(!/^https?:/i.test(href)) return;
    var n = net(href);
    if(n && !el.closest('.lw-car,.pf-like,.nearby')) return ev('social-' + n);
    if(/google\.[a-z.]+\/maps/.test(href) || /goo\.gl\/maps|maps\.app\.goo\.gl/.test(href)){
      if(el.closest('.socials') && /review/i.test(el.textContent)) return ev('reviews');
      if(/google reviews/i.test(el.textContent)) return ev('reviews');
      return ev('directions');
    }
    if(el.closest('.lw-car,.pf-like,.nearby,.pa-grid,.pf-crumb')) return;
    try{ if(new URL(href, location.href).hostname.replace(/^www\./,'') !== location.hostname.replace(/^www\./,'')) return ev('website'); }catch(err){}
  }, true);
})();

// LawDB AI help bot: the round button at the bottom right of every public page (the home page loads it itself).
(function(){
  if (window.__lawdbAI || /^\/(admin|account)(\/|$)/.test(location.pathname) || document.querySelector('script[src*="ai-search.js"]')) return;
  var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/ai-search.css?v=8'; document.head.appendChild(l);
  var s = document.createElement('script'); s.src = '/ai-search.js?v=7'; s.defer = true; document.head.appendChild(s);
})();

/* Firm logos, wherever they are drawn: shown whole, on the logo's own colour (edge to edge, no white frame around a coloured square), or on charcoal when it is a white drawing that cannot be
   seen on white. The colour comes from /logo-bg.json (by picture address, the same list the Worker uses: src/lib/logo-look.js); a picture on LawDB itself is read here. */
(function(){
  var BOX='.li-logo,.pf-like-av,.pmc-mono,.pmc-logo,.lc-cover.brand,.lc-logo,.aic-logo,.hv-logo,.ls-logo,.hs-logo,.hj-logo,.hb-logo,.nf-logo,.lw-feed .lw-av,.news-people .lw-av,.ns-firm .lw-av,.nh-av,.jb-av,.st-av,.d-av,.pn-logo,.gm-i-thumb';
  var list=null, wait=[];
  function key(u){ var s=u.origin===location.origin?u.pathname.slice(1):u.href, h=2166136261; for(var i=0;i<s.length;i++){ h^=s.charCodeAt(i); h=Math.imul(h,16777619); } return (h>>>0).toString(36); }
  function paint(img,box,v){
    if(!v) return;
    var c=v===1?'#2a2a2a':'#'+v;
    box.style.background=c; img.style.background=c;
    if(box.classList.contains('brand')) box.style.borderBottomColor=c;
    else if(v!==1) img.style.padding='0';
  }
  function read(img){ // 0: stays on white, 1: charcoal, 'rrggbb': its own colour
    var w=img.naturalWidth, h=img.naturalHeight, k=Math.min(1,120/Math.max(w,h)), c=document.createElement('canvas');
    w=c.width=Math.max(2,Math.round(w*k)); h=c.height=Math.max(2,Math.round(h*k));
    var x=c.getContext('2d'); x.drawImage(img,0,0,w,h);
    var d=x.getImageData(0,0,w,h).data, edge=[], n=0, onWhite=0, onDark=0, all=0;
    for(var p=0;p<w*h;p++){
      var i=p*4, r=d[i], g=d[i+1], b=d[i+2], a=d[i+3], cx=p%w, cy=(p/w)|0;
      if(cx===0||cy===0||cx===w-1||cy===h-1){ n++; if(a>200) edge.push([r,g,b]); }
      if(a>128){ all++; var l=.299*r+.587*g+.114*b, s=Math.max(r,g,b)-Math.min(r,g,b); if((l>205&&s<60)||l>235) onWhite++; if(l<85&&s<90) onDark++; }
    }
    if(!all) return 0;
    if(edge.length/n<.6) return onWhite/all>.25&&onWhite>1.3*onDark?1:0;
    var m=[0,1,2].map(function(q){ return edge.map(function(e){ return e[q]; }).sort(function(a,b){ return a-b; })[edge.length>>1]; });
    return Math.min(m[0],m[1],m[2])>=238?0:m.map(function(v){ return ('0'+v.toString(16)).slice(-2); }).join('');
  }
  function fit(img){
    var box=img.closest&&img.closest(BOX); if(!box||!img.naturalWidth||img.getAttribute('data-fit')===img.src) return;
    if(/lw-person|lp-head/.test((box.parentNode||{}).className||'')) return; // a lawyer's photo
    img.setAttribute('data-fit',img.src);
    var u; try{ u=new URL(img.src); }catch(e){ return; }
    if(u.origin===location.origin){ try{ paint(img,box,read(img)); }catch(e){} return; }
    if(list) return paint(img,box,list[key(u)]);
    wait.push(function(){ paint(img,box,list[key(u)]); });
    if(wait.length===1) fetch('/logo-bg.json').then(function(r){ return r.json(); }).then(function(j){ list=j; wait.forEach(function(f){ f(); }); }).catch(function(){ /* the logos stay on white */ });
  }
  document.addEventListener('load',function(e){ if(e.target&&e.target.tagName==='IMG') fit(e.target); },true);
  Array.prototype.forEach.call(document.images,function(i){ if(i.complete) fit(i); });
})();
