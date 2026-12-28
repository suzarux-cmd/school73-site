/* ============================================================
   Личный кабинет и достижения (фича из списка: профиль пользователя)
   - GET  /api/profile/me       — мой профиль (настройки видимости, достижения)
   - PUT  /api/profile/settings — {profilePublic, showAchievements, name}
   - POST /api/profile/achievement — добавить своё достижение {title, description, year}
   - DELETE /api/profile/achievement/:id — удалить своё достижение
   - POST /api/profile/avatar {dataUrl, color} — сменить аватарку/цвет
   - DELETE /api/profile/avatar — убрать аватарку
   - POST /api/profile/report/:id — жалоба на профиль {reason} (→ модераторам)
   - GET  /api/profile/:id      — публичный профиль (если profilePublic; if профиль скрыт — 403)
   Хранится в data/users.json (поля profilePublic, showAchievements, achievements).
   ============================================================ */
'use strict';

const crypto = require('crypto');
const auth = require('./auth.js');
const activity = require('./activity-log.js');
const notify = require('./notify-api.js');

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

function publicProfile(u) {
  const p = auth.publicUser(u);
  p.description = String(u.description || '').slice(0, 600);
  p.status = String(u.status || '').slice(0, 120);
  p.achievements = Array.isArray(u.achievements) && u.showAchievements !== false ? u.achievements : [];
  return p;
}

