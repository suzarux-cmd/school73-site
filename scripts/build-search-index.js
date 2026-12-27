/* Сборка статического индекса поиска: scripts/build-search-index.js → js/search-index.js
   Запуск: node scripts/build-search-index.js  (из папки redesigned-school)
   Индекс строится из index.html (разделы .page[data-page], словарь модалок из
   js/site-extras.js, футер), data/library/books.json и data/forum/forum.json.
   Скрипт детерминирован по содержимому: единственное, что меняется от запуска
   к запуску, — поле built (момент сборки, ISO 8601). Повторная сборка без
   изменений исходников даёт тот же набор и порядок записей. */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');

/* ---------- утилиты ---------- */
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', laquo: '«', raquo: '»', mdash: '—', ndash: '–', hellip: '…', bdquo: '„', ldquo: '“', rdquo: '”', copy: '©', deg: '°', rarr: '→' };
function decode(s) {
  return String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, function (m, e) {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return isNaN(n) ? m : String.fromCharCode(n);
    }
    const v = ENT[e.toLowerCase()];
    return v !== undefined ? v : m;
  });
}
function stripTags(html) {
  return decode(String(html).replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' '));
}
function clean(s) {
  return String(s || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
}
function textOf(html) { return clean(stripTags(html)); }
/* Нормализация для матчинга: нижний регистр, ё→е, всё не-буквы/цифры → пробел.
   Для каждого символа результата хранится индекс исходного (нужен для подсветки). */
function normMap(s) {
  let out = '', map = [];
  const src = String(s || '');
  let lastSpace = true;
  for (let i = 0; i < src.length; i++) {
    let c = src[i];
    const lc = c.toLowerCase();
    if (lc === 'ё') c = 'е'; else c = lc;
    if (/[a-zа-я0-9]/.test(c)) { out += c; map.push(i); lastSpace = false; }
    else if (!lastSpace) { out += ' '; map.push(i); lastSpace = true; }
  }
  while (out && out[out.length - 1] === ' ') { out = out.slice(0, -1); map.pop(); }
  return { n: out, map: map };
}
function norm(s) { return normMap(s).n; }
function snippet(text, max) {
  const t = clean(text);
  if (t.length <= max) return t;
  return t.slice(0, max).replace(/\s+\S*$/, '') + '…';
}

const items = [];
const seen = {};
function add(it) {
  if (!it || !it.title) return;
  const key = (it.kind || 'section') + '|' + (it.slug || '') + '|' + (it.id || '') + '|' + (it.href || '') + '|' + it.title;
  const title = clean(it.title).replace(/\s*[▾▸▼▶]\s*$/, '');
  if (seen[key]) return;
  seen[key] = 1;
  const out = { kind: it.kind || 'section', slug: it.slug || '', section: it.section || '', title: title };
  if (it.id) out.id = it.id;
  if (it.href) out.href = it.href;
  if (it.key) out.key = it.key;
  out.desc = snippet(it.desc || '', 190);
  out.n = norm(out.title + ' ' + out.desc + ' ' + (it.extra || ''));
  items.push(out);
}

/* ---------- index.html ---------- */
const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

/* Все .page[data-page] — от начала div до начала следующего .page или </main>/<footer> */
function pageBlocks(html) {
  const res = [];
  const re = /<div class="page"[^>]*>/g;
  const starts = [];
  let m;
  while ((m = re.exec(html))) starts.push({ at: m.index, tag: m[0] });
  const mainEnd = html.lastIndexOf('</main>');
  const footerAt = html.indexOf('<footer');
  let limit = html.length;
  if (mainEnd >= 0) limit = Math.min(limit, mainEnd);
  if (footerAt >= 0) limit = Math.min(limit, footerAt);
  for (let i = 0; i < starts.length; i++) {
    const s = starts[i];
    const e = Math.min(i + 1 < starts.length ? starts[i + 1].at : limit, limit);
    const slug = (s.tag.match(/data-page="([^"]+)"/) || [])[1] || '';
    const title = (s.tag.match(/data-title="([^"]+)"/) || [])[1] || '';
    res.push({ slug: slug, title: decode(title), html: html.slice(s.at, e) });
  }
  return res;
}

const MODAL = loadModal();
function loadModal() {
  const src = fs.readFileSync(path.join(ROOT, 'js', 'site-extras.js'), 'utf8');
  const out = {};
  const at = src.indexOf('MODAL = {');
  if (at < 0) return out;
  const chunk = src.slice(at + 9);
  const re = /^\s{4}['"]?([a-z0-9-]+)['"]?\s*:\s*\{/gm;
  const ms = [];
  let m;
  while ((m = re.exec(chunk))) ms.push({ key: m[1], at: m.index, start: m.index + m[0].length });
  for (let i = 0; i < ms.length; i++) {
    const seg = chunk.slice(ms[i].start, i + 1 < ms.length ? ms[i + 1].at : ms[i].start + 6000);
    /* конец объекта — закрывающая скобка на отдельной строке с небольшим отступом */
    const endM = seg.match(/\n\s{4}\},?\n/);
    const bodySeg = endM ? seg.slice(0, endM.index) : seg;
    const title = (bodySeg.match(/title:\s*'((?:[^'\\]|\\.)*)'/) || [])[1] || '';
    /* html собирается конкатенацией строк: '<p>…' + '<p>…' */
    let html = '';
    const hStart = bodySeg.indexOf('html:');
    if (hStart >= 0) {
      const hSeg = bodySeg.slice(hStart + 5);
      const parts = hSeg.match(/'((?:[^'\\]|\\.)*)'/g) || [];
      html = parts.map(function (p) { return p.slice(1, -1).replace(/\\'/g, "'").replace(/\\"/g, '"').replace(/\\n/g, ' '); }).join('');
    }
    out[ms[i].key] = { title: decode(title), desc: textOf(html) };
  }
  return out;
}

