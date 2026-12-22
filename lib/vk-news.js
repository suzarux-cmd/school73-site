/* ============================================================
   Импорт новостей из сообщества ВКонтакте (https://vk.ru/club158478313)
   - читает публичную стену сообщества через страницы /wall-...
     (HTML содержит JSON-данные поста: текст, дату, фото);
   - если установлен VK_SERVICE_TOKEN, использует официальное
     API wall.get (owner_id=-158478313, v=5.199) — надёжнее;
   - вставляет новость на сайт: заголовок = первая строка текста,
     текст, дата, все фотографии (ссылки + локальные копии через
     /api/vknews/img?u=... — прокси снимает Referer, чтобы VK CDN
     не блокировал картинки).
   ============================================================ */
'use strict';

const crypto = require('crypto');

const GROUP_ID = '158478313';
const OWNER_ID = '-' + GROUP_ID;
const VK_BASE = 'https://vk.ru';
const VK_API = 'https://api.vk.com/method';
const VK_API_VERSION = '5.199';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';

function serviceToken() { return process.env.VK_SERVICE_TOKEN || ''; }

async function fetchText(url) {
  const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'ru-RU,ru;q=0.9' } });
  if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + url);
  return r.text();
}

function decodeEntities(s) {
  return String(s || '')
    .replace(/&quot;/g, '"').replace(/&#34;/g, '"')
    .replace(/&apos;/g, "'").replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, '&');
}

function stripHtml(s) {
  return decodeEntities(String(s || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, ''))
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function dateISO(ts) {
  const d = new Date(Number(ts) * 1000);
  if (isNaN(d.getTime())) return new Date().toISOString().slice(0, 10);
  const z = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate());
}

function pickImageSize(sizes) {
  if (!Array.isArray(sizes) || !sizes.length) return '';
  const rank = (x) => (x.width || 0) * (x.height || 0);
  const sorted = sizes.slice().sort((a, b) => rank(a) - rank(b));
  const big = sorted.filter((x) => (x.width || 0) >= 800);
  return (big[0] || sorted[sorted.length - 1]).url || '';
}

function imagesFromAttachments(atts) {
  const out = [];
  for (const a of atts || []) {
    if (!a || !a.type) continue;
    if (a.type === 'photo' && a.photo) {
      const u = pickImageSize(a.photo.sizes) || '';
      if (u) out.push(u);
    } else if (a.type === 'video' && a.video) {
      // обложка видео: берём крупный кадр, если есть
      const ff = Array.isArray(a.video.first_frame) ? a.video.first_frame.slice().sort((x, y) => (y.width || 0) - (x.width || 0))[0] : null;
      const u = pickImageSize(a.video.image) || (ff && ff.url) || '';
      if (u) out.push(u);
    }
  }
  return out;
}

/* ---------------- официальное API ---------------- */

async function wallViaApi(count, offset) {
  const token = serviceToken();
  if (!token) return null;
  const params = new URLSearchParams({
    access_token: token, owner_id: OWNER_ID, count: String(count || 20), offset: String(offset || 0),
    filter: 'owner', v: VK_API_VERSION
  });
  const r = await fetch(VK_API + '/wall.get?' + params.toString(), { headers: { 'User-Agent': UA } });
  const d = await r.json();
  if (d.error) throw new Error('VK API: ' + (d.error.error_msg || d.error.error_code));
  const items = (d.response && d.response.items) || [];
  return items.map((it) => {
    const p = postFromApiItem(it);
    return p || { id: String(OWNER_ID) + '_' + it.id, url: VK_BASE + '/wall' + OWNER_ID + '_' + it.id, text: '', date: dateISO(it.date), images: [] };
  });
}

/* ---------------- публичная страница поста ---------------- */

