/* Booking a call with a law firm: the pop-up on a firm's page (the box itself is drawn by the server: src/render/booking.js), and the list of open times it shares with /your-call.
   The rules are on the server (src/lib/calls.js). Everything from the server is put on the page with textContent, never as HTML. Times are in the firm's time zone, and in the
   person's own as well when that differs. */
(function () {
  var D = document;
  var WANTS = [['free', 'Free first call'], ['aid', 'Legal aid'], ['win', 'Only if I win'], ['flat', 'Flat fee'], ['plan', 'Payment plan'], ['regular', 'I can pay a regular rate'], ['unsure', 'I\u2019m not sure yet']];
  function el(tag, cls, text) { var e = D.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function fmt(opts, iso, tz) { var o = {}; for (var k in opts) o[k] = opts[k]; if (tz) o.timeZone = tz; try { return new Intl.DateTimeFormat('en-US', o).format(new Date(iso)); } catch (e) { return ''; } }
  var clock = function (iso, tz) { return fmt({ hour: 'numeric', minute: '2-digit' }, iso, tz); };
  var dayName = function (iso, tz, long) { return fmt(long ? { weekday: 'long', month: 'long', day: 'numeric' } : { weekday: 'short', month: 'short', day: 'numeric' }, iso, tz); };
  function api(method, path, body) {
    return fetch(path, { method: method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) { var e = new Error(j.error || 'Something went wrong. Please try again.'); e.status = r.status; throw e; } return j; }); });
  }

  // The open times: a row of days, then the times of the day that is chosen. days: [{ day, times: [iso] }]
  function times(box, days, tz, first, onPick) {
    box.replaceChildren();
    if (!days.length) { box.appendChild(el('p', 'fc-note', 'No times are open in the next two weeks. You can still send the firm a message.')); return; }
    var strip = el('div', 'fc-days'), grid = el('div', 'fc-times'), head = el('h3', 'fc-day');
    strip.setAttribute('role', 'group'); strip.setAttribute('aria-label', 'Days with open times');
    function show(d) {
      Array.prototype.forEach.call(strip.children, function (b) { b.setAttribute('aria-pressed', String(b.dataset.day === d.day)); });
      head.textContent = dayName(d.times[0], tz, true); grid.replaceChildren();
      d.times.forEach(function (t) {
        var b = el('button', 'fc-time', clock(t, tz)); b.type = 'button';
        if (clock(t) && clock(t) !== clock(t, tz)) b.appendChild(el('small', '', clock(t) + ' your time'));
        b.addEventListener('click', function () { onPick(t, b); });
        grid.appendChild(b);
      });
    }
    days.forEach(function (d) {
      var b = el('button', 'fc-dayb'), parts = [fmt({ weekday: 'short' }, d.times[0], tz), fmt({ month: 'short', day: 'numeric' }, d.times[0], tz)];
      b.type = 'button'; b.dataset.day = d.day; b.appendChild(el('b', '', parts[0])); b.appendChild(el('span', '', parts[1])); b.appendChild(el('small', '', d.times.length === 1 ? '1 time' : d.times.length + ' times'));
      b.addEventListener('click', function () { show(d); });
      strip.appendChild(b);
    });
    box.append(strip, head, grid);
    var start = days.filter(function (d) { return d.day === first; })[0] || days[0];
    show(start);
    var on = strip.querySelector('[aria-pressed="true"]'); if (on && first) requestAnimationFrame(function () { strip.scrollLeft = on.offsetLeft - strip.offsetLeft; });
  }
  window.LawdbCall = { el: el, fmt: fmt, api: api, times: times, clock: clock, dayName: dayName };

  // ---------------------------------------------------------------- the pop-up on a firm's page
  var box = D.querySelector('.fc-box[data-call]');
  if (!box) return;
  var slug = box.getAttribute('data-call'), url = '/api/calls/' + encodeURIComponent(slug), sheet = null, back = null;

  function close() { if (sheet) { sheet.close(); sheet.remove(); sheet = null; if (back) back.focus(); } }
  function field(label, input, hint) { var l = el('label', 'fc-field'); l.appendChild(el('span', '', label)); l.appendChild(input); if (hint) l.appendChild(el('small', '', hint)); return l; }
  function input(type, name, auto) { var i = el('input'); i.type = type; i.name = name; if (auto) i.autocomplete = auto; i.required = true; return i; }
  function select(name, list, value) { var s = el('select'); s.name = name; list.forEach(function (o) { var x = el('option', '', o[1]); x.value = o[0]; if (o[0] === value) x.selected = true; s.appendChild(x); }); return s; }

  function open(day) {
    close(); back = D.activeElement;
    sheet = el('dialog', 'fc-sheet'); sheet.setAttribute('aria-label', 'Book a call');
    var top = el('div', 'fc-top'), x = el('button', 'fc-x', '\u00d7'), body = el('div', 'fc-body');
    x.type = 'button'; x.setAttribute('aria-label', 'Close'); x.addEventListener('click', close);
    top.append(el('h2', '', 'Book a call'), x); sheet.append(top, body); body.appendChild(el('p', 'fc-note', 'Loading the open times\u2026'));
    sheet.addEventListener('click', function (e) { if (e.target === sheet) close(); });
    sheet.addEventListener('cancel', function (e) { e.preventDefault(); close(); });
    D.body.appendChild(sheet); sheet.showModal();
    api('GET', url).then(function (d) {
      if (!d.open) { body.replaceChildren(el('p', 'fc-note', 'This firm isn\u2019t taking bookings right now. You can still send them a message.')); return; }
      pickTime(body, d, day);
    }).catch(function (e) { body.replaceChildren(el('p', 'fc-err', e.message)); });
  }
  function intro(d) {
    var how = { phone: 'by phone', video: 'by video', office: 'at their office' }[d.kind] || 'by phone';
    return d.minutes + ' minutes, ' + how + (d.pay.indexOf('free') >= 0 ? '. The first call is free.' : '.');
  }
  function pickTime(body, d, day, problem) {
    var list = el('div');
    body.replaceChildren(el('p', 'fc-with', d.name), el('p', 'fc-note', intro(d)));
    if (problem) { var p = el('p', 'fc-err', problem); p.setAttribute('role', 'alert'); body.appendChild(p); }
    body.appendChild(list);
    times(list, d.days, d.tz, day, function (t) { details(body, d, t); });
  }
  var typed = {}; // kept if the person goes back to choose another time
  function details(body, d, t) {
    var want = ''; try { want = sessionStorage.getItem('lw_pay') || ''; } catch (e) { /* not kept */ }
    var f = el('form', 'fc-form'), when = el('div', 'fc-chosen'), change = el('button', 'fc-link', 'Change'), err = el('p', 'fc-err'), go = el('button', 'fc-go', 'Book my call'), trap = input('text', 'botcheck');
    var name = input('text', 'name', 'name'), phone = input('tel', 'phone', 'tel'), email = input('email', 'email', 'email'), about = el('textarea');
    var area = select('area', (d.areas.length ? d.areas : []).concat([['other', 'Something else']]), typed.area), pay = select('pay', [['', 'Choose one (optional)']].concat(WANTS), typed.pay || want);
    [name, phone, email].forEach(function (i) { i.value = typed[i.name] || ''; }); name.maxLength = 100; phone.maxLength = 30; email.maxLength = 254;
    about.name = 'about'; about.maxLength = 1500; about.rows = 3; about.value = typed.about || '';
    trap.required = false; trap.tabIndex = -1; trap.className = 'fc-trap'; trap.setAttribute('aria-hidden', 'true'); trap.autocomplete = 'off';
    function keep() { typed = { name: name.value, phone: phone.value, email: email.value, about: about.value, area: area.value, pay: pay.value }; }
    change.type = 'button'; change.addEventListener('click', function () { keep(); pickTime(body, d, fmt({ year: 'numeric', month: '2-digit', day: '2-digit' }, t, d.tz)); });
    when.append(el('b', '', dayName(t, d.tz, true) + ', ' + clock(t, d.tz)), change);
    err.hidden = true; err.setAttribute('role', 'alert'); go.type = 'submit';
    f.append(el('p', 'fc-with', d.name), when, field('Your name', name), field('Your phone', phone), field('Your email', email), field('What is it about?', area), field('How would you like to pay?', pay), field('What happened? (optional)', about), trap, err, go,
      el('p', 'fc-fine', 'We\u2019ll share these details with ' + d.name + ' so they can call you. LawDB is a directory, not a law firm, and booking a call doesn\u2019t make you a client.'));
    f.addEventListener('submit', function (e) {
      e.preventDefault(); keep(); go.disabled = true; go.textContent = 'Booking\u2026'; err.hidden = true;
      api('POST', url, { start: t, name: typed.name, phone: typed.phone, email: typed.email, area: typed.area, pay: typed.pay || undefined, about: typed.about, page: location.href.split('#')[0], botcheck: trap.value }).then(function (r) { sent(body, d, t, r.token); }).catch(function (e2) {
        if (e2.status === 409 && /taken/.test(e2.message)) return api('GET', url).then(function (n) { pickTime(body, n.open ? n : d, '', e2.message); });
        go.disabled = false; go.textContent = 'Book my call'; err.textContent = e2.message; err.hidden = false;
      });
    });
    body.replaceChildren(f); body.scrollTop = 0; name.focus({ preventScroll: true });
  }
  function sent(body, d, t, token) {
    var see = el('a', 'fc-go', 'See my call'), done = el('button', 'fc-link', 'Close'), card = el('div', 'fc-done');
    see.href = '/your-call#' + (token || ''); done.type = 'button'; done.addEventListener('click', close);
    card.append(el('p', 'fc-tick', '\u2713'), el('h3', '', 'Almost booked'), el('p', 'fc-when', dayName(t, d.tz, true) + ', ' + clock(t, d.tz)), el('p', '', d.name + ' confirms each call themselves. We\u2019ll email you as soon as they do.'),
      el('p', 'fc-note', 'If they can\u2019t make it, you can pick another time or another firm.'), see, done);
    body.replaceChildren(card); typed = {};
  }

  D.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('[data-book]');
    if (!a) return; e.preventDefault(); open(a.getAttribute('data-book'));
  });
  var m = /^#book(?:=(\d{4}-\d\d-\d\d))?$/.exec(location.hash); // a day tapped in the search results
  if (m) { open(m[1] || ''); try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* the address keeps it */ } }
})();
