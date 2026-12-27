/* ============================================================
   МБОУ «Школа №73» г.о. Самара — серверная часть сайта
   Запуск:  node server.js   (порт по умолчанию 3000, PORT в env)
   Возможности:
     • раздача статики (index.html, library.html, forum.html, css, js, assets);
     • внутренняя система аккаунтов: POST /api/auth/register, /api/auth/login,
       POST /api/auth/logout, GET /api/auth/me, POST /api/auth/password;
     • новости школы: GET/POST/PUT/DELETE /api/news (хранение data/news.json);
       публикация — только аккаунты с ролью admin/owner;
     • импорт новостей из сообщества ВКонтакте:
       GET /api/vknews/feed — свежие посты https://vk.ru/club158478313 (текст + фото);
       POST /api/vknews/import — скопировать пост (или все) в новости сайта;
       GET /api/vknews/img?u=... — прокси картинок VK CDN;
     • свежие новости официального сайта: GET /api/official-news;
     • страница управления /admin.html (вход по аккаунту, без токенов).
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
const vkNews = require('./lib/vk-news.js');
const chatApi = require('./lib/chat-api.js');
const analyticsApi = require('./lib/analytics-api.js');
const backupApi = require('./lib/backup-api.js');
const notifyApi = require('./lib/notify-api.js');
const kbApi = require('./lib/kb-api.js');
const profileApi = require('./lib/profile-api.js');
const activity = require('./lib/activity-log.js');
const seo = require('./lib/seo-api.js');

const ROOT = __dirname;
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0'; // слушаем все интерфейсы — сайт доступен с других устройств в сети
const NEWS_FILE = path.join(ROOT, 'data', 'news.json');
const VK_IMPORT_FILE = path.join(ROOT, 'data', 'vk-news-import.json');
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

/* Заголовки безопасности добавляются к каждому ответу (включая API и ошибки). */
const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
};

/* Белый список статики: только явно перечисленные страницы и каталоги. */
const STATIC_ROOT_FILES = new Set(['/', '/index.html', '/admin.html', '/library.html', '/forum.html']);
const STATIC_DIRS = new Set(['css', 'js', 'assets']);
let REAL_ROOT = null;
function realRoot() {
  if (!REAL_ROOT) {
    try { REAL_ROOT = fs.realpathSync(ROOT); } catch (e) { REAL_ROOT = ROOT; }
  }
  return REAL_ROOT;
}

/* Ограничение частоты регистраций: 10 попыток за 10 минут на IP сокета. */
const REGISTER_WINDOW_MS = 10 * 60 * 1000;
const REGISTER_MAX = 10;
const registerHits = new Map();
function registerThrottled(req) {
  const ip = auth.clientIp(req);
  const now = Date.now();
  let e = registerHits.get(ip);
  if (!e || e.resetAt <= now) {
    if (registerHits.size > 5000) {
      for (const [k, v] of registerHits) if (v.resetAt <= now) registerHits.delete(k);
    }
    e = { count: 0, resetAt: now + REGISTER_WINDOW_MS };
    registerHits.set(ip, e);
  }
  e.count += 1;
  return e.count > REGISTER_MAX;
}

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
  const excerpt = String(b.excerpt || b.text || '').trim().slice(0, 4000);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(b.date || '')) ? b.date : new Date().toISOString().slice(0, 10);
  const cleanUrl = (v) => {
    let u = String(v || '').trim().slice(0, 500);
    if (u && !/^https?:\/\//i.test(u) && u.charAt(0) !== '/') u = '';
    return u;
  };
  const image = cleanUrl(b.image);
  const url = cleanUrl(b.url);
  const images = (Array.isArray(b.images) ? b.images : []).map(cleanUrl).filter(Boolean).slice(0, 10);
  const item = { title, excerpt, date, image, url };
  if (images.length) { item.images = images; if (!item.image) item.image = images[0]; }
  if (b.source) item.source = String(b.source).slice(0, 20);
  if (b.vkId) item.vkId = String(b.vkId).slice(0, 40);
  return item;
}

