/* ============================================================
   Журнал действий администраторов (фича 40)
   Хранит последние события в data/activity-log.json.
   Записи: {id, at, actor:{id,login,name}, action, target, details}
   ============================================================ */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const FILE = path.join(ROOT, 'data', 'activity-log.json');
const MAX_ENTRIES = 500;

function ensure() {
  const dir = path.dirname(FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(FILE)) fs.writeFileSync(FILE, '[]', 'utf8');
}

function load() {
  ensure();
  try {
    const d = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    return Array.isArray(d) ? d : [];
  } catch (e) { return []; }
}

function save(list) {
  ensure();
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(list.slice(-MAX_ENTRIES), null, 2), 'utf8');
  fs.renameSync(tmp, FILE);
}

/* actor — объект пользователя (auth.findUser) или {id, login, name} */
function log(actor, action, target, details) {
  try {
    const list = load();
    const a = actor || {};
    const entry = {
      id: 'a' + crypto.randomBytes(6).toString('hex'),
      at: new Date().toISOString(),
      actor: {
        id: a.id || '',
        login: a.login || '',
        name: a.name || a.login || 'система'
      },
      action: String(action || '').slice(0, 80),
      target: target ? String(target).slice(0, 200) : '',
      details: details ? String(details).slice(0, 1000) : ''
    };
    list.push(entry);
    save(list);
    return entry;
  } catch (e) { return null; }
}

function list(opts) {
  const o = opts || {};
  let items = load().slice().reverse();
  if (o.action) items = items.filter((it) => it.action === o.action);
  if (o.actor) items = items.filter((it) => it.actor && it.actor.login === o.actor);
  if (o.q) {
    const q = String(o.q).toLowerCase();
    items = items.filter((it) => (it.action + ' ' + it.target + ' ' + it.details + ' ' + (it.actor ? it.actor.login : '')).toLowerCase().includes(q));
  }
  const limit = Math.max(1, Math.min(500, parseInt(o.limit || '100', 10) || 100));
  return { total: items.length, items: items.slice(0, limit) };
}

function actions() {
  const map = {};
  load().forEach((it) => { map[it.action] = (map[it.action] || 0) + 1; });
  return map;
}

module.exports = { log, list, actions, FILE };