function extractJsonPost(html, postId) {
  // Ищем объект поста в JSON: {"type":"post","date":...,"text":"...","attachments":[...]}
  const idx = html.indexOf('"type":"post"');
  if (idx < 0) return null;
  const start = html.lastIndexOf('{', idx);
  // Аккуратно находим закрывающую скобку балансом
  let depth = 0, end = -1, inStr = false, esc = false;
  for (let i = start; i < html.length; i++) {
    const ch = html[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') { inStr = true; continue; }
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (depth === 0) { end = i + 1; break; } }
    if (i - start > 400000) break;
  }
  if (end < 0) return null;
  try { return JSON.parse(html.slice(start, end)); } catch (e) { return null; }
}

async function wallPostViaPage(postId) {
  const html = await fetchText(VK_BASE + '/wall' + postId);
  const obj = extractJsonPost(html);
  if (!obj) throw new Error('Не удалось разобрать пост ' + postId);
  const text = stripHtml(obj.text || '');
  let images = imagesFromAttachments(obj.attachments);
  if (!images.length) {
    // запасной вариант: og:image
    const og = html.match(/property="og:image"[^>]+content="([^"]*)"/) || html.match(/content="([^"]*)"[^>]+property="og:image"/);
    if (og) images = [decodeEntities(og[1])];
  }
  return {
    id: String(postId),
    url: VK_BASE + '/wall' + postId,
    text,
    date: dateISO(obj.date),
    images: images.slice(0, 10)
  };
}

