/* ============================================================
   Внутренняя система аккаунтов МБОУ «Школа №73»
   - регистрация по логину и паролю (без ВК и внешних сервисов);
   - пароли хранятся только в виде scrypt-хэша (N=16384, r=8, p=1,
     keylen=64) с индивидуальной случайной солью 16 байт;
   - сравнение хэшей — timingSafeEqual, вход защищён от перебора
     (лимит попыток: 8 ошибок за 5 минут на логин+IP);
   - сессии — случайный токен 32 байта в HttpOnly-cookie s73sid,
     срок 30 дней, в data/sessions.json хранится sha256(токена).

   Роли: owner (главный администратор) > admin > moderator > user.
   Аккаунт suzarux при первом запуске создаётся с ролью owner
   и случайным паролем; пароль печатается в консоль сервера
   один раз (или задаётся через env SUZARUX_PASSWORD до запуска).
   ============================================================ */
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const store = require('./store.js');

const SESSION_COOKIE = 's73sid';
const SESSION_TTL = 30 * 24 * 3600 * 1000;
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const KEY_LEN = 64;
const SALT_BYTES = 16;
const LOGIN_MIN = 3;
const LOGIN_MAX = 24;
const PASSWORD_MIN = 8;
const AVATAR_COLORS = ['#666666', '#909090', '#888888', '#474747', '#9c9c9c', '#838383', '#aaaaaa', '#414141']; // монохромная палитра «Графит»: только оттенки серого
const ROLE_RANK = { user: 0, moderator: 1, admin: 2, owner: 3 };
const ROLES = ['user', 'moderator', 'admin', 'owner'];

const LOGIN_RE = /^[a-zA-Z0-9_.-]+$/;
const ATTEMPTS = new Map(); // key -> { count, resetAt }

/* ---------------- пароли ---------------- */

function scryptAsync(password, salt) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(String(password), salt, KEY_LEN, SCRYPT_PARAMS, (err, key) => {
      if (err) reject(err); else resolve(key);
    });
  });
}

function hashPassword(password) {
  const salt = crypto.randomBytes(SALT_BYTES).toString('hex');
  const key = crypto.scryptSync(String(password), Buffer.from(salt, 'hex'), KEY_LEN, SCRYPT_PARAMS);
  return 'scrypt$' + SCRYPT_PARAMS.N + '$' + SCRYPT_PARAMS.r + '$' + SCRYPT_PARAMS.p + '$' + salt + '$' + key.toString('hex');
}

function verifyPassword(password, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const N = Number(parts[1]), r = Number(parts[2]), p = Number(parts[3]);
  if (!N || !r || !p) return false;
  const salt = Buffer.from(parts[4], 'hex');
  const expected = Buffer.from(parts[5], 'hex');
  if (!salt.length || !expected.length) return false;
  let actual;
  try {
    actual = crypto.scryptSync(String(password), salt, expected.length, { N, r, p, maxmem: 64 * 1024 * 1024 });
  } catch (e) { return false; }
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

function passwordProblem(password) {
  const s = String(password || '');
  if (s.length < PASSWORD_MIN) return 'Пароль должен быть не короче ' + PASSWORD_MIN + ' символов';
  if (s.length > 120) return 'Пароль слишком длинный (до 120 символов)';
  if (!/[a-zA-Zа-яА-Я]/.test(s) || !/[0-9]/.test(s)) return 'Пароль должен содержать буквы и цифры';
  return '';
}

function loginProblem(login) {
  const s = String(login || '');
  if (s.length < LOGIN_MIN) return 'Логин должен быть не короче ' + LOGIN_MIN + ' символов';
  if (s.length > LOGIN_MAX) return 'Логин должен быть не длиннее ' + LOGIN_MAX + ' символов';
  if (!LOGIN_RE.test(s)) return 'Логин: латинские буквы, цифры, «_», «-», «.»';
  return '';
}

/* IP клиента берём только из сокета (его назначает сам сервер),
   а не из заголовков X-Forwarded-For / X-Real-IP, которые подделывает клиент. */
function clientIp(req) {
  const addr = req && req.socket && req.socket.remoteAddress;
  return addr ? String(addr) : 'unknown';
}

function throttleKey(login, req) {
  return String(login || '').toLowerCase() + '|' + clientIp(req);
}

function checkThrottle(key) {
  const a = ATTEMPTS.get(key);
  if (!a) return 0;
  if (a.resetAt < Date.now()) { ATTEMPTS.delete(key); return 0; }
  return a.count;
}

function noteFail(key) {
  const now = Date.now();
  const a = ATTEMPTS.get(key);
  if (!a || a.resetAt < now) ATTEMPTS.set(key, { count: 1, resetAt: now + 5 * 60 * 1000 });
  else a.count++;
  if (ATTEMPTS.size > 5000) {
    for (const [k, v] of ATTEMPTS) if (v.resetAt < now) ATTEMPTS.delete(k);
  }
}

function clearFail(key) { ATTEMPTS.delete(key); }

/* ---------------- пользователи ---------------- */

function users() {
  const u = store.load('users');
  return u && typeof u === 'object' && !Array.isArray(u) ? u : {};
}
function saveUsers(u) { return store.save('users', u); }

function rand(n) { return crypto.randomBytes(n || 16).toString('hex'); }

function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  return (parts.slice(0, 2).map((p) => p[0].toUpperCase()).join('')) || '?';
}

