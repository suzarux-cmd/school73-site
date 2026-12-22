/* ============================================================
   Импорт книг во внутреннюю библиотеку («Загруженные»):
     • тексты с ilibrary.ru (с постраничной загрузкой и кэшем);
     • текст из Викитеки (MediaWiki API, разбиение по главам);
     • произвольный URL (HTML/JSON/текст) — для администратора.
   Плюс разбор загруженных пользователем файлов EPUB (zip) и TXT.
   Без внешних зависимостей.
   ============================================================ */
'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const DATA_DIR = path.join(__dirname, '..', 'data');
const FILES_DIR = path.join(DATA_DIR, 'files');
const BOOKS_DIR = path.join(DATA_DIR, 'books');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36 School73Library/1.0';

function ensureDir(d) { if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true }); }

function decodeBuf(buf) {
  const head = buf.slice(0, 4000).toString('latin1').toLowerCase();
  if (/charset=["']?(windows-1251|cp1251|win-1251|x-cp1251)/.test(head)) return new TextDecoder('windows-1251').decode(buf);
  if (/charset=["']?(koi8-r|koi8r)/.test(head)) return new TextDecoder('koi8-r').decode(buf);
  if (/charset=["']?(iso-8859-5)/.test(head)) return new TextDecoder('iso-8859-5').decode(buf);
  if (/charset=["']?(windows-1252|iso-8859-1|latin1)/.test(head)) {
    // latin1 в HTML — «на самом деле» windows-1251 на русских сайтах (атрибуты/латиница не вредят)
    return new TextDecoder('windows-1251').decode(buf);
  }
  if (/^\xef\xbb\xbf/.test(buf.slice(0, 3).toString('latin1'))) return new TextDecoder('utf-8').decode(buf.slice(3));
  return new TextDecoder('utf-8').decode(buf);
}

async function httpGet(url, opts) {
  opts = opts || {};
  const res = await fetch(url, {
    headers: Object.assign({ 'User-Agent': UA }, opts.headers || {}),
    signal: AbortSignal.timeout(opts.timeout || 20000),
    redirect: 'follow'
  });
  const buf = Buffer.from(await res.arrayBuffer());
  return { status: res.status, headers: res.headers, buf, url: res.url || url };
}

function decodeEntities(s) {
  return String(s || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&laquo;/gi, '«').replace(/&raquo;/gi, '»').replace(/&mdash;/gi, '—')
    .replace(/&ndash;/gi, '–').replace(/&hellip;/gi, '…').replace(/&quot;/gi, '"')
    .replace(/&lsquo;/gi, '‘').replace(/&rsquo;/gi, '’').replace(/&ldquo;/gi, '“').replace(/&rdquo;/gi, '”')
    .replace(/&#151;/g, '—').replace(/&#(\d+);/g, (m, n) => {
      const code = Number(n);
      try { return String.fromCodePoint(code); } catch (e) { return ' '; }
    })
    .replace(/&#x([0-9a-f]+);/gi, (m, h) => {
      try { return String.fromCodePoint(parseInt(h, 16)); } catch (e) { return ' '; }
    })
    .replace(/&amp;/g, '&');
}

/* ---------------- ilibrary.ru ---------------- */

function ilibraryBase(id) {
  return 'https://ilibrary.ru/text/' + String(id).replace(/[^0-9]/g, '');
}

/* Возвращает { title, author, pages: ["url", ...] } */
async function ilibraryToc(id) {
  const base = ilibraryBase(id);
  if (!/\/text\/\d+$/.test(base)) throw new Error('Некорректный id книги ilibrary');
  const r = await httpGet(base + '/index.html');
  if (r.status !== 200) throw new Error('ilibrary ответил ' + r.status);
  const txt = decodeBuf(r.buf);
  const titleM = txt.match(/<TITLE>([\s\S]*?)<\/TITLE>/i);
  let title = titleM ? decodeEntities(titleM[1]).trim() : '';
  const authorM = title.match(/^([^.]+)\.\s*(.*?)\.\s*Текст произведения/i);
  let author = '';
  if (authorM) { author = authorM[1].trim(); title = authorM[2].trim(); }
  else title = title.replace(/\.\s*Текст произведения.*$/i, '').trim();
  const h1 = txt.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  if (h1 && decodeEntities(h1[1]).trim()) title = decodeEntities(h1[1]).trim();
  const authorDiv = txt.match(/<div[^>]*class="author"[^>]*>([\s\S]*?)<\/div>/i);
  if (authorDiv && decodeEntities(authorDiv[1]).trim()) author = decodeEntities(authorDiv[1]).trim();
  const pages = new Set();
  const re = /\/text\/(\d+)\/p\.(\d+)\/index\.html/g;
  let m;
  while ((m = re.exec(txt))) {
    if (String(m[1]) === String(id).replace(/[^0-9]/g, '')) pages.add(base + '/p.' + (+m[2]) + '/index.html');
  }
  if (!pages.size) pages.add(base + '/p.1/index.html');
  return { title, author, pages: Array.from(pages).sort((a, b) => pageNum(a) - pageNum(b)) };
}

function pageNum(u) { const m = String(u).match(/\/p\.(\d+)\//); return m ? +m[1] : 0; }

function ilibraryPageText(html) {
  const start = html.indexOf('<div id="text"');
  if (start < 0) return '';
  let seg = html.slice(start);
  const end = seg.indexOf('<div id="bn1"');
  seg = end > 0 ? seg.slice(0, end) : seg.slice(0, 120000);
  seg = seg
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<div[^>]*class="[^"]*thdr[^"]*"[^>]*>[\s\S]*?<\/div>/gi, ' ')
    .replace(/<div[^>]*class="[^"]*author[^"]*"[^>]*>[\s\S]*?<\/div>/gi, ' ')
    .replace(/<div[^>]*class="[^"]*title[^"]*"[^>]*>[\s\S]*?<\/div>/gi, ' ')
    .replace(/<h1[^>]*>[\s\S]*?<\/h1>/gi, ' ');
  seg = seg.replace(/<z[^>]*>/gi, '').replace(/<\/z>/gi, '\n\n');
  seg = seg.replace(/<o[^>]*>[\s\S]*?<\/o>/gi, '');
  seg = seg.replace(/<br\s*\/?>/gi, '\n');
  seg = seg.replace(/<\/(p|div|h[1-6]|blockquote|li)>/gi, '\n\n');
  seg = seg.replace(/<[^>]+>/g, ' ');
  let text = decodeEntities(seg);
  text = text.split('\n').map((l) => l.replace(/[ \t\u00a0]+/g, ' ').trim()).join('\n');
  text = text.replace(/\n{3,}/g, '\n\n').trim();
  return text;
}

function saveBookHtml(id, title, author, text) {
  ensureDir(BOOKS_DIR);
  const file = path.join(BOOKS_DIR, id + '.json');
  fs.writeFileSync(file, JSON.stringify({ id, title, author, text }, null, 0), 'utf8');
  return file;
}

function readBookHtml(id) {
  const file = path.join(BOOKS_DIR, String(id).replace(/[^a-z0-9_-]/gi, '') + '.json');
  if (!fs.existsSync(file)) return null;
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return null; }
}

/* Загрузка с ilibrary: страницы параллельно (по 4), кэш в data/books/<id>.json */
async function fetchIlibraryBook(id, opts) {
  opts = opts || {};
  const toc = await ilibraryToc(id);
  const maxPages = opts.maxPages || 600;
  const pages = toc.pages.slice(0, maxPages);
  const texts = new Array(pages.length);
  const CONC = 4;
  let idx = 0;
  async function worker() {
    while (idx < pages.length) {
      const my = idx++;
      const r = await httpGet(pages[my]);
      if (r.status !== 200) continue;
      texts[my] = ilibraryPageText(decodeBuf(r.buf));
    }
  }
  await Promise.all(Array.from({ length: CONC }, worker));
  const body = texts.filter((t) => t && t.trim()).join('\n\n');
  const title = toc.title || opts.title || ('Книга ' + id);
  const author = opts.author || toc.author || '';
  saveBookHtml('il' + String(id).replace(/[^0-9]/g, ''), title, author, body);
  return { title, author, text: body, pages: pages.length };
}

/* ---------------- Викитека ---------------- */

function wikitextToPlain(wt) {
  let s = String(wt || '');
  // шаблоны: некоторые шаблоны — это служебные плашки, некоторые (эпиграф, стих) — текст
  s = s.replace(/\{\{(?:эпиграф|эпиграф2|стих[^|{}]*)(?:[^{}]|\{[^{}]*\})*\}\}/gi, (m) => {
    // оставляем текстовые части эпиграфа/стиха
    return m.replace(/^[^{]*/, '').replace(/\{\{[^|{}]*\|?/g, '').replace(/\}\}/g, '').replace(/\|/g, '\n');
  });
  s = s.replace(/<ref[^>]*\/>/gi, '').replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '');
  s = s.replace(/\{\{[^{}]*\}\}/g, '');
  s = s.replace(/\{\{[^{}]*\}\}/g, '');
  s = s.replace(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, '$1');
  s = s.replace(/\[(https?:\/\/\S+)\s+([^\]]+)\]/g, '$2');
  s = s.replace(/'{5}|'{4}|'{3}|'{2}/g, '');
  s = s.replace(/^=+\s*(.*?)\s*=+\s*$/gm, (m, t) => '\n\n' + t.toUpperCase() + '\n\n');
  s = s.replace(/^[*#:;]+\s*/gm, '');
  s = s.replace(/<[^>]+>/g, '');
  s = s.replace(/\b__[A-Z]+__\b/g, '');
  // служебный блок «ПРИМЕЧАНИЯ» (сноски/ссылки на другие языки) до следующего заголовка
  // или до конца главы (признак: строка «Глава NN» после блока примечаний)
  s = s.replace(/\n[\n \t]*(?:={2,}\s*)?ПРИМЕЧАНИЯ(?:\s*={2,})?[ \t]*\n[\s\S]*?(?=(?:\n=+\s|\nГлава\s*\d+\s*(?:\n|$)|\n$))/gi, '\n');
  // строки вида «fr:La Fille…», «be:…», «mul:…» — интервики-ссылки
  s = s.replace(/^(?:[a-z]{2,3}:[^\n]*)\n?/gm, '');
  // строка-категория «Глава 01»/«Глава 02» в конце главы — служебный артефакт категории
  s = s.replace(/\n+Глава\s*\d+\s*\n?$/gm, '\n');
  s = decodeEntities(s);
  s = s.replace(/\n{3,}/g, '\n\n');
  return s.trim();
}

/* Книга из Викитеки: страница оглавления -> подстраницы глав */
async function fetchWikisourcePage(page, opts) {
  opts = opts || {};
  const api = 'https://ru.wikisource.org/w/api.php?action=parse&prop=wikitext&format=json&formatversion=2&page=';
  function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
  async function getPage(p) {
    let lastErr = '';
    for (let attempt = 0; attempt < 4; attempt++) {
      const r = await httpGet(api + encodeURIComponent(p));
      if (r.status === 200) {
        let data;
        try { data = JSON.parse(decodeBuf(r.buf)); } catch (e) { throw new Error('Некорректный ответ Викитеки'); }
        if (data.error) throw new Error(data.error.info || 'Ошибка Викитеки');
        return data.parse;
      }
      lastErr = 'Викитека ответила ' + r.status;
      if (r.status === 429 || r.status >= 500) { await sleep(1200 * (attempt + 1)); continue; }
      break;
    }
    throw new Error(lastErr || 'Викитека недоступна');
  }
  const first = await getPage(page);
  let pageText = first.wikitext || '';
  let pageTitle = first.title || page;
  if (/^\s*#\s*(перенаправление|redirect)/i.test(pageText)) {
    const rm = pageText.match(/\[\[([^\]|#]+)/);
    if (rm) {
      const targetTitle = rm[1].trim();
      const again = await getPage(targetTitle);
      pageTitle = again.title || targetTitle;
      pageText = again.wikitext || '';
    }
  }
  // подстраницы: [[/Глава 1]] или [[Полное имя/Глава 1]]
  const linkRe = /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g;
  function collectSubs(text) {
    const out = [];
    let m;
    while ((m = linkRe.exec(text))) {
      const target = m[1].trim();
      if (!target) continue;
      const full = target.charAt(0) === '/' ? pageTitle + target : target;
      if (full.indexOf(pageTitle + '/') === 0 && out.indexOf(full) < 0) out.push(full);
    }
    return out;
  }
  let subs = collectSubs(pageText);
  /* Подстраницы — только «собрания сочинений» (без глав): углубляемся в первое издание */
  if (subs.length) {
    const isVolume = (t) => /(СО\)|Собрание\s+сочинений|том\b|Том\b)/.test(t) && !/(Глава|Часть|ГЛ\.)/i.test(t);
    if (subs.every(isVolume)) {
      const volTitle = subs[0];
      const vol = await getPage(volTitle);
      pageTitle = vol.title || volTitle;
      pageText = vol.wikitext || '';
      subs = collectSubs(pageText);
      if (!subs.length) {
        const inner = subs.slice().concat(collectSubs(pageText));
        subs = inner;
      }
    }
  }
  let bookTitle = pageTitle;
  let author = '';
  const am = pageText.match(/\|\s*(?:автор|АВТОР)\s*=\s*(?:\[\[)?([^\]\n|]+)/i);
  if (am) author = am[1].trim();
  const texts = [];
  if (subs.length) {
    const list = subs.slice(0, 80);
    for (let i = 0; i < list.length; i += 3) {
      const part = list.slice(i, i + 3);
      const chunk = [];
      for (const p of part) {
        try {
          const x = await getPage(p);
          chunk.push(x.wikitext || '');
        } catch (e) { chunk.push(''); }
        await sleep(350);
      }
      chunk.forEach((wt, n) => {
        const subTitle = part[n].split('/').pop();
        if (subTitle && !/^(Глава\s*\d+|Часть\s*\d+|\d+)$/i.test(subTitle)) texts.push('=== ' + subTitle + ' ===\n' + wikitextToPlain(wt));
        else texts.push(wikitextToPlain(wt));
      });
    }
    bookTitle = pageTitle.split('/')[0];
  } else {
    texts.push(wikitextToPlain(pageText));
  }
  const clean = (x) => String(x || '').replace(/^[^:]*:\s*/, '').trim();
  return { title: clean(bookTitle) || page, author: clean(author), text: texts.join('\n\n') };
}

/* ---------------- Произвольный текст ---------------- */

function htmlToText(html) {
  let s = String(html || '')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<nav[\s\S]*?<\/nav>/gi, ' ')
    .replace(/<header[\s\S]*?<\/header>/gi, ' ')
    .replace(/<footer[\s\S]*?<\/footer>/gi, ' ')
    .replace(/<aside[\s\S]*?<\/aside>/gi, ' ')
    .replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, (m, n, t) => '\n\n' + t.replace(/<[^>]+>/g, ' ').trim() + '\n\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<li[^>]*>/gi, '\n• ')
    .replace(/<\/(p|div|h[1-6]|blockquote|li|section|article|tr)>/gi, '\n\n');
  const t = s.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = t ? decodeEntities(t[1]).trim() : '';
  const b = s.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  if (b) s = b[1];
  s = s.replace(/<[^>]+>/g, ' ');
  let text = decodeEntities(s).split('\n').map((l) => l.replace(/[ \t\u00a0]+/g, ' ').trim()).join('\n');
  text = text.replace(/\n{3,}/g, '\n\n').trim();
  return { title, text };
}

/* ---------------- Загруженные файлы: EPUB/TXT ---------------- */

function readZipEntries(buf) {
  // центральный каталог
  if (buf.length < 22) throw new Error('Файл не является ZIP/EPUB');
  const eocdSig = 0x06054b50;
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66000); i--) {
    if (buf.readUInt32LE(i) === eocdSig) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Файл не является ZIP/EPUB');
  const count = buf.readUInt16LE(eocd + 10);
  let off = buf.readUInt32LE(eocd + 16);
  const entries = [];
  for (let n = 0; n < count; n++) {
    if (off + 46 > buf.length || buf.readUInt32LE(off) !== 0x02014b50) break;
    const flags = buf.readUInt16LE(off + 8);
    const method = buf.readUInt16LE(off + 10);
    const compSize = buf.readUInt32LE(off + 20);
    const nameLen = buf.readUInt16LE(off + 28);
    const extraLen = buf.readUInt16LE(off + 30);
    const commentLen = buf.readUInt16LE(off + 32);
    const localOff = buf.readUInt32LE(off + 42);
    let name = buf.slice(off + 46, off + 46 + nameLen).toString(flags & 0x800 ? 'utf8' : 'latin1');
    if (!(flags & 0x800)) {
      // исходное имя могло быть UTF-8 без флага (часто у Calibre/JSZip)
      const asUtf8 = buf.slice(off + 46, off + 46 + nameLen).toString('utf8');
      if (!/\uFFFD/.test(asUtf8)) name = asUtf8;
    }
    name = name.replace(/\\/g, '/');
    entries.push({ name, method, compSize, localOff });
    off += 46 + nameLen + extraLen + commentLen;
  }
  let total = 0;
  return {
    names: entries.map((e) => e.name),
    read(name) {
      const e = entries.find((x) => x.name === name);
      if (!e) return null;
      if (e.localOff + 30 > buf.length) return null;
      const lh = e.localOff;
      const nameLen = buf.readUInt16LE(lh + 26);
      const extraLen = buf.readUInt16LE(lh + 28);
      const start = lh + 30 + nameLen + extraLen;
      const data = buf.slice(start, start + e.compSize);
      let out = null;
      if (e.method === 0) out = data;
      else if (e.method === 8) { try { out = zlib.inflateRawSync(data, { maxOutputLength: 64 * 1024 * 1024 }); } catch (err) { return null; } }
      if (!out) return null;
      total += out.length;
      if (total > 120 * 1024 * 1024) throw new Error('Архив слишком большой после распаковки');
      return out;
    }
  };
}

function parseEpub(buf) {
  const zip = readZipEntries(buf);
  const container = zip.read('META-INF/container.xml');
  let opfPath = '';
  if (container) {
    const m = container.toString('utf8').match(/full-path="([^"]+)"/);
    if (m) opfPath = m[1];
  }
  if (!opfPath) opfPath = zip.names.find((n) => n.toLowerCase().endsWith('.opf')) || '';
  if (!opfPath) throw new Error('В EPUB не найден OPF-файл');
  const opf = zip.read(opfPath);
  if (!opf) throw new Error('Не удалось прочитать OPF');
  const opfTxt = opf.toString('utf8');
  const title = (opfTxt.match(/<dc:title[^>]*>([\s\S]*?)<\/dc:title>/i) || [])[1] || '';
  const author = (opfTxt.match(/<dc:creator[^>]*>([\s\S]*?)<\/dc:creator>/i) || [])[1] || '';
  const baseDir = opfPath.indexOf('/') >= 0 ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : '';
  const manifest = {};
  opfTxt.replace(/<item\b[^>]*>/gi, (tag) => {
    const id = (tag.match(/\bid="([^"]+)"/) || [])[1];
    const href = (tag.match(/\bhref="([^"]+)"/) || [])[1];
    const type = (tag.match(/\bmedia-type="([^"]+)"/) || [])[1] || '';
    if (id && href) manifest[id] = { href, type };
    return '';
  });
  const spine = [];
  opfTxt.replace(/<itemref\b[^>]*>/gi, (tag) => {
    const idref = (tag.match(/\bidref="([^"]+)"/) || [])[1];
    if (idref && manifest[idref]) spine.push(manifest[idref].href);
    return '';
  });
  // если spine пуст — берём все xhtml/html из манифеста
  if (!spine.length) {
    for (const k of Object.keys(manifest)) if (/html|xml/.test(manifest[k].type || '')) spine.push(manifest[k].href);
  }
  let total = 0;
  const texts = [];
  for (const href of spine.slice(0, 400)) {
    if (total > 6 * 1024 * 1024) break;
    let full = (baseDir + href).replace(/\/\.\//g, '/');
    try { full = decodeURIComponent(full); } catch (e) {}
    let f = zip.read(full);
    if (!f) {
      const base = full.split('/').pop();
      const alt = zip.names.find((n) => n.split('/').pop() === base);
      if (alt) f = zip.read(alt);
    }
    if (!f) continue;
    total += f.length;
    const html = decodeBuf(f);
    const bodyM = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
    const t = htmlToText(bodyM ? bodyM[1] : html).text;
    if (t && t.trim()) texts.push(t);
  }
  const clean = (s) => decodeEntities(String(s).replace(/<[^>]+>/g, '')).trim();
  return { title: clean(title), author: clean(author), text: texts.join('\n\n') };
}

module.exports = {
  DATA_DIR, FILES_DIR, BOOKS_DIR, ensureDir, httpGet, decodeBuf, decodeEntities,
  ilibraryToc, ilibraryPageText, fetchIlibraryBook, fetchWikisourcePage, htmlToText, parseEpub, readZipEntries,
  saveBookHtml, readBookHtml, pageNum
};
