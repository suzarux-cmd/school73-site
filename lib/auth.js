/* ============================================================
   Аккаунты, сессии и вход через VK (настоящий VK ID OAuth 2.1 +
   демо-режим, когда приложение ВК ещё не настроено).

   Как включить настоящую регистрацию через ВК:
     1. Создайте приложение в сервисе VK ID (https://id.vk.ru/about/business/go/)
     2. В env сервера задайте: VK_CLIENT_ID, VK_CLIENT_SECRET,
        VK_REDIRECT_URI (например http://127.0.0.1:3000/api/auth/vk/callback)
     3. Перезапустите node server.js — кнопка «Войти через ВК» начнёт
        вести на id.vk.ru/authorize.
   В демо-режиме (без VK_CLIENT_ID) вход создаёт локальный аккаунт
   с «VK-профилем» (имя, аватар с инициалами), чтобы библиотекой и
   форумом можно было пользоваться прямо сейчас.
   ============================================================ */
'use strict';

const crypto = require('crypto');
const store = require('./store.js');

const SESSION_COOKIE = 's73sid';
const SESSION_TTL = 30 * 24 * 3600 * 1000;
const OAUTH_STATES = new Map(); // state -> { redirect_uri, code_verifier, created }

const VK_CLIENT_ID = process.env.VK_CLIENT_ID || '';
const VK_CLIENT_SECRET = process.env.VK_CLIENT_SECRET || '';
const VK_REDIRECT_URI = process.env.VK_REDIRECT_URI || '';
const VK_AUTH_URL = 'https://id.vk.ru/authorize';
const VK_TOKEN_URL = 'https://id.vk.ru/oauth2/auth';
const VK_USERINFO_URL = 'https://id.vk.ru/oauth2/user_info';
const VK_LOGOUT_URL = 'https://id.vk.ru/oauth2/logout';
const DEMO_AVATAR_COLORS = ['#6f9d9d', '#5a7fd6', '#c98a5a', '#8a6fc4', '#4f9a6a', '#b8617a', '#3f7ea6', '#a3904f'];

function vkConfigured() { return !!(VK_CLIENT_ID && VK_CLIENT_SECRET && VK_REDIRECT_URI); }

function rand(n) { return crypto.randomBytes(n || 16).toString('hex'); }

/* ---------------- users ---------------- */
function users() { return store.load('users'); }
function saveUsers(u) { return store.save('users', u); }

function publicUser(u) {
  if (!u) return null;
  return {
    id: u.id, name: u.name, firstName: u.firstName || '', lastName: u.lastName || '',
    avatar: u.avatar || '', color: u.color || '', vk: u.vk || null, demo: !!u.demo,
    createdAt: u.createdAt
  };
}

function findUser(id) { return users()[id] || null; }
function findUserByVk(vkId) {
  const all = users();
  return Object.values(all).find((u) => u.vk && String(u.vk.id) === String(vkId)) || null;
}

function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  return (parts.slice(0, 2).map((p) => p[0].toUpperCase()).join('')) || '?';
}

function createUser({ name, vk, demo, avatar, color }) {
  const all = users();
  const id = 'u' + rand(5);
  const nm = String(name || '').trim().slice(0, 60) || 'Пользователь';
  const u = {
    id,
    name: nm,
    firstName: (vk && vk.first_name) || nm.split(' ')[0] || nm,
    lastName: (vk && vk.last_name) || nm.split(' ').slice(1).join(' '),
    avatar: avatar || '',
    color: color || DEMO_AVATAR_COLORS[Math.floor(Math.random() * DEMO_AVATAR_COLORS.length)],
    vk: vk || null,
    demo: !!demo,
    createdAt: new Date().toISOString()
  };
  all[id] = u;
  saveUsers(all);
  return u;
}

/* ---------------- sessions ---------------- */
function sessions() { return store.load('sessions'); }

function createSession(userId) {
  const s = sessions();
  const sid = rand(24);
  const now = Date.now();
  s[sid] = { userId, createdAt: now, expiresAt: now + SESSION_TTL };
  // чистка просроченных
  for (const k of Object.keys(s)) if (s[k].expiresAt < now) delete s[k];
  store.save('sessions', s);
  return sid;
}

function getSessionUser(req) {
  const sid = parseCookies(req)[SESSION_COOKIE];
  if (!sid) return null;
  const s = sessions()[sid];
  if (!s || s.expiresAt < Date.now()) return null;
  const u = findUser(s.userId);
  return u || null;
}

function destroySession(req) {
  const sid = parseCookies(req)[SESSION_COOKIE];
  if (!sid) return;
  const s = sessions();
  if (s[sid]) { delete s[sid]; store.save('sessions', s); }
}

