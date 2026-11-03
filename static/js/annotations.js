'use strict';

const Notes = {
  el: null,
  header: null,
  bookId: null,
  dragState: null,
  posKey() { return `notes:${state.user || 'guest'}:${this.bookId}`; },

  init() {
    this.el = document.getElementById('notesFloat');
    this.header = document.getElementById('notesHeader');

    this.header.addEventListener('mousedown', e => this.startDrag(e));
    this.header.addEventListener('touchstart', e => this.startDrag(e), { passive: false });

    document.getElementById('notesMin').addEventListener('click', () => this.toggleMin());
    document.getElementById('notesClose').addEventListener('click', () => this.hide());
    document.getElementById('notesAdd').addEventListener('click', () => this.add());
    document.getElementById('notesInput').addEventListener('keydown', e => {
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); this.add(); }
    });

    window.addEventListener('mousemove', e => this.onDrag(e));
    window.addEventListener('touchmove', e => this.onDrag(e), { passive: false });
    window.addEventListener('mouseup', () => this.endDrag());
    window.addEventListener('touchend', () => this.endDrag());
    window.addEventListener('resize', () => this.clampPosition());
  },

  open(bookId) {
    this.bookId = bookId;
    this.el.style.display = '';
    this.render();
    const saved = localStorage.getItem(this.posKey());
    if (saved) {
      try {
        const pos = JSON.parse(saved);
        this.el.style.left = pos.x + 'px';
        this.el.style.top = pos.y + 'px';
        this.el.style.right = 'auto';
        this.el.style.bottom = 'auto';
      } catch (e) { this.centerDefault(); }
    } else {
      this.centerDefault();
    }
    this.clampPosition();
  },

  centerDefault() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const el = this.el.getBoundingClientRect();
    this.el.style.left = Math.max(16, w - el.width - 32) + 'px';
    this.el.style.top = Math.max(80, h - el.height - 80) + 'px';
    this.el.style.right = 'auto';
    this.el.style.bottom = 'auto';
  },

  hide() {
    this.el.style.display = 'none';
  },

  toggleMin() {
    this.el.classList.toggle('minimized');
  },

  startDrag(e) {
    if (e.target.closest('.notes-float-btn')) return;
    const touch = e.touches ? e.touches[0] : e;
    const rect = this.el.getBoundingClientRect();
    this.dragState = {
      startX: touch.clientX,
      startY: touch.clientY,
      origX: rect.left,
      origY: rect.top,
      moved: false
    };
    e.preventDefault();
  },

  onDrag(e) {
    if (!this.dragState) return;
    const touch = e.touches ? e.touches[0] : e;
    const dx = touch.clientX - this.dragState.startX;
    const dy = touch.clientY - this.dragState.startY;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) this.dragState.moved = true;
    this.el.style.left = (this.dragState.origX + dx) + 'px';
    this.el.style.top = (this.dragState.origY + dy) + 'px';
    e.preventDefault();
  },

  endDrag() {
    if (!this.dragState) return;
    if (this.dragState.moved) {
      this.clampPosition();
      const rect = this.el.getBoundingClientRect();
      localStorage.setItem(this.posKey(), JSON.stringify({ x: rect.left, y: rect.top }));
    }
    this.dragState = null;
  },

  clampPosition() {
    const rect = this.el.getBoundingClientRect();
    let x = rect.left;
    let y = rect.top;
    const maxX = window.innerWidth - rect.width - 8;
    const maxY = window.innerHeight - rect.height - 8;
    x = Math.max(8, Math.min(x, maxX));
    y = Math.max(8, Math.min(y, maxY));
    this.el.style.left = x + 'px';
    this.el.style.top = y + 'px';
    this.el.style.right = 'auto';
    this.el.style.bottom = 'auto';
  },

  render() {
    const list = document.getElementById('notesList');
    const notes = (state.data.notes && state.data.notes[this.bookId]) || [];
    if (!notes.length) {
      list.innerHTML = `<div style="padding:12px;text-align:center;font-size:11px;color:var(--text-subtle);text-transform:uppercase;letter-spacing:.1em">${t('reader.empty')}</div>`;
      return;
    }
    list.innerHTML = notes.map(n => `
      <div class="note-item" data-id="${esc(n.id)}">
        <button class="note-item-del" data-del="${esc(n.id)}" aria-label="Delete">×</button>
        <div class="note-item-text">${esc(n.text)}</div>
        <div class="note-item-date">${new Date(n.ts).toLocaleString('ru-RU', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' })}</div>
      </div>`).join('');
    list.querySelectorAll('[data-del]').forEach(btn => {
      btn.addEventListener('click', () => this.remove(btn.dataset.del));
    });
  },

  async add() {
    if (!state.user) { toast('Войдите, чтобы сохранять заметки', 'err'); return; }
    const input = document.getElementById('notesInput');
    const text = input.value.trim();
    if (!text) return;
    try {
      const r = await api(`/api/notes/${this.bookId}`, { method: 'POST', body: { text } });
      state.data.notes = state.data.notes || {};
      state.data.notes[this.bookId] = state.data.notes[this.bookId] || [];
      state.data.notes[this.bookId].push(r.note);
      input.value = '';
      this.render();
      toast('OK', 'ok');
    } catch (e) { toast('Ошибка', 'err'); }
  },

  async remove(id) {
    try {
      await api(`/api/notes/${this.bookId}/${id}`, { method: 'DELETE' });
      state.data.notes[this.bookId] = state.data.notes[this.bookId].filter(n => n.id !== id);
      this.render();
    } catch (e) { toast('Ошибка', 'err'); }
  }
};

