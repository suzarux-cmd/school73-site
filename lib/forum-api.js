/* ============================================================
   Форум: серверная часть
   - темы и ответы (data/forum/forum.json),
   - роли/модераторы/баны/муты (data/forum/mods.json),
   - вход через ВК (общая авторизация сайта, lib/auth.js).
   Права администратора: пользователь, открывший страницу с
   припиской «/suzarux» (hash #/suzarux), получает роль admin
   по POST /api/forum/admin/claim {secret:'suzarux'}. Секрет
   сравнивается с ADMIN_SECRET (env, по умолчанию 'suzarux').
   ============================================================ */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const store = require('./store.js');
const auth = require('./auth.js');

const ADMIN_SECRET = process.env.ADMIN_SECRET || 'suzarux';
const DATA_DIR = path.join(__dirname, '..', 'data');
const FORUM_DIR = path.join(DATA_DIR, 'forum');

function ensureDirs() {
  if (!fs.existsSync(FORUM_DIR)) fs.mkdirSync(FORUM_DIR, { recursive: true });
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

function now() { return Date.now(); }
function iso(ms) { return new Date(ms || Date.now()).toISOString(); }
function uid(n) { return crypto.randomBytes(n || 8).toString('hex'); }
function intVal(v, min, max, fb) {
  const n = Number.parseInt(v, 10);
  if (!Number.isFinite(n)) return fb;
  return Math.max(min, Math.min(max, n));
}

/* ---------------- состояние ---------------- */

const DEFAULT_CATS = [
  { id: 'general', title: 'Общее' },
  { id: 'study', title: 'Учёба' },
  { id: 'news', title: 'Новости и события' },
  { id: 'help', title: 'Вопросы и помощь' }
];

function ensureState() {
  ensureDirs();
  const p = store.fileOf('forum/forum');
  if (!fs.existsSync(p)) {
    const base = readInitialState();
    if (base) store.save('forum/forum', base);
  } else {
    const raw = store.load('forum/forum');
    if (Array.isArray(raw)) store.save('forum/forum', { topics: raw, posts: [], categories: DEFAULT_CATS });
  }
  return loadState();
}

function readInitialState() {
  // Начальные темы (если файл не существовал)
  try {
    const p = path.join(FORUM_DIR, 'seed.json');
    if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch (e) {}
  return null;
}

function loadState() {
  let st = store.load('forum/forum');
  if (!st || typeof st !== 'object' || Array.isArray(st) || (!st.topics && !st.posts)) {
    if (Array.isArray(st)) st = { topics: st, posts: [], categories: DEFAULT_CATS };
    else st = { topics: [], posts: [], categories: DEFAULT_CATS };
  }
  if (!Array.isArray(st.topics)) st.topics = [];
  if (!Array.isArray(st.posts)) st.posts = [];
  if (!Array.isArray(st.categories)) st.categories = DEFAULT_CATS;
  return st;
}
function saveState(st) { store.save('forum/forum', st); }

function loadExt() {
  const e = store.load('forum/mods');
  return e && typeof e === 'object' && !Array.isArray(e) ? e : {};
}
function saveExt(e) { store.save('forum/mods', e); }

function userExt(ext, uidVal) {
  if (!ext[uidVal]) ext[uidVal] = { roles: [], moderator: false, ban: null, mute: null };
  const u = ext[uidVal];
  if (!Array.isArray(u.roles)) u.roles = [];
  return u;
}

function rolesOf(ext, uidVal) {
  const u = ext[uidVal];
  const roles = u && Array.isArray(u.roles) ? u.roles.slice() : [];
  if (u && u.moderator && !roles.includes('moderator')) roles.push('moderator');
  if (u && u.admin && !roles.includes('admin')) roles.push('admin');
  return roles;
}

function isAdmin(ext, u) {
  const r = rolesOf(ext, u.id);
  return r.includes('admin') || r.includes('owner');
}
function isMod(ext, u) {
  const r = rolesOf(ext, u.id);
  return r.includes('moderator') || isAdmin(ext, u);
}

function activeSanction(ext, uidVal) {
  const u = ext[uidVal];
  if (!u) return { ban: null, mute: null };
  const t = now();
  const ban = u.ban && u.ban.until && u.ban.until > t ? u.ban : null;
  const mute = u.mute && u.mute.until && u.mute.until > t ? u.mute : null;
  return { ban, mute };
}

/* ---------------- публичные представления ---------------- */

function publicPost(st, ext, p) {
  const author = p.authorId ? auth.findUser(p.authorId) : null;
  const a = author ? auth.publicUser(author) : null;
  return {
    id: p.id, topicId: p.topicId, body: p.body,
    createdAt: p.createdAt, updatedAt: p.updatedAt || null,
    likes: p.likes || 0, score: p.score || 0,
    author: a ? { id: a.id, name: a.name, initials: auth.initials(a.name), avatar: a.avatar, color: a.color, demo: a.demo } : { id: '', name: p.authorName || 'Гость', initials: (p.authorName || 'Г').slice(0, 1), avatar: '', color: '' },
    roles: author ? rolesOf(ext, author.id) : [],
    canEdit: false
  };
}

function publicTopic(st, ext, t, opts) {
  const author = t.authorId ? auth.findUser(t.authorId) : null;
  const a = author ? auth.publicUser(author) : null;
  const posts = st.posts.filter((p) => p.topicId === t.id);
  const last = posts.slice().sort((x, y) => String(y.createdAt).localeCompare(String(x.createdAt)))[0];
  const o = {
    id: t.id, title: t.title, category: t.category || 'general', createdAt: t.createdAt,
    pinned: !!t.pinned, locked: !!t.locked, views: t.views || 0,
    replies: Math.max(0, posts.length - 1),
    lastActivity: last ? last.createdAt : t.createdAt,
    author: a ? { id: a.id, name: a.name, initials: auth.initials(a.name), avatar: a.avatar, color: a.color, demo: a.demo } : { id: '', name: t.authorName || 'Гость', initials: (t.authorName || 'Г').slice(0, 2), avatar: '', color: '' },
    roles: author ? rolesOf(ext, author.id) : [],
    canManage: false
  };
  return o;
}

function publicUserExt(ext, u) {
  const e = ext[u.id] || { roles: [], ban: null, mute: null };
  const act = activeSanction(ext, u.id);
  return {
    roles: rolesOf(ext, u.id),
    ban: act.ban ? { until: act.ban.until, permanent: !act.ban.until || act.ban.until >= 4102444800000, reason: act.ban.reason || '' } : null,
    mute: act.mute ? { until: act.mute.until, permanent: !act.mute.until || act.mute.until >= 4102444800000, reason: act.mute.reason || '' } : null
  };
}

function perma() { return 4102444800000; } // 2100-01-01

/* ---------------- обработка API ---------------- */

async function handleForumApi(req, res, pathname, query) {
  ensureState();
  const st = loadState();
  const ext = loadExt();
  const user = auth.getSessionUser(req);
  const path = pathname;

  /* ----- состояние пользователя ----- */
  if (path === '/api/forum/me' && req.method === 'GET') {
    if (!user) return json(res, 200, { user: null });
    return json(res, 200, { user: auth.publicUser(user), forum: publicUserExt(ext, user), isAdmin: isAdmin(ext, user), isMod: isMod(ext, user), adminSecret: ADMIN_SECRET === (query.get('secret') || '') });
  }

  /* ----- назначить/снять админа по секрету '/suzarux' ----- */
  if (path === '/api/forum/admin/claim' && req.method === 'POST') {
    if (!user) return json(res, 401, { error: 'Войдите через ВК' });
    let body;
    try { body = await readBody(req, 20000); } catch (e) { return json(res, 400, { error: e.message }); }
    const secret = String(body.secret || query.get('secret') || '').trim();
    if (secret !== ADMIN_SECRET) return json(res, 403, { error: 'Неверный секретный код' });
    const e = userExt(ext, user.id);
    if (!e.roles.includes('admin')) e.roles.push('admin');
    e.admin = true;
    saveExt(ext);
    return json(res, 200, { ok: true, roles: rolesOf(ext, user.id), forum: publicUserExt(ext, user) });
  }

  /* ----- публичная статистика и список тем ----- */
  if (path === '/api/forum/stats' && req.method === 'GET') {
    const users = Object.values(auth.users());
    const activeBan = users.filter((u) => activeSanction(ext, u.id).ban).length;
    const activeMute = users.filter((u) => activeSanction(ext, u.id).mute).length;
    const mods = users.filter((u) => isMod(ext, u)).map((u) => ({ id: u.id, name: u.name, roles: rolesOf(ext, u.id) }));
    return json(res, 200, { topics: st.topics.length, posts: st.posts.length, users: users.length, bans: activeBan, mutes: activeMute, mods });
  }

  if (path === '/api/forum/topics' && req.method === 'GET') {
    const cat = query.get('category') || '';
    const q = (query.get('q') || '').toLowerCase().trim();
    const sort = query.get('sort') || 'last'; // last | new | replies
    let topics = st.topics.slice();
    if (cat) topics = topics.filter((t) => (t.category || 'general') === cat);
    if (q) topics = topics.filter((t) => (t.title + ' ' + (t.category || '')).toLowerCase().includes(q));
    let pub = topics.map((t) => publicTopic(st, ext, t));
    if (sort === 'new') pub.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    else if (sort === 'replies') pub.sort((a, b) => b.replies - a.replies);
    else pub.sort((a, b) => String(b.lastActivity).localeCompare(String(a.lastActivity)));
    pub.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));
    return json(res, 200, { items: pub, categories: st.categories });
  }

  /* ----- создать тему (нужен вход) ----- */
  if (path === '/api/forum/topics' && req.method === 'POST') {
    if (!user) return json(res, 401, { error: 'Войдите через ВК, чтобы создать тему' });
    const act = activeSanction(ext, user.id);
    if (act.ban) return json(res, 403, { error: 'Вы забанены на форуме' });
    if (act.mute) return json(res, 403, { error: 'Вы в муте на форуме' });
    let body;
    try { body = await readBody(req, 100000); } catch (e) { return json(res, 400, { error: e.message }); }
    const title = String(body.title || '').trim().slice(0, 160);
    const text = String(body.text || body.body || '').trim().slice(0, 20000);
    const category = String(body.category || 'general').slice(0, 40);
    if (title.length < 3) return json(res, 400, { error: 'Заголовок темы слишком короткий' });
    if (!text) return json(res, 400, { error: 'Добавьте текст темы' });
    const id = 't' + uid(6);
    const t = { id, title, category, authorId: user.id, createdAt: iso(), pinned: false, locked: false, views: 0 };
    const p = { id: 'p' + uid(6), topicId: id, authorId: user.id, body: text, createdAt: iso(), likes: 0, score: 0 };
    st.topics.push(t);
    st.posts.push(p);
    saveState(st);
    return json(res, 201, { ok: true, topic: publicTopic(st, ext, t), post: publicPost(st, ext, p) });
  }

  /* ----- одна тема с ответами ----- */
  let m = path.match(/^\/api\/forum\/topics\/([a-z0-9_-]+)$/i);
  if (m) {
    const t = st.topics.find((x) => x.id === m[1]);
    if (!t) return json(res, 404, { error: 'Тема не найдена' });
    if (req.method === 'GET') {
      t.views = (t.views || 0) + 1;
      saveState(st);
      const posts = st.posts.filter((p) => p.topicId === t.id).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
      return json(res, 200, { topic: publicTopic(st, ext, t), posts: posts.map((p) => publicPost(st, ext, p)) });
    }
    if (req.method === 'PATCH' || req.method === 'PUT') {
      if (!user) return json(res, 401, { error: 'Войдите через ВК' });
      const can = isMod(ext, user) || t.authorId === user.id;
      if (!can) return json(res, 403, { error: 'Недостаточно прав' });
      let body;
      try { body = await readBody(req, 20000); } catch (e) { return json(res, 400, { error: e.message }); }
      if (body.title != null) t.title = String(body.title).trim().slice(0, 160) || t.title;
      if (body.locked != null) t.locked = !!body.locked;
      if (body.pinned != null && isMod(ext, user)) t.pinned = !!body.pinned;
      if (body.category != null) t.category = String(body.category).slice(0, 40);
      saveState(st);
      return json(res, 200, { ok: true, topic: publicTopic(st, ext, t) });
    }
    if (req.method === 'DELETE') {
      if (!user) return json(res, 401, { error: 'Войдите через ВК' });
      const can = isMod(ext, user) || t.authorId === user.id;
      if (!can) return json(res, 403, { error: 'Недостаточно прав' });
      st.topics = st.topics.filter((x) => x.id !== t.id);
      st.posts = st.posts.filter((p) => p.topicId !== t.id);
      saveState(st);
      return json(res, 200, { ok: true });
    }
  }

  /* ----- ответы в теме ----- */
  m = path.match(/^\/api\/forum\/topics\/([a-z0-9_-]+)\/posts$/i);
  if (m && req.method === 'POST') {
    if (!user) return json(res, 401, { error: 'Войдите через ВК, чтобы ответить' });
    const t = st.topics.find((x) => x.id === m[1]);
    if (!t) return json(res, 404, { error: 'Тема не найдена' });
    if (t.locked && !isMod(ext, user)) return json(res, 403, { error: 'Тема закрыта' });
    const act = activeSanction(ext, user.id);
    if (act.ban) return json(res, 403, { error: 'Вы забанены на форуме' });
    if (act.mute) return json(res, 403, { error: 'Вы в муте на форуме' });
    let body;
    try { body = await readBody(req, 100000); } catch (e) { return json(res, 400, { error: e.message }); }
    const text = String(body.body || body.text || '').trim().slice(0, 20000);
    if (!text) return json(res, 400, { error: 'Пустое сообщение' });
    const p = { id: 'p' + uid(6), topicId: t.id, authorId: user.id, body: text, createdAt: iso(), likes: 0, score: 0 };
    st.posts.push(p);
    saveState(st);
    return json(res, 201, { ok: true, post: publicPost(st, ext, p) });
  }

  /* ----- лайки/оценки сообщений ----- */
  m = path.match(/^\/api\/forum\/posts\/([a-z0-9_-]+)$/i);
  if (m) {
    const p = st.posts.find((x) => x.id === m[1]);
    if (!p) return json(res, 404, { error: 'Сообщение не найдено' });
    if (req.method === 'POST' || req.method === 'PATCH') {
      if (!user) return json(res, 401, { error: 'Войдите через ВК' });
      let body;
      try { body = await readBody(req, 20000); } catch (e) { return json(res, 400, { error: e.message }); }
      if (body.vote != null || body.delta != null) {
        const delta = body.vote === 'down' || body.delta === -1 ? -1 : 1;
        p.score = (p.score || 0) + delta;
        if (delta > 0) p.likes = (p.likes || 0) + 1;
      }
      saveState(st);
      return json(res, 200, { ok: true, post: publicPost(st, ext, p) });
    }
    if (req.method === 'DELETE') {
      if (!user) return json(res, 401, { error: 'Войдите через ВК' });
      const can = isMod(ext, user) || p.authorId === user.id;
      if (!can) return json(res, 403, { error: 'Недостаточно прав' });
      st.posts = st.posts.filter((x) => x.id !== p.id);
      saveState(st);
      return json(res, 200, { ok: true });
    }
    if (req.method === 'PUT') {
      if (!user) return json(res, 401, { error: 'Войдите через ВК' });
      const can = isMod(ext, user) || p.authorId === user.id;
      if (!can) return json(res, 403, { error: 'Недостаточно прав' });
      let body;
      try { body = await readBody(req, 100000); } catch (e) { return json(res, 400, { error: e.message }); }
      const text = String(body.body || body.text || '').trim().slice(0, 20000);
      if (!text) return json(res, 400, { error: 'Пустое сообщение' });
      p.body = text;
      p.updatedAt = iso();
      saveState(st);
      return json(res, 200, { ok: true, post: publicPost(st, ext, p) });
    }
  }

  /* ----- административные действия ----- */
  if (path === '/api/forum/admin/users' && req.method === 'GET') {
    if (!user) return json(res, 401, { error: 'Войдите через ВК' });
    if (!isMod(ext, user)) return json(res, 403, { error: 'Только администратор или модератор' });
    const users = Object.values(auth.users()).map((u) => Object.assign({ user: auth.publicUser(u), forum: publicUserExt(ext, u) }, { }));
    return json(res, 200, { items: users });
  }

  if (path === '/api/forum/admin/roles' && req.method === 'POST') {
    if (!user) return json(res, 401, { error: 'Войдите через ВК' });
    if (!isAdmin(ext, user)) return json(res, 403, { error: 'Только администратор может назначать модераторов' });
    let body;
    try { body = await readBody(req, 20000); } catch (e) { return json(res, 400, { error: e.message }); }
    const targetId = String(body.userId || '');
    const target = auth.findUser(targetId);
    if (!target) return json(res, 404, { error: 'Пользователь не найден' });
    const e = userExt(ext, target.id);
    const role = String(body.role || 'moderator');
    if (role === 'moderator') {
      if (body.value === false || body.remove === true) {
        e.roles = e.roles.filter((r) => r !== 'moderator');
        e.moderator = false;
      } else {
        if (!e.roles.includes('moderator')) e.roles.push('moderator');
        e.moderator = true;
      }
    } else if (role === 'admin') {
      if (body.value === false || body.remove === true) {
        e.roles = e.roles.filter((r) => r !== 'admin');
        e.admin = false;
      } else {
        if (!e.roles.includes('admin')) e.roles.push('admin');
        e.admin = true;
      }
    }
    saveExt(ext);
    return json(res, 200, { ok: true, user: auth.publicUser(target), forum: publicUserExt(ext, target) });
  }

  if ((path === '/api/forum/admin/ban' || path === '/api/forum/admin/mute') && req.method === 'POST') {
    if (!user) return json(res, 401, { error: 'Войдите через ВК' });
    if (!isMod(ext, user)) return json(res, 403, { error: 'Недостаточно прав' });
    let body;
    try { body = await readBody(req, 20000); } catch (e) { return json(res, 400, { error: e.message }); }
    const target = auth.findUser(String(body.userId || ''));
    if (!target) return json(res, 404, { error: 'Пользователь не найден' });
    const e = userExt(ext, target.id);
    const kind = path.endsWith('/ban') ? 'ban' : 'mute';
    if (body.remove === true || body.action === 'remove' || body.durationHours === 0 || body.hours === 0) {
      e[kind] = null;
      saveExt(ext);
      return json(res, 200, { ok: true, user: auth.publicUser(target), forum: publicUserExt(ext, target) });
    }
    const hoursRaw = body.hours != null ? body.hours : body.durationHours;
    const permanent = !!body.permanent || hoursRaw == null || String(hoursRaw) === 'forever';
    const hours = permanent ? 0 : Math.max(1, Math.min(24 * 365 * 50, Number(hoursRaw) || 0));
    const until = permanent ? perma() : now() + hours * 3600 * 1000;
    e[kind] = { until, reason: String(body.reason || '').slice(0, 200), by: user.id, createdAt: iso() };
    saveExt(ext);
    return json(res, 200, { ok: true, user: auth.publicUser(target), forum: publicUserExt(ext, target) });
  }

  return json(res, 404, { error: 'Неизвестный метод API' });
}

module.exports = {
  handleForumApi, loadState, saveState, ensureState, ADMIN_SECRET
};
