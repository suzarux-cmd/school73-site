/* ============================================================
   Библиотека: серверная часть
   - каталог книг (data/library/books.json),
   - тексты книг (data/books/<id>.json),
   - заметки и выделения по аккаунтам (data/library/notes.json),
   - персональные настройки читалки (data/library/settings.json),
   - обращения «Предложить книгу» (data/library/suggestions.json).
   ============================================================ */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const store = require('./store.js');
const auth = require('./auth.js');
const booksFetch = require('./books-fetch.js');

const DATA_DIR = path.join(__dirname, '..', 'data');
const BOOKS_DIR = path.join(DATA_DIR, 'books');
const FILES_DIR = path.join(DATA_DIR, 'files');

const SUGGEST_TO = 'suzarux@gmail.com';
const SETTINGS_DEFAULT = { fontSize: 18, lineHeight: 1.7, font: 'serif', theme: 'light', accent: '#6f9d9d', highlight: '#f6e58d' };

function ensureDirs() {
  for (const d of [BOOKS_DIR, FILES_DIR, path.join(DATA_DIR, 'library')]) {
    if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
  }
}

function loadBooks() {
  const list = store.load('library/books');
  return Array.isArray(list) ? list : [];
}
function saveBooks(list) { store.save('library/books', list); }

function findBook(id) {
  return loadBooks().find((b) => b.id === id) || null;
}

function loadNotes() {
  const n = store.load('library/notes');
  return n && typeof n === 'object' && !Array.isArray(n) ? n : {};
}
function saveNotes(n) { store.save('library/notes', n); }

function loadSettings() {
  const s = store.load('library/settings');
  return s && typeof s === 'object' && !Array.isArray(s) ? s : {};
}
function saveSettings(s) { store.save('library/settings', s); }

function readBookText(id) {
  ensureDirs();
  const p = path.join(BOOKS_DIR, id + '.json');
  if (!fs.existsSync(p)) return null;
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return null; }
}

function bodyString(id) {
  const t = readBookText(id);
  if (!t || typeof t.text !== 'string') return '';
  return t.text;
}

function excerptOf(book) {
  const t = readBookText(book.id);
  const src = (t && typeof t.text === 'string' ? t.text : book.description || '').replace(/\s+/g, ' ').trim();
  return src.slice(0, 220);
}

/* Публичное описание книги (без полного текста) */
function publicBook(book) {
  return {
    id: book.id, title: book.title, author: book.author || '', category: book.category || 'school',
    grade: book.grade || '', subject: book.subject || '', tags: book.tags || [],
    source: book.source || 'school', sourceLabel: book.sourceLabel || 'Загруженные',
    externalUrl: book.externalUrl || '', hasText: book.hasText !== false,
    pages: book.pages || 0, chars: book.chars || 0, description: book.description || '',
    excerpt: excerptOf(book), addedAt: book.createdAt || book.addedAt || '', size: book.size || 0
  };
}

/* ---------------- аккаунт (общий с сайтом) ---------------- */

function requireUser(req, res) {
  const u = auth.getSessionUser(req);
  if (!u) {
    json(res, 401, { error: 'Войдите через ВК, чтобы продолжить' });
    return null;
  }
  return u;
}

function json(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(new Error('Слишком большой запрос')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      const txt = Buffer.concat(chunks).toString('utf8');
      if (!txt) return resolve({});
      try { resolve(JSON.parse(txt)); } catch (e) { reject(new Error('Некорректный JSON')); }
    });
    req.on('error', reject);
  });
}

function uid() { return crypto.randomBytes(8).toString('hex'); }