function roleOf(u) {
  const r = u && u.role;
  return ROLES.includes(r) ? r : 'user';
}

function hasRole(user, minRole) {
  if (!user) return false;
  return (ROLE_RANK[roleOf(user)] || 0) >= (ROLE_RANK[minRole] || 0);
}

// Ч/Б-сайт: любой цвет аватара (в т.ч. сохранённый ранее) приводим к оттенку серого по яркости Rec.709.
function grayColor(color) {
  const m = /^#([0-9a-fA-F]{6})$/.exec(String(color || '').trim());
  if (!m) return color || '';
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const y = Math.max(10, Math.min(246, Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b)));
  const h = y.toString(16).padStart(2, '0');
  return '#' + h + h + h;
}

function publicUser(u) {
  if (!u) return null;
  return {
    id: u.id, login: u.login || '', name: u.name, firstName: u.firstName || '', lastName: u.lastName || '',
    avatar: u.avatar || '', color: grayColor(u.color || ''), role: roleOf(u),
    isAdmin: hasRole(u, 'admin'), isMod: hasRole(u, 'moderator'),
    profilePublic: u.profilePublic !== false,
    showAchievements: u.showAchievements !== false,
    achievements: Array.isArray(u.achievements) ? u.achievements : [],
    createdAt: u.createdAt, lastLoginAt: u.lastLoginAt || null
  };
}

function findUser(id) { return users()[id] || null; }
function findUserByLogin(login) {
  const key = String(login || '').toLowerCase();
  return Object.values(users()).find((u) => String(u.login || '').toLowerCase() === key) || null;
}

function createUser({ login, name, password, role, avatar, color }) {
  const all = users();
  const nm = String(name || login || '').trim().slice(0, 60) || 'Пользователь';
  const id = 'u' + rand(5);
  const u = {
    id,
    login: String(login || '').trim(),
    name: nm,
    firstName: nm.split(' ')[0] || nm,
    lastName: nm.split(' ').slice(1).join(' '),
    avatar: avatar || '',
    color: color || AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)],
    passwordHash: hashPassword(password),
    role: ROLES.includes(role) ? role : 'user',
    createdAt: new Date().toISOString(),
    lastLoginAt: null
  };
  all[id] = u;
  saveUsers(all);
  return u;
}

function setRole(userId, role) {
  const all = users();
  const u = all[userId];
  if (!u) return null;
  u.role = ROLES.includes(role) ? role : 'user';
  saveUsers(all);
  return u;
}

/* ---------------- сессии ---------------- */

function sessions() {
  const s = store.load('sessions');
  return s && typeof s === 'object' && !Array.isArray(s) ? s : {};
}

function tokenHash(token) { return crypto.createHash('sha256').update(String(token || '')).digest('hex'); }

function createSession(userId) {
  const s = sessions();
  const token = crypto.randomBytes(32).toString('hex');
  const now = Date.now();
  s[tokenHash(token)] = { userId, createdAt: now, expiresAt: now + SESSION_TTL };
  for (const k of Object.keys(s)) if (s[k].expiresAt < now) delete s[k];
  store.save('sessions', s);
  return token;
}

function parseCookies(req) {
  const out = {};
  const h = (req && req.headers && req.headers.cookie) || '';
  h.split(';').forEach((p) => {
    const i = p.indexOf('=');
    if (i < 0) return;
    try { out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); } catch (e) {}
  });
  return out;
}

function getSessionUser(req) {
  const sid = parseCookies(req)[SESSION_COOKIE];
  if (!sid) return null;
  const s = sessions()[tokenHash(sid)];
  if (!s || s.expiresAt < Date.now()) return null;
  return findUser(s.userId);
}

function destroySession(req) {
  const sid = parseCookies(req)[SESSION_COOKIE];
  if (!sid) return;
  const s = sessions();
  const k = tokenHash(sid);
  if (s[k]) { delete s[k]; store.save('sessions', s); }
}

