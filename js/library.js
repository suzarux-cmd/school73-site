/* ============================================================
   Онлайн-библиотека школы №73 (#/library)
   - каталог: «Загруженные» (внутренние: литература и учебники)
     и «Внешние источники»;
   - вход через ВК (SiteAuth);
   - читалка: шрифт, размер, тема, межстрочный интервал —
     персонально для аккаунта;
   - заметки и выделения текста, сохраняются за аккаунтом;
   - форма «Предложить книгу» → письмо на suzarux@gmail.com.
   ============================================================ */
(function () {
  'use strict';

  var A = window.SiteAuth;
  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };
  var esc = function (s) { return A.escHtml(s); };

  var state = {
    books: [], filter: 'all', query: '',
    reader: { bookId: null, text: '', from: 0, total: 0, hasMore: false, loading: false,
      notes: [], highlights: [], settings: null, sel: null, sideTab: 'notes', hlColor: '#f6e58d' },
    inited: false, settingsMemory: null
  };

  /* ---------------- API ---------------- */
  function loadBooks() {
    return A.api('/api/library/books').then(function (d) {
      state.books = d.items || [];
      renderCatalog();
    }).catch(function (e) { renderCatalog(e.message || 'каталог недоступен'); });
  }

  /* ---------------- отрисовка каталога ---------------- */
  function badgeFor(book) {
    if (book.source === 'external') return '<span class="lib-badge ext">Внешние источники</span>';
    if (book.category === 'custom') return '<span class="lib-badge upload">Загруженные</span>';
    if (book.category === 'textbook') return '<span class="lib-badge">Загруженные · Учебник</span>';
    return '<span class="lib-badge">Загруженные</span>';
  }

  function toneOf(book) {
    var n = 0; for (var i = 0; i < book.id.length; i++) n += book.id.charCodeAt(i);
    var t = (n % 6) + 1; return t === 1 ? '' : ' tone-' + t;
  }

  function bookCard(book) {
    var letter = (book.title || '?').trim()[0] || '?';
    var actions;
    if (book.source === 'external') {
      actions = '<a class="btn vk-btn ghost" href="' + esc(book.externalUrl) + '" target="_blank" rel="noopener">Открыть источник</a>';
    } else if (book.hasText === false) {
      actions = '<a class="btn vk-btn ghost" href="/api/library/files/' + esc(book.id + '.' + (book.format || 'pdf')) + '" target="_blank" rel="noopener">Скачать файл</a>';
    } else {
      actions = '<button class="btn vk-btn" type="button" data-open-book="' + esc(book.id) + '">Читать</button>';
    }
    var sub = [];
    if (book.grade) sub.push(book.grade);
    if (book.subject) sub.push(book.subject);
    if (book.category === 'school' || book.category === 'custom') sub.push(book.hasText === false ? 'файл' : 'текст в библиотеке');
    if (book.source === 'external') sub.push('откроется в новой вкладке');
    return '<article class="lib-card">' +
      '<div class="lib-cover' + toneOf(book) + '">' + esc(letter) + '</div>' +
      '<div class="lib-meta">' + badgeFor(book) + '</div>' +
      '<h4 class="lib-title">' + esc(book.title) + '</h4>' +
      '<p class="lib-author">' + esc(book.author || '') + '</p>' +
      '<p class="lib-desc">' + esc(book.description || book.excerpt || '') + '</p>' +
      '<div class="lib-meta"><small style="color:var(--muted);font-size:.72rem">' + esc(sub.join(' · ')) + '</small></div>' +
      '<div class="lib-card-actions">' + actions + '</div>' +
      '</article>';
  }

  function filteredBooks() {
    var q = state.query.toLowerCase().trim();
    return state.books.filter(function (b) {
      if (state.filter === 'school' && b.source !== 'school') return false;
      if (state.filter === 'external' && b.source !== 'external') return false;
      if (state.filter === 'textbook' && b.category !== 'textbook') return false;
      if (state.filter === 'literature' && b.category !== 'school') return false;
      if (q && (b.title + ' ' + (b.author || '') + ' ' + (b.subject || '') + ' ' + (b.grade || '') + ' ' + (b.description || '')).toLowerCase().indexOf(q) === -1) return false;
      return true;
    });
  }

  function renderCatalog(err) {
    var holder = $('#libCatalog');
    if (!holder) return;
    var list = filteredBooks();
    var internal = list.filter(function (b) { return b.source !== 'external'; });
    var external = list.filter(function (b) { return b.source === 'external'; });
    if (err) { holder.innerHTML = '<p class="lib-empty">Не удалось загрузить каталог: ' + esc(err) + '</p>'; return; }
    var html = '';
    var hideInternal = state.filter === 'external' || state.filter === 'textbook' || state.filter === 'literature';
    if (!hideInternal || internal.length) {
      html += '<h3 class="lib-section-title">Загруженные <small style="font-weight:400;color:var(--muted);font-family:var(--font-body);font-size:.75rem">— школьная литература и учебники библиотеки школы №73</small></h3>';
      html += internal.length ? '<div class="lib-grid">' + internal.map(bookCard).join('') + '</div>' : '<p class="lib-empty">Книг не найдено.</p>';
    }
    if (state.filter !== 'school' && state.filter !== 'textbook' && state.filter !== 'literature') {
      html += '<h3 class="lib-section-title" style="margin-top:1rem">Внешние источники <small style="font-weight:400;color:var(--muted);font-family:var(--font-body);font-size:.75rem">— откроются на сторонних сайтах</small></h3>';
      html += external.length ? '<div class="lib-grid">' + external.map(bookCard).join('') + '</div>' : '<p class="lib-empty">Книг не найдено.</p>';
    }
    if (!list.length) html = '<p class="lib-empty">Ничего не найдено. Попробуйте изменить запрос или <button type="button" class="btn vk-btn ghost" data-suggest-scroll>предложить книгу</button>.</p>';
    holder.innerHTML = html;
  }

  /* ---------------- аккаунт ---------------- */
  function renderAuth() {
    var box = $('#libAuth');
    if (!box) return;
    var u = A.user();
    if (!u) {
      box.innerHTML = '<div class="lib-authbox"><p>Чтобы читать, сохранять заметки и настройки читалки, войдите через ВК.</p>' +
        '<button class="vk-btn" type="button" data-vk-login>Войти через ВК</button></div>';
      return;
    }
    box.innerHTML = '<div class="lib-auth">' + A.avatarHtml(u) +
      '<span class="who"><b>' + esc(u.name) + '</b><small>' + (u.demo ? 'демо-аккаунт' : 'аккаунт ВК') + '</small></span>' +
      '<button class="btn vk-btn ghost" type="button" data-vk-logout style="padding:.42rem .8rem;font-size:.78rem">Выйти</button></div>';
  }

  /* ---------------- читалка ---------------- */
  function openReaderUi(book, text, notesData) {
    state.reader.bookId = book.id;
    state.reader.text = text;
    state.reader.from = text.length;
    state.reader.notes = notesData ? notesData.notes || [] : [];
    state.reader.highlights = notesData ? notesData.highlights || [] : [];
    var reader = $('#libReader');
    if (!reader) return;
    $('#readerTitle').textContent = book.title + (book.author ? ' — ' + book.author : '');
    var textEl = $('#readerText');
    textEl.textContent = text;
    applySettings();
    renderHighlights();
    renderSide();
    reader.classList.add('is-open');
    reader.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-open');
  }

  function closeReader() {
    var reader = $('#libReader');
    if (!reader) return;
    reader.classList.remove('is-open');
    reader.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('modal-open');
    state.reader.bookId = null;
  }

  function readBook(id) {
    var book = state.books.filter(function (b) { return b.id === id; })[0];
    if (!book) return;
    if (book.hasText === false) {
      window.open('/api/library/files/' + book.id + '.' + (book.format || 'pdf'), '_blank');
      return;
    }
    if (book.source === 'external') { window.open(book.externalUrl, '_blank'); return; }
    A.api('/api/library/book/' + id + '?from=0&len=40000').then(function (d) {
      var text = d.chunk || '';
      return A.ready().then(function () {
        if (!A.user()) { openReaderUi(d.book, text, null); return; }
        return A.api('/api/library/notes/' + id).then(function (nd) {
          openReaderUi(d.book, text, nd);
        }).catch(function () { openReaderUi(d.book, text, null); });
      });
    }).catch(function (e) { alert(e.message || 'Не удалось открыть книгу'); });
  }

  function applySettings() {
    var u = A.user();
    var defaults = { fontSize: 18, lineHeight: 1.7, font: 'serif', theme: 'light', accent: '#6f9d9d', highlight: '#f6e58d' };
    var s = (u ? ((state.reader.settings && state.reader.settings) || defaults) : (state.settingsMemory || (state.reader.settings && state.reader.settings) || defaults));
    var textEl = $('#readerText');
    if (!textEl) return;
    textEl.style.fontSize = (s.fontSize || 18) + 'px';
    textEl.style.lineHeight = s.lineHeight || 1.7;
    textEl.classList.remove('font-serif', 'font-sans', 'font-mono');
    textEl.classList.add('font-' + (s.font || 'serif'));
    textEl.setAttribute('data-theme', s.theme || 'light');
    var pref = $('#readerPrefs');
    if (pref) {
      var f = $('#prefFont'); if (f) f.value = s.font || 'serif';
      var fs = $('#prefSize'); if (fs) { fs.value = s.fontSize || 18; var fsOut = $('#prefSizeOut'); if (fsOut) fsOut.textContent = s.fontSize || 18; }
      var lh = $('#prefLine'); if (lh) { lh.value = s.lineHeight || 1.7; var lhOut = $('#prefLineOut'); if (lhOut) lhOut.textContent = s.lineHeight || 1.7; }
      var th = $('#prefTheme'); if (th) th.value = s.theme || 'light';
    }
    state.reader.hlColor = (state.reader.settings && state.reader.settings.highlight) || (state.settingsMemory && state.settingsMemory.highlight) || '#f6e58d';
  }

  function saveSettings(patch) {
    var cur = Object.assign({}, { fontSize: 18, lineHeight: 1.7, font: 'serif', theme: 'light', accent: '#6f9d9d', highlight: '#f6e58d' }, state.settingsMemory || {}, state.reader.settings || {});
    Object.assign(cur, patch);
    state.settingsMemory = cur;
    state.reader.settings = cur;
    applySettings();
    if (A.user()) {
      A.api('/api/library/settings', { method: 'PUT', body: cur }).then(function (d) {
        if (d && d.settings) { state.reader.settings = d.settings; state.settingsMemory = d.settings; }
      }).catch(function () {});
    }
  }

  function loadSettingsForUser() {
    if (!A.user()) { state.reader.settings = null; renderAuth(); return; }
    A.api('/api/library/settings').then(function (d) {
      state.reader.settings = d.settings || null;
      state.settingsMemory = state.reader.settings;
      applySettings();
    }).catch(function () {});
  }

  function renderHighlights() {
    var textEl = $('#readerText');
    if (!textEl) return;
    var text = (state.reader && state.reader.text) || textEl.textContent || '';
    // все вычисления по смещениям в исходном тексте (до 40000 символов)
    var hs = (state.reader.highlights || []).slice().sort(function (a, b) { return a.start - b.start; });
    if (!hs.length) { textEl.textContent = text; return; }
    var out = '';
    var pos = 0;
    for (var i = 0; i < hs.length; i++) {
      var h = hs[i];
      var s = Math.max(0, Math.min(text.length, h.start));
      var e = Math.max(s, Math.min(text.length, h.end));
      if (s < pos) continue; // пересечение пропускаем
      out += esc(text.slice(pos, s));
      out += '<mark class="hl" style="background:' + esc(h.color || '#f6e58d') + '" data-hl="' + esc(h.id) + '">' + esc(text.slice(s, e)) + '</mark>';
      pos = e;
    }
    out += esc(text.slice(pos));
    textEl.innerHTML = out;
  }

  function selectionOffsets() {
    var textEl = $('#readerText');
    var sel = window.getSelection && window.getSelection();
    if (!textEl || !sel || !sel.rangeCount || sel.isCollapsed) return null;
    var range = sel.getRangeAt(0);
    if (!textEl.contains(range.commonAncestorContainer)) return null;
    var pre = range.cloneRange();
    pre.selectNodeContents(textEl);
    pre.setEnd(range.startContainer, range.startOffset);
    var start = pre.toString().length;
    var quote = range.toString();
    if (!quote.trim()) return null;
    return { start: start, end: start + quote.length, quote: quote };
  }

  function currentOffsets() {
    var textEl = $('#readerText');
    if (!textEl) return 0;
    // текущая прокрутка читалки → ближайшее смещение для новой заметки
    var pre = textEl.textContent || '';
    var total = pre.length || 1;
    var ratio = textEl.scrollTop / Math.max(1, textEl.scrollHeight - textEl.clientHeight);
    return Math.max(0, Math.min(total, Math.round(total * ratio)));
  }

  function addHighlight(color) {
    if (!state.reader.bookId) return;
    if (!A.user()) { alert('Войдите через ВК, чтобы сохранять выделения.'); return; }
    var sel = selectionOffsets();
    if (!sel) { alert('Сначала выделите фрагмент текста.'); return; }
    state.reader.hlColor = color || state.reader.hlColor;
    A.api('/api/library/notes/' + state.reader.bookId, { method: 'POST', body: { kind: 'highlight', start: sel.start, end: sel.end, quote: sel.quote, color: state.reader.hlColor } })
      .then(function (d) {
        state.reader.highlights = d.highlights || [];
        state.reader.notes = d.notes || [];
        renderHighlights();
        renderSide();
        if (window.getSelection) window.getSelection().removeAllRanges();
      }).catch(function (e) { alert(e.message || 'Не удалось сохранить выделение'); });
  }

  function addNote(text) {
    if (!state.reader.bookId) return;
    if (!A.user()) { alert('Войдите через ВК, чтобы сохранять заметки.'); return; }
    var t = String(text || '').trim();
    if (!t) return;
    var sel = selectionOffsets();
    var at = currentOffsets();
    A.api('/api/library/notes/' + state.reader.bookId, { method: 'POST', body: { kind: 'note', text: t, start: sel ? sel.start : at, end: sel ? sel.end : at, quote: sel ? sel.quote : '' } })
      .then(function (d) {
        state.reader.notes = d.notes || [];
        state.reader.highlights = d.highlights || [];
        renderSide();
        var ta = $('#noteInput'); if (ta) ta.value = '';
      }).catch(function (e) { alert(e.message || 'Не удалось сохранить заметку'); });
  }

  function deleteNoteItem(id) {
    if (!state.reader.bookId || !id) return;
    A.api('/api/library/notes/' + state.reader.bookId + '?id=' + encodeURIComponent(id), { method: 'DELETE' })
      .then(function (d) {
        state.reader.notes = d.notes || [];
        state.reader.highlights = d.highlights || [];
        renderHighlights(); renderSide();
      }).catch(function (e) { alert(e.message || 'Не удалось удалить'); });
  }

  function renderSide() {
    var tabs = $$('#readerSideTabs button');
    tabs.forEach(function (b) { b.classList.toggle('is-active', b.getAttribute('data-tab') === state.reader.sideTab); });
    var body = $('#readerSideBody');
    if (!body) return;
    var logged = !!A.user();
    if (state.reader.sideTab === 'notes') {
      var list = state.reader.notes.slice().sort(function (a, b) { return a.start - b.start; });
      body.innerHTML = (logged ? '' : '<p class="lib-empty" style="padding:.5rem">Войдите через ВК, чтобы сохранять заметки и выделения.</p>') +
        '<div class="note-new"><textarea id="noteInput" placeholder="Новая заметка к этому месту книги…"></textarea>' +
        '<button class="btn vk-btn" type="button" id="noteAdd" style="padding:.42rem .8rem;font-size:.78rem">Сохранить заметку</button></div>' +
        (list.length ? list.map(function (n) {
          return '<div class="note-item"><button class="note-del" type="button" data-note-del="' + esc(n.id) + '" title="Удалить">✕</button>' +
            (n.quote ? '<q>' + esc(n.quote.slice(0, 120)) + '</q>' : '') +
            '<div>' + esc(n.text) + '</div></div>';
        }).join('') : '<p class="lib-empty" style="padding:.5rem">Заметок пока нет.</p>');
    } else if (state.reader.sideTab === 'highlights') {
      var hs = state.reader.highlights.slice().sort(function (a, b) { return a.start - b.start; });
      body.innerHTML = (logged ? '' : '<p class="lib-empty" style="padding:.5rem">Войдите через ВК, чтобы сохранять выделения.</p>') +
        '<div class="hl-swatches">' + ['#f6e58d', '#c9e4ff', '#d7f5cf', '#ffd6d6', '#e6d6ff'].map(function (c) {
          return '<button type="button" class="hl-swatch' + (c === state.reader.hlColor ? ' is-active' : '') + '" data-hl-color="' + c + '" style="background:' + c + '" title="Цвет выделения"></button>';
        }).join('') + '<button class="btn vk-btn ghost" type="button" id="hlApply" style="padding:.3rem .6rem;font-size:.72rem;margin-left:.3rem">Выделить</button></div>' +
        '<div class="hl-list">' + (hs.length ? hs.map(function (h) {
          return '<div class="hl-item" data-hl-goto="' + h.start + '"><span class="swatch" style="background:' + esc(h.color || '#f6e58d') + '"></span>' +
            '<div style="flex:1"><q>' + esc((h.quote || '').slice(0, 140)) + '</q></div>' +
            '<button class="note-del" type="button" data-note-del="' + esc(h.id) + '" title="Удалить">✕</button></div>';
        }).join('') : '<p class="lib-empty" style="padding:.5rem">Выделений пока нет. Выделите текст в книге и нажмите «Выделить».</p>') + '</div>';
    } else {
      var s = Object.assign({ fontSize: 18, lineHeight: 1.7, font: 'serif', theme: 'light', highlight: '#f6e58d' }, state.settingsMemory || {}, state.reader.settings || {});
      body.innerHTML = '<div id="readerPrefs">' +
        '<div class="pref-row"><label>Размер шрифта <span id="prefSizeOut">' + (s.fontSize || 18) + '</span></label><input id="prefSize" type="range" min="12" max="34" step="1" value="' + (s.fontSize || 18) + '"></div>' +
        '<div class="pref-row"><label>Межстрочный интервал <span id="prefLineOut">' + (s.lineHeight || 1.7) + '</span></label><input id="prefLine" type="range" min="1.2" max="2.6" step="0.1" value="' + (s.lineHeight || 1.7) + '"></div>' +
        '<div class="pref-row"><label>Шрифт</label><select id="prefFont"><option value="serif">С засечками (Georgia)</option><option value="sans">Без засечек (Onest)</option><option value="mono">Моноширинный</option></select></div>' +
        '<div class="pref-row"><label>Тема фона</label><select id="prefTheme"><option value="light">Светлая</option><option value="sepia">Сепия</option><option value="dark">Тёмная</option></select></div>' +
        '<div class="pref-row"><label>Цвет выделения по умолчанию</label><div class="hl-swatches">' + ['#f6e58d', '#c9e4ff', '#d7f5cf', '#ffd6d6', '#e6d6ff'].map(function (c) {
          return '<button type="button" class="hl-swatch' + (c === (s.highlight || '#f6e58d') ? ' is-active' : '') + '" data-pref-hl="' + c + '" style="background:' + c + '"></button>';
        }).join('') + '</div></div>' +
        (logged ? '<p style="font-size:.72rem;color:var(--muted);margin:.4rem 0 0">Настройки сохраняются в вашем аккаунте.</p>' : '<p style="font-size:.72rem;color:var(--muted);margin:.4rem 0 0">Войдите через ВК — настройки сохранятся в аккаунте.</p>') +
        '</div>';
      applySettings();
    }
  }

  /* ---------------- загрузка книги ---------------- */
  function initUpload() {
    var form = document.getElementById('libUploadForm');
    if (!form) return;
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var fd = new FormData(form);
      var file = fd.get('file');
      var out = document.getElementById('libUploadResult');
      if (!file || !file.size) { if (out) out.textContent = 'Выберите файл книги.'; return; }
      if (file.size > 10 * 1024 * 1024) { if (out) out.textContent = 'Файл слишком большой (максимум 10 МБ).'; return; }
      if (!A.user()) { if (out) out.textContent = 'Войдите через ВК, чтобы загрузить книгу.'; return; }
      var reader = new FileReader();
      reader.onload = function () {
        var dataUrl = String(reader.result || '');
        var b64 = dataUrl.indexOf(',') >= 0 ? dataUrl.slice(dataUrl.indexOf(',') + 1) : dataUrl;
        if (out) out.textContent = 'Загружаем…';
        A.api('/api/library/upload', { method: 'POST', body: {
          name: file.name, dataBase64: b64, title: fd.get('title') || '', author: fd.get('author') || '', description: fd.get('description') || ''
        } }).then(function (d) {
          if (out) out.textContent = 'Книга добавлена в раздел «Загруженные»: ' + ((d.book && d.book.title) || '');
          form.reset();
          loadBooks();
        }).catch(function (err) { if (out) out.textContent = err.message || 'Не удалось загрузить книгу'; });
      };
      reader.readAsDataURL(file);
    });
  }

  /* ---------------- форма «Предложить книгу» ---------------- */
  function initSuggest() {
    var form = $('#libSuggestForm');
    if (!form) return;
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var fd = new FormData(form);
      var payload = {
        title: fd.get('title') || '', author: fd.get('author') || '', type: fd.get('type') || '',
        link: fd.get('link') || '', contact: fd.get('contact') || '', message: fd.get('message') || ''
      };
      var out = $('#libSuggestResult');
      if (!String(payload.title).trim()) { if (out) out.textContent = 'Укажите название книги.'; return; }
      A.api('/api/library/suggest', { method: 'POST', body: payload }).then(function (d) {
        if (out) {
          out.innerHTML = 'Спасибо! Предложение сохранено. Письмо отправлено на <b>' + esc(d.to || 'suzarux@gmail.com') + '</b>.' +
            ' Если почтовый клиент не открылся — <a href="' + esc(d.mailto) + '">отправить письмо вручную</a>.';
        }
        form.reset();
        try { window.location.href = d.mailto; } catch (err) {}
      }).catch(function (err) { if (out) out.textContent = err.message || 'Не удалось отправить предложение'; });
    });
  }

  /* ---------------- события ---------------- */
  function bindOnce() {
    if (state.inited) return;
    state.inited = true;
    var page = $('#libraryPage');
    if (!page) return;

    page.addEventListener('click', function (e) {
      var t = e.target;
      if (t.closest('[data-vk-login]')) { A.loginVk(); return; }
      if (t.closest('[data-vk-logout]')) { A.logout().then(function () { renderAuth(); }); return; }
      var chip = t.closest('.lib-chips [data-filter]');
      if (chip) {
        state.filter = chip.getAttribute('data-filter');
        $$('.lib-chips [data-filter]', page).forEach(function (c) { c.classList.toggle('is-active', c === chip); });
        renderCatalog(); return;
      }
      var openBtn = t.closest('[data-open-book]');
      if (openBtn) { readBook(openBtn.getAttribute('data-open-book')); return; }
      if (t.closest('[data-suggest-scroll]')) { var f = $('#libSuggest'); if (f) f.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    });

    var search = $('#libSearch');
    if (search) search.addEventListener('input', function () { state.query = search.value || ''; renderCatalog(); });

    // читалка: закрытие и вкладки
    var reader = $('#libReader');
    if (reader) {
      reader.addEventListener('click', function (e) {
        if (e.target === reader || e.target.closest('[data-reader-close]')) { closeReader(); return; }
        var tab = e.target.closest('[data-tab]');
        if (tab) { state.reader.sideTab = tab.getAttribute('data-tab'); renderSide(); return; }
        if (e.target.closest('#noteAdd')) { var ta = $('#noteInput'); addNote(ta ? ta.value : ''); return; }
        var del = e.target.closest('[data-note-del]');
        if (del) { deleteNoteItem(del.getAttribute('data-note-del')); return; }
        var hc = e.target.closest('[data-hl-color]');
        if (hc) { state.reader.hlColor = hc.getAttribute('data-hl-color'); saveSettings({ highlight: state.reader.hlColor }); renderSide(); return; }
        if (e.target.closest('#hlApply')) { addHighlight(state.reader.hlColor); return; }
        var ph = e.target.closest('[data-pref-hl]');
        if (ph) { var c = ph.getAttribute('data-pref-hl'); saveSettings({ highlight: c }); state.reader.hlColor = c; renderSide(); return; }
        var goto = e.target.closest('[data-hl-goto]');
        if (goto) {
          // прокрутка к выделению: пропорционально смещению
          var textEl = $('#readerText');
          if (textEl) {
            var total = Math.max(1, (textEl.textContent || '').length);
            var ratio = Number(goto.getAttribute('data-hl-goto')) / total;
            textEl.scrollTop = ratio * (textEl.scrollHeight - textEl.clientHeight);
            var mark = textEl.querySelector('[data-hl]');
            // подсветить все с тем же смещением не обязательно — просто прокрутка
          }
        }
      });
      reader.addEventListener('change', function (e) {
        var id = e.target.id;
        if (id === 'prefSize') { var v = Number(e.target.value); var out = $('#prefSizeOut'); if (out) out.textContent = v; saveSettings({ fontSize: v }); }
        if (id === 'prefLine') { var l = Number(e.target.value); var lo = $('#prefLineOut'); if (lo) lo.textContent = l.toFixed(1); saveSettings({ lineHeight: l }); }
        if (id === 'prefFont') saveSettings({ font: e.target.value });
        if (id === 'prefTheme') saveSettings({ theme: e.target.value });
      });
      reader.addEventListener('input', function (e) {
        if (e.target.id === 'prefSize') { var v = Number(e.target.value); var out = $('#prefSizeOut'); if (out) out.textContent = v; }
        if (e.target.id === 'prefLine') { var l = Number(e.target.value); var lo = $('#prefLineOut'); if (lo) lo.textContent = l.toFixed(1); }
      });
    }
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && reader && reader.classList.contains('is-open')) closeReader();
    });

    initSuggest();
    initUpload();

    A.onChange(function () {
      renderAuth();
      if (A.user()) loadSettingsForUser(); else { state.reader.settings = null; }
      if (reader && reader.classList.contains('is-open') && state.reader.bookId) renderSide();
    });
  }

  function init() {
    if (!$('#libraryPage')) return;
    bindOnce();
    renderAuth();
    loadBooks();
    A.ready().then(function () {
      renderAuth();
      if (A.user()) { loadSettingsForUser(); var rr = $('#libReader'); if (rr && rr.classList.contains('is-open')) { applySettings(); renderSide(); } }
      else state.reader.settings = null;
    });
  }

  // аккаунт уже загружен — подхватить настройки при первом открытии страницы

  // Роутер сайта показывает страницы по hash — при каждом входе на #/library обновляем данные
  window.addEventListener('hashchange', function () {
    if (location.hash === '#/library') init();
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.LibraryApp = { state: state, refresh: loadBooks };
})();