function pageSection(slug, title, desc) {
  add({ kind: 'page', slug: slug, section: title, title: title, desc: desc || '', extra: 'раздел страницы ' + title });
}

/* Заголовок и подзаголовок страницы из <header class="page-hero"> */
function heroOf(block) {
  const hm = block.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
  if (!hm) return { title: '', sub: '' };
  const full = textOf(hm[1]);
  const subM = hm[1].match(/<span class="hero-sub"[^>]*>([\s\S]*?)<\/span>/);
  const sub = subM ? textOf(subM[1]) : '';
  let title = full;
  if (sub && full.endsWith(sub)) title = full.slice(0, full.length - sub.length).trim();
  return { title: title, sub: sub };
}

function parsePage(block) {
  const slug = block.slug;
  const name = block.title || slug;
  const body = block.html;
  const hero = heroOf(body);
  const mainTitle = hero.title || name;
  const leadM = body.match(/<p class="section-subtitle"[^>]*>([\s\S]*?)<\/p>/) || body.match(/<p class="section-subtitle[^"]*"[^>]*>([\s\S]*?)<\/p>/);
  const lead = leadM ? textOf(leadM[1]) : '';
  /* Запись раздела */
  pageSection(slug, name, (hero.sub ? hero.sub + '. ' : '') + (mainTitle !== name ? mainTitle + '. ' : '') + lead);
  /* Отдельная запись с h1 раздела («О школе», «Прием в 1-й класс» и т. д.) */
  if (hero.title && hero.title.toLowerCase() !== name.toLowerCase()) {
    pageSection(slug, name, hero.sub ? hero.title + ' — ' + hero.sub : hero.title);
    items[items.length - 1].title = hero.title;
  }
  const pageSlug = slug;

  /* Секции: h2.section-title (обычно внутри .lg-panel) + следующий .section-subtitle */
  const secRe = /<h2[^>]*class="[^"]*section-title[^"]*"[^>]*>([\s\S]*?)<\/h2>/g;
  const sections = [];
  let sm;
  while ((sm = secRe.exec(body))) {
    sections.push({ title: textOf(sm[1]), at: sm.index, end: sm.index + sm[0].length });
  }
  for (let i = 0; i < sections.length; i++) {
    const s = sections[i];
    const nextAt = i + 1 < sections.length ? sections[i + 1].at : Math.min(body.length, s.end + 1800);
    let tail = body.slice(s.end, nextAt);
    const subM = tail.match(/<p class="section-subtitle[^"]*"[^>]*>([\s\S]*?)<\/p>/);
    let desc = subM ? textOf(subM[1]) : '';
    if (!desc) {
      const pM = tail.match(/<p[^>]*>([\s\S]*?)<\/p>/);
      if (pM) desc = textOf(pM[1]);
    }
    if (!desc) desc = textOf(tail).slice(0, 160);
    if (s.title && !/^Разделы сайта$/i.test(s.title)) {
      /* отступов тут мало: секция уже подписана заголовком, дополнительный текст
         нужен только для поиска по содержимому (плитка «Документы», «Питание» и т. п.) */
      add({ kind: 'section', slug: pageSlug, section: name, title: s.title, desc: desc, extra: name + ' ' + s.title });
    }
  }

  /* Плитки (карточки-ссылки на разделы) */
  const tileRe = /<a\b([^>]*class="[^"]*\btile\b[^"]*"[^>]*)>([\s\S]*?)<\/a>/g;
  let tm;
  while ((tm = tileRe.exec(body))) {
    const attrs = tm[1];
    const href = (attrs.match(/href="([^"]+)"/) || [])[1] || '';
    const t = (tm[2].match(/class="tile-title"[^>]*>([\s\S]*?)<\/span>/) || [])[1];
    const d = (tm[2].match(/class="tile-desc"[^>]*>([\s\S]*?)<\/p>/) || [])[1];
    const title = t ? textOf(t) : textOf(tm[2]);
    if (!title) continue;
    let targetSlug = '';
    let targetId = '';
    if (/^#\//.test(href)) targetSlug = href.slice(2);
    else if (/^#[a-z0-9-]+$/i.test(href)) targetId = href.slice(1);
    if (targetSlug && targetSlug !== pageSlug) {
      add({ kind: 'link', slug: targetSlug, section: name, title: title, desc: d ? textOf(d) : '', href: 'index.html#/' + targetSlug, extra: title + ' ' + (d ? textOf(d) : '') });
    } else if (targetSlug) {
      add({ kind: 'section', slug: pageSlug, section: name, title: title, desc: d ? textOf(d) : '', extra: name + ' ' + title });
    } else if (targetId) {
      add({ kind: 'anchor', slug: pageSlug, id: targetId, section: name, title: title, desc: d ? textOf(d) : '', extra: name + ' ' + title });
    }
  }

  /* Заголовки h3/h4 вне карточек-плиток и аккордеонов — короткие пункты разделов
     («Питание», «Внеурочная деятельность» и т. п.) */
  const hhRe = /<h([34])[^>]*>([\s\S]*?)<\/h\1>/g;
  let hm;
  while ((hm = hhRe.exec(body))) {
    const tag = hm[0];
    if (/class="[^"]*(?:card-title|person-name|accordion|tile-title)/.test(tag)) continue;
    const title = textOf(hm[2]);
    if (!title || title.length < 3 || title.length > 90) continue;
    /* описание — следующий <p> в пределах 500 символов */
    let d = '';
    const after = body.slice(hm.index + tag.length, hm.index + tag.length + 900);
    const pM = after.match(/^\s*(?:<\/?[a-z]+[^>]*>\s*)*<p[^>]*>([\s\S]*?)<\/p>/);
    if (pM) d = textOf(pM[1]);
    add({ kind: 'section', slug: pageSlug, section: name, title: title, desc: d.slice(0, 190), extra: name + ' ' + title + ' ' + d.slice(0, 190) });
  }

  /* Новости: .news-item (заголовок + текст + дата) — либо id секции news */
  const newsRe = /<article[^>]*class="[^"]*news-item[^"]*"[^>]*>([\s\S]*?)<\/article>/g;
  let nm;
  while ((nm = newsRe.exec(body))) {
    const title = textOf((nm[1].match(/class="news-title"[^>]*>([\s\S]*?)<\/[a-z0-9]+>/) || [])[1] || '');
    const d = textOf((nm[1].match(/class="news-text"[^>]*>([\s\S]*?)<\/[a-z0-9]+>/) || [])[1] || '');
    if (title) add({ kind: 'section', slug: pageSlug, section: name, title: title, desc: d, extra: 'новости ' + name + ' ' + title });
  }

  /* Аккордеоны: кнопка-заголовок + первые 240 символов содержимого */
  const accRe = /<button[^>]*class="accordion-header"[^>]*>([\s\S]*?)<\/button>\s*<\/?div[^>]*class="accordion-content"[^>]*>?([\s\S]{0,900}?)(?:<\/div>|<div class="accordion-item)/g;
  let am;
  while ((am = accRe.exec(body))) {
    const title = textOf(am[1]).replace(/\s*[▾▸▼▶]\s*$/, '');
    const d = textOf(am[2]);
    if (title) add({ kind: 'section', slug: pageSlug, section: name, title: title, desc: d.slice(0, 220), extra: name + ' ' + title + ' ' + d.slice(0, 500) });
  }

  /* Информационные ячейки: strong + span */
  const infoRe = /<div[^>]*class="[^"]*info-cell[^"]*"[^>]*>\s*<strong[^>]*>([\s\S]*?)<\/strong>\s*<span[^>]*>([\s\S]*?)<\/span>/g;
  let im;
  while ((im = infoRe.exec(body))) {
    const title = textOf(im[1]);
    const d = textOf(im[2]);
    if (title) add({ kind: 'section', slug: pageSlug, section: name, title: title, desc: d, extra: name + ' ' + title + ' ' + d });
  }

  /* Карточки с заголовком: .card-title (+ .card-desc / p внутри) */
  const cardRe = /<(article|div)[^>]*class="[^"]*\bcard\b[^"]*"[^>]*>([\s\S]*?)<\/\1>/g;
  let cm;
  while ((cm = cardRe.exec(body))) {
    const ct = (cm[2].match(/class="card-title"[^>]*>([\s\S]*?)<\/[a-z0-9]+>/) || [])[1];
    if (!ct) continue;
    const title = textOf(ct);
    let d = '';
    const dd = cm[2].match(/class="card-desc"[^>]*>([\s\S]*?)<\/[a-z0-9]+>/) || cm[2].match(/<p[^>]*>([\s\S]*?)<\/p>/);
    if (dd) d = textOf(dd[1]);
    if (title) add({ kind: 'section', slug: pageSlug, section: name, title: title, desc: d.slice(0, 190), extra: name + ' ' + title + ' ' + d.slice(0, 190) });
  }

  /* Документы: .doc-title + .doc-link (внешняя ссылка) */
  const docRe = /<span class="doc-title"[^>]*>([\s\S]*?)<\/span>[\s\S]*?<a class="doc-link" href="([^"]+)"/g;
  let dm;
  const docHrefSeen = {};
  while ((dm = docRe.exec(body))) {
    const title = textOf(dm[1]);
    const href = dm[2];
    if (!title) continue;
    docHrefSeen[href] = 1;
    add({ kind: 'doc', slug: pageSlug, section: name, title: title, desc: 'Документ: ' + title, href: href, extra: name + ' документ ' + title });
  }
  /* Одиночные doc-link без пары */
  const dlRe = /<a class="doc-link" href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
  let lm;
  while ((lm = dlRe.exec(body))) {
    if (docHrefSeen[lm[1]]) continue;
    const title = textOf(lm[2]);
    if (title) add({ kind: 'doc', slug: pageSlug, section: name, title: title, desc: 'Документ: ' + title, href: lm[1], extra: name + ' документ ' + title });
  }

  /* Люди: .person-name + .person-role */
  const perRe = /<div class="person-name"[^>]*>([\s\S]*?)<\/div>[\s\S]*?<div class="person-role"[^>]*>([\s\S]*?)<\/div>/g;
  let pm;
  while ((pm = perRe.exec(body))) {
    const title = textOf(pm[1]);
    const d = textOf(pm[2]);
    if (title) add({ kind: 'section', slug: pageSlug, section: name, title: title, desc: d, extra: name + ' ' + title + ' ' + d });
  }

  /* Ключи модалок, на которые ссылается раздел (lg-card / doc-chip с href="#key" / data-modal) */
  const keySet = {};
  const keyRe = /(?:class="[^"]*(?:lg-card|doc-chip)[^"]*"[^>]*href|href)="#([a-z0-9-]+)"/g;
  let km;
  while ((km = keyRe.exec(body))) {
    const k = km[1];
    if (MODAL[k]) keySet[k] = 1;
  }
  const keyRe2 = /data-modal="([a-z0-9-]+)"/g;
  while ((km = keyRe2.exec(body))) { if (MODAL[km[1]]) keySet[km[1]] = 1; }
  Object.keys(keySet).forEach(function (k) {
    const md = MODAL[k];
    add({ kind: 'info', slug: pageSlug, key: k, id: k, section: name, title: md.title, desc: md.desc, extra: name + ' ' + md.title + ' ' + (md.desc || '').slice(0, 200), href: '#/documents' });
  });
}