/* Разбор строки скрипта: window.cur.apiPrefetchCache = [{...}] */
function parsePrefetchCache(html, marker) {
  let jsonStart = -1;
  if (marker === 'apiPrefetchCache') {
    // Настоящий массив лежит в window.cur.apiPrefetchCache = [{...},{...}]
    let p = -1;
    while ((p = html.indexOf('apiPrefetchCache', p + 1)) >= 0) {
      const tail = html.slice(p + 16, p + 16 + 40);
      const m = tail.match(/^\s*=\s*[[{]/);
      if (m) { jsonStart = p + 16 + tail.indexOf(m[0].trim().slice(-1)); break; }
    }
    if (jsonStart < 0) return null;
  } else {
    const start = html.indexOf(marker);
    if (start < 0) return null;
    jsonStart = start;
  }
  const open = html[jsonStart];
  let depth = 0, inStr = false, esc = false, end = -1;
  for (let i = jsonStart; i < html.length; i++) {
    const ch = html[i];
    if (inStr) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inStr = false; continue; }
    if (ch === '"') { inStr = true; continue; }
    if (ch === '[' || ch === '{') depth++;
    else if (ch === ']' || ch === '}') { depth--; if (depth === 0) { end = i + 1; break; } }
    if (i - jsonStart > 8000000) break;
  }
  if (end < 0) return null;
  try {
    const parsed = JSON.parse(html.slice(jsonStart, end));
    if (open === '{') return [parsed];
    return parsed;
  } catch (e) { return null; }
}

function postFromApiItem(it) {
  let text = String(it.text || '');
  let images = imagesFromAttachments(it.attachments);
  // репост: текст и фото берём из copy_history, если у самого поста их нет
  if ((!text.trim() || !images.length) && Array.isArray(it.copy_history) && it.copy_history.length) {
    const src = it.copy_history[0];
    if (!text.trim()) text = String(src.text || '');
    if (!images.length) images = imagesFromAttachments(src.attachments);
  }
  if (!text.trim() && !images.length) return null; // сервисные записи (смена фото, видео без текста)
  return {
    id: OWNER_ID + '_' + it.id,
    url: VK_BASE + '/wall' + OWNER_ID + '_' + it.id,
    text: stripHtml(text),
    date: dateISO(it.date),
    images: images.slice(0, 10)
  };
}

/* Посты со страницы сообщества через предзагруженный кэш VK (wall.get) */
async function listWallPostsFromHtml(limit) {
  const html = await fetchText(VK_BASE + '/club' + GROUP_ID);
  const cache = parsePrefetchCache(html, 'apiPrefetchCache');
  let entries = Array.isArray(cache) ? cache : [];
  if (!entries.length) {
    const alt = parsePrefetchCache(html, '{"method":"wall.get"');
    if (alt && alt.response) entries = [alt];
  }
  const wall = entries.find((e) => e && e.method === 'wall.get' && e.response);
  if (!wall || !Array.isArray(wall.response.items)) throw new Error('В ответе ВКонтакте нет данных стены');
  const out = [];
  for (const it of wall.response.items) {
    const p = postFromApiItem(it);
    if (p) out.push(p);
    if (out.length >= limit) break;
  }
  return out;
}

/* Список свежих постов сообщества: API (если есть токен), иначе страница сообщества */
async function listWallPosts(limit) {
  const lim = Math.max(1, Math.min(40, limit || 10));
  const viaApi = await wallViaApi(lim, 0).catch(() => null);
  if (viaApi && viaApi.length) {
    return viaApi.filter((p) => p.text.trim() || (p.images && p.images.length)).slice(0, lim);
  }
  const out = await listWallPostsFromHtml(lim);
  out.sort((a, b) => String(b.date).localeCompare(String(a.date)) || b.id.localeCompare(a.id, 'en', { numeric: true }));
  return out.slice(0, lim);
}

/* Нормализация в формат новости сайта */
function toNewsItem(post) {
  // Заголовок — первая осмысленная строка (без эмодзи/хэштегов/точек), тело — весь текст целиком
  const text = String(post.text || '').replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  const lines = text.split('\n').map((s) => s.trim()).filter(Boolean);
  const cleanLine = (s) => {
    let t = String(s || '');
    t = t.replace(/\s*#[\wа-яё]+/gi, ' ');
    t = t.replace(/^[^\p{L}\p{N}«"']+/u, '');        // ведущие эмодзи/знаки/номера
    t = t.replace(/^«\s*/, '').replace(/\s*»$/, '');  // внешние кавычки
    t = t.replace(/[\s\p{Extended_Pictographic}\uFE0F\u{1F1E6}-\u{1F1FF}]+$/gu, ''); // хвостовые эмодзи и флаги
    return t.replace(/\s+/g, ' ').trim();
  };
  let title = '';
  let titleIdx = -1;
  for (let i = 0; i < lines.length && i < 6; i++) {
    const c = cleanLine(lines[i]);
    if (c.replace(/[\s.,!?:;—–-]/g, '').length >= 3) { title = c; titleIdx = i; break; }
  }
  const count = (post.images || []).length;
  if (!title) {
    title = count > 1 ? 'Фотоподборка: ' + count + ' фото' : count === 1 ? 'Фото из школьной жизни' : 'Новость ВКонтакте';
  }
  if (title.length > 160) title = title.slice(0, 157).replace(/\s+\S*$/, '') + '…';
  const body = titleIdx >= 0 ? text : text;
  return {
    id: 'vk_' + String(post.id).replace(/[^0-9a-z_-]/gi, ''),
    title,
    excerpt: body.slice(0, 4000),
    date: post.date || new Date().toISOString().slice(0, 10),
    image: (post.images && post.images[0]) || '',
    images: (post.images || []).slice(0, 10),
    url: post.url || '',
    source: 'vk',
    vkId: String(post.id),
    createdAt: new Date().toISOString()
  };
}

/* ---------------- прокси картинок VK ---------------- */

async function proxyImage(imageUrl) {
  let u;
  try { u = new URL(imageUrl); } catch (e) { throw new Error('Некорректная ссылка'); }
  if (!/(^|\.)(vkuserphoto\.ru|userapi\.com|vk\.com|vk\.ru|vkuser\.net|okcdn\.ru|vk-cdn\.net)$/i.test(u.hostname)) {
    throw new Error('Недопустимый домен изображения');
  }
  const r = await fetch(u.toString(), { headers: { 'User-Agent': UA, 'Referer': VK_BASE + '/', 'Accept': 'image/avif,image/webp,image/*,*/*;q=0.8' } });
  if (!r.ok) throw new Error('VK вернул ' + r.status);
  const buf = Buffer.from(await r.arrayBuffer());
  return { contentType: r.headers.get('content-type') || 'image/jpeg', buffer: buf };
}

module.exports = { GROUP_ID, OWNER_ID, listWallPosts, wallPostViaPage, toNewsItem, proxyImage, dateISO, stripHtml };
