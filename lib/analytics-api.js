/* ============================================================
   Аналитика посещаемости (фича 38)
   Хранит агрегированные данные в data/analytics/analytics.json:
   - по дням: просмотры, уникальные посетители (по sid)
   - по страницам: просмотры
   - по поисковым запросам
   - по источникам переходов и устройствам
   API:
     POST /api/track            {type:'pageview', page, ref, sid, vw, lang}
     POST /api/track/search     {type:'search', q, page, sid}
     GET  /api/admin/analytics  ?days=30   (admin/owner)
     GET  /api/admin/analytics/export?format=csv|json (admin/owner)
   ============================================================ */
'use strict';

const fs = require('fs');
const path = require('path');
const store = require('./store.js');
const auth = require('./auth.js');

const KEY = 'analytics/analytics';
const MAX_DAYS = 120;
const MAX_PAGES = 400;
const MAX_QUERIES = 500;

/* Ограничение частоты трекинга: 120 событий в минуту на IP сокета.
   Лишние запросы тихо игнорируются (ответ 200 {ok:false}). */
const TRACK_WINDOW_MS = 60 * 1000;
const TRACK_MAX = 120;
const trackHits = new Map();

function trackThrottled(req) {
  const ip = auth.clientIp(req);
  const now = Date.now();
  let e = trackHits.get(ip);
  if (!e || e.resetAt <= now) {
    if (trackHits.size > 5000) {
      for (const [k, v] of trackHits) if (v.resetAt <= now) trackHits.delete(k);
    }
    e = { count: 0, resetAt: now + TRACK_WINDOW_MS };
    trackHits.set(ip, e);
  }
  e.count += 1;
  return e.count > TRACK_MAX;
}

function emptyState() {
  return { days: {}, pages: {}, queries: {}, total: 0 };
}

function load() {
  let st = store.load(KEY);
  if (!st || typeof st !== 'object' || Array.isArray(st)) st = emptyState();
  if (!st.days || typeof st.days !== 'object') st.days = {};
  if (!st.pages || typeof st.pages !== 'object') st.pages = {};
  if (!st.queries || typeof st.queries !== 'object') st.queries = {};
  if (typeof st.total !== 'number') st.total = 0;
  return st;
}

function save(st) {
  /* ограничим размер: старые дни/страницы/запросы отбрасываем */
  const days = Object.keys(st.days).sort().slice(-MAX_DAYS);
  const dayMap = {};
  days.forEach((d) => { dayMap[d] = st.days[d]; });
  st.days = dayMap;

  const pages = Object.entries(st.pages).sort((a, b) => (b[1].views || 0) - (a[1].views || 0)).slice(0, MAX_PAGES);
  st.pages = Object.fromEntries(pages);

  const queries = Object.entries(st.queries).sort((a, b) => (b[1].count || 0) - (a[1].count || 0)).slice(0, MAX_QUERIES);
  st.queries = Object.fromEntries(queries);

  try { store.save(KEY, st); } catch (e) { console.error('[analytics] не удалось сохранить статистику:', e.message); }
}

function today() {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return d.getFullYear() + '-' + m + '-' + day;
}

function cleanPage(v) {
  let p = String(v || '').trim().toLowerCase().slice(0, 60);
  if (!/^[a-z0-9_-]+$/.test(p)) p = p.replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'other';
  return p;
}

function deviceOf(vw) {
  const w = Number(vw) || 0;
  if (!w || w < 600) return 'mobile';
  if (w < 1024) return 'tablet';
  return 'desktop';
}

function recordPageview(req, body) {
  const st = load();
  const page = cleanPage(body.page || 'index');
  const day = today();
  const ref = ['direct', 'internal', 'search', 'external'].includes(body.ref) ? body.ref : 'other';
  const device = deviceOf(body.vw);
  const sid = String(body.sid || '').slice(0, 40) || 'anon';

  if (!st.days[day]) st.days[day] = { views: 0, visitors: [], refs: {}, devices: {} };
  const d = st.days[day];
  d.views += 1;
  if (!Array.isArray(d.visitors)) d.visitors = [];
  if (!d.visitors.includes(sid) && d.visitors.length < 5000) d.visitors.push(sid);
  d.refs[ref] = (d.refs[ref] || 0) + 1;
  d.devices[device] = (d.devices[device] || 0) + 1;

  if (!st.pages[page]) st.pages[page] = { views: 0, visitors: [] };
  st.pages[page].views += 1;
  if (!Array.isArray(st.pages[page].visitors)) st.pages[page].visitors = [];
  if (!st.pages[page].visitors.includes(sid) && st.pages[page].visitors.length < 5000) st.pages[page].visitors.push(sid);

  st.total += 1;
  save(st);
  return { ok: true };
}

function recordSearch(body) {
  const q = String(body.q || '').trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 80);
  if (!q) return { ok: false };
  const st = load();
  if (!st.queries[q]) st.queries[q] = { count: 0, last: null, zero: 0 };
  st.queries[q].count += 1;
  st.queries[q].last = new Date().toISOString();
  if (body.zero) st.queries[q].zero += 1;
  save(st);
  return { ok: true };
}

