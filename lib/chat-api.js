/* ============================================================
   Внутренний чат для модераторов и администраторов
   - сообщения хранятся в data/chat.json;
   - доступен только ролям moderator / admin / owner;
   - API: GET /api/chat/messages?after=<id>&limit=50
          POST /api/chat/send {text}
   ============================================================ */
'use strict';

const path = require('path');
const crypto = require('crypto');
const store = require('./store.js');
const auth = require('./auth.js');

const DATA_DIR = path.join(__dirname, '..', 'data');
const MAX_MESSAGES = 500;

function ensureDirs() {
  if (!require('fs').existsSync(DATA_DIR)) require('fs').mkdirSync(DATA_DIR, { recursive: true });
}

function loadMessages() {
  const list = store.load('chat');
  return Array.isArray(list) ? list : [];
}
function saveMessages(list) { store.save('chat', list.slice(-MAX_MESSAGES)); }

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

function publicMessage(m, users) {
  const u = users[m.userId] || {};
  return {
    id: m.id,
    userId: m.userId,
    name: m.name || u.name || u.login || 'Пользователь',
    login: m.login || u.login || '',
    role: m.role || 'moderator',
    isAdmin: m.role === 'admin' || m.role === 'owner',
    text: m.text,
    createdAt: m.createdAt
  };
}

function uid() { return crypto.randomBytes(8).toString('hex'); }

/* Проверка: модератор / админ / владелец — по роли аккаунта или по записи в forum/mods.json */
function hasChatAccess(user) {
  if (!user) return false;
  if (auth.hasRole(user, 'moderator')) return true;
  const ext = store.load('forum/mods');
  if (ext && typeof ext === 'object') {
    const e = ext[user.id];
    if (e && (e.moderator || e.admin || (Array.isArray(e.roles) && (e.roles.includes('moderator') || e.roles.includes('admin') || e.roles.includes('owner'))))) return true;
  }
  return false;
}

async function handleChatApi(req, res, pathname, query) {
  ensureDirs();
  const user = auth.getSessionUser(req);
  if (!user) return json(res, 401, { error: 'Войдите в аккаунт' });
  if (!hasChatAccess(user)) return json(res, 403, { error: 'Чат доступен только модераторам и администраторам' });

  if (pathname === '/api/chat/messages' && req.method === 'GET') {
    const after = Number(query.get('after') || 0);
    let list = loadMessages();
    if (after > 0) {
      const idx = list.findIndex((m) => Number(m.seq || 0) > after);
      list = idx >= 0 ? list.slice(idx) : [];
    }
    const limit = Math.max(1, Math.min(200, Number(query.get('limit') || 100)));
    list = list.slice(-limit);
    const users = auth.users();
    return json(res, 200, {
      ok: true,
      messages: list.map((m) => publicMessage(m, users)),
      lastSeq: list.length ? Number(list[list.length - 1].seq || 0) : after,
      me: auth.publicUser(user),
      canChat: true
    });
  }

  if (pathname === '/api/chat/send' && req.method === 'POST') {
    let body;
    try { body = await readBody(req, 20000); } catch (e) { return json(res, 400, { error: e.message }); }
    const text = String(body.text || '').trim().slice(0, 4000);
    if (!text) return json(res, 400, { error: 'Пустое сообщение' });
    const list = loadMessages();
    const seq = (list.reduce((m, x) => Math.max(m, Number(x.seq || 0)), 0) || 0) + 1;
    const role = auth.roleOf(user);
    const msg = {
      id: 'c' + uid(),
      seq,
      userId: user.id,
      name: auth.publicUser(user).name || user.login,
      login: user.login,
      role: role === 'owner' ? 'owner' : (role === 'admin' ? 'admin' : 'moderator'),
      text,
      createdAt: new Date().toISOString()
    };
    list.push(msg);
    saveMessages(list);
    return json(res, 201, { ok: true, message: publicMessage(msg, auth.users()) });
  }

  return json(res, 404, { error: 'Неизвестный метод API' });
}

module.exports = { handleChatApi, loadMessages, saveMessages };

if (require.main === module) {
  /* заглушка для отладки вручную */
  console.log('chat-api module');
}
