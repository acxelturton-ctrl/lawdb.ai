/* One booked call (your-call.html). /your-call#<secret> is the person's side: see it, change it, cancel it, say how it went, or find another firm. /your-call#firm-<secret> is the firm's
   side, from the link in its email: confirm, ask for another time, or say no. A browser never sends the part after # to a server or in a referrer. Opening a link never changes anything
   by itself (mail programs open links to check them): every change is a button here. Everything from the server is put on the page with textContent, never as HTML. */
(function () {
  var D = document, app = D.getElementById('ykApp'), K = window.LawdbCall;
  if (!app || !K) return;
  var el = K.el, title = D.getElementById('ykTitle'), eye = D.getElementById('ykEye'), body = D.getElementById('ykBody');
  var m = /^#(firm-)?([0-9a-f]{48})$/.exec(location.hash || ''), firm = !!(m && m[1]), base = m ? (firm ? '/api/firm-call/' : '/api/call/') + m[2] : '';
  var choosing = false;
  function card(gold) { var c = el('div', 'yk-card' + (gold ? ' gold' : '')); for (var i = 1; i < arguments.length; i++) if (arguments[i]) c.appendChild(arguments[i]); return c; }
  function row() { var r = el('div', 'yk-row'); for (var i = 0; i < arguments.length; i++) if (arguments[i]) r.appendChild(arguments[i]); return r; }
  function link(cls, text, href, out) { var a = el('a', cls, text); a.href = href; if (out) { a.target = '_blank'; a.rel = 'noopener'; } return a; }
  function draw(head, parts) { title.textContent = head; body.replaceChildren(); parts.forEach(function (p) { if (p) body.appendChild(p); }); }
  function problem(text) { var e = body.querySelector('.fc-err') || el('p', 'fc-err'); e.textContent = text; e.setAttribute('role', 'alert'); body.prepend(e); e.scrollIntoView({ block: 'center' }); }
  function act(path, data, btn) {
    if (btn) btn.disabled = true;
    return K.api('POST', base + '/' + path, data || {}).then(function (d) { choosing = false; render(d); scrollTo(0, 0); }).catch(function (e) {
      if (btn) btn.disabled = false;
      if (e.status === 409) return K.api('GET', base).then(function (d) { render(d); problem(e.message); });
      problem(e.message);
    });
  }
  function button(cls, text, path, data, sure) { var b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', function () { if (sure && !confirm(sure)) return; act(path, data, b); }); return b; }
  var gone = function () { draw('This link is no longer active', [card(false, el('p', '', 'The call may be old, or the link may be cut off. Try the link in your email again, or write to info@lawdb.ai.'), row(link('fc-go', 'Find a lawyer', '/find-lawyers')))]); };

  // ---- the firm
  function firmSide(d) {
    eye.textContent = d.firm.name;
    var facts = el('dl', 'yk-facts');
    function fact(k, v, href) { if (!v) return; var dd = el('dd'); facts.append(el('dt', '', k), dd); if (href) dd.appendChild(link('', v, href)); else dd.textContent = v; }
    fact('Name', d.person.name); fact('Phone', d.person.phone, 'tel:' + d.person.phone.replace(/[^\d+]/g, '')); fact('Email', d.person.email, 'mailto:' + d.person.email); fact('About', d.area); fact('Would like to pay', d.want); fact('What happened', d.person.message);
    var first = d.person.name.split(/\s+/)[0] || 'the client', open = (d.status === 'waiting' || d.status === 'confirmed') && !d.started;
    var head = { waiting: 'Can you take this call?', confirmed: d.started ? 'Your call with ' + first : 'You\u2019re all set', moved: 'We asked them for another time', declined: 'We told them you can\u2019t take it', expired: 'This time was released', cancelled: first + ' cancelled this call', done: 'This call took place', missed: 'The client says nobody called' }[d.status];
    var note = { waiting: 'Please confirm by ' + d.confirmBy + '. After that we offer them another time or another firm.', confirmed: d.started ? '' : 'We told ' + first + ' to expect your call. We\u2019ll remind you both an hour before.', moved: 'When ' + first + ' picks a new time, we\u2019ll email you to confirm it.', declined: 'We\u2019re helping them find another firm.', expired: 'It wasn\u2019t confirmed in time, so we offered ' + first + ' another time or another firm.', cancelled: 'That time is open again.' }[d.status] || '';
    draw(head, [card(true, el('p', 'yk-when', d.when), el('p', '', d.minutes + '-minute ' + ({ video: 'video call', office: 'meeting at your office' }[d.kind] || 'phone call')), note ? el('p', 'fc-note', note) : null,
      open ? row(d.status === 'waiting' ? button('fc-go', 'Yes, confirm this call', 'confirm') : null, button('fc-link', 'Ask for another time', 'another', {}, 'Ask ' + first + ' to pick another time? We\u2019ll email them.'), button('fc-link', 'I can\u2019t take this case', 'decline', {}, 'Tell ' + first + ' you can\u2019t take this one? We\u2019ll help them find another firm.')) : null),
      card(false, el('h2', '', 'Who you\u2019re calling'), facts), row(link('fc-link', 'Change my call times', '/account/#calls'))]);
  }

  // ---- the person
  function others(d) {
    if (!d.others.length) return card(false, el('h2', '', 'Find another firm'), el('p', '', 'Search every firm on LawDB by city, area of law and how you\u2019d like to pay.'), row(link('fc-go', 'Find a lawyer', '/find-lawyers')));
    var c = card(false, el('h2', '', 'Other firms with times open'), el('p', 'fc-note', 'We won\u2019t send them your details unless you book with them.'));
    d.others.forEach(function (o) { var a = link('yk-firm', '', o.path + '#book'), s = el('span'); s.append(el('b', '', o.name), el('small', '', o.city + ' \u00b7 next: ' + K.dayName(o.next, o.tz) + ', ' + K.clock(o.next, o.tz))); a.append(s, el('i', '', 'See times')); c.appendChild(a); });
    return c;
  }
  function picker(d, head) {
    var c = card(true, el('h2', '', head)), list = el('div'); c.appendChild(list);
    K.times(list, d.days, d.tz, '', function (t, b) { if (confirm('Ask for ' + K.dayName(t, d.tz, true) + ' at ' + K.clock(t, d.tz) + '?')) act('pick', { start: t }, b); });
    return c;
  }
  function personSide(d) {
    eye.textContent = 'Your call with ' + d.firm.name;
    var live = d.status === 'waiting' || d.status === 'confirmed', move = el('button', 'fc-link', 'Change the time'), cancel = button('fc-link', 'Cancel', 'cancel', {}, 'Cancel this call?');
    move.type = 'button'; move.addEventListener('click', function () { choosing = true; render(d); });
    var reach = d.firm.phone ? el('p', 'fc-note', 'Need to reach them? Call ' + d.firm.phone + '.') : null;
    if (live && d.over) return draw('Did they call you?', [card(true, el('p', 'yk-when', d.when), el('p', '', 'Tell us how it went with ' + d.firm.name + '. It helps the next person.'), row(button('fc-go', 'Yes, we talked', 'happened', { called: true }), button('fc-link', 'No, nobody called', 'happened', { called: false })))]);
    if (live && choosing) { var keep = el('button', 'fc-link', 'Keep my current time'); keep.type = 'button'; keep.addEventListener('click', function () { choosing = false; render(d); }); return draw('Pick a new time', [picker(d, 'Open times'), row(keep)]); }
    if (live) {
      var ok = d.status === 'confirmed', bring = card(false, el('h2', '', 'Have these ready if you can')), ul = el('ul');
      d.bring.forEach(function (b) { ul.appendChild(el('li', '', b)); }); bring.appendChild(ul);
      return draw(ok ? 'You\u2019re booked' : 'Almost booked', [card(true, el('p', 'yk-when', d.when), el('p', '', d.minutes + ' minutes with ' + d.firm.name + (d.freeCall ? '. The first call is free.' : '.')), el('p', '', ok ? d.how : 'They confirm each call themselves. We\u2019ll email you as soon as they do.'), ok ? reach : null,
        row(ok ? link('fc-go', 'Add to my calendar', base + '/calendar.ics') : null, d.canMove ? move : null, cancel)), d.bring.length ? bring : null]);
    }
    if (d.status === 'moved') return draw('Pick another time', [el('p', 'mk-lede', d.firm.name + ' can\u2019t make ' + d.when + ', but they\u2019d still like to talk.'), d.canMove ? picker(d, 'Open times with ' + d.firm.name) : null, others(d)]);
    if (d.status === 'expired') return draw('Let\u2019s find you another time', [el('p', 'mk-lede', d.firm.name + ' didn\u2019t confirm your call in time. Try a new time with them, or talk to another firm.'), others(d), d.canMove ? picker(d, 'Or try ' + d.firm.name + ' again') : null]);
    if (d.status === 'declined') return draw('Let\u2019s find you someone else', [el('p', 'mk-lede', d.firm.name + ' can\u2019t take this one.'), others(d)]);
    if (d.status === 'missed') return draw('We\u2019re sorry nobody called', [el('p', 'mk-lede', 'Thank you for telling us. We\u2019ll talk to the firm.'), reach, others(d)]);
    if (d.status === 'cancelled') return draw('Your call is cancelled', [card(false, el('p', '', 'We told ' + d.firm.name + '. You can book again any time.'), row(link('fc-go', 'See ' + d.firm.name, d.firm.path)))]);
    draw('Thank you', [card(false, el('p', '', 'We\u2019re glad you got to talk with ' + d.firm.name + '.'), row(link('fc-go', 'Back to LawDB', '/')))]);
  }
  function render(d) { if (!d.alive) return gone(); (firm ? firmSide : personSide)(d); }
  if (!base) return gone();
  K.api('GET', base).then(render).catch(function (e) { if (e.status === 404) gone(); else draw('Something went wrong', [card(false, el('p', '', 'Please check your connection and open the link again.'))]); });
})();
