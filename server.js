/* ============================================================
   МБОУ «Школа №73» г.о. Самара — серверная часть сайта
   Запуск:  node server.js   (порт по умолчанию 3000, PORT в env)
   Возможности:
     • раздача статики (index.html, css, js, assets);
     • публикация школьных новостей: GET/POST/PUT/DELETE /api/news
       (хранение в data/news.json);
     • свежие новости официального сайта: GET /api/official-news
       (парсинг https://school73.minobr63.ru/news/ с кэшем 10 минут);
     • страница редактора /admin.html (токен ADMIN_TOKEN в env).
   Без внешних зависимостей — только встроенные модули Node.
   ============================================================ */

'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { fetchOfficialNews } = require('./lib/news-parser.js');
const auth = require('./lib/auth.js');
const libraryApi = require('./lib/library-api.js');
const forumApi = require('./lib/forum-api.js');

const ROOT = __dirname;
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '127.0.0.1';
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || 'school73-admin';
const NEWS_FILE = path.join(ROOT, 'data', 'news.json');
const OFFICIAL_CACHE_MS = 10 * 60 * 1000;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8'
};

/* ---------------- Новости: хранилище ---------------- */

function ensureNewsFile() {
  const dir = path.dirname(NEWS_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(NEWS_FILE)) fs.writeFileSync(NEWS_FILE, '[]', 'utf8');
}

function readNews() {
  ensureNewsFile();
  try {
    const data = JSON.parse(fs.readFileSync(NEWS_FILE, 'utf8'));
    return Array.isArray(data) ? data : [];
  } catch (e) {
    return [];
  }
}

function writeNews(list) {
  ensureNewsFile();
  const tmp = NEWS_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(list, null, 2), 'utf8');
  fs.renameSync(tmp, NEWS_FILE);
}

function sortNews(list) {
  return list.slice().sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
}

function sanitizeNews(body) {
  const b = body || {};
  const title = String(b.title || '').trim().slice(0, 200);
  const excerpt = String(b.excerpt || b.text || '').replace(/\s+/g, ' ').trim().slice(0, 2000);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(b.date || '')) ? b.date : new Date().toISOString().slice(0, 10);
  let image = String(b.image || '').trim().slice(0, 500);
  if (image && !/^https?:\/\//i.test(image) && image.charAt(0) !== '/') image = '';
  let url = String(b.url || '').trim().slice(0, 500);
  if (url && !/^https?:\/\//i.test(url) && url.charAt(0) !== '/') url = '';
  return { title, excerpt, date, image, url };
}

/* ---------------- Официальные новости (кэш) ---------------- */

let officialCache = { at: 0, items: [], error: null };

async function getOfficialNews(force) {
  const now = Date.now();
  if (!force && officialCache.items.length && now - officialCache.at < OFFICIAL_CACHE_MS) {
    return officialCache;
  }
  try {
    const items = await fetchOfficialNews(30);
    officialCache = { at: now, items, error: null };
  } catch (e) {
    officialCache = { at: officialCache.at, items: officialCache.items, error: String(e.message || e) };
  }
  return officialCache;
}

/* ---------------- HTTP ---------------- */

function send(res, status, body, headers) {
  const h = Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, headers || {});
  res.writeHead(status, h);
  res.end(body);
}

function sendJson(res, status, obj) {
  send(res, status, JSON.stringify(obj));
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(new Error('Тело запроса слишком большое'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      const txt = Buffer.concat(chunks).toString('utf8');
      if (!txt) return resolve({});
      try {
        resolve(JSON.parse(txt));
      } catch (e) {
        reject(new Error('Некорректный JSON'));
      }
    });
    req.on('error', reject);
  });
}

function checkAdmin(req) {
  const h = req.headers['authorization'] || '';
  const token = h.replace(/^Bearer\s+/i, '');
  return token && token === ADMIN_TOKEN;
}