async function handleProfileApi(req, res, pathname, query) {
  const user = auth.getSessionUser(req);

  if (pathname === '/api/profile/me' && req.method === 'GET') {
    if (!user) return json(res, 401, { error: 'Войдите в аккаунт' });
    return json(res, 200, { user: auth.publicUser(user), profile: publicProfile(user) });
  }

  if (pathname === '/api/profile/settings' && req.method === 'PUT' || pathname === '/api/profile/settings' && req.method === 'POST') {
    if (!user) return json(res, 401, { error: 'Войдите в аккаунт' });
    let body;
    try { body = await readBody(req, 20000); } catch (e) { return json(res, 400, { error: e.message }); }
    const all = auth.users();
    const u = all[user.id];
    if (!u) return json(res, 404, { error: 'Пользователь не найден' });
    if (body.profilePublic != null) u.profilePublic = !!body.profilePublic;
    if (body.showAchievements != null) u.showAchievements = !!body.showAchievements;
    if (body.description != null) u.description = String(body.description).trim().slice(0, 600);
    if (body.status != null) u.status = String(body.status).trim().slice(0, 120);
    if (body.avatar === '') u.avatar = '';
    if (body.name != null) {
      const nm = String(body.name).trim().slice(0, 60);
      if (nm.length < 2) return json(res, 400, { error: 'Имя слишком короткое' });
      u.name = nm;
      u.firstName = nm.split(' ')[0] || nm;
      u.lastName = nm.split(' ').slice(1).join(' ');
    }
    auth.saveUsers(all);
    activity.log(user, 'profile_settings', user.login || user.name, 'профиль публичный: ' + (u.profilePublic !== false));
    return json(res, 200, { ok: true, user: auth.publicUser(u), profile: publicProfile(u) });
  }

  if (pathname === '/api/profile/achievement' && req.method === 'POST') {
    if (!user) return json(res, 401, { error: 'Войдите в аккаунт' });
    let body;
    try { body = await readBody(req, 20000); } catch (e) { return json(res, 400, { error: e.message }); }
    const title = String(body.title || '').trim().slice(0, 160);
    if (!title) return json(res, 400, { error: 'Укажите название достижения' });
    const all = auth.users();
    const u = all[user.id];
    if (!u) return json(res, 404, { error: 'Пользователь не найден' });
    if (!Array.isArray(u.achievements)) u.achievements = [];
    const item = {
      id: 'ach' + crypto.randomBytes(5).toString('hex'),
      title,
      description: String(body.description || '').trim().slice(0, 500),
      year: String(body.year || '').trim().slice(0, 20),
      createdAt: new Date().toISOString()
    };
    u.achievements.push(item);
    if (u.achievements.length > 50) u.achievements = u.achievements.slice(-50);
    auth.saveUsers(all);
    return json(res, 201, { ok: true, item, profile: publicProfile(u) });
  }

  let m = pathname.match(/^\/api\/profile\/achievement\/([a-z0-9_-]+)$/i);
  if (m && req.method === 'DELETE') {
    if (!user) return json(res, 401, { error: 'Войдите в аккаунт' });
    const all = auth.users();
    const u = all[user.id];
    if (!u) return json(res, 404, { error: 'Пользователь не найден' });
    const before = Array.isArray(u.achievements) ? u.achievements.length : 0;
    u.achievements = (u.achievements || []).filter((a) => a.id !== m[1]);
    if (u.achievements.length === before) return json(res, 404, { error: 'Достижение не найдено' });
    auth.saveUsers(all);
    return json(res, 200, { ok: true, profile: publicProfile(u) });
  }

  if (pathname === '/api/profile/avatar' && (req.method === 'POST' || req.method === 'PUT')) {
    if (!user) return json(res, 401, { error: 'Войдите в аккаунт' });
    let body;
    try { body = await readBody(req, 400000); } catch (e) { return json(res, 400, { error: e.message }); }
    const all = auth.users();
    const u = all[user.id];
    if (!u) return json(res, 404, { error: 'Пользователь не найден' });
    let av = String(body.dataUrl || '').trim();
    if (av) {
      if (!/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(av)) return json(res, 400, { error: 'Некорректный формат изображения' });
      if (av.length > 300000) return json(res, 400, { error: 'Аватарка слишком большая (до ~220 КБ)' });
      u.avatar = av;
    }
    if (body.color != null) {
      const c = String(body.color).trim();
      if (/^#[0-9a-fA-F]{6}$/.test(c)) u.color = auth.grayColor(c);
    }
    auth.saveUsers(all);
    return json(res, 200, { ok: true, user: auth.publicUser(u), profile: publicProfile(u) });
  }

  if (pathname === '/api/profile/avatar' && req.method === 'DELETE') {
    if (!user) return json(res, 401, { error: 'Войдите в аккаунт' });
    const all = auth.users();
    const u = all[user.id];
    if (!u) return json(res, 404, { error: 'Пользователь не найден' });
    u.avatar = '';
    auth.saveUsers(all);
    return json(res, 200, { ok: true, user: auth.publicUser(u), profile: publicProfile(u) });
  }

  m = pathname.match(/^\/api\/profile\/report\/([a-z0-9_-]+)$/i);
  if (m && req.method === 'POST') {
    if (!user) return json(res, 401, { error: 'Войдите в аккаунт' });
    let body;
    try { body = await readBody(req, 20000); } catch (e) { return json(res, 400, { error: e.message }); }
    const target = auth.findUser(m[1]);
    if (!target) return json(res, 404, { error: 'Пользователь не найден' });
    if (target.id === user.id) return json(res, 400, { error: 'Нельзя пожаловаться на самого себя' });
    const reason = String(body.reason || '').trim().slice(0, 500);
    const store = require('./store.js');
    const reports = store.load('profile-reports') || [];
    if (reports.some((r) => r.byId === user.id && r.targetId === target.id && r.status === 'open')) {
      return json(res, 409, { error: 'Жалоба на этого пользователя уже отправлена' });
    }
    const item = {
      id: 'pr' + crypto.randomBytes(5).toString('hex'),
      byId: user.id, byName: user.name || user.login,
      targetId: target.id, targetName: target.name || target.login,
      reason: reason || 'Без описания', status: 'open',
      at: new Date().toISOString()
    };
    reports.push(item);
    store.save('profile-reports', reports);
    activity.log(user, 'profile_report', target.id, reason || 'без причины');
    notify.notifyAdmins({ kind: 'report', title: 'Жалоба на профиль', text: (user.name || user.login) + ' пожаловался на ' + (target.name || target.login) + (reason ? ': ' + reason : ''), href: 'admin.html#profile-reports' });
    return json(res, 201, { ok: true, id: item.id });
  }

  m = pathname.match(/^\/api\/profile\/([a-z0-9_-]+)$/i);
  if (m && req.method === 'GET') {
    const target = auth.findUser(m[1]);
    if (!target) return json(res, 404, { error: 'Пользователь не найден' });
    if (target.profilePublic === false && (!user || user.id !== target.id) && !(user && auth.hasRole(user, 'admin'))) {
      return json(res, 403, { error: 'Профиль скрыт пользователем' });
    }
    return json(res, 200, { profile: publicProfile(target) });
  }

  return json(res, 404, { error: 'Неизвестный метод API' });
}

module.exports = { handleProfileApi };
