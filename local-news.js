/* The news under the map (Find page, state pages, city pages): stories from the firms in the place and practice area picked on the map, as big cards that keep coming as you scroll.
   Data: GET /api/local-news?state=&city=&type=&offset= -> { html, next, total, title } (src/routes/home-news.js). A state or city page already holds its first cards.
   /lawdb-map.js calls lawdbLocalNews.sync() each time the list changes; nothing is fetched unless the place or the practice area really changed. */
(function(){
  'use strict';
  var sec = document.getElementById('localNews'); if(!sec) return;
  var head = document.getElementById('lnH'), feed = document.getElementById('lnFeed'), more = document.getElementById('lnMore'), msg = document.getElementById('lnMsg'), end = document.getElementById('lnEnd');
  var AUTO_MAX = 6; // screens of stories that load by themselves; then the button asks, so the end of the page can be reached
  var key = feed.getAttribute('data-key'), next = key === null ? null : (feed.getAttribute('data-next') === '' ? null : +feed.getAttribute('data-next'));
  var auto = 0, busy = false, seq = 0, near = false, stale = key === null;

  // what is picked on the page (the page script's own variables)
  function picked(){
    var st = '', city = '', type = '';
    try { st = selectedState || (selectedNear && selectedNear.prov) || ''; city = selectedCityName || ''; type = selectedCase || ''; } catch(e){}
    return [st, city, type].join('|');
  }
  function paint(text){ more.hidden = next === null || busy; msg.hidden = !text; msg.textContent = text || ''; }
  function load(fresh){
    var mine = ++seq, k = key.split('|'); busy = true; stale = false;
    if(fresh) feed.classList.add('busy'); else msg.textContent = 'Loading more stories...', msg.hidden = false;
    more.hidden = true;
    fetch('/api/local-news?' + new URLSearchParams({ state: k[0], city: k[1], type: k[2], offset: fresh ? 0 : next })).then(function(r){ if(!r.ok) throw 0; return r.json(); }).then(function(d){
      if(mine !== seq) return; // another place was picked meanwhile
      if(fresh){ feed.innerHTML = ''; auto = 0; head.textContent = d.title; }
      feed.insertAdjacentHTML('beforeend', d.html || '');
      if(window.lawdbSocial && window.lawdbSocial.init) window.lawdbSocial.init(feed);
      next = typeof d.next === 'number' ? d.next : null; busy = false; feed.classList.remove('busy');
      paint(!feed.firstChild ? 'No stories here yet.' : next === null ? 'You are all caught up.' : '');
      if(near) reach();
    }).catch(function(){
      if(mine !== seq) return;
      busy = false; feed.classList.remove('busy');
      if(fresh){ stale = true; next = null; }
      paint('The stories did not load. Please try again.'); more.hidden = false;
    });
  }
  // the end of the feed is close: get the first stories, or the next ones
  function reach(){
    if(busy) return;
    if(stale) return load(true);
    if(next !== null && auto < AUTO_MAX){ auto++; load(false); }
  }
  function sync(){
    var k = picked();
    if(k === key) return;
    if(key !== null && k === '||' && typeof LAWDB_SCOPE !== 'undefined') return; // a state or city page before its place has been picked
    key = k; stale = true; next = null; seq++; busy = false;
    if(near || feed.firstChild) load(true);
  }
  more.addEventListener('click', function(){ load(stale); });
  if('IntersectionObserver' in window) new IntersectionObserver(function(es){ near = es[es.length - 1].isIntersecting; if(near) reach(); }, { rootMargin: '1200px 0px' }).observe(end);
  else near = true;
  if(key === null) key = picked();
  window.lawdbLocalNews = { sync: sync };
  paint(''); if(near) reach();
})();
