/* ============================================================
   Форум: серверная часть
   - темы и ответы (data/forum/forum.json),
   - роли/модераторы/баны/муты (data/forum/mods.json),
   - вход — внутренняя система аккаунтов (lib/auth.js).
   Права: роль аккаунта (owner > admin > moderator > user) и
   записи в data/forum/mods.json. Секретных кодов и ВК нет.
   ============================================================ */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const store = require('./store.js');
const auth = require('./auth.js');
const notifications = require('./notify-api.js');
const activity = require('./activity-log.js');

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

/* ---------------- состояние ---------------- */

const DEFAULT_CATS = [
  { id: 'general', title: 'Общее обсуждение' },
  { id: 'study', title: 'Учёба и вопросы' },
  { id: 'school', title: 'Школьная жизнь' },
  { id: 'help', title: 'Помощь сайту' }
];

/* Роли, которые администратор может назначать через /api/forum/admin/roles.
   Роль owner назначается только при создании стартового аккаунта (ensureSeedAdmin). */
const ASSIGNABLE_ROLES = ['user', 'moderator', 'admin'];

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

function ensureState() {
  ensureDirs();
  const p = store.fileOf('forum/forum');
  if (!fs.existsSync(p)) saveState({ topics: [], posts: [], categories: DEFAULT_CATS });
  return loadState();
}

function loadExt() {
  const e = store.load('forum/mods');
  return e && typeof e === 'object' && !Array.isArray(e) ? e : {};
}
function saveExt(e) { store.save('forum/mods', e); }

function logMod(actor, action, target, details) {
  try { activity.log(actor, 'forum_' + action, target, details || ''); } catch (e) {}
}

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
  const account = auth.findUser(uidVal);
  const accRole = account ? auth.roleOf(account) : 'user';
  if (accRole === 'owner' && !roles.includes('owner')) roles.push('owner');
  if (accRole === 'admin' && !roles.includes('admin')) roles.push('admin');
  if (accRole === 'moderator' && !roles.includes('moderator')) roles.push('moderator');
  return roles;
}

