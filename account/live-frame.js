// Runs INSIDE the firm's real profile page while its owner edits it (the page comes from GET /api/account/firms/:slug/live-preview and is shown in a frame by
// account/live-editor.js). It makes the parts an owner may change editable in place, and tells the dashboard (postMessage) what changed. It saves nothing itself
// except pictures, which upload straight away like they do in the old editor. The dashboard does the saving, with the same PATCH the old form used.
// SECURITY: everything is put in with text nodes or element properties, never innerHTML. Messages are only accepted from, and sent to, this site's own dashboard.
(function () {
  'use strict';
  var BOOT = window.LW_EDIT;
  if (!BOOT || window.parent === window) return; // opened by itself: leave the page alone
  var ORIGIN = location.origin;
  var BASE = '/api/account/firms/' + encodeURIComponent(BOOT.slug);
  var doc = document;
  doc.documentElement.classList.add('lw-editing');

  function send(msg) { msg.lw = true; window.parent.postMessage(msg, ORIGIN); }
  function el(tag, props) {
    var e = doc.createElement(tag);
    Object.keys(props || {}).forEach(function (k) {
      var v = props[k];
      if (v === false || v == null) return;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    });
    var add = function (kid) {
      if (kid == null || kid === false) return;
      if (Array.isArray(kid)) return kid.forEach(add);
      e.append(kid.nodeType ? kid : doc.createTextNode(String(kid)));
    };
    for (var i = 2; i < arguments.length; i++) add(arguments[i]);
    return e;
  }
  var $ = function (sel, root) { return (root || doc).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || doc).querySelectorAll(sel)); };
  var cur = JSON.parse(JSON.stringify(BOOT.firm)); // the values as they are in the page right now
  function changed(field) { send({ type: 'change', field: field, value: cur[field] }); }

  // ---- nothing in the page may leave it or send anything while it is being edited
  doc.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a');
    if (a && !a.closest('.lw-ui')) e.preventDefault();
  }, true);
  doc.addEventListener('submit', function (e) { e.preventDefault(); e.stopPropagation(); }, true);
  doc.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.matches && e.target.matches('.lead-slim input')) e.preventDefault(); }, true);

  // ---- helpers
  var tip = function (text) { return el('span', { class: 'lw-tip lw-ui', 'aria-hidden': 'true', text: '✎ ' + text }); };
  function grow(ta) { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 2 + 'px'; }
  function fit(input) { // an input as wide as its text, so the page looks the same as it does to visitors
    var m = fit.m || (fit.m = el('span', { class: 'lw-measure', 'aria-hidden': 'true' }));
    if (!m.parentNode) doc.body.append(m);
    var cs = getComputedStyle(input);
    m.style.font = cs.font; m.style.letterSpacing = cs.letterSpacing; m.textContent = input.value || input.placeholder || ' ';
    input.style.width = Math.min(Math.max(m.offsetWidth + 14, 60), input.parentNode ? input.parentNode.clientWidth || 9999 : 9999) + 'px';
  }

  // ---- the firm's name: click it and type
  var nameEl = $('.li-name');
  if (nameEl) {
    var node = Array.prototype.find.call(nameEl.childNodes, function (n) { return n.nodeType === 3 && n.textContent.trim(); });
    var input = el('input', { class: 'lw-in lw-name lw-ui', type: 'text', maxlength: '200', value: cur.name, 'aria-label': 'Official firm name', spellcheck: 'false' });
    if (node) nameEl.replaceChild(input, node); else nameEl.prepend(input);
    nameEl.classList.add('lw-hot');
    nameEl.append(tip('Firm name'));
    input.addEventListener('input', function () { cur.name = input.value; fit(input); changed('name'); });
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); input.blur(); } });
    requestAnimationFrame(function () { fit(input); });
    window.addEventListener('resize', function () { fit(input); });
  }

  // ---- the description: click it and type (the page shows plain text; a blank line starts a new paragraph)
  var article = $('.article');
  var anchor = $('.pa-wrap') || $('.lead-slim') || $('.pf-loc');
  if (!article) {
    article = el('div', { class: 'article' });
    var card = $('.li-card');
    var after = $('.pf-tabs') || card;
    if (after && after.parentNode) after.parentNode.insertBefore(article, after.nextSibling);
    else if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(article, anchor);
  }
  if (article) {
    var ta = el('textarea', { class: 'lw-in lw-about lw-ui', maxlength: '2000', rows: '3', 'aria-label': 'About the firm', placeholder: 'Tell clients about your firm: who you help and how you work.' });
    ta.value = cur.about;
    var count = el('span', { class: 'lw-count lw-ui' });
    var upd = function () { count.textContent = ta.value.length + ' / 2000'; grow(ta); };
    article.replaceChildren(ta, el('p', { class: 'lw-note lw-ui' }, 'Plain text. A blank line starts a new paragraph. ', count));
    article.classList.add('lw-hot'); article.append(tip('About the firm'));
    ta.addEventListener('input', function () { cur.about = ta.value; upd(); changed('about'); });
    upd(); window.addEventListener('resize', upd); requestAnimationFrame(upd);
  }

  // ---- practice areas: little chips; click x to take one away, type to add one
  (function () {
    var wrap = $('.pa-wrap');
    if (!wrap) {
      wrap = el('div', { class: 'pa-wrap' }, el('h2', { text: 'Practice areas' }));
      var at = $('.article'); if (at && at.parentNode) at.parentNode.insertBefore(wrap, at.nextSibling);
    }
    var ul = $('.pa-tags', wrap);
    if (!ul) { ul = el('ul', { class: 'pa-tags' }); var h2 = $('h2', wrap); if (h2) h2.after(ul); else wrap.prepend(ul); }
    ul.classList.add('lw-tags');
    wrap.classList.add('lw-hot');
    var add = el('input', { class: 'lw-in lw-addtag lw-ui', type: 'text', maxlength: '60', placeholder: 'Add a practice area', 'aria-label': 'Add a practice area' });
    function draw() {
      ul.replaceChildren.apply(ul, cur.tags.map(function (t, i) {
        return el('li', { class: 'lw-chip' }, t, el('button', { type: 'button', class: 'lw-x lw-ui', 'aria-label': 'Remove ' + t, text: '×', onclick: function () { cur.tags.splice(i, 1); draw(); changed('tags'); } }));
      }).concat(cur.tags.length < 10 ? [el('li', { class: 'lw-addli' }, add)] : []));
    }
    function commit() {
      var parts = add.value.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
      if (!parts.length) return;
      parts.forEach(function (p) { if (cur.tags.length < 10 && cur.tags.map(function (x) { return x.toLowerCase(); }).indexOf(p.toLowerCase()) < 0) cur.tags.push(p.slice(0, 60)); });
      add.value = ''; draw(); changed('tags'); var again = $('.lw-addtag'); if (again) again.focus();
    }
    add.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); commit(); }
      else if (e.key === 'Backspace' && !add.value && cur.tags.length) { cur.tags.pop(); draw(); changed('tags'); var again = $('.lw-addtag'); if (again) again.focus(); }
    });
    add.addEventListener('blur', commit);
    draw();
  })();

  // ---- contact details: one small card for the phone, the website and the address
  (function () {
    var meta = $('.pf-meta'); if (!meta) return;
    var rows = [
      ['phone', 'Phone', 'tel', 'For example (813) 555-0100', 30],
      ['website', 'Website', 'url', 'https://', 300],
      ['address', 'Street address', 'text', 'Street address, city, state', 300],
    ];
    var fields = {};
    var pop = el('div', { class: 'lw-pop lw-ui', hidden: true, role: 'dialog', 'aria-label': 'Contact details' },
      el('b', { text: 'Contact details' }),
      rows.map(function (r) {
        var input = el('input', { type: r[2], maxlength: String(r[4]), placeholder: r[3], value: cur[r[0]], id: 'lw-c-' + r[0] });
        fields[r[0]] = input;
        input.addEventListener('input', function () { cur[r[0]] = input.value; show(r[0]); changed(r[0]); });
        return el('div', { class: 'lw-pf' }, el('label', { for: 'lw-c-' + r[0], text: r[1] }), input);
      }),
      el('p', { class: 'lw-note', text: 'The map pin follows your address when you save a new one.' }),
      el('button', { type: 'button', class: 'lw-done', text: 'Done', onclick: function () { pop.hidden = true; } }));
    var btn = el('button', { type: 'button', class: 'lw-pill lw-ui', text: '✎ Edit contact details', onclick: function () { pop.hidden = !pop.hidden; if (!pop.hidden) fields.phone.focus(); } });
    meta.append(btn);
    meta.parentNode.insertBefore(pop, meta.nextSibling);
    var host = function (u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return u; } };
    function show(k) { // update what is showing, where the page shows it
      if (k === 'phone') $$('.pf-actions a[href^="tel:"] span, .sk-call').forEach(function (s) { if (s.tagName === 'SPAN') s.textContent = cur.phone; });
      if (k === 'website') $$('.pf-meta a.pf-mi[target="_blank"]').forEach(function (a) { var last = a.lastChild; if (last && last.nodeType === 3) last.textContent = host(cur.website); });
      if (k === 'address') $$('.pf-addr b').forEach(function (b) { b.textContent = cur.address; });
    }
  })();

  // ---- pictures: the cover and the logo upload straight away (a Featured benefit, as before)
  function problem(msg) { send({ type: 'notice', kind: 'err', text: msg }); }
  function upload(kind, file) {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return problem('Please choose a JPEG, PNG or WebP picture.');
    if (file.size > 3 * 1024 * 1024) return problem('That picture is over 3 MB. Please choose a smaller one.');
    send({ type: 'notice', kind: 'ok', text: 'Uploading…' });
    fetch(BASE + '/images?kind=' + kind, { method: 'POST', headers: { 'content-type': file.type }, body: file, credentials: 'same-origin' })
      .then(function (r) { return r.json().catch(function () { return null; }).then(function (d) { if (!r.ok) throw new Error((d && d.error) || 'Upload failed (' + r.status + ')'); }); })
      .then(function () { send({ type: 'uploaded' }); })
      .catch(function (err) { problem(err.message); });
  }
  function removePic(kind) {
    fetch(BASE + '/images', { credentials: 'same-origin' }).then(function (r) { return r.json(); }).then(function (d) {
      var img = (d.images || []).filter(function (i) { return i.kind === kind; })[0];
      if (!img) throw new Error('There is no ' + kind + ' to remove.');
      return fetch(BASE + '/images/' + encodeURIComponent(img.id), { method: 'DELETE', credentials: 'same-origin' }).then(function (r) { if (!r.ok) throw new Error('Could not remove it.'); });
    }).then(function () { send({ type: 'uploaded' }); }).catch(function (err) { problem(err.message); });
  }
  function picButtons(host, kind, label, compact) {
    if (!host) return;
    host.classList.add('lw-hot', 'lw-media', compact ? 'lw-media-logo' : 'lw-media-cover');
    var file = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', hidden: true, class: 'lw-ui', 'aria-label': 'Choose a ' + kind + ' picture' });
    file.addEventListener('change', function () { upload(kind, file.files[0]); file.value = ''; });
    var has = !!$('img', host) && !host.classList.contains('gen') && !(kind === 'logo' && !$('img', host));
    var full = BOOT.featured ? (has ? 'Change ' : 'Add ') + label : label + ' pictures need Featured';
    var change = el('button', { type: 'button', class: 'lw-media-btn lw-ui', title: full, 'aria-label': full, text: compact ? (BOOT.featured ? '✎' : '🔒') : (BOOT.featured ? '✎ ' + full : '🔒 ' + label + ': Featured'), onclick: function (e) {
      e.preventDefault(); e.stopPropagation();
      if (!BOOT.featured) return send({ type: 'plan' });
      file.click();
    } });
    var kids = [file, change];
    if (BOOT.featured && has) kids.push(el('button', { type: 'button', class: 'lw-media-btn lw-media-rm lw-ui', title: 'Remove this ' + label, 'aria-label': 'Remove this ' + label, text: compact ? '×' : 'Remove', onclick: function (e) { e.preventDefault(); e.stopPropagation(); if (confirm('Remove this ' + label.toLowerCase() + '?')) removePic(kind); } }));
    host.append(el('span', { class: 'lw-media-bar lw-ui' }, kids));
  }
  picButtons($('.li-cover'), 'cover', 'cover');
  picButtons($('.li-logo'), 'logo', 'logo', true);

  // ---- things that are not edited on the page itself: a pencil that opens that part of Settings
  var JUMPS = [
    ['.hours-card', 'hours', 'Edit opening hours'],
    ['.glance', 'glance', 'Edit "At a glance"'],
    ['.offices', 'offices', 'Edit offices'],
    ['.lw-prof', 'profiles', 'Edit social profiles'],
    ['.photos', 'photos', 'Edit photos'],
    ['.pf-lawyers', 'lawyers', 'Edit lawyers'],
  ];
  JUMPS.forEach(function (j) {
    var t = $(j[0]); if (!t) return;
    t.classList.add('lw-hot');
    t.append(el('button', { type: 'button', class: 'lw-tip lw-jump lw-ui', text: '✎ ' + j[2], onclick: function (e) { e.preventDefault(); e.stopPropagation(); send({ type: 'jump', section: j[1] }); } }));
  });
  // sections an owner may fill in that the page does not show yet (they would have nothing to click)
  (function () {
    var missing = [];
    if (!$('.hours-card')) missing.push(['hours', 'Add opening hours']);
    if (!$('.glance')) missing.push(['glance', 'Add "At a glance" facts']);
    if (!$('.lw-prof')) missing.push(['profiles', 'Add social profiles']);
    if (!$('.offices')) missing.push(['offices', 'Add other offices']);
    if (!BOOT.hasBooking) missing.push(['booking', 'Add your own booking link']);
    if (!missing.length) return;
    var box = el('div', { class: 'lw-more lw-ui' }, el('b', { text: 'Not on your page yet' }), missing.map(function (m) { return el('button', { type: 'button', text: '+ ' + m[1], onclick: function () { send({ type: 'jump', section: m[0] }); } }); }));
    var after = $('.pf-loc') || $('.lead-slim') || $('.pf-main');
    if (after && after.parentNode) after.parentNode.insertBefore(box, after.nextSibling);
  })();

  // the dashboard may ask for a refresh of what is showing
  window.addEventListener('message', function (e) {
    if (e.origin !== ORIGIN || e.source !== window.parent || !e.data || e.data.lw !== true) return;
    if (e.data.type === 'focus' && e.data.field) { var t = $('.lw-' + e.data.field); if (t) { t.scrollIntoView({ block: 'center', behavior: 'smooth' }); t.focus(); } }
  });
  send({ type: 'ready' });
})();