function parseCookies(req) {
  const out = {};
  const h = req.headers.cookie || '';
  h.split(';').forEach((p) => {
    const i = p.indexOf('=');
    if (i < 0) return;
    out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  });
  return out;
}

function sessionCookie(sid) {
  return SESSION_COOKIE + '=' + sid + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + Math.floor(SESSION_TTL / 1000);
}
function clearCookie() {
  return SESSION_COOKIE + '=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0';
}

/* ---------------- VK (настоящий OAuth) ---------------- */
function redirectUriFor(req) {
  if (VK_REDIRECT_URI) return VK_REDIRECT_URI;
  const host = req.headers.host || '127.0.0.1:3000';
  return 'http://' + host + '/api/auth/vk/callback';
}

function vkAuthorizeUrl(req, returnTo) {
  const state = rand(16) + rand(16);
  // PKCE (S256)
  const verifier = rand(32);
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  // убираем просроченные state
  const now = Date.now();
  for (const [k, v] of OAUTH_STATES) if (now - v.created > 15 * 60 * 1000) OAUTH_STATES.delete(k);
  const redirectUri = redirectUriFor(req);
  OAUTH_STATES.set(state, { verifier, created: now, returnTo: safeReturnTo(returnTo), redirectUri });
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: VK_CLIENT_ID,
    scope: 'vkid.personal_info email',
    redirect_uri: redirectUri,
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    lang_id: '0'
  });
  return VK_AUTH_URL + '?' + params.toString();
}

function safeReturnTo(v) {
  const s = String(v || '');
  return (s.charAt(0) === '/' && s.indexOf('//') !== 0) ? s.slice(0, 300) : '/#/library';
}

async function postForm(url, params) {
  const body = new URLSearchParams(params).toString();
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body
  });
  const text = await r.text();
  try { return JSON.parse(text); } catch (e) { return { error: 'bad_response', raw: text.slice(0, 300) }; }
}

async function exchangeVkCode(code, deviceId, state) {
  const st = OAUTH_STATES.get(state);
  if (!st) throw new Error('Неизвестный state (попробуйте войти ещё раз)');
  OAUTH_STATES.delete(state);
  const tok = await postForm(VK_TOKEN_URL, {
    grant_type: 'authorization_code',
    code,
    code_verifier: st.verifier,
    client_id: VK_CLIENT_ID,
    client_secret: VK_CLIENT_SECRET,
    device_id: deviceId || '',
    redirect_uri: st.redirectUri,
    state
  });
  if (!tok.access_token) throw new Error('VK не выдал токен: ' + JSON.stringify(tok).slice(0, 200));
  const ui = await postForm(VK_USERINFO_URL, {
    client_id: VK_CLIENT_ID,
    access_token: tok.access_token
  });
  const info = ui.user || {};
  const vk = {
    id: String(tok.user_id || info.user_id || ''),
    first_name: info.first_name || '',
    last_name: info.last_name || '',
    avatar: info.avatar || '',
    email: info.email || ''
  };
  return { vk, user: info, returnTo: st.returnTo };
}

function upsertVkUser(vk) {
  let u = findUserByVk(vk.id);
  if (!u) {
    const name = [vk.first_name, vk.last_name].filter(Boolean).join(' ') || ('VK ' + vk.id);
    u = createUser({ name, vk, demo: false, avatar: vk.avatar || '' });
  } else if (vk.avatar && vk.avatar !== u.avatar) {
    u.avatar = vk.avatar;
    u.vk = Object.assign({}, u.vk, { avatar: vk.avatar, first_name: vk.first_name || u.vk.first_name, last_name: vk.last_name || u.vk.last_name });
    saveUsers(users());
  }
  return u;
}

/* Демо-вход: «регистрация через ВК» без настроенного приложения.
   Создаёт/находит аккаунт по введённому имени (или выдаёт номер VK-профиля). */
function demoLogin(body) {
  const name = String((body && body.name) || '').trim().slice(0, 60);
  const vkId = String((body && body.vkId) || '').trim().replace(/[^0-9]/g, '');
  if (vkId) {
    const existing = findUserByVk(vkId);
    if (existing) return existing;
  }
  const nm = name || ('Гость ' + rand(2).toUpperCase());
  const id = vkId || ('demo' + rand(4));
  return createUser({
    name: nm,
    demo: true,
    vk: { id, first_name: nm.split(' ')[0] || nm, last_name: nm.split(' ').slice(1).join(' '), avatar: '', email: '' }
  });
}

module.exports = {
  vkConfigured, vkAuthorizeUrl, exchangeVkCode, upsertVkUser, demoLogin,
  publicUser, findUser, createUser, users, saveUsers,
  createSession, getSessionUser, destroySession, sessionCookie, clearCookie,
  parseCookies, safeReturnTo, initials, rand, VK_CLIENT_ID
};