function serveStatic(req, res, urlPath) {
  let rel = decodeURIComponent(urlPath.split('?')[0]);
  if (rel === '/' || rel === '') rel = '/index.html';
  const target = path.normalize(path.join(ROOT, rel));
  // данные библиотеки (полные тексты книг) не отдаём напрямую — только через /api/library/book/:id
  const relNorm = path.relative(ROOT, target).replace(/\\/g, '/');
  if (relNorm.startsWith('data/books/') || relNorm.startsWith('data/files/')) {
    send(res, 404, 'Not found', { 'Content-Type': 'text/plain; charset=utf-8' });
    return;
  }
  if (!target.startsWith(ROOT)) {
    send(res, 403, 'Forbidden');
    return;
  }
  fs.stat(target, (err, st) => {
    if (err || !st.isFile()) {
      send(res, 404, 'Not found', { 'Content-Type': 'text/plain; charset=utf-8' });
      return;
    }
    const ext = path.extname(target).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': st.size,
      'Cache-Control': ext === '.html' ? 'no-cache' : 'no-cache'
    });
    fs.createReadStream(target).pipe(res);
  });
}

/* ---------------- авторизация через ВК ---------------- */

function sendHtml(res, status, html, headers) {
  const h = Object.assign({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }, headers || {});
  res.writeHead(status, h);
  res.end(html);
}

function safeErrPage(msg) {
  return '<!doctype html><html lang="ru"><meta charset="utf-8"><title>Ошибка входа</title>' +
    '<body style="font-family:system-ui;padding:2rem;line-height:1.5">' +
    '<h2>Не удалось войти</h2><p>' + String(msg || '').replace(/[<>&]/g, '') + '</p>' +
    '<p><a href="/#/library">Вернуться в библиотеку</a> · <a href="/#/forum">На форум</a></p></body></html>';
}

async function handleAuthApi(req, res, pathname, query) {
  // GET /api/auth/me — текущий пользователь
  if (pathname === '/api/auth/me' && req.method === 'GET') {
    const u = auth.getSessionUser(req);
    return sendJson(res, 200, {
      user: u ? auth.publicUser(u) : null,
      vkConfigured: auth.vkConfigured()
    });
  }

  // GET /api/auth/vk/login?returnTo=/... — начать вход через ВК
  if (pathname === '/api/auth/vk/login' && req.method === 'GET') {
    const returnTo = auth.safeReturnTo(query.get('returnTo') || '');
    if (!auth.vkConfigured()) {
      return sendJson(res, 503, { error: 'VK не настроен', returnTo });
    }
    return sendHtml(res, 302, '', { Location: auth.vkAuthorizeUrl(req, returnTo) });
  }

  // GET /api/auth/vk/callback — callback VK ID
  if (pathname === '/api/auth/vk/callback' && req.method === 'GET') {
    const error = query.get('error') || query.get('error_description');
    if (error) return sendHtml(res, 400, safeErrPage('VK вернул ошибку: ' + error));
    const code = query.get('code') || '';
    const state = query.get('state') || '';
    const deviceId = query.get('device_id') || '';
    if (!code || !state) {
      return sendHtml(res, 400, safeErrPage('В ответе ВК нет кода авторизации. Проверьте redirect_uri в настройках приложения.'));
    }
    try {
      const resVk = await auth.exchangeVkCode(code, deviceId, state);
      const user = auth.upsertVkUser(resVk.vk);
      const sid = auth.createSession(user.id);
      const returnTo = auth.safeReturnTo(resVk.returnTo);
      return sendHtml(res, 302, '', {
        Location: returnTo,
        'Set-Cookie': auth.sessionCookie(sid)
      });
    } catch (e) {
      return sendHtml(res, 400, safeErrPage(e.message));
    }
  }

  // POST /api/auth/logout — выйти
  if (pathname === '/api/auth/logout' && req.method === 'POST') {
    auth.destroySession(req);
    return send(res, 200, JSON.stringify({ ok: true }), { 'Set-Cookie': auth.clearCookie() });
  }

  // POST /api/auth/demo — демо-вход «через ВК» (когда VK_CLIENT_ID не настроен)
  if (pathname === '/api/auth/demo' && req.method === 'POST') {
    let body;
    try { body = await readBody(req, 20000); } catch (e) { return sendJson(res, 400, { error: e.message }); }
    const user = auth.demoLogin(body);
    const sid = auth.createSession(user.id);
    return send(res, 200, JSON.stringify({ ok: true, user: auth.publicUser(user), demo: true }), { 'Set-Cookie': auth.sessionCookie(sid) });
  }

  return false;
}

