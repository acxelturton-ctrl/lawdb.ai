// The pages about one kind of case (src/render/topic-page.js): numbered notes one at a time, the firm list by state, and the evidence dates.
(function () {
  var root = document.querySelector('.tp'); if (!root) return;
  var $ = function (id) { return document.getElementById(id); }, base = '/' + root.getAttribute('data-topic');

  // the drawing
  var dots = [].slice.call(root.querySelectorAll('.tp-dot')), notes = [].slice.call(root.querySelectorAll('.tp-points > li'));
  function show(i) { notes.forEach(function (n, k) { n.hidden = k !== i; }); dots.forEach(function (d, k) { d.classList.toggle('on', k === i); if (k === i) d.setAttribute('aria-current', 'true'); else d.removeAttribute('aria-current'); }); at = i; }
  var at = 0;
  if (dots.length) {
    root.classList.add('js');
    dots.forEach(function (d, i) { d.addEventListener('click', function (e) { e.preventDefault(); show(i); }); });
    var nav = document.createElement('p'); nav.className = 'tp-nav';
    nav.innerHTML = '<button type="button" aria-label="Previous">\u2190</button><button type="button" aria-label="Next">\u2192</button>';
    nav.firstChild.onclick = function () { show((at + notes.length - 1) % notes.length); }; nav.lastChild.onclick = function () { show((at + 1) % notes.length); };
    root.querySelector('.tp-say').appendChild(nav); show(0);
  }

  // a long list opens nine at a time
  function trim() {
    var list = $('tp-firms'), all = [].slice.call(list.children), n = 9, old = list.nextElementSibling;
    if (old && old.className === 'tp-more') old.remove();
    if (all.length <= n + 2) return;
    var b = document.createElement('button'); b.type = 'button'; b.className = 'tp-more'; b.textContent = 'Show more firms'; list.after(b);
    function draw() { all.forEach(function (li, i) { li.hidden = i >= n; }); if (n >= all.length) b.remove(); }
    b.onclick = function () { var first = all[n]; n += 9; draw(); if (first) first.querySelector('.tp-name').focus({ preventScroll: true }); }; draw();
  }
  trim();

  var data = JSON.parse($('tp-data').textContent);
  $('tp-state').form.addEventListener('submit', function (e) { e.preventDefault(); var s = $('tp-state').value; if (s !== here) setState(s); $('firms').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); });

  // the state menus change the page in place, and the address with it so it can be shared
  var picks = [$('tp-state'), $('tp-state2'), $('tp-state3')], turn = 0, here = $('tp-state').value;
  function setState(s) {
    here = s; picks.forEach(function (p) { p.value = s; });
    $('tp-in').textContent = s ? ' in ' + data.names[s] : ''; $('tp-rules').innerHTML = s ? data.rules[s] : ''; due();
    try { history.replaceState(null, '', base + (s ? '?in=' + s : '')); } catch (e) { /* the page still works */ }
    var mine = ++turn, list = $('tp-firms'); list.classList.add('wait');
    fetch(base + '?partial=1' + (s ? '&in=' + s : '')).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (d) {
      if (mine !== turn) return; list.innerHTML = d.html; $('tp-line').innerHTML = d.line; trim(); list.classList.remove('wait');
    }).catch(function () { if (mine === turn) location.href = base + (s ? '?in=' + s : ''); });
  }
  picks.slice(1).forEach(function (p) { p.addEventListener('change', function () { setState(this.value); }); });

  // the last day to ask for a license hearing: the day after counts as day one
  var from = $('tp-from');
  function due() {
    var box = root.querySelector('.tp-due'); if (!box || !from) return;
    var p = /^(\d{4})-(\d\d)-(\d\d)$/.exec(from.value), big = box.querySelector('b'), say = box.querySelector('span'); box.classList.remove('late');
    if (!p || +p[1] < 2000) { big.textContent = 'Put in the date'; say.textContent = 'and we will count the days'; return; }
    var n = new Date(), today = new Date(n.getFullYear(), n.getMonth(), n.getDate()), last = new Date(+p[1], +p[2] - 1, +p[3] + +box.getAttribute('data-n')), left = Math.round((last - today) / 864e5);
    big.textContent = last.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
    say.textContent = left < 0 ? 'was the last day, by our count. Call a lawyer today: some states allow a late request for a good reason.' : left === 0 ? 'is today, and it is the last day by our count.' : 'is the last day, by our count. ' + left + (left === 1 ? ' day' : ' days') + ' left.';
    box.classList.toggle('late', left < 3);
  }
  if (from) { from.parentNode.hidden = false; from.addEventListener('input', due); due(); }

  // what an offer leaves (the same sums are in src/render/topic-page.js)
  var sums = root.querySelector('.tp-sums');
  if (sums) {
    sums.hidden = false; root.querySelector('.tp-slip-h span').textContent = 'Your numbers';
    var val = function (id, max) { var v = parseFloat($(id).value); return v > 0 ? Math.min(v, max) : 0; }, usd = function (n) { return '$' + Math.abs(Math.round(n)).toLocaleString('en-US'); };
    var work = function () {
      var o = val('of-offer', 1e9), c = val('of-costs', 1e9), m = val('of-bills', 1e9), f = Math.max(0, $('of-when').value === 'after' ? o - c : o) * val('of-fee', 100) / 100, left = o - f - c - m;
      $('ol-offer').textContent = usd(o); $('ol-fee').textContent = '-' + usd(f); $('ol-costs').textContent = '-' + usd(c); $('ol-bills').textContent = '-' + usd(m);
      $('ol-left').textContent = (left < 0 ? '-' : '') + usd(left); $('ol-left').parentNode.classList.toggle('none', left <= 0);
    };
    sums.addEventListener('input', work); work();
  }

  // the evidence clock: whole days, in the reader's own calendar
  var day = $('tp-day'); if (!day) return; day.parentNode.hidden = false;
  var now = new Date(), two = function (n) { return (n < 10 ? '0' : '') + n; }; day.max = now.getFullYear() + '-' + two(now.getMonth() + 1) + '-' + two(now.getDate());
  function ends(y, m, d, n, u) { var mm = m + (u === 'y' ? n * 12 : n), last = new Date(y, mm + 1, 0).getDate(); return new Date(y, mm, Math.min(d, last)); }
  function tick() {
    var p = /^(\d{4})-(\d\d)-(\d\d)$/.exec(day.value), today = new Date(now.getFullYear(), now.getMonth(), now.getDate()), ok = p && day.value <= day.max && +p[1] >= 2000;
    [].forEach.call(root.querySelectorAll('.tp-clock li'), function (li) {
      var out = li.querySelector('.tp-left'), n = +li.getAttribute('data-n'), u = li.getAttribute('data-u'); li.className = ''; out.textContent = '';
      if (!ok || !n) return;
      var d0 = new Date(+p[1], +p[2] - 1, +p[3]), past, msg;
      if (u === 'h') { var days = Math.round((today - d0) / 864e5); past = days > Math.ceil(n / 24); msg = past ? 'Window closed' : 'Closes ' + n + ' hours after the crash'; }
      else { var e = ends(+p[1], +p[2] - 1, +p[3], n, u), left = Math.round((e - today) / 864e5); past = left < 0;
        msg = past ? 'Could be gone since ' : 'Kept until at least '; msg += e.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); if (!past) msg += left === 0 ? ' (today)' : left < 100 ? ' (' + left + (left === 1 ? ' day)' : ' days)') : ''; }
      out.textContent = msg; li.className = past ? 'past' : 'open';
    });
  }
  day.addEventListener('input', tick); tick();
})();