/* ---------------- Импорт из ВКонтакте: хранилище ---------------- */

function readVkImport() {
  try {
    const d = JSON.parse(fs.readFileSync(VK_IMPORT_FILE, 'utf8'));
    return Array.isArray(d.imported) ? d : { imported: [], updatedAt: null };
  } catch (e) {
    return { imported: [], updatedAt: null };
  }
}
function writeVkImport(d) {
  const tmp = VK_IMPORT_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(d, null, 2), 'utf8');
  fs.renameSync(tmp, VK_IMPORT_FILE);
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

/* ---------------- ВКонтакте: кэш ленты ---------------- */

let vkFeedCache = { at: 0, items: [], error: null };
const VK_FEED_CACHE_MS = 60 * 1000;

async function getVkFeed(force, limit) {
  const lim = Math.max(1, Math.min(30, Number(limit) || 10));
  const now = Date.now();
  if (!force && vkFeedCache.items.length && now - vkFeedCache.at < VK_FEED_CACHE_MS && vkFeedCache.lim >= lim) {
    return { at: vkFeedCache.at, items: vkFeedCache.items.slice(0, lim), error: vkFeedCache.error };
  }
  try {
    const posts = await vkNews.listWallPosts(lim);
    const imported = new Set(readVkImport().imported || []);
    const items = posts.map((p) => {
      const n = vkNews.toNewsItem(p);
      n.imported = imported.has(p.id);
      return n;
    });
    vkFeedCache = { at: now, items, error: null, lim };
  } catch (e) {
    vkFeedCache = { at: vkFeedCache.at, items: vkFeedCache.items, error: String((e && e.message) || e), lim: vkFeedCache.lim || lim };
  }
  return { at: vkFeedCache.at, items: vkFeedCache.items.slice(0, lim), error: vkFeedCache.error };
}

/* ---------------- HTTP ---------------- */

function send(res, status, body, headers) {
  const h = Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, SECURITY_HEADERS, headers || {});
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
  const u = auth.getSessionUser(req);
  return !!u && auth.hasRole(u, 'admin');
}

function listPageSlugs() {
  try {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const out = [];
    const re = /data-page="([a-z-]+)"[^>]*data-title="([^"]*)"/g;
    let m;
    while ((m = re.exec(html))) out.push({ slug: m[1], title: m[2] });
    return out;
  } catch (e) { return []; }
}

function staticNotFound(res) {
  send(res, 404, 'Not found', { 'Content-Type': 'text/plain; charset=utf-8' });
}

