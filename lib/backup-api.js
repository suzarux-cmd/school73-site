/* ============================================================
   Резервное копирование (фича 39)
   - GET  /api/admin/backup                 — скачать ZIP-архив data/ (кроме файлов книг)
   - GET  /api/admin/backup/info            — сведения о бэкапах и расписании
   - POST /api/admin/backup/auto            — настройки авто-бэкапа {enabled, everyHours, keep}
   - POST /api/admin/backup/run             — сделать бэкап сейчас (сохранить в data/backups)
   - GET  /api/admin/backup/list            — список сохранённых бэкапов
   - GET  /api/admin/backup/download/:file  — скачать сохранённый бэкап
   - DELETE /api/admin/backup/:file         — удалить сохранённый бэкап
   Архив — ZIP (без сжатия, метод STORE), без внешних зависимостей.
   Не попадают в архив: data/backups, data/files, data/books, data/sessions*,
   data/credentials.txt, data/backup-settings.json, node_modules.
   ============================================================ */
'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const auth = require('./auth.js');
const activity = require('./activity-log.js');

const ROOT = path.join(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'data');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const SETTINGS_FILE = path.join(DATA_DIR, 'backup-settings.json');
const EXCLUDE_DIRS = new Set(['backups', 'files', 'books', 'sessions']);
const EXCLUDE_FILES = new Set(['sessions.json', 'sessions', 'backup-settings.json', 'credentials.txt']);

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

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
}

function loadSettings() {
  try {
    const s = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
    return Object.assign({ enabled: true, everyHours: 24, keep: 10, lastRun: null }, s || {});
  } catch (e) {
    return { enabled: true, everyHours: 24, keep: 10, lastRun: null };
  }
}

function saveSettings(s) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(s, null, 2), 'utf8');
}

function collectFiles(dir, base, out) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
  for (const ent of entries) {
    const full = path.join(dir, ent.name);
    const rel = path.join(base, ent.name).replace(/\\/g, '/');
    if (ent.isDirectory()) {
      if (EXCLUDE_DIRS.has(ent.name)) continue;
      collectFiles(full, rel, out);
    } else if (ent.isFile()) {
      // секреты и сессии не должны попадать в архив ни под каким именем
      if (EXCLUDE_FILES.has(ent.name) || /^sessions/i.test(ent.name) || /^credentials/i.test(ent.name)) continue;
      out.push({ full, rel });
    }
  }
}

/* ---------------- ZIP ---------------- */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

function makeZip(files) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const f of files) {
    const nameBuf = Buffer.from(f.rel, 'utf8');
    let data = f.data;
    let method = 0;
    /* сжатие только текстовых файлов */
    if (/\.(json|html|css|js|md|txt|xml|svg)$/i.test(f.rel) && data.length > 256) {
      try {
        const deflated = zlib.deflateRawSync(data, { level: 6 });
        if (deflated.length < data.length) { data = deflated; method = 8; }
      } catch (e) {}
    }
    const crc = crc32(f.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); /* UTF-8 имена */
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(f.data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    localParts.push(local, nameBuf, data);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(f.data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, nameBuf);
    offset += local.length + nameBuf.length + data.length;
  }
  const centralSize = centralParts.reduce((s, b) => s + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);
  return Buffer.concat([...localParts, ...centralParts, end]);
}

function buildBackup() {
  const list = [];
  collectFiles(DATA_DIR, 'data', list);
  const files = list.map((f) => {
    let data = Buffer.alloc(0);
    try { data = fs.readFileSync(f.full); } catch (e) {}
    return { rel: f.rel, data };
  });
  const manifest = {
    createdAt: new Date().toISOString(),
    site: 'МБОУ «Школа №73» г.о. Самара',
    files: files.length,
    bytes: files.reduce((s, f) => s + f.data.length, 0),
    version: 1
  };
  files.unshift({ rel: 'backup-manifest.json', data: Buffer.from(JSON.stringify(manifest, null, 2), 'utf8') });
  return { buffer: makeZip(files), manifest };
}

function listBackups() {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  let names = [];
  try { names = fs.readdirSync(BACKUP_DIR).filter((n) => /^backup-.*\.zip$/.test(n)); } catch (e) {}
  const items = names.map((n) => {
    const st = fs.statSync(path.join(BACKUP_DIR, n));
    return { file: n, size: st.size, createdAt: st.mtime.toISOString() };
  }).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return items;
}

function pruneBackups(keep) {
  const items = listBackups();
  const k = Math.max(1, Math.min(100, parseInt(keep || '10', 10) || 10));
  items.slice(k).forEach((it) => {
    try { fs.unlinkSync(path.join(BACKUP_DIR, it.file)); } catch (e) {}
  });
}

