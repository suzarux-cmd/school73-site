/* ============================================================
   Простое JSON-хранилище (без зависимостей):
   часовые данные лежат в data/<name>.json, сессии — в data/sessions.json.
   Запись атомарная (tmp + rename), кэш в памяти + слежение за mtime.
   ============================================================ */
'use strict';

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const cache = new Map();

function fileOf(name) {
  return path.join(DATA_DIR, name + '.json');
}

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function defaultOf(name) {
  if (name === 'users' || name === 'sessions') return {};
  return [];
}

function load(name) {
  ensureDir();
  const file = fileOf(name);
  let mtime = 0;
  try { mtime = fs.statSync(file).mtimeMs; } catch (e) { mtime = 0; }
  const hit = cache.get(name);
  if (hit && hit.mtime === mtime) return hit.data;
  let data;
  try {
    data = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    data = defaultOf(name);
  }
  if (data == null) data = defaultOf(name);
  cache.set(name, { mtime, data });
  return data;
}

function save(name, data) {
  ensureDir();
  const file = fileOf(name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, file);
  let mtime = 0;
  try { mtime = fs.statSync(file).mtimeMs; } catch (e) {}
  cache.set(name, { mtime, data });
  return data;
}

function update(name, fn) {
  const data = load(name);
  const next = fn(data);
  const out = next === undefined ? data : next;
  save(name, out);
  return out;
}

module.exports = { DATA_DIR, fileOf, load, save, update };