function summary(days) {
  const st = load();
  const n = Math.max(1, Math.min(MAX_DAYS, parseInt(days || '30', 10) || 30));
  const keys = Object.keys(st.days).sort();
  const now = new Date();
  const from = new Date(now.getTime() - (n - 1) * 86400000);
  const fromKey = from.getFullYear() + '-' + String(from.getMonth() + 1).padStart(2, '0') + '-' + String(from.getDate()).padStart(2, '0');
  const recent = keys.filter((k) => k >= fromKey);
  const series = recent.map((k) => ({
    date: k,
    views: st.days[k].views || 0,
    visitors: (st.days[k].visitors || []).length,
    refs: st.days[k].refs || {},
    devices: st.days[k].devices || {}
  }));
  const totals = series.reduce((acc, d) => {
    acc.views += d.views;
    acc.visitors += d.visitors;
    Object.keys(d.refs).forEach((r) => { acc.refs[r] = (acc.refs[r] || 0) + d.refs[r]; });
    Object.keys(d.devices).forEach((x) => { acc.devices[x] = (acc.devices[x] || 0) + d.devices[x]; });
    return acc;
  }, { views: 0, visitors: 0, refs: {}, devices: {} });
  const pages = Object.entries(st.pages).map(([page, v]) => ({ page, views: v.views || 0, visitors: (v.visitors || []).length }))
    .sort((a, b) => b.views - a.views).slice(0, 50);
  const queries = Object.entries(st.queries).map(([q, v]) => ({ q, count: v.count || 0, last: v.last }))
    .sort((a, b) => b.count - a.count).slice(0, 50);
  return {
    days: n,
    totals: { views: totals.views, visitors: totals.visitors, allTimeViews: st.total },
    series,
    pages,
    queries,
    topPages: pages.slice(0, 10),
    topQueries: queries.slice(0, 10),
    generatedAt: new Date().toISOString()
  };
}

function csvEscape(v) {
  const s = String(v == null ? '' : v);
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

function exportCsv(days) {
  const s = summary(days);
  const rows = ['date,views,visitors'];
  s.series.forEach((d) => rows.push([d.date, d.views, d.visitors].join(',')));
  rows.push('');
  rows.push('page,views,visitors');
  s.pages.forEach((p) => rows.push([csvEscape(p.page), p.views, p.visitors].join(',')));
  rows.push('');
  rows.push('query,count');
  s.queries.forEach((q) => rows.push([csvEscape(q.q), q.count].join(',')));
  return rows.join('\n');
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

async function handleAnalyticsApi(req, res, pathname, query) {
  /* публичная запись событий */
  if (pathname === '/api/track' && req.method === 'POST') {
    if (trackThrottled(req)) return json(res, 200, { ok: false });
    let body;
    try { body = await readBody(req, 4000); } catch (e) { return json(res, 400, { error: e.message }); }
    if (body.type === 'search') return json(res, 200, recordSearch(body));
    return json(res, 200, recordPageview(req, body));
  }
  if (pathname === '/api/track/search' && req.method === 'POST') {
    if (trackThrottled(req)) return json(res, 200, { ok: false });
    let body;
    try { body = await readBody(req, 4000); } catch (e) { return json(res, 400, { error: e.message }); }
    return json(res, 200, recordSearch(body));
  }

  /* отчёт для администратора */
  const user = auth.getSessionUser(req);
  if (pathname.startsWith('/api/admin/analytics')) {
    if (!user) return json(res, 401, { error: 'Войдите в аккаунт' });
    if (!auth.hasRole(user, 'admin')) return json(res, 403, { error: 'Только администратор может смотреть аналитику' });
    if (pathname === '/api/admin/analytics' && req.method === 'GET') {
      return json(res, 200, summary(query.get('days') || '30'));
    }
    if (pathname === '/api/admin/analytics/export' && req.method === 'GET') {
      const format = (query.get('format') || 'json').toLowerCase();
      const days = query.get('days') || '30';
      if (format === 'csv') {
        const csv = '\uFEFF' + exportCsv(days);
        res.writeHead(200, {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="analytics-' + today() + '.csv"',
          'Content-Length': Buffer.byteLength(csv)
        });
        res.end(csv);
        return;
      }
      const data = summary(days);
      const body = JSON.stringify(data, null, 2);
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': 'attachment; filename="analytics-' + today() + '.json"',
        'Content-Length': Buffer.byteLength(body)
      });
      res.end(body);
      return;
    }
    if (pathname === '/api/admin/analytics/reset' && req.method === 'POST') {
      save(emptyState());
      return json(res, 200, { ok: true });
    }
    return json(res, 404, { error: 'Неизвестный метод API' });
  }
  return json(res, 404, { error: 'Неизвестный метод API' });
}

module.exports = { handleAnalyticsApi, summary, recordPageview, recordSearch, exportCsv };