function runScheduledBackup(reason) {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const { buffer, manifest } = buildBackup();
  const name = 'backup-' + stamp() + '.zip';
  fs.writeFileSync(path.join(BACKUP_DIR, name), buffer);
  const s = loadSettings();
  s.lastRun = new Date().toISOString();
  saveSettings(s);
  pruneBackups(s.keep);
  activity.log({ id: '', login: 'system', name: 'авто-бэкап' }, 'backup_auto', name,
    (reason || 'по расписанию') + ', файлов: ' + manifest.files + ', ' + manifest.bytes + ' байт');
  return { file: name, size: buffer.length, manifest };
}

let timer = null;
function startScheduler() {
  if (timer) return;
  timer = setInterval(() => {
    try {
      const s = loadSettings();
      if (!s.enabled) return;
      const last = s.lastRun ? new Date(s.lastRun).getTime() : 0;
      const every = Math.max(1, Number(s.everyHours) || 24) * 3600 * 1000;
      if (Date.now() - last >= every) runScheduledBackup('по расписанию');
    } catch (e) { /* не роняем сервер */ }
  }, 10 * 60 * 1000);
  if (timer.unref) timer.unref();
}

async function handleBackupApi(req, res, pathname, query) {
  const user = auth.getSessionUser(req);
  if (!user) return json(res, 401, { error: 'Войдите в аккаунт' });
  if (!auth.hasRole(user, 'admin')) return json(res, 403, { error: 'Только администратор может управлять резервными копиями' });

  if (pathname === '/api/admin/backup' && req.method === 'GET') {
    const { buffer, manifest } = buildBackup();
    const name = 'school73-backup-' + stamp() + '.zip';
    res.writeHead(200, {
      'Content-Type': 'application/zip',
      'Content-Disposition': 'attachment; filename="' + name + '"',
      'Content-Length': buffer.length,
      'Cache-Control': 'no-store'
    });
    res.end(buffer);
    activity.log(user, 'backup_download', name, 'файлов: ' + manifest.files + ', ' + manifest.bytes + ' байт');
    return;
  }
  if (pathname === '/api/admin/backup/info' && req.method === 'GET') {
    const s = loadSettings();
    return json(res, 200, { settings: s, backups: listBackups() });
  }
  if (pathname === '/api/admin/backup/list' && req.method === 'GET') {
    return json(res, 200, { items: listBackups() });
  }
  if (pathname === '/api/admin/backup/auto' && req.method === 'POST') {
    let body;
    try { body = await readBody(req, 4000); } catch (e) { return json(res, 400, { error: e.message }); }
    const s = loadSettings();
    if (body.enabled != null) s.enabled = !!body.enabled;
    if (body.everyHours != null) s.everyHours = Math.max(1, Math.min(24 * 30, Number(body.everyHours) || 24));
    if (body.keep != null) s.keep = Math.max(1, Math.min(100, Number(body.keep) || 10));
    saveSettings(s);
    activity.log(user, 'backup_settings', 'авто-бэкап', 'включён: ' + s.enabled + ', каждые ' + s.everyHours + ' ч, хранить ' + s.keep);
    return json(res, 200, { ok: true, settings: s });
  }
  if (pathname === '/api/admin/backup/run' && req.method === 'POST') {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    const { buffer, manifest } = buildBackup();
    const name = 'backup-' + stamp() + '.zip';
    fs.writeFileSync(path.join(BACKUP_DIR, name), buffer);
    const s = loadSettings();
    s.lastRun = new Date().toISOString();
    saveSettings(s);
    pruneBackups(s.keep);
    activity.log(user, 'backup_run', name, 'файлов: ' + manifest.files + ', ' + manifest.bytes + ' байт');
    return json(res, 200, { ok: true, file: name, size: buffer.length, manifest, backups: listBackups() });
  }
  let m = pathname.match(/^\/api\/admin\/backup\/download\/([a-z0-9._-]+)$/i);
  if (m && req.method === 'GET') {
    const file = path.basename(m[1]);
    const full = path.join(BACKUP_DIR, file);
    if (!/^[a-z0-9._-]+\.zip$/i.test(file) || !fs.existsSync(full)) return json(res, 404, { error: 'Файл не найден' });
    const st = fs.statSync(full);
    res.writeHead(200, {
      'Content-Type': 'application/zip',
      'Content-Disposition': 'attachment; filename="' + file + '"',
      'Content-Length': st.size
    });
    fs.createReadStream(full).pipe(res);
    return;
  }
  m = pathname.match(/^\/api\/admin\/backup\/([a-z0-9._-]+)$/i);
  if (m && req.method === 'DELETE') {
    const file = path.basename(m[1]);
    const full = path.join(BACKUP_DIR, file);
    if (!/^[a-z0-9._-]+\.zip$/i.test(file) || !fs.existsSync(full)) return json(res, 404, { error: 'Файл не найден' });
    fs.unlinkSync(full);
    activity.log(user, 'backup_delete', file, '');
    return json(res, 200, { ok: true });
  }
  return json(res, 404, { error: 'Неизвестный метод API' });
}

module.exports = { handleBackupApi, startScheduler };
