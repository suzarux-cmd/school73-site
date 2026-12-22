/* ============================================================
   Уведомления пользователя — колокольчик в шапке (фича 34)
   Хранит уведомления в data/notifications.json:
     { id, userId, at, read, kind: 'forum'|'news'|'system'|'admin',
       title, text, href }
   API:
     GET  /api/notifications            — мои уведомления (последние 50)
     POST /api/notifications/read       — {id} или {all:true} — пометить прочитанными
     DELETE /api/notifications/:id      — удалить своё
     POST /api/notifications/send       — (admin/owner) {userId|all, title, text, href}
   Внутренний API notify(db, ...) — для других модулей.
   ============================================================ */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const store = require('./store.js');
const auth = require('./auth.js');

const KEY = 'notifications';
const MAX_PER_USER = 100;

function loadAll() {
  const d = store.load(KEY);
  return Array.isArray(d) ? d : [];
}

function saveAll(list) {
  /* ограничение размера: не больше 2000 записей */
  const trimmed = list.slice(-2000);
  store.save(KEY, trimmed);
}

function add(userId, n) {
  if (!userId) return null;
  const list = loadAll();
  const item = {
    id: 'n' + crypto.randomBytes(6).toString('hex'),
    userId: String(userId),
    at: new Date().toISOString(),
    read: false,
    kind: n.kind || 'system',
    title: String(n.title || 'Уведомление').slice(0, 160),
    text: String(n.text || '').slice(0, 1000),
    href: n.href ? String(n.href).slice(0, 300) : ''
  };
  list.push(item);
  /* не более MAX_PER_USER на пользователя */
  const mine = list.filter((x) => x.userId === item.userId);
  if (mine.length > MAX_PER_USER) {
    const remove = new Set(mine.slice(0, mine.length - MAX_PER_USER).map((x) => x.id));
    saveAll(list.filter((x) => !remove.has(x.id)));
  } else {
    saveAll(list);
  }
  return item;
}

function notifyMany(userIds, n) {
  const ids = Array.isArray(userIds) ? userIds : [userIds];
  return ids.map((id) => add(id, n)).filter(Boolean);
}

function notifyAdmins(n) {
  try {
    const users = Object.values(auth.users());
    const ids = users.filter((u) => auth.hasRole(u, 'admin') || auth.hasRole(u, 'moderator')).map((u) => u.id);
    return notifyMany(ids, n);
  } catch (e) { return []; }
}

function list(userId, limit) {
  const all = loadAll();
  const mine = all.filter((x) => x.userId === String(userId));
  const unread = mine.filter((x) => !x.read).length;
  const max = Math.max(1, Math.min(100, parseInt(limit || '50', 10) || 50));
  return { unread, total: mine.length, items: mine.slice().reverse().slice(0, max) };
}

function markRead(userId, body) {
  const list = loadAll();
  let changed = 0;
  if (body && body.all) {
    list.forEach((x) => {
      if (x.userId === String(userId) && !x.read) { x.read = true; changed++; }
    });
  } else if (body && body.ids && Array.isArray(body.ids)) {
    const set = new Set(body.ids.map(String));
    list.forEach((x) => {
      if (x.userId === String(userId) && set.has(x.id) && !x.read) { x.read = true; changed++; }
    });
  } else if (body && body.id) {
    const it = list.find((x) => x.id === String(body.id) && x.userId === String(userId));
    if (it && !it.read) { it.read = true; changed++; }
  }
  if (changed) saveAll(list);
  return changed;
}

function remove(userId, id) {
  const list = loadAll();
  const idx = list.findIndex((x) => x.id === String(id) && x.userId === String(userId));
  if (idx < 0) return false;
  list.splice(idx, 1);
  saveAll(list);
  return true;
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

async function handleNotifyApi(req, res, pathname, query) {
  const user = auth.getSessionUser(req);

  if (pathname === '/api/notifications' && req.method === 'GET') {
    if (!user) return json(res, 401, { error: 'Войдите в аккаунт' });
    return json(res, 200, list(user.id, query.get('limit') || '50'));
  }
  if (pathname === '/api/notifications/read' && req.method === 'POST') {
    if (!user) return json(res, 401, { error: 'Войдите в аккаунт' });
    let body;
    try { body = await readBody(req, 10000); } catch (e) { return json(res, 400, { error: e.message }); }
    const changed = markRead(user.id, body);
    return json(res, 200, { ok: true, changed, unread: list(user.id, 1).unread });
  }
  let m = pathname.match(/^\/api\/notifications\/([a-z0-9_-]+)$/i);
  if (m && req.method === 'DELETE') {
    if (!user) return json(res, 401, { error: 'Войдите в аккаунт' });
    if (m[1] === 'read') return json(res, 404, { error: 'Неизвестный метод API' });
    const ok = remove(user.id, m[1]);
    if (!ok) return json(res, 404, { error: 'Уведомление не найдено' });
    return json(res, 200, { ok: true, unread: list(user.id, 1).unread });
  }
  if (pathname === '/api/notifications/send' && req.method === 'POST') {
    if (!user) return json(res, 401, { error: 'Войдите в аккаунт' });
    if (!auth.hasRole(user, 'admin')) return json(res, 403, { error: 'Только администратор может рассылать уведомления' });
    let body;
    try { body = await readBody(req, 10000); } catch (e) { return json(res, 400, { error: e.message }); }
    const title = String(body.title || '').trim().slice(0, 160);
    const text = String(body.text || '').trim().slice(0, 1000);
    if (!title) return json(res, 400, { error: 'Укажите заголовок уведомления' });
    let ids = [];
    if (body.all) ids = Object.values(auth.users()).map((u) => u.id);
    else if (body.userId) ids = [String(body.userId)];
    if (!ids.length) return json(res, 400, { error: 'Укажите получателя' });
    const created = notifyMany(ids, { kind: 'admin', title, text, href: body.href || '' });
    return json(res, 200, { ok: true, sent: created.length });
  }
  return json(res, 404, { error: 'Неизвестный метод API' });
}

module.exports = { handleNotifyApi, add, notifyMany, notifyAdmins, list, markRead, remove };