function parseRange(v) {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function safeFileName(name) {
  return String(name || '').replace(/[\\/:*?"<>|]+/g, '_').trim().slice(0, 120) || 'file';
}

/* ---------------- маршрутизация ---------------- */

async function handleLibraryApi(req, res, pathname, query) {
  ensureDirs();

  /* ----- каталог ----- */
  if (pathname === '/api/library/books' && req.method === 'GET') {
    const cat = query.get('category') || '';
    const source = query.get('source') || '';
    const q = (query.get('q') || '').toLowerCase().trim();
    let list = loadBooks();
    if (cat) list = list.filter((b) => b.category === cat);
    if (source) list = list.filter((b) => b.source === source);
    if (q) list = list.filter((b) => (b.title + ' ' + (b.author || '') + ' ' + (b.subject || '') + ' ' + (b.grade || '')).toLowerCase().includes(q));
    list = list.slice().sort((a, b) => (a.order || 0) - (b.order || 0) || String(a.title).localeCompare(String(b.title), 'ru'));
    return json(res, 200, { items: list.map(publicBook), counts: { school: list.filter((b) => b.source === 'school').length } });
  }

  /* ----- предложить книгу (открытая форма) ----- */
  if (pathname === '/api/library/suggest' && req.method === 'POST') {
    let body;
    try { body = await readBody(req, 200000); } catch (e) { return json(res, 400, { error: e.message }); }
    const title = String(body.title || '').trim().slice(0, 200);
    const author = String(body.author || '').trim().slice(0, 160);
    const type = String(body.type || '').trim().slice(0, 60);
    const contact = String(body.contact || '').trim().slice(0, 120);
    const message = String(body.message || '').trim().slice(0, 1000);
    let link = String(body.link || '').trim().slice(0, 500);
    if (link && !/^https?:\/\//i.test(link)) link = '';
    if (!title) return json(res, 400, { error: 'Укажите название книги' });
    const item = {
      id: 's' + uid(), title, author, type, contact, message, link,
      createdAt: new Date().toISOString(),
      status: 'new',
      to: SUGGEST_TO
    };
    const list = store.load('library/suggestions');
    const arr = Array.isArray(list) ? list : [];
    arr.push(item);
    store.save('library/suggestions', arr);
    return json(res, 201, { ok: true, item, mailto: buildMailto(item), to: SUGGEST_TO });
  }

  /* ----- книга целиком по частям (без авторизации, текст публичный) ----- */
  let m = pathname.match(/^\/api\/library\/book\/([a-z0-9_-]+)$/i);
  if (m && req.method === 'GET') {
    const book = findBook(m[1]);
    if (!book) return json(res, 404, { error: 'Книга не найдена' });
    if (book.source === 'external') return json(res, 200, { book: publicBook(book), external: true });
    const t = readBookText(book.id);
    if (!t) return json(res, 404, { error: 'Текст книги не загружен' });
    const text = typeof t.text === 'string' ? t.text : '';
    const from = parseRange(query.get('from'));
    const len = Math.max(2000, Math.min(40000, parseRange(query.get('len')) || 20000));
    return json(res, 200, {
      book: publicBook(book),
      from, len, total: text.length,
      chunk: text.slice(from, from + len),
      hasMore: from + len < text.length
    });
  }

  /* ----- загрузить книгу (файл) — только для авторизованных пользователей ----- */
  if (pathname === '/api/library/upload' && req.method === 'POST') {
    if (!auth.getSessionUser(req)) return json(res, 401, { error: 'Войдите через ВК, чтобы загрузить книгу' });
    let body;
    try { body = await readBody(req, 4 * 1024 * 1024); } catch (e) { return json(res, 400, { error: e.message }); }
    const name = safeFileName(body.name || 'book');
    const dataB64 = String(body.dataBase64 || '');
    if (!dataB64) return json(res, 400, { error: 'Пустой файл' });
    let buf;
    try { buf = Buffer.from(dataB64, 'base64'); } catch (e) { return json(res, 400, { error: 'Некорректные данные файла' }); }
    const ext = path.extname(name).toLowerCase() || '.txt';
    const allowed = ['.txt', '.md', '.epub', '.pdf'];
    if (!allowed.includes(ext)) return json(res, 400, { error: 'Поддерживаются форматы: txt, md, epub, pdf' });
    let text = '';
    let pages = 0;
    if (ext === '.txt' || ext === '.md') {
      text = buf.toString('utf8').replace(/\r\n/g, '\n');
      pages = Math.max(1, Math.ceil(text.length / 1800));
    } else if (ext === '.epub') {
      try {
        const parsed = booksFetch.parseEpub(buf);
        text = parsed.text || '';
        pages = parsed.pages || Math.max(1, Math.ceil(text.length / 1800));
      } catch (e) {
        return json(res, 400, { error: 'Не удалось разобрать epub: ' + e.message });
      }
    } else if (ext === '.pdf') {
      // PDF сохраняем как файл; текст не извлекаем без зависимостей
      text = '';
      pages = 0;
    }
    const id = 'up' + uid();
    const fileName = id + ext;
    fs.writeFileSync(path.join(FILES_DIR, fileName), buf);
    const title = String(body.title || '').trim().slice(0, 200) || name.replace(/\.[^.]+$/, '');
    const author = String(body.author || '').trim().slice(0, 160);
    const book = {
      id, title, author, category: 'custom', grade: '', subject: '', tags: [],
      source: 'school', sourceLabel: 'Загруженные',
      file: 'data/files/' + fileName, format: ext.slice(1),
      pages, chars: text.length, size: buf.length,
      description: String(body.description || '').trim().slice(0, 600) || 'Книга, загруженная пользователем.',
      createdAt: new Date().toISOString(), order: 100
    };
    if (text) {
      fs.writeFileSync(path.join(BOOKS_DIR, id + '.json'), JSON.stringify({ id, title, author, text }), 'utf8');
      book.hasText = true;
    } else {
      book.hasText = false; // pdf: показываем ссылку на файл
    }
    const list = loadBooks();
    list.push(book);
    saveBooks(list);
    return json(res, 201, { ok: true, book: publicBook(book) });
  }

  /* ----- файл загруженной книги ----- */
  let mf = pathname.match(/^\/api\/library\/files\/([a-z0-9_-]+\.[a-z0-9]+)$/i);
  if (mf && req.method === 'GET') {
    const p = path.join(FILES_DIR, mf[1]);
    if (!fs.existsSync(p)) return json(res, 404, { error: 'Файл не найден' });
    const ext = path.extname(p).toLowerCase();
    const mime = { '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8', '.epub': 'application/epub+zip', '.pdf': 'application/pdf' }[ext] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-store' });
    fs.createReadStream(p).pipe(res);
    return true;
  }

  /* ----- заметки и выделения (нужен вход) ----- */
  m = pathname.match(/^\/api\/library\/notes\/([a-z0-9_-]+)$/i);
  if (m) {
    const u = requireUser(req, res);
    if (!u) return true;
    const bookId = m[1];
    let all = loadNotes();
    const mine = all[u.id] || (all[u.id] = {});
    if (req.method === 'GET') {
      const s = mine[bookId] || { notes: [], highlights: [] };
      return json(res, 200, { notes: s.notes || [], highlights: s.highlights || [] });
    }
    if (req.method === 'POST') {
      let body;
      try { body = await readBody(req, 200000); } catch (e) { return json(res, 400, { error: e.message }); }
      const s = mine[bookId] || (mine[bookId] = { notes: [], highlights: [] });
      const kind = body.kind === 'highlight' ? 'highlight' : 'note';
      if (kind === 'note') {
        const text = String(body.text || '').trim().slice(0, 4000);
        if (!text) return json(res, 400, { error: 'Пустая заметка' });
        const item = { id: 'n' + uid(), text, start: parseRange(body.start), end: parseRange(body.end), quote: String(body.quote || '').slice(0, 500), createdAt: new Date().toISOString() };
        s.notes.push(item);
        saveNotes(all);
        return json(res, 201, { ok: true, item, notes: s.notes, highlights: s.highlights });
      }
      const start = parseRange(body.start);
      const end = parseRange(body.end);
      if (end <= start) return json(res, 400, { error: 'Пустое выделение' });
      const item = { id: 'h' + uid(), start, end, color: String(body.color || '#f6e58d').slice(0, 20), quote: String(body.quote || '').slice(0, 500), createdAt: new Date().toISOString() };
      s.highlights.push(item);
      saveNotes(all);
      return json(res, 201, { ok: true, item, notes: s.notes, highlights: s.highlights });
    }
    // PUT — изменение заметки/выделения
    if (req.method === 'PUT') {
      let body;
      try { body = await readBody(req, 200000); } catch (e) { return json(res, 400, { error: e.message }); }
      const id = String(body.id || '');
      const s = mine[bookId] || (mine[bookId] = { notes: [], highlights: [] });
      let found = false;
      const updateArr = (arr) => arr.map((it) => {
        if (it.id !== id) return it;
        found = true;
        if (it.id[0] === 'n' && body.text != null) it.text = String(body.text).trim().slice(0, 4000);
        if (it.id[0] === 'h' && body.color) it.color = String(body.color).slice(0, 20);
        return it;
      });
      s.notes = updateArr(s.notes);
      s.highlights = updateArr(s.highlights);
      if (!found) return json(res, 404, { error: 'Не найдено' });
      saveNotes(all);
      return json(res, 200, { ok: true, notes: s.notes, highlights: s.highlights });
    }
    if (req.method === 'DELETE') {
      const id = query.get('id') || '';
      const s = mine[bookId] || { notes: [], highlights: [] };
      const before = s.notes.length + s.highlights.length;
      s.notes = s.notes.filter((x) => x.id !== id);
      s.highlights = s.highlights.filter((x) => x.id !== id);
      if (!id) {
        s.notes = [];
        s.highlights = [];
      }
      if (id && s.notes.length + s.highlights.length === before) return json(res, 404, { error: 'Не найдено' });
      saveNotes(all);
      return json(res, 200, { ok: true, notes: s.notes, highlights: s.highlights });
    }
  }

  /* ----- персональные настройки читалки (нужен вход) ----- */
  if (pathname === '/api/library/settings') {
    const u = requireUser(req, res);
    if (!u) return true;
    let all = loadSettings();
    if (req.method === 'GET') {
      return json(res, 200, { settings: Object.assign({}, SETTINGS_DEFAULT, all[u.id] || {}) });
    }
    if (req.method === 'PUT' || req.method === 'POST') {
      let body;
      try { body = await readBody(req, 20000); } catch (e) { return json(res, 400, { error: e.message }); }
      const cur = Object.assign({}, SETTINGS_DEFAULT, all[u.id] || {});
      if (body.fontSize != null) cur.fontSize = Math.max(12, Math.min(34, Number(body.fontSize) || 18));
      if (body.lineHeight != null) cur.lineHeight = Math.max(1.2, Math.min(2.6, Number(body.lineHeight) || 1.7));
      if (body.font) cur.font = String(body.font).slice(0, 40);
      if (body.theme) cur.theme = String(body.theme).slice(0, 20);
      if (body.accent) cur.accent = String(body.accent).slice(0, 20);
      if (body.highlight) cur.highlight = String(body.highlight).slice(0, 20);
      if (body.bookmark != null) cur.bookmark = String(body.bookmark).slice(0, 80);
      all[u.id] = cur;
      saveSettings(all);
      return json(res, 200, { ok: true, settings: cur });
    }
  }

  return json(res, 404, { error: 'Неизвестный метод API' });
}

function buildMailto(item) {
  const subj = 'Предложение книги для библиотеки: ' + item.title;
  const body = [
    'Предложение по добавлению книги в онлайн-библиотеку',
    '',
    'Название: ' + item.title,
    'Автор: ' + (item.author || '—'),
    'Раздел/тип: ' + (item.type || '—'),
    'Ссылка: ' + (item.link || '—'),
    'Контакт: ' + (item.contact || '—'),
    '',
    'Комментарий:',
    (item.message || '—')
  ].join('\r\n');
  return 'mailto:' + SUGGEST_TO + '?subject=' + encodeURIComponent(subj) + '&body=' + encodeURIComponent(body);
}

/* Служебные функции для admin.html / скриптов */
function listSuggestions() {
  const list = store.load('library/suggestions');
  return Array.isArray(list) ? list : [];
}

module.exports = {
  handleLibraryApi, loadBooks, saveBooks, findBook, publicBook, readBookText,
  listSuggestions, buildMailto, SUGGEST_TO, ensureDirs, bodyString
};
