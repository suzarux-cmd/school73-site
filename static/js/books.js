'use strict';

const Books = {
  init() {
    document.getElementById('readerClose').addEventListener('click', () => this.closeReader());
    document.getElementById('readerNotes').addEventListener('click', () => {
      if (!state.user) { toast('Войдите, чтобы вести заметки', 'err'); return; }
      if (state.currentBook) Notes.open(state.currentBook.id);
    });
    document.getElementById('readerFav').addEventListener('click', () => this.toggleFav());
    document.getElementById('readerPlus').addEventListener('click', () => this.adjustFont(1));
    document.getElementById('readerMinus').addEventListener('click', () => this.adjustFont(-1));
    document.getElementById('readerBody').addEventListener('scroll', () => this.updateProgress());
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && document.getElementById('reader').classList.contains('open')) {
        this.closeReader();
      }
    });
  },

  hue(id) {
    let h = 0;
    for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 1000;
    return 250 + (h % 50);
  },

  render() {
    const root = document.getElementById('tab-books');
    const fav = state.data.favorites || [];
    const shelf = state.data.shelf || {};
    const list = state.books.filter(b => this.matches(b, state.filter) && this.matchesQ(b, state.search));

    root.innerHTML = `
      <div class="section-header">
        <div class="section-index"><span class="num">02</span><span class="sep">//</span><span>${t('nav.books')}</span></div>
        <h2 class="section-title">${t('books.title')}</h2>
      </div>
      <div class="search-row">
        <div class="search-wrap">
          <span data-icon="search" data-icon-size="16"></span>
          <input class="search-input" id="searchInput" placeholder="${t('books.search')}" value="${esc(state.search)}">
        </div>
        ${state.isAdmin ? `<button class="btn btn-primary btn-sm" id="addBookBtn">${icon('plus', 13)} ${t('books.add')}</button>` : ''}
      </div>
      <div class="chip-bar" id="filterBar">
        ${['all', 'uploaded', 'pdf', 'fav', 'want', 'reading', 'done'].map(f =>
          `<button class="chip ${state.filter === f ? 'active' : ''}" data-filter="${f}">${t('filter.' + f)}</button>`
        ).join('')}
      </div>
      <div class="books-grid" id="booksGrid"></div>
    `;

    document.getElementById('searchInput').addEventListener('input', e => {
      state.search = e.target.value;
      this.renderGrid();
    });
    document.querySelectorAll('#filterBar .chip').forEach(c => {
      c.addEventListener('click', () => {
        state.filter = c.dataset.filter;
        document.querySelectorAll('#filterBar .chip').forEach(x => x.classList.toggle('active', x === c));
        this.renderGrid();
      });
    });
    const addBtn = document.getElementById('addBookBtn');
    if (addBtn) addBtn.addEventListener('click', () => this.openUpload());

    this.renderGrid();
  },

  matches(b, filter) {
    const fav = state.data.favorites || [];
    const shelf = state.data.shelf || {};
    switch (filter) {
      case 'all': return true;
      case 'uploaded': return b.kind === 'uploaded';
      case 'pdf': return b.ext === 'pdf' || (b.tag && b.tag.toLowerCase() === 'pdf');
      case 'fav': return fav.includes(b.id);
      case 'want': return shelf[b.id] === 'want';
      case 'reading': return shelf[b.id] === 'reading';
      case 'done': return shelf[b.id] === 'done';
      default: return true;
    }
  },

  matchesQ(b, q) {
    if (!q) return true;
    return (b.title + ' ' + b.author + ' ' + (b.year || '')).toLowerCase().includes(q.toLowerCase());
  },

  renderGrid() {
    const grid = document.getElementById('booksGrid');
    if (!grid) return;
    const fav = state.data.favorites || [];
    const shelf = state.data.shelf || {};
    const prog = state.data.progress || {};
    const list = state.books.filter(b => this.matches(b, state.filter) && this.matchesQ(b, state.search));

    if (!list.length) {
      grid.innerHTML = '<div class="empty-card">—</div>';
      return;
    }

    grid.innerHTML = list.map(b => {
      const isFav = fav.includes(b.id);
      const sh = shelf[b.id];
      const pct = prog[b.id] || 0;
      const hue = this.hue(b.id);
      const shelfLabel = sh ? t('filter.' + sh) : '';
      const cover = b.cover
        ? `<img src="${esc(b.cover)}" alt="${esc(b.title)}" loading="lazy">`
        : `<div class="book-cover-mark">${esc(b.title.charAt(0))}</div>`;
      return `
        <button class="book-card" data-book="${esc(b.id)}">
          <div class="book-cover" style="--hue:${hue}">
            ${cover}
            <div class="book-cover-top">
              <span class="book-tag ${b.kind === 'uploaded' ? 'uploaded' : (b.ext === 'pdf' ? 'pdf' : '')}">${esc(b.tag || 'Книга')}</span>
              <span class="book-fav ${isFav ? 'on' : ''}" data-fav="${esc(b.id)}" role="button" aria-label="Fav">${icon('star', 14)}</span>
            </div>
          </div>
          <div class="book-body">
            <div class="book-meta"><span>${esc(b.author)}</span><span>·</span><span>${esc(String(b.year || '—'))}</span></div>
            <div class="book-title">${esc(b.title)}</div>
            <div class="book-foot">
              ${shelfLabel ? `<span class="book-shelf ${sh}">${shelfLabel}</span>` : '<span>—</span>'}
              ${pct > 0 ? `<span>${pct}%</span>` : '<span>→</span>'}
            </div>
          </div>
        </button>`;
    }).join('');

    grid.querySelectorAll('.book-card').forEach(card => {
      card.addEventListener('click', e => {
        if (e.target.closest('[data-fav]')) return;
        this.openReader(card.dataset.book);
      });
    });
    grid.querySelectorAll('[data-fav]').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        this.toggleFavById(btn.dataset.fav);
        this.renderGrid();
      });
    });
  },

  toggleFavById(id) {
    if (!state.user) { toast('Войдите', 'err'); return; }
    const favs = (state.data.favorites || []).slice();
    const i = favs.indexOf(id);
    if (i >= 0) favs.splice(i, 1); else favs.push(id);
    state.data.favorites = favs;
    doSave();
  },

  async toggleFav() {
    if (!state.currentBook) return;
    if (!state.user) { toast('Войдите', 'err'); return; }
    const btn = document.getElementById('readerFav');
    const favs = (state.data.favorites || []).slice();
    const i = favs.indexOf(state.currentBook.id);
    if (i >= 0) favs.splice(i, 1); else favs.push(state.currentBook.id);
    state.data.favorites = favs;
    btn.classList.toggle('on', favs.includes(state.currentBook.id));
    doSave();
  },

  async openReader(id) {
    try {
      const r = await api('/api/book/' + encodeURIComponent(id));
      if (!r.book) return;
      state.currentBook = r.book;
      document.getElementById('readerTitle').textContent = r.book.title;
      document.getElementById('readerSub').textContent = `${r.book.author} · ${r.book.year}`;
      const fav = (state.data.favorites || []).includes(id);
      document.getElementById('readerFav').classList.toggle('on', fav);
      this.renderReaderText();
      document.getElementById('reader').classList.add('open');
      document.getElementById('reader').setAttribute('aria-hidden', 'false');
      document.body.style.overflow = 'hidden';
      const saved = (state.data.progress || {})[id] || 0;
      const body = document.getElementById('readerBody');
      setTimeout(() => {
        if (saved > 0) body.scrollTop = (body.scrollHeight - body.clientHeight) * saved / 100;
        this.updateProgress();
      }, 50);
    } catch (e) {
      toast('Не удалось открыть книгу', 'err');
    }
  },

  renderReaderText() {
    if (!state.currentBook) return;
    const text = state.currentBook.text || '';
    const hl = (state.data.highlights && state.data.highlights[state.currentBook.id]) || [];
    const sorted = [...hl].sort((a, b) => a.start - b.start);
    const container = document.getElementById('readerText');
    let html = '';
    let pos = 0;
    for (const h of sorted) {
      if (h.start < pos) continue;
      if (h.start >= text.length) break;
      const s = Math.max(h.start, pos);
      const e = Math.min(h.end, text.length);
      if (s > pos) html += esc(text.slice(pos, s));
      if (e > s) {
        html += `<span class="hl" data-color="${esc(h.color)}" data-start="${s}" data-end="${e}" role="button" tabindex="0">${esc(text.slice(s, e))}</span>`;
      }
      pos = e;
    }
    if (pos < text.length) html += esc(text.slice(pos));
    container.innerHTML = html;

    container.querySelectorAll('.hl').forEach(el => {
      el.addEventListener('click', () => {
        const s = +el.dataset.start;
        const e = +el.dataset.end;
        Highlights.remove(s, e);
      });
    });
  },

  closeReader() {
    if (!state.currentBook) return;
    const body = document.getElementById('readerBody');
    const max = body.scrollHeight - body.clientHeight;
    if (max > 0 && state.user) {
      const pct = Math.min(100, Math.round(body.scrollTop / max * 100));
      state.data.progress = state.data.progress || {};
      state.data.progress[state.currentBook.id] = Math.max(state.data.progress[state.currentBook.id] || 0, pct);
      if (pct > 0 && pct < 95) {
        if (!state.data.shelf[state.currentBook.id] || state.data.shelf[state.currentBook.id] !== 'done') {
          state.data.shelf[state.currentBook.id] = 'reading';
        }
      } else if (pct >= 95) {
        state.data.shelf[state.currentBook.id] = 'done';
      }
      doSave();
    }
    document.getElementById('reader').classList.remove('open');
    document.getElementById('reader').setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    Notes.hide();
    state.currentBook = null;
    this.renderGrid();
  },

  updateProgress() {
    const body = document.getElementById('readerBody');
    const max = body.scrollHeight - body.clientHeight;
    const pct = max > 0 ? Math.min(100, Math.round(body.scrollTop / max * 100)) : 0;
    document.getElementById('readerProgress').style.width = pct + '%';
  },

  adjustFont(delta) {
    const cur = state.data.settings.readerFontSize || 18;
    const next = Math.max(13, Math.min(28, cur + delta));
    state.data.settings.readerFontSize = next;
    document.getElementById('readerText').style.fontSize = next + 'px';
    doSave();
  },

  openUpload() {
    document.getElementById('uploadModal').classList.add('open');
    document.getElementById('uploadForm').reset();
  },

  async submitUpload(e) {
    e.preventDefault();
    const file = document.getElementById('upFile').files[0];
    if (!file) return;
    const cover = document.getElementById('upCover').files[0];
    if (file.size > 20 * 1024 * 1024) { toast('Файл больше 20 МБ', 'err'); return; }
    if (cover && cover.size > 4 * 1024 * 1024) { toast('Обложка больше 4 МБ', 'err'); return; }
    const fd = new FormData();
    fd.append('title', document.getElementById('upTitle').value.trim());
    fd.append('author', document.getElementById('upAuthor').value.trim());
    fd.append('year', document.getElementById('upYear').value.trim());
    fd.append('tag', document.getElementById('upTag').value);
    fd.append('file', file);
    if (cover) fd.append('cover', cover);

    try {
      const r = await api('/api/books/upload', { method: 'POST', multipart: fd });
      state.books.push(r.book);
      document.getElementById('uploadModal').classList.remove('open');
      toast('Книга добавлена', 'ok');
      this.renderGrid();
    } catch (err) {
      toast('Ошибка загрузки', 'err');
    }
  }
};