async function handleApi(req, res, pathname, query) {
  // Авторизация (ВК), библиотека, форум — отдельные модули
  if (pathname.startsWith('/api/auth/')) {
    const r = await handleAuthApi(req, res, pathname, query);
    if (r !== false) return;
  }
  if (pathname.startsWith('/api/library/')) {
    return libraryApi.handleLibraryApi(req, res, pathname, query);
  }
  if (pathname.startsWith('/api/forum/')) {
    return forumApi.handleForumApi(req, res, pathname, query);
  }

  // GET /api/news — опубликованные новости
  if (pathname === '/api/news' && req.method === 'GET') {
    const limit = parseInt(query.get('limit') || '0', 10);
    const items = sortNews(readNews());
    return sendJson(res, 200, { items: limit > 0 ? items.slice(0, limit) : items });
  }

  // POST /api/news — опубликовать новость (требуется токен)
  if (pathname === '/api/news' && req.method === 'POST') {
    if (!checkAdmin(req)) return sendJson(res, 401, { error: 'Нужен токен администратора' });
    let body;
    try { body = await readBody(req, 200000); } catch (e) { return sendJson(res, 400, { error: e.message }); }
    const data = sanitizeNews(body);
    if (!data.title) return sendJson(res, 400, { error: 'Укажите заголовок новости' });
    const list = readNews();
    const item = { id: crypto.randomBytes(6).toString('hex'), ...data, createdAt: new Date().toISOString() };
    list.push(item);
    writeNews(list);
    return sendJson(res, 201, { item });
  }

  // PUT /api/news/:id — изменить новость
  let m = pathname.match(/^\/api\/news\/([a-z0-9_-]+)$/i);
  if (m && req.method === 'PUT') {
    if (!checkAdmin(req)) return sendJson(res, 401, { error: 'Нужен токен администратора' });
    let body;
    try { body = await readBody(req, 200000); } catch (e) { return sendJson(res, 400, { error: e.message }); }
    const list = readNews();
    const idx = list.findIndex((n) => n.id === m[1]);
    if (idx < 0) return sendJson(res, 404, { error: 'Новость не найдена' });
    const data = sanitizeNews(Object.assign({}, list[idx], body));
    if (!data.title) return sendJson(res, 400, { error: 'Укажите заголовок новости' });
    list[idx] = Object.assign({}, list[idx], data);
    writeNews(list);
    return sendJson(res, 200, { item: list[idx] });
  }

  // DELETE /api/news/:id — удалить новость
  if (m && req.method === 'DELETE') {
    if (!checkAdmin(req)) return sendJson(res, 401, { error: 'Нужен токен администратора' });
    const list = readNews();
    const next = list.filter((n) => n.id !== m[1]);
    if (next.length === list.length) return sendJson(res, 404, { error: 'Новость не найдена' });
    writeNews(next);
    return sendJson(res, 200, { ok: true });
  }

  // GET /api/official-news — свежие новости с официального сайта
  if (pathname === '/api/official-news' && req.method === 'GET') {
    const force = query.get('force') === '1';
    const cache = await getOfficialNews(force);
    return sendJson(res, 200, { items: cache.items, updatedAt: new Date(cache.at).toISOString(), error: cache.error });
  }

  return sendJson(res, 404, { error: 'Неизвестный метод API' });
}

const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://' + (req.headers.host || 'localhost'));
    if (u.pathname.startsWith('/api/')) {
      await handleApi(req, res, u.pathname, u.searchParams);
    } else {
      serveStatic(req, res, u.pathname);
    }
  } catch (e) {
    sendJson(res, 500, { error: String(e.message || e) });
  }
});

if (require.main === module) {
  ensureNewsFile();
  server.listen(PORT, HOST, () => {
    console.log('Школа №73 — сервер запущен: http://' + HOST + ':' + PORT + '/');
    console.log('Редактор новостей: http://' + HOST + ':' + PORT + '/admin.html  (токен: ADMIN_TOKEN)');
    console.log('Библиотека: http://' + HOST + ':' + PORT + '/#/library');
    console.log('Форум: http://' + HOST + ':' + PORT + '/#/forum  (админ: /#/suzarux)');
  });
}

module.exports = { server, readNews, writeNews, sanitizeNews };