function serveStatic(req, res, urlPath) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return staticNotFound(res);
  const raw = String(urlPath || '/').split('?')[0];
  let rel;
  try {
    rel = decodeURIComponent(raw); // декодируем ровно один раз
  } catch (e) {
    return staticNotFound(res); // битая percent-последовательность
  }
  if (!rel) rel = '/';
  // Отсекаем нулевые байты, обратные слэши, «.»/«..» и опасные для Windows имена
  // (завершающие точку/пробел, двоеточие, управляющие символы).
  if (rel.indexOf('\0') !== -1 || rel.indexOf('\\') !== -1) return staticNotFound(res);
  const segs = rel.split('/');
  for (const s of segs.slice(1)) {
    if (s === '.' || s === '..' || s === '') continue;
    if (/[. ]$/.test(s) || /[:*?"<>|\x00-\x1f]/.test(s)) return staticNotFound(res);
  }
  if (segs.some((s) => s === '.' || s === '..')) return staticNotFound(res);

  if (rel === '/robots.txt') {
    const txt = seo.robotsTxt();
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-cache', 'Content-Length': Buffer.byteLength(txt) });
    res.end(req.method === 'HEAD' ? undefined : txt);
    return;
  }
  if (rel === '/sitemap.xml') {
    const xml = seo.sitemapXml(listPageSlugs());
    res.writeHead(200, { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'no-cache', 'Content-Length': Buffer.byteLength(xml) });
    res.end(req.method === 'HEAD' ? undefined : xml);
    return;
  }

  let target;
  let expectedRel; // относительный путь внутри ROOT, который должен получиться после realpath
  let dirName = null;
  if (STATIC_ROOT_FILES.has(rel)) {
    expectedRel = rel === '/' ? 'index.html' : rel.slice(1);
    target = path.join(ROOT, expectedRel);
  } else {
    // Только файлы внутри /css/, /js/, /assets/ (вложенность допускается).
    const dm = rel.match(/^\/([a-z]+)\/(.+)$/);
    if (!dm || !STATIC_DIRS.has(dm[1])) return staticNotFound(res);
    dirName = dm[1];
    const parts = dm[2].split('/');
    if (parts.some((s) => !s || s === '.' || s === '..')) return staticNotFound(res);
    const base = path.join(ROOT, dirName);
    target = path.resolve(base, dm[2]);
    if (target !== base && !target.startsWith(base + path.sep)) return staticNotFound(res);
  }

  // Сверяем реальный путь (после симлинков и нормализации ФС), чтобы исключить выход за пределы ROOT.
  fs.realpath(target, (rpErr, real) => {
    if (rpErr) return staticNotFound(res);
    const rootReal = realRoot();
    const relReal = path.relative(rootReal, real).replace(/\\/g, '/');
    const inside = relReal && !relReal.startsWith('..') && !path.isAbsolute(relReal);
    const allowed = inside && (dirName ? relReal.startsWith(dirName + '/') : relReal === expectedRel);
    if (!allowed) return staticNotFound(res);
    fs.stat(real, (err, st) => {
      if (err || !st.isFile()) return staticNotFound(res);
      const ext = path.extname(real).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Content-Length': st.size,
        'Cache-Control': 'no-cache'
      });
      if (req.method === 'HEAD') { res.end(); return; }
      fs.createReadStream(real).pipe(res);
    });
  });
}

/* ---------------- внутренние аккаунты ---------------- */

async function handleAuthApi(req, res, pathname, query) {
  // GET /api/auth/me — текущий пользователь
  if (pathname === '/api/auth/me' && req.method === 'GET') {
    const u = auth.getSessionUser(req);
    return sendJson(res, 200, { user: u ? auth.publicUser(u) : null });
  }

  // POST /api/auth/register — регистрация {login, password, name?}
  if (pathname === '/api/auth/register' && req.method === 'POST') {
    if (registerThrottled(req)) return sendJson(res, 429, { error: 'Слишком много попыток регистрации. Попробуйте позже.' });
    let body;
    try { body = await readBody(req, 20000); } catch (e) { return sendJson(res, 400, { error: e.message }); }
    const r = auth.register(body, req);
    if (r.error) return sendJson(res, r.status || 400, { error: r.error });
    return send(res, 201, JSON.stringify({ ok: true, user: auth.publicUser(r.user) }), { 'Set-Cookie': auth.sessionCookie(r.token) });
  }

  // POST /api/auth/login — вход {login, password}
  if (pathname === '/api/auth/login' && req.method === 'POST') {
    let body;
    try { body = await readBody(req, 20000); } catch (e) { return sendJson(res, 400, { error: e.message }); }
    const r = auth.login(body, req);
    if (r.error) return sendJson(res, r.status || 400, { error: r.error });
    return send(res, 200, JSON.stringify({ ok: true, user: auth.publicUser(r.user) }), { 'Set-Cookie': auth.sessionCookie(r.token) });
  }

  // POST /api/auth/logout — выйти
  if (pathname === '/api/auth/logout' && req.method === 'POST') {
    auth.destroySession(req);
    return send(res, 200, JSON.stringify({ ok: true }), { 'Set-Cookie': auth.clearCookie() });
  }

  // POST /api/auth/password — смена пароля {currentPassword, newPassword}
  if (pathname === '/api/auth/password' && req.method === 'POST') {
    const u = auth.getSessionUser(req);
    if (!u) return sendJson(res, 401, { error: 'Войдите в аккаунт' });
    let body;
    try { body = await readBody(req, 20000); } catch (e) { return sendJson(res, 400, { error: e.message }); }
    const sid = auth.parseCookies(req)[auth.SESSION_COOKIE] || '';
    const r = auth.changePassword(u.id, body.currentPassword || '', body.newPassword || '', sid);
    if (r.error) return sendJson(res, r.status || 400, { error: r.error });
    return sendJson(res, 200, { ok: true });
  }

  return false;
}