const Highlights = {
  toolbar: null,

  init() {
    this.toolbar = document.getElementById('hlToolbar');
    this.toolbar.querySelectorAll('.hl-color').forEach(btn => {
      btn.addEventListener('mousedown', e => e.preventDefault());
      btn.addEventListener('click', () => this.apply(btn.dataset.color));
    });
    document.addEventListener('mouseup', e => this.handleSelection(e));
    document.addEventListener('selectionchange', () => this.hideIfEmpty());
    document.getElementById('readerBody').addEventListener('scroll', () => this.hide());
  },

  hide() { this.toolbar.classList.remove('show'); },
  hideIfEmpty() {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) this.hide();
  },

  handleSelection(e) {
    if (!state.currentBook) return;
    if (e.target.closest('.hl-toolbar')) return;
    if (e.target.closest('.notes-float')) return;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) return;
    const range = sel.getRangeAt(0);
    const container = document.getElementById('readerText');
    if (!container.contains(range.commonAncestorContainer)) return;
    const rect = range.getBoundingClientRect();
    this.toolbar.style.left = (rect.left + rect.width / 2 - 70) + 'px';
    this.toolbar.style.top = (rect.top - 50) + 'px';
    this.toolbar.classList.add('show');
  },

  offsets() {
    const sel = window.getSelection();
    if (!sel.rangeCount) return null;
    const range = sel.getRangeAt(0);
    const container = document.getElementById('readerText');
    if (!container.contains(range.commonAncestorContainer)) return null;
    const pre = document.createRange();
    pre.selectNodeContents(container);
    pre.setEnd(range.startContainer, range.startOffset);
    const start = pre.toString().length;
    const end = start + range.toString().length;
    return start < end ? { start, end } : null;
  },

  async apply(color) {
    if (!state.user) { toast('Войдите, чтобы выделять', 'err'); return; }
    const off = this.offsets();
    if (!off) { this.hide(); return; }
    this.hide();
    try {
      const r = await api(`/api/highlights/${state.currentBook.id}`, {
        method: 'POST',
        body: { start: off.start, end: off.end, color }
      });
      state.data.highlights = state.data.highlights || {};
      state.data.highlights[state.currentBook.id] = r.highlights;
      window.getSelection().removeAllRanges();
      Books.renderReaderText();
    } catch (e) { toast('Ошибка', 'err'); }
  },

  async remove(start, end) {
    try {
      await api(`/api/highlights/${state.currentBook.id}`, {
        method: 'DELETE',
        body: { start, end }
      });
      state.data.highlights[state.currentBook.id] = (state.data.highlights[state.currentBook.id] || [])
        .filter(h => !(h.start === start && h.end === end));
      Books.renderReaderText();
    } catch (e) { toast('Ошибка', 'err'); }
  }
};