pageBlocks(indexHtml).forEach(parsePage);

/* ---------- Модалки, не попавшие в разделы ---------- */
const modalOwners = {};
items.forEach(function (it) { if (it.kind === 'info' && it.key && !modalOwners[it.key]) modalOwners[it.key] = it.slug; });
Object.keys(MODAL).forEach(function (k) {
  if (modalOwners[k]) return;
  const md = MODAL[k];
  add({ kind: 'info', slug: 'home', key: k, id: k, section: 'О школе', title: md.title, desc: md.desc, extra: md.title + ' ' + (md.desc || '').slice(0, 200), href: '#/home' });
});

/* ---------- Футер (контакты, ссылки на ресурсы) ---------- */
(function footer() {
  const at = indexHtml.indexOf('<footer');
  if (at < 0) return;
  const end = indexHtml.indexOf('</footer>', at);
  const f = indexHtml.slice(at, end + 9);
  const fm = f.match(/<footer[^>]*\bid="([^"]+)"/);
  const fid = fm ? fm[1] : 'site-footer';
  /* Контактные данные: телефон, e-mail, адрес, режим работы */
  const txt = textOf(f);
  const tel = (txt.match(/\+7 \(846\) 933-21-58/) || [''])[0];
  const mails = txt.match(/[a-z0-9._-]+@[a-z0-9.-]+\.[a-z]{2,}/gi) || [];
  const addr = (txt.match(/443\d{3},[^Т]{0,80}/) || [''])[0].trim();
  const hours = (txt.match(/8:00[–-]17:00[^)]*\)/) || [''])[0];
  add({ kind: 'anchor', slug: 'home', id: fid, section: 'Контакты', title: 'Контакты школы · футер сайта', desc: [addr, tel ? 'Телефон: ' + tel : '', mails.length ? 'E-mail: ' + mails.join(', ') : '', hours ? 'Режим работы секретариата: ' + hours : ''].filter(Boolean).join('. '), extra: txt.slice(0, 600) });
  /* Ссылки футера */
  const cre = /<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
  const seenF = {};
  let c;
  while ((c = cre.exec(f))) {
    const href = c[1];
    const title = textOf(c[2]);
    if (!title || seenF[title + href]) continue;
    seenF[title + href] = 1;
    if (/^#\//.test(href)) {
      add({ kind: 'link', slug: href.slice(2), section: 'Разделы сайта', title: title, desc: 'Раздел «' + title + '»', href: 'index.html' + href, extra: 'разделы сайта ' + title });
    } else if (/^mailto:/i.test(href) || /^tel:/i.test(href)) {
      add({ kind: 'anchor', slug: 'home', id: fid, section: 'Контакты', title: title, desc: href.replace(/^mailto:|^tel:/i, '') + ' · контакты школы', href: href, extra: 'контакты ' + title });
    } else if (/^https?:\/\//i.test(href)) {
      add({ kind: 'external', slug: 'home', section: 'Официальные ресурсы', title: title, desc: 'Внешний ресурс · ' + href.replace(/^https?:\/\//, '').replace(/\/$/, ''), href: href, extra: 'официальные ресурсы ' + title });
    }
  }
})();

/* ---------- Книги ---------- */
function readJson(rel) {
  const p = path.join(ROOT, rel);
  if (!fs.existsSync(p)) return null;
  try { return JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '')); } catch (e) { console.warn('[search-index] ' + rel + ': ' + e.message); return null; }
}
(function books() {
  const raw = readJson('data/library/books.json');
  const arr = Array.isArray(raw) ? raw : (raw && (raw.books || raw.items)) || [];
  arr.forEach(function (b) {
    if (!b || !b.title) return;
    const descParts = [];
    if (b.author) descParts.push(b.author);
    if (b.subject) descParts.push(b.subject);
    if (b.grade) descParts.push(b.grade);
    if (b.description) descParts.push(b.description);
    add({ kind: 'book', slug: 'library', href: 'library.html', id: 'libCatalog', section: 'Онлайн-библиотека', title: b.title, desc: descParts.join(' · '), extra: [b.title, b.author, b.subject, b.grade, (b.tags || []).join(' '), b.description].filter(Boolean).join(' ') });
  });
})();

