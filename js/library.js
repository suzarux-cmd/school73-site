/* ============================================================
   Онлайн-библиотека школы №73 — отдельная страница library.html
   - каталог: «Загруженные» (литература и учебники) и «Внешние источники»;
   - внутренний аккаунт сайта (SiteAuth, без ВК);
   - читалка: шрифт, размер, тема, межстрочный интервал — персонально;
   - заметки и выделения текста, сохраняются за аккаунтом;
   - большие книги читаются по частям («Читать далее»), без обрезки;
   - форма «Предложить книгу» → заявка сохраняется на сайте,
     письмо на suzarux@gmail.com можно отправить дополнительно.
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
      notes: [], highlights: [], settings: null, sideTab: 'notes', hlColor: '#dadada',
      view: 'text', book: null, fileUrl: '' },
    inited: false, settingsMemory: null
  };

  var CHUNK_LEN = 40000;
  var HL_COLORS = ['#dadada', '#d1d1d1', '#dedede', '#e1e1e1', '#d9d9d9'];
  var HL_DEFAULT = HL_COLORS[0];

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

  var IMAGE_FORMATS = ['png', 'jpg', 'jpeg', 'webp', 'gif'];

  function fileUrlOf(book) {
    var ext = book.format || '';
    if (!ext) {
      var m = String(book.file || '').match(/\.([a-z0-9]+)$/i);
      ext = m ? m[1].toLowerCase() : 'bin';
    }
    return '/api/library/files/' + book.id + '.' + ext;
  }

  function bookCard(book) {
    var letter = (book.title || '?').trim()[0] || '?';
    var actions;
    var isImage = IMAGE_FORMATS.indexOf(String(book.format || '').toLowerCase()) !== -1;
    if (book.source === 'external') {
      actions = book.externalUrl
        ? '<a class="btn lib-btn" href="' + esc(book.externalUrl) + '" target="_blank" rel="noopener">Открыть источник</a>'
        : '';
    } else if (book.hasText === false && !isImage) {
      actions = '<a class="btn lib-btn" href="' + esc(fileUrlOf(book)) + '" target="_blank" rel="noopener">' +
        (String(book.format || '').toLowerCase() === 'pdf' ? 'Открыть PDF' : 'Открыть файл') + '</a>' +
        '<a class="btn lib-btn ghost" href="' + esc(fileUrlOf(book)) + '" target="_blank" rel="noopener" download>Скачать</a>';
    } else if (isImage) {
      actions = '<button class="btn lib-btn" type="button" data-open-book="' + esc(book.id) + '">Открыть изображение</button>';
    } else {
      actions = '<button class="btn lib-btn" type="button" data-open-book="' + esc(book.id) + '">Читать</button>';
      if (book.format && book.format !== 'txt') {
        actions += '<a class="btn lib-btn ghost" href="' + esc(fileUrlOf(book)) + '" target="_blank" rel="noopener" download>Скачать</a>';
      }
    }
    var sub = [];
    if (book.grade) sub.push(book.grade);
    if (book.subject) sub.push(book.subject);
    if (book.category === 'school' || book.category === 'custom') sub.push(book.hasText === false ? 'файл' : 'текст в библиотеке');
    if (book.pages) sub.push(book.pages + ' стр.');
    if (book.format && book.source !== 'external') sub.push(String(book.format).toUpperCase());
    if (book.source === 'external') sub.push('откроется в новой вкладке');
    var noteHtml = book.note ? '<p class="lib-note">' + esc(book.note) + '</p>' : '';
    var cu = A.user();
    var adminBtns = (cu && (cu.isAdmin || cu.isMod))
      ? '<button class="btn lib-btn ghost" type="button" data-book-delete="' + esc(book.id) + '" title="Удалить книгу из библиотеки">Удалить</button>'
      : '';
    return '<article class="lib-card" data-book-card="' + esc(book.id) + '">' +
      '<div class="lib-cover' + toneOf(book) + '">' + esc(letter) + '</div>' +
      '<div class="lib-meta">' + badgeFor(book) + '</div>' +
      '<h4 class="lib-title">' + esc(book.title) + '</h4>' +
      '<p class="lib-author">' + esc(book.author || '') + '</p>' +
      '<p class="lib-desc">' + esc(book.description || book.excerpt || '') + '</p>' +
      noteHtml +
      '<div class="lib-meta"><small class="lib-meta-sub">' + esc(sub.join(' · ')) + '</small></div>' +
      '<div class="lib-card-actions">' + actions + adminBtns + '</div>' +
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
      html += '<h3 class="lib-section-title">Загруженные <small class="lib-section-note">школьная литература и учебники библиотеки школы №73</small></h3>';
      html += internal.length ? '<div class="lib-grid">' + internal.map(bookCard).join('') + '</div>' : '<p class="lib-empty">Книг не найдено.</p>';
    }
    if (state.filter !== 'school' && state.filter !== 'textbook' && state.filter !== 'literature') {
      html += '<h3 class="lib-section-title is-spaced">Внешние источники <small class="lib-section-note">откроются на сторонних сайтах</small></h3>';
      html += external.length ? '<div class="lib-grid">' + external.map(bookCard).join('') + '</div>' : '<p class="lib-empty">Книг не найдено.</p>';
    }
    if (!list.length) html = '<p class="lib-empty">Ничего не найдено. Попробуйте изменить запрос или <button type="button" class="btn lib-btn ghost" data-suggest-scroll>предложить книгу</button>.</p>';
    holder.innerHTML = html;
  }

  /* ---------------- аккаунт ---------------- */
  function renderAuth() {
    var upWrap = document.getElementById('libUpload');
    if (upWrap) { var cu = A.user(); upWrap.style.display = (cu && (cu.isAdmin || cu.isMod)) ? '' : 'none'; }
    var box = $('#libAuth');
    if (!box) return;
    var u = A.user();
    if (!u) {
      box.innerHTML = '<div class="lib-authbox"><p>Чтобы читать, сохранять заметки и настройки читалки, войдите в свой аккаунт сайта.</p>' +
        '<button class="lib-btn" type="button" data-login>Войти</button>' +
        '<button class="lib-btn ghost" type="button" data-register>Регистрация</button></div>';
      return;
    }
    box.innerHTML = '<div class="lib-auth">' + A.avatarHtml(u) +
      '<span class="who"><b>' + esc(u.name) + '</b><small>' + esc(u.login) + (u.isAdmin ? ' · администратор' : '') + '</small></span>' +
      '<button class="btn lib-btn ghost lib-btn-sm" type="button" data-logout>Выйти</button></div>';
  }

  /* ---------------- читалка ---------------- */
  function formatCount(n) {
    return String(Math.max(0, Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  }

  /* Полоса «Читать далее» под текстом книги: показываем, сколько уже
     загружено, и даём догрузить следующую порцию без обрезки книги. */
  function updateReaderMore(errorText) {
    var more = $('#readerMore');
    if (!more) return;
    var r = state.reader;
    var textMode = r.view === 'text' && !!r.bookId;
    var show = textMode && (!!r.hasMore || !!r.loading || !!errorText);
    more.hidden = !show;
    if (!show) return;
    var btn = $('#readerMoreBtn');
    var info = $('#readerMoreInfo');
    if (btn) {
      btn.disabled = !!r.loading;
      btn.textContent = errorText ? 'Повторить' : (r.loading ? 'Загрузка…' : 'Читать далее');
    }
    if (info) {
      if (errorText) info.textContent = errorText;
      else if (r.loading) info.textContent = 'Загружаем продолжение…';
      else if (r.total > r.text.length) info.textContent = 'Загружено ' + formatCount(r.text.length) + ' из ' + formatCount(r.total) + ' символов';
      else info.textContent = '';
    }
  }

  function loadMore() {
    var r = state.reader;
    if (r.loading || !r.hasMore || !r.bookId || r.view !== 'text') return;
    var id = r.bookId;
    r.loading = true;
    updateReaderMore();
    A.api('/api/library/book/' + encodeURIComponent(id) + '?from=' + encodeURIComponent(r.from) + '&len=' + CHUNK_LEN).then(function (d) {
      if (state.reader.bookId !== id) return; /* читалка закрыта или открыта другая книга */
      var chunk = d && typeof d.chunk === 'string' ? d.chunk : '';
      r.text += chunk;
      r.from = (Number(d && d.from) || r.from) + chunk.length;
      r.total = Number(d && d.total) || r.text.length;
      r.hasMore = !!(d && d.hasMore) && chunk.length > 0;
      r.loading = false;
      renderHighlights();
      updateReaderMore();
    }).catch(function (e) {
      if (state.reader.bookId !== id) return;
      r.loading = false;
      updateReaderMore((e && e.message) || 'Не удалось загрузить продолжение');
    });
  }

  function setReaderView(mode) {
    var reader = $('#libReader');
    if (!reader) return;
    var textEl = $('#readerText');
    var embed = $('#readerEmbed');
    var side = reader.querySelector('.reader-side');
    var isText = mode === 'text';
    if (textEl) textEl.hidden = !isText;
    if (side) side.hidden = !isText;
    if (!embed) { updateReaderMore(); return; }
    if (isText) { embed.classList.remove('is-on'); embed.innerHTML = ''; updateReaderMore(); return; }
    embed.classList.add('is-on');
    updateReaderMore();
    var url = state.reader.fileUrl;
    var fmt = String((state.reader.book && state.reader.book.format) || 'pdf').toLowerCase();
    if (IMAGE_FORMATS.indexOf(fmt) !== -1) {
      embed.innerHTML = '<img class="reader-embed-img" src="' + esc(url) + '" alt="' + esc((state.reader.book && state.reader.book.title) || '') + '">';
    } else if (fmt === 'pdf') {
      embed.innerHTML = '<iframe src="' + esc(url) + '" title="PDF"></iframe>' +
        '<p class="lib-note reader-embed-note">Если PDF не отображается, <a href="' + esc(url) + '" target="_blank" rel="noopener">откройте его в новой вкладке</a> или <a href="' + esc(url) + '" download>скачайте файл</a>.</p>';
    } else {
      embed.innerHTML = '<iframe src="' + esc(url) + '" title="Файл"></iframe>' +
        '<p class="lib-note reader-embed-note">Файл: <a href="' + esc(url) + '" target="_blank" rel="noopener">открыть</a> · <a href="' + esc(url) + '" download>скачать</a>.</p>';
    }
  }

  function openReaderUi(book, text, notesData, opts) {
    opts = opts || {};
    state.reader.bookId = book.id;
    state.reader.book = book;
    state.reader.text = text || '';
    state.reader.from = opts.from != null ? Number(opts.from) : state.reader.text.length;
    state.reader.total = Number(opts.total) || state.reader.text.length;
    state.reader.hasMore = !!opts.hasMore;
    state.reader.loading = false;
    state.reader.notes = notesData ? notesData.notes || [] : [];
    state.reader.highlights = notesData ? notesData.highlights || [] : [];
    state.reader.view = opts.view || 'text';
    state.reader.fileUrl = opts.fileUrl || fileUrlOf(book);
    var reader = $('#libReader');
    if (!reader) return;
    $('#readerTitle').textContent = book.title + (book.author ? ' — ' + book.author : '');
    var metaParts = [];
    if (book.author) metaParts.push(book.author);
    if (book.format) metaParts.push(String(book.format).toUpperCase());
    if (book.pages) metaParts.push(book.pages + ' стр.');
    if (book.chars) metaParts.push(book.chars + ' симв.');
    if (book.source === 'external') metaParts.push('источник: ' + (book.sourceLabel || 'внешний'));
    var metaEl = $('#readerMeta');
    if (metaEl) metaEl.textContent = metaParts.join(' · ');
    var textEl = $('#readerText');
    if (textEl) textEl.textContent = state.reader.text;
    setReaderView(state.reader.view);
    if (state.reader.view === 'text') { applySettings(); renderHighlights(); renderSide(); }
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
    var embed = $('#readerEmbed');
    if (embed) { embed.innerHTML = ''; embed.classList.remove('is-on'); }
    var r = state.reader;
    r.bookId = null;
    r.book = null;
    r.text = '';
    r.from = 0;
    r.total = 0;
    r.hasMore = false;
    r.loading = false;
    r.view = 'text';
    var textEl = $('#readerText');
    if (textEl) textEl.textContent = '';
    updateReaderMore();
  }

  function readBook(id) {
    var book = state.books.filter(function (b) { return b.id === id; })[0];
    if (!book) return;
    var fmt = String(book.format || '').toLowerCase();
    var isImage = IMAGE_FORMATS.indexOf(fmt) !== -1;
    // Внешний источник открывается на стороннем сайте
    if (book.source === 'external') {
      if (book.externalUrl) window.open(book.externalUrl, '_blank', 'noopener');
      return;
    }
    // Изображение — показываем в читалке
    if (isImage) { openReaderUi(book, '', null, { view: 'embed' }); return; }
    // Файл без извлечённого текста (PDF/DOCX и т.п.) — встроенный просмотр + скачивание
    if (book.hasText === false) { openReaderUi(book, '', null, { view: 'embed' }); return; }
    A.api('/api/library/book/' + encodeURIComponent(id) + '?from=0&len=' + CHUNK_LEN).then(function (d) {
      var text = d.chunk || '';
      var page = {
        from: (Number(d.from) || 0) + text.length,
        total: Number(d.total) || text.length,
        hasMore: !!d.hasMore
      };
      return A.ready().then(function () {
        if (!A.user()) { openReaderUi(d.book || book, text, null, page); return; }
        return A.api('/api/library/notes/' + encodeURIComponent(id)).then(function (nd) {
          openReaderUi(d.book || book, text, nd, page);
        }).catch(function () { openReaderUi(d.book || book, text, null, page); });
      });
    }).catch(function (e) { alert(e.message || 'Не удалось открыть книгу'); });
  }

  function applySettings() {
    var u = A.user();
    var defaults = { fontSize: 18, lineHeight: 1.7, font: 'serif', theme: 'light', accent: '#666666', highlight: HL_DEFAULT };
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
    state.reader.hlColor = (state.reader.settings && state.reader.settings.highlight) || (state.settingsMemory && state.settingsMemory.highlight) || HL_DEFAULT;
  }

  function saveSettings(patch) {
    var cur = Object.assign({}, { fontSize: 18, lineHeight: 1.7, font: 'serif', theme: 'light', accent: '#666666', highlight: HL_DEFAULT }, state.settingsMemory || {}, state.reader.settings || {});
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
    var hs = (state.reader.highlights || []).slice().sort(function (a, b) { return a.start - b.start; });
    if (!hs.length) { textEl.textContent = text; return; }
    var out = '';
    var pos = 0;
    for (var i = 0; i < hs.length; i++) {
      var h = hs[i];
      var s = Math.max(0, Math.min(text.length, h.start));
      var e = Math.max(s, Math.min(text.length, h.end));
      if (s < pos || s >= text.length) continue;
      out += esc(text.slice(pos, s));
      out += '<mark class="hl" style="background:' + esc(h.color || HL_DEFAULT) + '" data-hl="' + esc(h.id) + '">' + esc(text.slice(s, e)) + '</mark>';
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
    var pre = textEl.textContent || '';
    var total = pre.length || 1;
    var ratio = textEl.scrollTop / Math.max(1, textEl.scrollHeight - textEl.clientHeight);
    return Math.max(0, Math.min(total, Math.round(total * ratio)));
  }

  function addHighlight(color) {
    if (!state.reader.bookId) return;
    if (!A.user()) { alert('Войдите в аккаунт, чтобы сохранять выделения.'); return; }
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
    if (!A.user()) { alert('Войдите в аккаунт, чтобы сохранять заметки.'); return; }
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
      body.innerHTML = (logged ? '' : '<p class="lib-empty is-compact">Войдите в аккаунт, чтобы сохранять заметки и выделения.</p>') +
        '<div class="note-new"><textarea id="noteInput" placeholder="Новая заметка к этому месту книги…"></textarea>' +
        '<button class="btn lib-btn lib-btn-sm" type="button" id="noteAdd">Сохранить заметку</button></div>' +
        (list.length ? list.map(function (n) {
          return '<div class="note-item"><button class="note-del" type="button" data-note-del="' + esc(n.id) + '" title="Удалить" aria-label="Удалить заметку">✕</button>' +
            (n.quote ? '<q>' + esc(n.quote.slice(0, 120)) + '</q>' : '') +
            '<div>' + esc(n.text) + '</div></div>';
        }).join('') : '<p class="lib-empty is-compact">Заметок пока нет.</p>');
    } else if (state.reader.sideTab === 'highlights') {
      var hs = state.reader.highlights.slice().sort(function (a, b) { return a.start - b.start; });
      body.innerHTML = (logged ? '' : '<p class="lib-empty is-compact">Войдите в аккаунт, чтобы сохранять выделения.</p>') +
        '<div class="hl-swatches">' + HL_COLORS.map(function (c) {
          return '<button type="button" class="hl-swatch' + (c === state.reader.hlColor ? ' is-active' : '') + '" data-hl-color="' + c + '" style="background:' + c + '" title="Цвет выделения" aria-label="Цвет выделения"></button>';
        }).join('') + '<button class="btn lib-btn ghost lib-btn-xs hl-apply" type="button" id="hlApply">Выделить</button></div>' +
        '<div class="hl-list">' + (hs.length ? hs.map(function (h) {
          return '<div class="hl-item" data-hl-goto="' + h.start + '"><span class="swatch" style="background:' + esc(h.color || HL_DEFAULT) + '"></span>' +
            '<div class="hl-item-text"><q>' + esc((h.quote || '').slice(0, 140)) + '</q></div>' +
            '<button class="note-del" type="button" data-note-del="' + esc(h.id) + '" title="Удалить" aria-label="Удалить выделение">✕</button></div>';
        }).join('') : '<p class="lib-empty is-compact">Выделений пока нет. Выделите текст в книге и нажмите «Выделить».</p>') + '</div>';
    } else {
      var s = Object.assign({ fontSize: 18, lineHeight: 1.7, font: 'serif', theme: 'light', highlight: HL_DEFAULT }, state.settingsMemory || {}, state.reader.settings || {});
      body.innerHTML = '<div id="readerPrefs">' +
        '<div class="pref-row"><label>Размер шрифта <span id="prefSizeOut">' + (s.fontSize || 18) + '</span></label><input id="prefSize" type="range" min="12" max="34" step="1" value="' + (s.fontSize || 18) + '"></div>' +
        '<div class="pref-row"><label>Межстрочный интервал <span id="prefLineOut">' + (s.lineHeight || 1.7) + '</span></label><input id="prefLine" type="range" min="1.2" max="2.6" step="0.1" value="' + (s.lineHeight || 1.7) + '"></div>' +
        '<div class="pref-row"><label>Шрифт</label><select id="prefFont"><option value="serif">С засечками (Georgia)</option><option value="sans">Без засечек (Onest)</option><option value="mono">Моноширинный</option></select></div>' +
        '<div class="pref-row"><label>Тема фона</label><select id="prefTheme"><option value="light">Светлая</option><option value="sepia">Сепия</option><option value="dark">Тёмная</option></select></div>' +
        '<div class="pref-row"><label>Цвет выделения по умолчанию</label><div class="hl-swatches">' + HL_COLORS.map(function (c) {
          return '<button type="button" class="hl-swatch' + (c === (s.highlight || HL_DEFAULT) ? ' is-active' : '') + '" data-pref-hl="' + c + '" style="background:' + c + '" aria-label="Цвет выделения"></button>';
        }).join('') + '</div></div>' +
        (logged ? '<p class="pref-note">Настройки сохраняются в вашем аккаунте.</p>' : '<p class="pref-note">Войдите в аккаунт — настройки сохранятся в аккаунте.</p>') +
        '</div>';
      applySettings();
    }
  }

  /* ---------------- загрузка книги ---------------- */
  var MAX_UPLOAD = 64 * 1024 * 1024;

  function uploadFile(file, fields, out) {
    if (!file || !file.size) { if (out) out.textContent = 'Выберите файл книги.'; return; }
    if (file.size > MAX_UPLOAD) { if (out) out.textContent = 'Файл слишком большой (максимум 64 МБ).'; return; }
    if (!A.user()) { if (out) out.textContent = 'Войдите в аккаунт, чтобы загрузить книгу.'; return; }
    var curUser = A.user();
    if (!curUser || !(curUser.isAdmin || curUser.isMod)) {
      if (out) out.textContent = 'Загружать книги могут только администраторы и модераторы.';
      return;
    }
    if (out) out.textContent = 'Загружаем и обрабатываем файл…';
    var canMultipart = typeof FormData !== 'undefined' && typeof fetch === 'function';
    if (canMultipart) {
      var fd = new FormData();
      fd.append('file', file, file.name);
      fd.append('name', file.name);
      fd.append('title', fields.title || '');
      fd.append('author', fields.author || '');
      fd.append('description', fields.description || '');
      return fetch('/api/library/upload', { method: 'POST', body: fd, credentials: 'same-origin' })
        .then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error((d && d.error) || 'Ошибка загрузки'); return d; }); })
        .then(function (d) {
          if (out) out.textContent = 'Книга добавлена в раздел «Загруженные»: ' + ((d.book && d.book.title) || '') + (d.note ? ' — ' + d.note : '');
          var form = document.getElementById('libUploadForm'); if (form) form.reset();
          loadBooks();
        }).catch(function (err) { if (out) out.textContent = err.message || 'Не удалось загрузить книгу'; });
    }
    // fallback: base64 JSON
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () {
        var dataUrl = String(reader.result || '');
        var b64 = dataUrl.indexOf(',') >= 0 ? dataUrl.slice(dataUrl.indexOf(',') + 1) : dataUrl;
        resolve(b64);
      };
      reader.onerror = function () { reject(new Error('Не удалось прочитать файл')); };
      reader.readAsDataURL(file);
    }).then(function (b64) {
      return A.api('/api/library/upload', { method: 'POST', body: {
        name: file.name, dataBase64: b64, title: fields.title || '', author: fields.author || '', description: fields.description || ''
      } });
    }).then(function (d) {
      if (out) out.textContent = 'Книга добавлена в раздел «Загруженные»: ' + ((d.book && d.book.title) || '') + (d.note ? ' — ' + d.note : '');
      var form = document.getElementById('libUploadForm'); if (form) form.reset();
      loadBooks();
    }).catch(function (err) { if (out) out.textContent = err.message || 'Не удалось загрузить книгу'; });
  }

  function initUpload() {
    var form = document.getElementById('libUploadForm');
    if (!form) return;
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var fd = new FormData(form);
      var file = fd.get('file');
      var out = document.getElementById('libUploadResult');
      uploadFile(file, { title: fd.get('title') || '', author: fd.get('author') || '', description: fd.get('description') || '' }, out);
    });
    var drop = document.getElementById('libDropZone');
    if (drop) {
      ['dragenter', 'dragover'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('is-over'); }); });
      ['dragleave', 'drop'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('is-over'); }); });
      drop.addEventListener('drop', function (e) {
        var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (!f) return;
        var out = document.getElementById('libUploadResult');
        uploadFile(f, { title: '', author: '', description: '' }, out);
      });
    }
  }

  /* ---------------- форма «Предложить книгу» ---------------- */
  function initSuggest() {
    var form = $('#libSuggestForm');
    if (!form) return;
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var fd = new FormData(form);
      var name = String(fd.get('contact') || '').trim();       /* «Ваше имя» */
      var info = String(fd.get('contactInfo') || '').trim();   /* «Контакт для связи» */
      /* Сервер хранит одно поле contact: передаём контакт для связи,
         а если его не указали — имя; если указаны оба, сохраняем оба. */
      var contact = info ? (name ? name + ' · ' + info : info) : name;
      var payload = {
        title: String(fd.get('title') || '').trim(), author: String(fd.get('author') || '').trim(), type: fd.get('type') || '',
        link: String(fd.get('link') || '').trim(), contact: contact.slice(0, 120), message: String(fd.get('message') || '').trim()
      };
      var out = $('#libSuggestResult');
      if (!payload.title) { if (out) { out.className = 'lib-result is-error'; out.textContent = 'Укажите название книги.'; } return; }
      if (!payload.author) { if (out) { out.className = 'lib-result is-error'; out.textContent = 'Укажите автора книги.'; } return; }
      if (out) { out.className = 'lib-result'; out.textContent = 'Отправляем…'; }
      A.api('/api/library/suggest', { method: 'POST', body: payload }).then(function (d) {
        if (out) {
          out.className = 'lib-result is-ok';
          out.innerHTML = 'Спасибо! Заявка сохранена — мы добавим книгу в библиотеку, если она подойдёт.' +
            (d && d.mailto ? ' При желании продублируйте предложение письмом: <a href="' + esc(d.mailto) + '">отправить письмо на ' + esc(d.to || 'suzarux@gmail.com') + '</a>.' : '');
        }
        form.reset();
      }).catch(function (err) { if (out) { out.className = 'lib-result is-error'; out.textContent = err.message || 'Не удалось отправить предложение'; } });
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
      if (t.closest('[data-login]')) { A.openAuthModal({ mode: 'login' }); return; }
      if (t.closest('[data-register]')) { A.openAuthModal({ mode: 'register' }); return; }
      if (t.closest('[data-logout]')) { A.logout().then(function () { renderAuth(); }); return; }
      var chip = t.closest('.lib-chips [data-filter]');
      if (chip) {
        state.filter = chip.getAttribute('data-filter');
        $$('.lib-chips [data-filter]', page).forEach(function (c) { c.classList.toggle('is-active', c === chip); });
        renderCatalog(); return;
      }
      var openBtn = t.closest('[data-open-book]');
      if (openBtn) { readBook(openBtn.getAttribute('data-open-book')); return; }
      var delBtn = t.closest('[data-book-delete]');
      if (delBtn) {
        var delId = delBtn.getAttribute('data-book-delete');
        var cu = A.user();
        if (!cu || !(cu.isAdmin || cu.isMod)) return;
        if (!window.confirm('Удалить книгу из библиотеки?')) return;
        delBtn.disabled = true; delBtn.textContent = 'Удаляем…';
        A.api('/api/library/delete', { method: 'POST', body: { id: delId } }).then(function () {
          state.books = state.books.filter(function (b) { return b.id !== delId; });
          renderCatalog();
        }).catch(function (er) {
          delBtn.disabled = false; delBtn.textContent = 'Удалить';
          window.alert((er && er.message) || 'Не удалось удалить книгу');
        });
        return;
      }
      var scrollBtn = t.closest('[data-scroll]');
      if (scrollBtn) {
        var el = document.getElementById(scrollBtn.getAttribute('data-scroll'));
        if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.pageYOffset - 110, behavior: 'smooth' });
        return;
      }
      if (t.closest('[data-suggest-scroll]')) { var f = $('#libSuggest'); if (f) f.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    });

    var search = $('#libSearch');
    if (search) search.addEventListener('input', function () { state.query = search.value || ''; renderCatalog(); });

    var reader = $('#libReader');
    if (reader) {
      reader.addEventListener('click', function (e) {
        if (e.target === reader || e.target.closest('[data-reader-close]')) { closeReader(); return; }
        if (e.target.closest('#readerMoreBtn')) { loadMore(); return; }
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
          var textEl = $('#readerText');
          if (textEl) {
            var total = Math.max(1, (textEl.textContent || '').length);
            var ratio = Number(goto.getAttribute('data-hl-goto')) / total;
            textEl.scrollTop = ratio * (textEl.scrollHeight - textEl.clientHeight);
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
      if (state.books.length) renderCatalog();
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

  window.LibraryApp = { state: state, refresh: loadBooks };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