/* Удаляет все сессии пользователя, кроме (необязательно) текущей по её токену. */
function destroyOtherSessionsOf(userId, keepToken) {
  const s = sessions();
  const keep = keepToken ? tokenHash(keepToken) : null;
  let changed = false;
  for (const k of Object.keys(s)) {
    if (s[k].userId === userId && k !== keep) { delete s[k]; changed = true; }
  }
  if (changed) store.save('sessions', s);
}

function sessionCookie(token) {
  return SESSION_COOKIE + '=' + token + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + Math.floor(SESSION_TTL / 1000);
}
function clearCookie() {
  return SESSION_COOKIE + '=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0';
}

/* ---------------- операции входа/регистрации ---------------- */

function register(body, req) {
  const login = String((body && body.login) || '').trim();
  const password = String((body && body.password) || '');
  const name = String((body && body.name) || '').trim().slice(0, 60);
  const lp = loginProblem(login);
  if (lp) return { error: lp, status: 400 };
  const pp = passwordProblem(password);
  if (pp) return { error: pp, status: 400 };
  if (findUserByLogin(login)) return { error: 'Такой логин уже занят', status: 409 };
  const user = createUser({ login, name: name || login, password });
  const token = createSession(user.id);
  return { user, token };
}

function login(body, req) {
  const loginName = String((body && body.login) || '').trim();
  const password = String((body && body.password) || '');
  if (!loginName || !password) return { error: 'Введите логин и пароль', status: 400 };
  const key = throttleKey(loginName, req);
  const failed = checkThrottle(key);
  if (failed >= 8) {
    return { error: 'Слишком много попыток входа. Подождите несколько минут и попробуйте снова.', status: 429 };
  }
  const u = findUserByLogin(loginName);
  const ok = u ? verifyPassword(password, u.passwordHash) : false;
  if (!ok) {
    noteFail(key);
    return { error: 'Неверный логин или пароль', status: 401 };
  }
  clearFail(key);
  const all = users();
  all[u.id].lastLoginAt = new Date().toISOString();
  saveUsers(all);
  const token = createSession(u.id);
  return { user: u, token };
}

function changePassword(userId, currentPassword, newPassword, keepToken) {
  const all = users();
  const u = all[userId];
  if (!u) return { error: 'Пользователь не найден', status: 404 };
  if (!verifyPassword(currentPassword, u.passwordHash)) return { error: 'Неверный текущий пароль', status: 400 };
  const pp = passwordProblem(newPassword);
  if (pp) return { error: pp, status: 400 };
  u.passwordHash = hashPassword(newPassword);
  saveUsers(all);
  // После смены пароля все прочие сессии пользователя становятся недействительны.
  destroyOtherSessionsOf(userId, keepToken);
  return { ok: true };
}

/* ---------------- стартовый аккаунт suzarux ---------------- */

function ensureSeedAdmin() {
  const dir = path.join(__dirname, '..', 'data');
  const credFile = path.join(dir, 'credentials.txt');
  let existing = findUserByLogin('suzarux');
  if (existing) {
    const all = users();
    let changed = false;
    if (roleOf(all[existing.id]) !== 'owner') { all[existing.id].role = 'owner'; changed = true; }
    if (!all[existing.id].passwordHash || all[existing.id].passwordHash.indexOf('scrypt$') !== 0) {
      const pw = process.env.SUZARUX_PASSWORD || crypto.randomBytes(12).toString('base64url');
      all[existing.id].passwordHash = hashPassword(pw);
      changed = true;
      writeCredFile(credFile, 'suzarux', pw);
    }
    if (changed) saveUsers(all);
    return existing;
  }
  const pw = process.env.SUZARUX_PASSWORD || crypto.randomBytes(12).toString('base64url');
  const user = createUser({ login: 'suzarux', name: 'Suzarux', password: pw, role: 'owner' });
  writeCredFile(credFile, 'suzarux', pw);
  return user;
}

function writeCredFile(file, loginName, password) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file,
      'Аккаунт главного администратора сайта\n' +
      'Логин: ' + loginName + '\n' +
      'Пароль: ' + password + '\n' +
      'Смените пароль после первого входа. Роль: owner.\n', 'utf8');
  } catch (e) {}
}

module.exports = {
  SESSION_COOKIE, ROLE_RANK, ROLES,
  hashPassword, verifyPassword, passwordProblem, loginProblem,
  publicUser, grayColor, findUser, findUserByLogin, createUser, setRole,
  users, saveUsers, roleOf, hasRole,
  createSession, getSessionUser, destroySession,
  sessionCookie, clearCookie, parseCookies, initials, clientIp,
  register, login, changePassword, ensureSeedAdmin
};