/* ---------------- API новостей ВКонтакте ---------------- */

async function handleVkNewsApi(req, res, pathname, query) {
  // GET /api/vknews/feed?limit=10&force=1 — свежие посты сообщества
  if (pathname === '/api/vknews/feed' && req.method === 'GET') {
    const force = query.get('force') === '1';
    const limit = Number(query.get('limit') || 10);
    const feed = await getVkFeed(force, limit);
    let importedTotal = 0;
    try { importedTotal = readVkImport().imported.length; } catch (e) {}
    return sendJson(res, 200, {
      items: feed.items,
      error: feed.error,
      updatedAt: feed.at ? new Date(feed.at).toISOString() : null,
      importedTotal,
      groupUrl: 'https://vk.ru/club' + vkNews.GROUP_ID,
      configured: !!process.env.VK_SERVICE_TOKEN
    });
  }

  // GET /api/vknews/img?u=... — прокси картинок VK CDN
  if (pathname === '/api/vknews/img' && req.method === 'GET') {
    const u = query.get('u') || '';
    if (!u) return sendJson(res, 400, { error: 'Нет ссылки' });
    try {
      const img = await vkNews.proxyImage(u);
      const ct = String(img.contentType || '');
      if (!/^image\//i.test(ct)) return sendJson(res, 502, { error: 'Ресурс не является изображением' });
      res.writeHead(200, { 'Content-Type': ct, 'Content-Length': img.buffer.length, 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' });
      res.end(img.buffer);
    } catch (e) {
      sendJson(res, 502, { error: String(e.message || e) });
    }
    return;
  }

  // POST /api/vknews/import — импортировать посты в новости сайта (admin/owner)
  if (pathname === '/api/vknews/import' && req.method === 'POST') {
    const user = auth.getSessionUser(req);
    if (!user) return sendJson(res, 401, { error: 'Войдите в аккаунт' });
    if (!auth.hasRole(user, 'admin')) return sendJson(res, 403, { error: 'Только администратор может публиковать новости' });
    let body;
    try { body = await readBody(req, 200000); } catch (e) { return sendJson(res, 400, { error: e.message }); }
    const postIds = Array.isArray(body.postIds) ? body.postIds.map(String) : [];
    let items = Array.isArray(body.items) ? body.items : [];
    if (!items.length) {
      const feed = await getVkFeed(true, 30);
      items = feed.items;
      if (feed.error && !items.length) return sendJson(res, 502, { error: 'Не удалось получить ленту ВКонтакте: ' + feed.error });
    }
    if (postIds.length) items = items.filter((it) => postIds.includes(String(it.vkId || it.id)));
    if (!items.length) return sendJson(res, 400, { error: 'Не выбрано ни одной новости' });
    const imp = readVkImport();
    const list = readNews();
    const added = [];
    const skipped = [];
    for (const raw of items) {
      const vkId = String(raw.vkId || '');
      const item = sanitizeNews(raw);
      if (!item.title) continue;
      if (vkId && imp.imported.includes(vkId)) { skipped.push(vkId); continue; }
      const id = raw.id && String(raw.id).startsWith('vk_') ? String(raw.id) : 'vk_' + vkId.replace(/[^0-9a-z_-]/gi, '');
      if (list.some((n) => n.id === id)) { skipped.push(vkId); continue; }
      const news = Object.assign({ id, ...item, createdAt: new Date().toISOString() }, { source: 'vk', vkId });
      list.push(news);
      if (vkId) imp.imported.push(vkId);
      added.push(news);
    }
    writeNews(list);
    writeVkImport({ imported: imp.imported, updatedAt: new Date().toISOString() });
    return sendJson(res, 200, { ok: true, added: added.length, skipped: skipped.length, addedItems: added });
  }

  return false;
}

async function handleApi(req, res, pathname, query) {
  // Аккаунты, библиотека, форум, новости ВК — отдельные модули
  if (pathname.startsWith('/api/auth/')) {
    const r = await handleAuthApi(req, res, pathname, query);
    if (r !== false) return;
  }
  if (pathname.startsWith('/api/vknews/')) {
    const r = await handleVkNewsApi(req, res, pathname, query);
    if (r !== false) return;
  }
  if (pathname.startsWith('/api/library/')) {
    return libraryApi.handleLibraryApi(req, res, pathname, query);
  }
  if (pathname.startsWith('/api/forum/')) {
    return forumApi.handleForumApi(req, res, pathname, query);
  }
  if (pathname.startsWith('/api/chat/')) {
    return chatApi.handleChatApi(req, res, pathname, query);
  }
  if (pathname === '/api/track' || pathname === '/api/track/search' || pathname.startsWith('/api/admin/analytics')) {
    return analyticsApi.handleAnalyticsApi(req, res, pathname, query);
  }
  if (pathname.startsWith('/api/admin/backup')) {
    return backupApi.handleBackupApi(req, res, pathname, query);
  }
  if (pathname.startsWith('/api/notifications')) {
    return notifyApi.handleNotifyApi(req, res, pathname, query);
  }
  if (pathname.startsWith('/api/admin/kb')) {
    return kbApi.handleKbApi(req, res, pathname, query);
  }
  if (pathname.startsWith('/api/profile')) {
    return profileApi.handleProfileApi(req, res, pathname, query);
  }
  if (pathname.startsWith('/api/admin/profile-reports')) {
    const u = auth.getSessionUser(req);
    if (!u) return sendJson(res, 401, { error: 'Войдите в аккаунт' });
    if (!auth.hasRole(u, 'moderator')) return sendJson(res, 403, { error: 'Только модераторы и администраторы' });
    const store = require('./lib/store.js');
    const reports = store.load('profile-reports') || [];
    if (pathname === '/api/admin/profile-reports' && req.method === 'GET') {
      const status = query.get('status') || 'all';
      const list = (status === 'all' ? reports : reports.filter((r) => r.status === status)).slice().reverse();
      return sendJson(res, 200, { items: list, total: list.length });
    }
    let m = pathname.match(/^\/api\/admin\/profile-reports\/([a-z0-9_-]+)$/i);
    if (m && (req.method === 'POST' || req.method === 'PATCH')) {
      let body;
      try { body = await readBody(req, 20000); } catch (e) { return sendJson(res, 400, { error: e.message }); }
      const r = reports.find((x) => x.id === m[1]);
      if (!r) return sendJson(res, 404, { error: 'Жалоба не найдена' });
      const status = String(body.status || '').toLowerCase();
      if (!['open', 'dismissed', 'hidden'].includes(status)) return sendJson(res, 400, { error: 'Некорректный статус' });
      r.status = status;
      r.handledBy = u.id;
      r.handledAt = new Date().toISOString();
      store.save('profile-reports', reports);
      activity.log(u, 'profile_report_' + status, r.targetId, 'жалоба ' + r.id);
      return sendJson(res, 200, { ok: true, item: r });
    }
    return sendJson(res, 404, { error: 'Неизвестный метод API' });
  }

  if (pathname === '/api/admin/activity' && req.method === 'GET') {
    const u = auth.getSessionUser(req);
    if (!u) return sendJson(res, 401, { error: 'Войдите в аккаунт' });
    if (!auth.hasRole(u, 'admin')) return sendJson(res, 403, { error: 'Только администратор может смотреть журнал действий' });
    const data = activity.list({ limit: query.get('limit') || '100', action: query.get('action') || '', actor: query.get('actor') || '', q: query.get('q') || '' });
    data.actions = activity.actions();
    return sendJson(res, 200, data);
  }

  // GET /api/news — опубликованные новости
  if (pathname === '/api/news' && req.method === 'GET') {
    const limit = parseInt(query.get('limit') || '0', 10);
    const items = sortNews(readNews());
    return sendJson(res, 200, { items: limit > 0 ? items.slice(0, limit) : items });
  }

  // POST /api/news — опубликовать новость (аккаунт admin/owner)
  if (pathname === '/api/news' && req.method === 'POST') {
    if (!checkAdmin(req)) return sendJson(res, 401, { error: 'Публикация доступна только администратору' });
    let body;
    try { body = await readBody(req, 200000); } catch (e) { return sendJson(res, 400, { error: e.message }); }
    const data = sanitizeNews(body);
    if (!data.title) return sendJson(res, 400, { error: 'Укажите заголовок новости' });
    const list = readNews();
    const item = { id: crypto.randomBytes(6).toString('hex'), ...data, createdAt: new Date().toISOString() };
    list.push(item);
    writeNews(list);
    activity.log(auth.getSessionUser(req), 'news_create', item.title, item.date);
    return sendJson(res, 201, { item });
  }

  // PUT /api/news/:id — изменить новость
  let m = pathname.match(/^\/api\/news\/([a-z0-9_-]+)$/i);
  if (m && req.method === 'PUT') {
    if (!checkAdmin(req)) return sendJson(res, 401, { error: 'Публикация доступна только администратору' });
    let body;
    try { body = await readBody(req, 200000); } catch (e) { return sendJson(res, 400, { error: e.message }); }
    const list = readNews();
    const idx = list.findIndex((n) => n.id === m[1]);
    if (idx < 0) return sendJson(res, 404, { error: 'Новость не найдена' });
    const data = sanitizeNews(Object.assign({}, list[idx], body));
    if (!data.title) return sendJson(res, 400, { error: 'Укажите заголовок новости' });
    list[idx] = Object.assign({}, list[idx], data);
    writeNews(list);
    activity.log(auth.getSessionUser(req), 'news_update', list[idx].title, list[idx].date);
    return sendJson(res, 200, { item: list[idx] });
  }

  // DELETE /api/news/:id — удалить новость
  if (m && req.method === 'DELETE') {
    if (!checkAdmin(req)) return sendJson(res, 401, { error: 'Публикация доступна только администратору' });
    const list = readNews();
    const next = list.filter((n) => n.id !== m[1]);
    if (next.length === list.length) return sendJson(res, 404, { error: 'Новость не найдена' });
    writeNews(next);
    activity.log(auth.getSessionUser(req), 'news_delete', 'news', '');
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
  for (const k of Object.keys(SECURITY_HEADERS)) res.setHeader(k, SECURITY_HEADERS[k]);
  try {
    const u = new URL(req.url, 'http://' + (req.headers.host || 'localhost'));
    if (u.pathname.startsWith('/api/')) {
      await handleApi(req, res, u.pathname, u.searchParams);
    } else {
      serveStatic(req, res, u.pathname);
    }
  } catch (e) {
    if (res.headersSent) { try { res.end(); } catch (e2) {} return; }
    sendJson(res, 500, { error: String(e.message || e) });
  }
});

if (require.main === module) {
  ensureNewsFile();
  auth.ensureSeedAdmin();
  server.listen(PORT, HOST, () => {
    console.log('Школа №73 — сервер запущен: http://' + HOST + ':' + PORT + '/');
    console.log('Управление новостями (по аккаунту): http://' + HOST + ':' + PORT + '/admin.html');
    console.log('Библиотека: http://' + HOST + ':' + PORT + '/library.html');
    console.log('Форум: http://' + HOST + ':' + PORT + '/forum.html');
    console.log('Импорт новостей ВК: https://vk.ru/club' + vkNews.GROUP_ID + ' — раздел «ВКонтакте» в /admin.html');
    try { backupApi.startScheduler(); } catch (e) {}
  });
}

module.exports = { server, readNews, writeNews, sanitizeNews };