function isAdmin(ext, u) {
  if (!u) return false;
  const r = rolesOf(ext, u.id);
  return r.includes('admin') || r.includes('owner') || auth.hasRole(u, 'admin');
}
function isMod(ext, u) {
  if (!u) return false;
  const r = rolesOf(ext, u.id);
  return r.includes('moderator') || isAdmin(ext, u) || auth.hasRole(u, 'moderator');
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

function publicAuthor(a, fallbackName) {
  return a
    ? { id: a.id, name: a.name, initials: auth.initials(a.name), avatar: a.avatar, color: a.color, role: a.role, isAdmin: a.isAdmin }
    : { id: '', name: fallbackName || 'Гость', initials: (fallbackName || 'Г').slice(0, 1), avatar: '', color: '', role: 'user', isAdmin: false };
}

function publicPost(st, ext, p) {
  const author = p.authorId ? auth.findUser(p.authorId) : null;
  const a = author ? auth.publicUser(author) : null;
  return {
    id: p.id, topicId: p.topicId, body: p.body,
    createdAt: p.createdAt, updatedAt: p.updatedAt || null,
    likes: p.likes || 0, score: p.score || 0,
    author: publicAuthor(a, p.authorName),
    roles: author ? rolesOf(ext, author.id) : [],
    hidden: !!p.hidden,
    reportCount: Array.isArray(p.reports) ? p.reports.length : 0,
    canEdit: false
  };
}

function publicTopic(st, ext, t) {
  const author = t.authorId ? auth.findUser(t.authorId) : null;
  const a = author ? auth.publicUser(author) : null;
  const allPosts = st.posts.filter((p) => p.topicId === t.id);
  const posts = allPosts.filter((p) => !p.hidden);
  const last = posts.slice().sort((x, y) => String(y.createdAt).localeCompare(String(x.createdAt)))[0];
  return {
    id: t.id, title: t.title, category: t.category || 'general', createdAt: t.createdAt,
    pinned: !!t.pinned, locked: !!t.locked, views: t.views || 0,
    replies: Math.max(0, posts.length - 1),
    hiddenPosts: Math.max(0, allPosts.length - posts.length),
    lastActivity: last ? last.createdAt : t.createdAt,
    author: publicAuthor(a, t.authorName),
    roles: author ? rolesOf(ext, author.id) : [],
    canManage: false
  };
}

function publicUserExt(ext, u) {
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
  try {
    return await handleForumApiInner(req, res, pathname, query);
  } catch (e) {
    if (!res.headersSent) return json(res, 500, { error: String(e.message || e) });
    try { res.end(); } catch (e2) {}
  }
}

async function handleForumApiInner(req, res, pathname, query) {
  ensureState();
  const st = loadState();
  const ext = loadExt();
  const user = auth.getSessionUser(req);
  const path = pathname;

  /* ----- состояние пользователя ----- */
  if (path === '/api/forum/me' && req.method === 'GET') {
    if (!user) return json(res, 200, { user: null, isAdmin: false, isMod: false });
    return json(res, 200, {
      user: auth.publicUser(user), forum: publicUserExt(ext, user),
      isAdmin: isAdmin(ext, user), isMod: isMod(ext, user)
    });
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
    const pub = topics.map((t) => publicTopic(st, ext, t));
    if (sort === 'new') pub.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    else if (sort === 'replies') pub.sort((a, b) => b.replies - a.replies);
    else pub.sort((a, b) => String(a.lastActivity).localeCompare(String(b.lastActivity)));
    pub.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));
    return json(res, 200, { items: pub, categories: st.categories });
  }

  /* ----- создать тему (нужен вход) ----- */
  if (path === '/api/forum/topics' && req.method === 'POST') {
    if (!user) return json(res, 401, { error: 'Войдите в аккаунт, чтобы создать тему' });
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
      const canSeeHidden = !!(user && isMod(ext, user));
      const posts = st.posts.filter((p) => p.topicId === t.id)
        .filter((p) => canSeeHidden || !p.hidden)
        .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
      return json(res, 200, { topic: publicTopic(st, ext, t), posts: posts.map((p) => { const pp = publicPost(st, ext, p); if (p.hidden && canSeeHidden) { pp.body = 'СООБЩЕНИЕ СКРЫТО МОДЕРАТОРОМ · ' + (p.hiddenReason ? 'Причина: ' + p.hiddenReason : '') + ' · Исходный текст: ' + p.body; } const votes = (p.votes && typeof p.votes === 'object') ? p.votes : {}; pp.userVote = user ? (votes[user.id] || 0) : 0; return pp; }) });
    }
    if (req.method === 'PATCH' || req.method === 'PUT') {
      if (!user) return json(res, 401, { error: 'Войдите в аккаунт' });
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
      if (!user) return json(res, 401, { error: 'Войдите в аккаунт' });
      const can = isMod(ext, user) || t.authorId === user.id;
      if (!can) return json(res, 403, { error: 'Недостаточно прав' });
      st.topics = st.topics.filter((x) => x.id !== t.id);
      st.posts = st.posts.filter((p) => p.topicId !== t.id);
      saveState(st);
      logMod(user, 'delete_topic', t.id, 'Тема «' + t.title + '» удалена');
      return json(res, 200, { ok: true });
    }
  }

  /* ----- ответы в теме ----- */
  m = path.match(/^\/api\/forum\/topics\/([a-z0-9_-]+)\/posts$/i);
  if (m && req.method === 'POST') {
    if (!user) return json(res, 401, { error: 'Войдите в аккаунт, чтобы ответить' });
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

  /* ----- жалобы на сообщения (модерация) ----- */
  let rm = path.match(/^\/api\/forum\/posts\/([a-z0-9_-]+)\/report$/i);
  if (rm && req.method === 'POST') {
    if (!user) return json(res, 401, { error: 'Войдите в аккаунт, чтобы пожаловаться' });
    const p = st.posts.find((x) => x.id === rm[1]);
    if (!p) return json(res, 404, { error: 'Сообщение не найдено' });
    if (p.authorId === user.id) return json(res, 400, { error: 'Нельзя пожаловаться на собственное сообщение' });
    let body = {};
    try { body = await readBody(req, 10000); } catch (e) { return json(res, 400, { error: e.message }); }
    const reason = String(body.reason || '').trim().slice(0, 300) || 'Не указана';
    if (!Array.isArray(p.reports)) p.reports = [];
    if (p.reports.some((r) => r.by === user.id)) return json(res, 409, { error: 'Вы уже жаловались на это сообщение' });
    p.reports.push({ id: 'r' + uid(5), by: user.id, byName: user.name || user.login || '', reason, at: iso(), status: 'open' });
    saveState(st);
    notifications.notifyAdmins({
      kind: 'forum',
      title: 'Новая жалоба на форуме',
      text: 'Пользователь ' + (user.name || user.login) + ' пожаловался на сообщение: ' + reason,
      href: 'forum.html#/topic/' + p.topicId
    });
    logMod(user, 'report', p.id, 'Тема ' + p.topicId + ': ' + reason);
    return json(res, 201, { ok: true, message: 'Жалоба отправлена модераторам' });
  }

  /* ----- скрыть/показать сообщение (модератор) ----- */
  rm = path.match(/^\/api\/forum\/posts\/([a-z0-9_-]+)\/(?:hide|moderate)$/i);
  if (rm && (req.method === 'POST' || req.method === 'PATCH')) {
    if (!user) return json(res, 401, { error: 'Войдите в аккаунт' });
    if (!isMod(ext, user)) return json(res, 403, { error: 'Только модератор или администратор' });
    const p = st.posts.find((x) => x.id === rm[1]);
    if (!p) return json(res, 404, { error: 'Сообщение не найдено' });
    let body = {};
    try { body = await readBody(req, 20000); } catch (e) { return json(res, 400, { error: e.message }); }
    const hide = body.hidden == null ? true : !!body.hidden;
    p.hidden = hide;
    p.hiddenBy = hide ? user.id : null;
    p.hiddenAt = hide ? iso() : null;
    p.hiddenReason = hide ? String(body.reason || '').slice(0, 300) : '';
    if (hide && Array.isArray(p.reports)) p.reports.forEach((r) => { if (r.status === 'open') r.status = 'hidden'; });
    saveState(st);
    if (hide && p.authorId && p.authorId !== user.id) {
      notifications.add(p.authorId, {
        kind: 'forum',
        title: 'Сообщение на форуме скрыто',
        text: 'Ваше сообщение скрыто модератором' + (p.hiddenReason ? '. Причина: ' + p.hiddenReason : '.'),
        href: 'forum.html#/topic/' + p.topicId
      });
    }
    logMod(user, hide ? 'hide_post' : 'unhide_post', p.id, 'Тема ' + p.topicId + (p.hiddenReason ? ', причина: ' + p.hiddenReason : ''));
    return json(res, 200, { ok: true, post: publicPost(st, ext, p) });
  }

  /* ----- список жалоб (модератор) ----- */
  if (path === '/api/forum/admin/reports' && req.method === 'GET') {
    if (!user) return json(res, 401, { error: 'Войдите в аккаунт' });
    if (!isMod(ext, user)) return json(res, 403, { error: 'Только модератор или администратор' });
    const status = query.get('status') || 'open';
    const items = [];
    st.posts.forEach((p) => {
      if (!Array.isArray(p.reports)) return;
      p.reports.forEach((r) => {
        if (status !== 'all' && r.status !== status) return;
        const topic = st.topics.find((x) => x.id === p.topicId);
        const author = p.authorId ? auth.findUser(p.authorId) : null;
        items.push({
          report: r,
          post: Object.assign(publicPost(st, ext, p), { body: p.body }),
          topic: topic ? { id: topic.id, title: topic.title } : null,
          author: author ? auth.publicUser(author) : null
        });
      });
    });
    items.sort((a, b) => String(b.report.at).localeCompare(String(a.report.at)));
    return json(res, 200, { items, total: items.length });
  }

  /* ----- отклонить жалобу (модератор) ----- */
  rm = path.match(/^\/api\/forum\/reports\/([a-z0-9_-]+)$/i);
  if (rm && (req.method === 'POST' || req.method === 'PATCH')) {
    if (!user) return json(res, 401, { error: 'Войдите в аккаунт' });
    if (!isMod(ext, user)) return json(res, 403, { error: 'Только модератор или администратор' });
    let body = {};
    try { body = await readBody(req, 10000); } catch (e) { return json(res, 400, { error: e.message }); }
    let found = null;
    for (const p of st.posts) {
      if (!Array.isArray(p.reports)) continue;
      const r = p.reports.find((x) => x.id === rm[1]);
      if (r) { found = r; r.status = body.status === 'hidden' ? 'hidden' : 'dismissed'; r.closedAt = iso(); r.closedBy = user.id; break; }
    }
    if (!found) return json(res, 404, { error: 'Жалоба не найдена' });
    saveState(st);
    logMod(user, 'report_dismiss', found.id, found.reason || '');
    return json(res, 200, { ok: true });
  }

  /* ----- журнал модерации (модератор) ----- */
  if (path === '/api/forum/admin/log' && req.method === 'GET') {
    if (!user) return json(res, 401, { error: 'Войдите в аккаунт' });
    if (!isMod(ext, user)) return json(res, 403, { error: 'Только модератор или администратор' });
    const lim = Math.max(1, Math.min(500, parseInt(query.get('limit') || '100', 10) || 100));
    // Сначала берём весь журнал (до 500 записей) и фильтруем по forum_, только потом применяем limit,
    // иначе при большом количестве других событий свежие записи модерации не попадут в выдачу.
    const data = activity.list({ limit: 500 });
    data.items = data.items.filter((it) => String(it.action || '').indexOf('forum_') === 0);
    data.total = data.items.length;
    data.items = data.items.slice(0, lim);
    return json(res, 200, data);
  }

  /* ----- бан-лист: забаненные и замьюченные (модератор) ----- */
  if (path === '/api/forum/admin/bans' && req.method === 'GET') {
    if (!user) return json(res, 401, { error: 'Войдите в аккаунт' });
    if (!isMod(ext, user)) return json(res, 403, { error: 'Только модератор или администратор' });
    const items = [];
    Object.values(auth.users()).forEach((u) => {
      const act = activeSanction(ext, u.id);
      if (act.ban) items.push({ user: auth.publicUser(u), kind: 'ban', sanction: act.ban });
      if (act.mute) items.push({ user: auth.publicUser(u), kind: 'mute', sanction: act.mute });
    });
    return json(res, 200, { items, total: items.length });
  }
  /* ----- лайки/оценки сообщений ----- */
  m = path.match(/^\/api\/forum\/posts\/([a-z0-9_-]+)$/i);
  if (m) {
    const p = st.posts.find((x) => x.id === m[1]);
    if (!p) return json(res, 404, { error: 'Сообщение не найдено' });
    if (req.method === 'POST' || req.method === 'PATCH') {
      if (!user) return json(res, 401, { error: 'Войдите в аккаунт' });
      let body;
      try { body = await readBody(req, 20000); } catch (e) { return json(res, 400, { error: e.message }); }
      if (body.vote != null || body.delta != null) {
        const want = body.vote === 'down' || body.delta === -1 ? -1 : 1;
        if (!p.votes || typeof p.votes !== 'object' || Array.isArray(p.votes)) p.votes = {};
        const uid_ = String(user.id);
        const prev = p.votes[uid_] || 0;
        // голос пользователя один: повторное нажатие снимает оценку, смена направления меняет на противоположный
        if (prev === want) delete p.votes[uid_];
        else p.votes[uid_] = want;
        let up = 0, down = 0;
        for (const k in p.votes) { if (p.votes[k] > 0) up++; else if (p.votes[k] < 0) down++; }
        p.likes = up;
        p.score = up - down;
        saveState(st);
        const pub = publicPost(st, ext, p);
        pub.userVote = (p.votes[uid_] || 0);
        return json(res, 200, { ok: true, post: pub, userVote: pub.userVote });
      }
      saveState(st);
      return json(res, 200, { ok: true, post: publicPost(st, ext, p) });
    }
    if (req.method === 'DELETE') {
      if (!user) return json(res, 401, { error: 'Войдите в аккаунт' });
      const can = isMod(ext, user) || p.authorId === user.id;
      if (!can) return json(res, 403, { error: 'Недостаточно прав' });
      st.posts = st.posts.filter((x) => x.id !== p.id);
      saveState(st);
      logMod(user, 'delete_post', p.id, 'Тема ' + p.topicId);
      return json(res, 200, { ok: true });
    }
    if (req.method === 'PUT') {
      if (!user) return json(res, 401, { error: 'Войдите в аккаунт' });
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
    if (!user) return json(res, 401, { error: 'Войдите в аккаунт' });
    if (!isMod(ext, user)) return json(res, 403, { error: 'Только администратор или модератор' });
    const items = Object.values(auth.users()).map((u) => ({ user: auth.publicUser(u), forum: publicUserExt(ext, u) }));
    return json(res, 200, { items });
  }

  if (path === '/api/forum/admin/roles' && req.method === 'POST') {
    if (!user) return json(res, 401, { error: 'Войдите в аккаунт' });
    if (!isAdmin(ext, user)) return json(res, 403, { error: 'Только администратор может назначать роли' });
    let body;
    try { body = await readBody(req, 20000); } catch (e) { return json(res, 400, { error: e.message }); }
    const role = String(body.role || 'user');
    if (!ASSIGNABLE_ROLES.includes(role)) {
      return json(res, 400, { error: 'Недопустимая роль. Можно назначить только user, moderator или admin' });
    }
    const target = auth.findUser(String(body.userId || ''));
    if (!target) return json(res, 404, { error: 'Пользователь не найден' });
    const remove = body.value === false || body.remove === true;
    // Защита главного администратора (owner)
    if (auth.roleOf(target) === 'owner') return json(res, 403, { error: 'Роль главного администратора изменить нельзя' });
    const newRole = remove ? (role === 'moderator' || role === 'admin' ? 'user' : role) : role;
    auth.setRole(target.id, newRole);
    logMod(user, 'set_role', target.login || target.id, 'роль: ' + newRole);
    const e = userExt(ext, target.id);
    e.roles = [];
    e.moderator = false;
    e.admin = false;
    saveExt(ext);
    return json(res, 200, { ok: true, user: auth.publicUser(auth.findUser(target.id)), forum: publicUserExt(ext, target) });
  }

  if ((path === '/api/forum/admin/ban' || path === '/api/forum/admin/mute') && req.method === 'POST') {
    if (!user) return json(res, 401, { error: 'Войдите в аккаунт' });
    if (!isMod(ext, user)) return json(res, 403, { error: 'Недостаточно прав' });
    let body;
    try { body = await readBody(req, 20000); } catch (e) { return json(res, 400, { error: e.message }); }
    const target = auth.findUser(String(body.userId || ''));
    if (!target) return json(res, 404, { error: 'Пользователь не найден' });
    if (auth.roleOf(target) === 'owner') return json(res, 403, { error: 'Главного администратора нельзя заблокировать' });
    if (isAdmin(ext, target) && !isAdmin(ext, user)) return json(res, 403, { error: 'Недостаточно прав' });
    const e = userExt(ext, target.id);
    const kind = path.endsWith('/ban') ? 'ban' : 'mute';
    if (body.remove === true || body.action === 'remove' || body.durationHours === 0 || body.hours === 0) {
      e[kind] = null;
      saveExt(ext);
      logMod(user, 'un' + kind, target.login || target.id, 'снятие ограничения');
      return json(res, 200, { ok: true, user: auth.publicUser(target), forum: publicUserExt(ext, target) });
    }
    const hoursRaw = body.hours != null ? body.hours : body.durationHours;
    const permanent = !!body.permanent || hoursRaw == null || String(hoursRaw) === 'forever';
    const hours = permanent ? 0 : Math.max(1, Math.min(24 * 365 * 50, Number(hoursRaw) || 0));
    const until = permanent ? perma() : now() + hours * 3600 * 1000;
    e[kind] = { until, reason: String(body.reason || '').slice(0, 200), by: user.id, createdAt: iso() };
    saveExt(ext);
    logMod(user, kind, target.login || target.id, 'до ' + new Date(until).toISOString() + (e[kind].reason ? ', причина: ' + e[kind].reason : ''));
    return json(res, 200, { ok: true, user: auth.publicUser(target), forum: publicUserExt(ext, target) });
  }

  return json(res, 404, { error: 'Неизвестный метод API' });
}

module.exports = { handleForumApi, loadState, saveState, ensureState };