/* ---------- Страницы library.html / forum.html ---------- */
(function libraryPage() {
  const lib = { slug: 'library', section: 'Онлайн-библиотека', kind: 'link', href: 'library.html' };
  add({ kind: 'page', slug: 'library', section: 'Онлайн-библиотека', title: 'Онлайн-библиотека', desc: 'Каталог книг, читалка, предложить книгу для библиотеки школы №73', href: 'library.html', extra: 'онлайн библиотека школа книги читалка каталог' });
  add(Object.assign({}, lib, { id: 'libCatalog', title: 'Каталог книг', desc: 'Художественная литература, учебники и материалы онлайн-библиотеки школы' }));
  add(Object.assign({}, lib, { id: 'libSuggest', title: 'Предложить книгу для библиотеки', desc: 'Форма предложения книги в фонд онлайн-библиотеки школы' }));
  add(Object.assign({}, lib, { id: 'libReader', title: 'Читалка онлайн', desc: 'Чтение книг из каталога прямо на сайте' }));
  add(Object.assign({}, lib, { id: 'libAuth', title: 'Вход в библиотеку', desc: 'Личный кабинет читателя онлайн-библиотеки' }));
  add({ kind: 'link', slug: 'library', section: 'Онлайн-библиотека', title: 'Поиск по каталогу книг', desc: 'Поиск книги в онлайн-библиотеке по названию и автору', href: 'library.html', id: 'libSearch' });
})();
(function forumPage() {
  const raw = readJson('data/forum/forum.json') || {};
  const cats = Array.isArray(raw.categories) ? raw.categories : [];
  add({ kind: 'page', slug: 'forum', section: 'Онлайн-форум', title: 'Онлайн-форум', desc: 'Обсуждения, новости и вопросы на школьном форуме', href: 'forum.html', extra: 'онлайн форум обсуждения темы вопросы' });
  add({ kind: 'link', slug: 'forum', section: 'Онлайн-форум', title: 'Новая тема на форуме', desc: 'Создать новую тему в онлайн-форуме школы', href: 'forum.html', id: 'forumNew' });
  add({ kind: 'link', slug: 'forum', section: 'Онлайн-форум', title: 'Поиск по форуму', desc: 'Поиск тем и сообщений на школьном форуме', href: 'forum.html', id: 'forumSearch' });
  cats.forEach(function (c) {
    if (!c || !c.title) return;
    add({ kind: 'forum', slug: 'forum', section: 'Онлайн-форум', title: c.title, desc: 'Категория форума: ' + c.title, href: 'forum.html', id: 'forumCat' });
  });
  (raw.topics || []).forEach(function (t) {
    if (!t || !t.title) return;
    add({ kind: 'forum', slug: 'forum', section: 'Онлайн-форум', title: t.title, desc: textOf(t.text || t.body || t.content || '').slice(0, 160), href: 'forum.html', id: 'forumTopics' });
  });
})();

/* ---------- Запись ---------- */
const out = { __SEARCH_INDEX__: true, built: new Date().toISOString(), count: items.length, items: items };
const head = '/* Сгенерировано scripts/build-search-index.js — не редактировать вручную.\n' +
  '   Запуск: node scripts/build-search-index.js */\n';
const js = head + 'window.__SEARCH_INDEX = ' + JSON.stringify(out, null, 1) + ';\n';
fs.writeFileSync(path.join(ROOT, 'js', 'search-index.js'), js, 'utf8');
const byKind = {};
items.forEach(function (i) { byKind[i.kind] = (byKind[i.kind] || 0) + 1; });
console.log('[search-index] items: ' + items.length + ' → js/search-index.js (' + js.length + ' байт)');
console.log('[search-index] по типам: ' + Object.keys(byKind).map(function (k) { return k + '=' + byKind[k]; }).join(', '));
