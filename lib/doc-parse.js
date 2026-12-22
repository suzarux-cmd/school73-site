/* ============================================================
   Извлечение текста из загруженных документов (без внешних
   зависимостей там, где это возможно):
     - txt / md / csv / json / xml / html / htm   — декодирование (UTF-8/CP1251/…);
     - rtf                                        — разбор RTF-групп (\'hh, \uN, \par);
     - pdf                                        — pdfjs-dist (если установлен),
                                                    иначе — простой сканер потоков;
     - docx / xlsx / pptx / odt / epub / fb2      — ZIP + XML (zlib.inflateRawSync);
     - doc (старый бинарный Word)                 — «strings» + эвристика по UTF-16LE;
     - zip / fb2.zip / epub, картинки             — без текста (файл сохраняется как есть);
     - zip-бомбы ограничены: макс. размер распаковки 120 МБ, макс. файлов 3000.
   результат: { text, pages, title?, author?, note? }
   ============================================================ */
'use strict';

const path = require('path');
const zlib = require('zlib');
const booksFetch = require('./doc-utils.js');

const MAX_UNZIP = 120 * 1024 * 1024;
const MAX_FILES = 3000;
const MAX_TEXT = 8 * 1024 * 1024; // символов

/* Типы, которые принимаются к загрузке */
const ALLOWED_EXTS = [
  '.pdf', '.docx', '.doc', '.txt', '.md', '.rtf', '.epub', '.fb2', '.html', '.htm',
  '.odt', '.xlsx', '.xls', '.csv', '.pptx', '.ppt', '.zip', '.png', '.jpg', '.jpeg', '.webp', '.gif'
];
const BLOCKED_EXTS = [
  '.exe', '.com', '.bat', '.cmd', '.msi', '.scr', '.pif', '.ps1', '.vbs', '.vbe', '.js', '.mjs', '.cjs',
  '.jse', '.wsf', '.wsh', '.hta', '.dll', '.sys', '.jar', '.sh', '.py', '.php', '.cgi', '.pl', '.rb',
  '.reg', '.lnk', '.url', '.application', '.appref-ms'
];

const MIME_BY_EXT = {
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.doc': 'application/msword',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.rtf': 'application/rtf',
  '.epub': 'application/epub+zip',
  '.fb2': 'application/x-fictionbook+xml',
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.odt': 'application/vnd.oasis.opendocument.text',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.xls': 'application/vnd.ms-excel',
  '.csv': 'text/csv; charset=utf-8',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.zip': 'application/zip',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif'
};

const TEXT_EXTS = ['.txt', '.md', '.csv', '.html', '.htm', '.xml', '.json', '.log', '.fb2'];
const IMAGE_EXTS = ['.png', '.jpg', '.jpeg', '.webp', '.gif'];

function isAllowedExt(ext) {
  ext = String(ext || '').toLowerCase();
  return ALLOWED_EXTS.includes(ext) && !BLOCKED_EXTS.includes(ext);
}

function mimeForExt(ext) {
  return MIME_BY_EXT[String(ext || '').toLowerCase()] || 'application/octet-stream';
}

/* ---------------- общие утилиты текста ---------------- */

function normText(s) {
  return String(s || '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u00AD]/g, '')
    .replace(/\u00A0/g, ' ')
    .split('\n').map((l) => l.replace(/[ \t]+/g, ' ').trim()).join('\n')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim();
}

function clampText(s) {
  s = String(s || '');
  return s.length > MAX_TEXT ? s.slice(0, MAX_TEXT) : s;
}

function pagesOf(text, per) {
  return Math.max(1, Math.ceil(String(text || '').length / (per || 1800)));
}

function decodeSmartLatin1(buf) {
  const utf = buf.toString('utf8');
  const bad = (utf.match(/\uFFFD/g) || []).length;
  if (bad > Math.max(2, utf.length * 0.002)) return buf.toString('latin1');
  return utf;
}

/* ---------------- RTF ---------------- */

function rtfToText(rtf) {
  const s = String(rtf || '');
  const cpMatch = s.match(/\\ansicpg(\d+)/);
  const cp = cpMatch && Number(cpMatch[1]) === 1251 ? 'windows-1251' : 'windows-1252';
  let out = '';
  const bytes = [];
  const flushBytes = () => {
    if (!bytes.length) return;
    try { out += new TextDecoder(cp).decode(Uint8Array.from(bytes)); } catch (e) { out += String.fromCharCode.apply(null, bytes); }
    bytes.length = 0;
  };
  let i = 0;
  let stack = [];
  let skip = false; // внутри групп-метаданных ({\*\...} и т.п.)
  let skipDepth = 0;
  let ucSkip = 1; // число символов после \uN для пропуска
  let pendingSkip = 0;
  const appendText = (t) => {
    if (skip) return;
    if (pendingSkip > 0) {
      const n = Math.min(pendingSkip, t.length);
      t = t.slice(n);
      pendingSkip -= n;
    }
    if (t) out += t;
  };
  while (i < s.length) {
    const c = s[i];
    if (c === '{') {
      flushBytes();
      stack.push({ skip, skipDepth, ucSkip });
      i++;
      if (s.slice(i, i + 3) === '\\*' ) { skip = true; skipDepth = stack.length; i += 2; }
      continue;
    }
    if (c === '}') {
      flushBytes();
      const st = stack.pop();
      if (st) { skip = st.skip; skipDepth = st.skipDepth; ucSkip = st.ucSkip; }
      i++;
      continue;
    }
    if (c === '\\') {
      const n = s[i + 1];
      if (!n) break;
      if (n === "'") {
        const h = s.slice(i + 2, i + 4);
        const v = parseInt(h, 16);
        i += 4;
        if (!isNaN(v) && !skip) {
          if (pendingSkip > 0) { pendingSkip--; continue; }
          bytes.push(v);
        }
        continue;
      }
      if (n === '\\' || n === '{' || n === '}') { flushBytes(); appendText(n); i += 2; continue; }
      if (n === '~') { flushBytes(); appendText(' '); i += 2; continue; }
      if (n === '-') { flushBytes(); i += 2; continue; }
      if (n === '_') { flushBytes(); appendText('-'); i += 2; continue; }
      if (n === '*') { skip = true; skipDepth = stack.length; i += 2; continue; }
      if (n === '\n' || n === '\r') { flushBytes(); appendText('\n'); i += 2; continue; }
      // управляющее слово
      let m = /^\\([a-zA-Z]+)(-?\d+)? ?/.exec(s.slice(i));
      if (m) {
        flushBytes();
        const word = m[1];
        const num = m[2] != null ? Number(m[2]) : null;
        i += m[0].length;
        if (word === 'par' || word === 'line') { appendText('\n'); }
        else if (word === 'tab') { appendText('\t'); }
        else if (word === 'u' && num != null) {
          appendText(String.fromCharCode(num < 0 ? num + 65536 : num));
          pendingSkip = ucSkip;
        } else if (word === 'uc' && num != null) { ucSkip = num; }
        else if (word === 'pard' || word === 'plain') { /* ignore */ }
        else if (word === 'fonttbl' || word === 'colortbl' || word === 'stylesheet' || word === 'info' || word === 'pict' || word === 'object' || word === 'header' || word === 'footer' || word === 'footnote' || word === 'listtext' || word === 'fldinst') {
          // пропускаем содержимое группы до закрытия
          skip = true; skipDepth = stack.length + 1;
        }
        continue;
      }
      // прочие управляющие символы
      i += 2;
      continue;
    }
    if (c === '\r' || c === '\n') { i++; continue; }
    flushBytes();
    appendText(c);
    i++;
  }
  flushBytes();
  return normText(out);
}

/* ---------------- HTML → текст (эвристика основного блока) ---------------- */

function stripTagsToText(html) {
  let s = String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<nav[\s\S]*?<\/nav>/gi, ' ')
    .replace(/<header[\s\S]*?<\/header>/gi, ' ')
    .replace(/<footer[\s\S]*?<\/footer>/gi, ' ')
    .replace(/<aside[\s\S]*?<\/aside>/gi, ' ')
    .replace(/<figure[\s\S]*?<\/figure>/gi, ' ')
    .replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, (m, n, t) => '\n\n' + t.replace(/<[^>]+>/g, ' ').trim() + '\n\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<li[^>]*>/gi, '\n• ')
    .replace(/<\/(p|div|li|tr|blockquote|section|article|h[1-6]|td|th)>/gi, '\n');
  s = s.replace(/<[^>]+>/g, ' ');
  return normText(booksFetch.decodeEntities(s));
}

function htmlMainText(html) {
  const src = String(html || '');
  const t = src.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = t ? booksFetch.decodeEntities(t[1]).trim() : '';
  const candidates = [];
  // <article>
  const artRe = /<article\b[^>]*>([\s\S]*?)<\/article>/gi;
  let m;
  while ((m = artRe.exec(src))) candidates.push(m[1]);
  // <main>
  const mainM = src.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  if (mainM) candidates.push(mainM[1]);
  // MediaWiki: mw-parser-output
  const mwM = src.match(/<div[^>]*class="[^"]*mw-parser-output[^"]*"[^>]*>([\s\S]*?)(?:<div class="printfooter"|<!--\s*$)/i);
  if (mwM) candidates.push(mwM[1]);
  // body
  const bodyM = src.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
  if (bodyM) candidates.push(bodyM[1]);
  if (!candidates.length) candidates.push(src);
  let best = '';
  for (const c of candidates) {
    const txt = stripTagsToText(c);
    if (txt.length > best.length) best = txt;
  }
  return { title, text: best };
}

function htmlDecode(buf) {
  const txt = booksFetch.decodeBuf(buf);
  return htmlMainText(txt);
}

/* ---------------- ZIP (shared) ---------------- */

function decodeZipName(buf, flags, rawStart, rawLen, extraStart, extraLen, isUtf8) {
  // имя из локального/центрального заголовка; учитываем Info-ZIP Unicode Path (0x7075)
  let name = buf.slice(rawStart, rawStart + rawLen).toString('utf8');
  // not utf8 flag → попробуем cp866/cp1251, если имя выглядит битым
  if (!isUtf8 && /\uFFFD/.test(name)) {
    try {
      const alt = new TextDecoder('cp866').decode(buf.slice(rawStart, rawStart + rawLen));
      if (!/\uFFFD/.test(alt)) name = alt;
    } catch (e) {}
  }
  let extraOff = extraStart, extraEnd = extraStart + extraLen;
  let p = extraOff;
  while (p + 4 <= extraEnd) {
    if (p + 4 > buf.length) break;
    const id = (buf[p + 1] << 8) | buf[p];
    const len = (buf[p + 3] << 8) | buf[p + 2];
    if (id === 0x7075 && p + 4 + len <= extraEnd && len >= 5) {
      try { name = buf.slice(p + 9, p + 4 + len).toString('utf8'); } catch (e) {}
      break;
    }
    p += 4 + len;
  }
  return name.replace(/\\/g, '/');
}

/* Свой читатель ZIP: имена читаются из центрального каталога (работает и для
   документов, собранных zip-библиотеками без UTF-8 флага). Ограничение
   суммарного распаковываемого объёма защищает от zip-бомб. */
function openZip(buf) {
  if (buf.length < 22) throw new Error('Файл не является ZIP/EPUB');
  const eocdSig = 0x06054b50;
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66000); i--) {
    if (buf.readUInt32LE(i) === eocdSig) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Файл не является ZIP/EPUB');
  const count = Math.min(buf.readUInt16LE(eocd + 10), MAX_FILES);
  let off = buf.readUInt32LE(eocd + 16);
  const entries = new Map();
  for (let n = 0; n < count; n++) {
    if (off + 46 > buf.length || buf.readUInt32LE(off) !== 0x02014b50) break;
    const flags = buf.readUInt16LE(off + 8);
    const method = buf.readUInt16LE(off + 10);
    const compSize = buf.readUInt32LE(off + 20);
    const uncompSize = buf.readUInt32LE(off + 24);
    const nameLen = buf.readUInt16LE(off + 28);
    const extraLen = buf.readUInt16LE(off + 30);
    const commentLen = buf.readUInt16LE(off + 32);
    const localOff = buf.readUInt32LE(off + 42);
    const name = decodeZipName(buf, flags, off + 46, nameLen, off + 46 + nameLen, extraLen, !!(flags & 0x800));
    entries.set(name, { name, method, compSize, uncompSize, localOff, flags });
    off += 46 + nameLen + extraLen + commentLen;
  }
  const names = Array.from(entries.keys());
  let totalOut = 0;
  return {
    names,
    has: (name) => entries.has(name),
    read(name) {
      const e = entries.get(name);
      if (!e) return null;
      const lh = e.localOff;
      if (lh + 30 > buf.length) return null;
      const nameLen = buf.readUInt16LE(lh + 26);
      const extraLen = buf.readUInt16LE(lh + 28);
      const start = lh + 30 + nameLen + extraLen;
      const data = buf.slice(start, start + e.compSize);
      let out;
      if (e.method === 0) out = data;
      else if (e.method === 8) {
        try { out = zlib.inflateRawSync(data, { maxOutputLength: 64 * 1024 * 1024 }); } catch (err) { return null; }
      } else return null;
      totalOut += out.length;
      if (totalOut > MAX_UNZIP) throw new Error('Архив слишком большой после распаковки');
      return out;
    }
  };
}

function zipReadText(zip, name, maxBytes) {
  const b = zip.read(name);
  if (!b) return '';
  const lim = maxBytes || (4 * 1024 * 1024);
  const s = b.length > lim ? b.slice(0, lim).toString('utf8') : b.toString('utf8');
  return s.replace(/^\uFEFF/, '');
}

function xmlDecode(s) {
  return booksFetch.decodeEntities(String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1'));
}

function xmlText(fragment) {
  // <w:t ...>текст</w:t> / <a:t> / <text:p>
  const parts = [];
  const re = /<[a-zA-Z0-9]+:?t\b[^>]*>([\s\S]*?)<\/[a-zA-Z0-9]+:?t>/g;
  let m;
  while ((m = re.exec(fragment))) parts.push(xmlDecode(m[1]));
  return parts.join('');
}

/* ---------------- DOCX ---------------- */

function parseDocx(buf) {
  const zip = openZip(buf);
  const doc = zipReadText(zip, 'word/document.xml');
  if (!doc) throw new Error('В DOCX не найден word/document.xml');
  const title = (zipReadText(zip, 'docProps/core.xml', 20000).match(/<dc:title[^>]*>([\s\S]*?)<\/dc:title>/i) || [])[1] || '';
  const author = (zipReadText(zip, 'docProps/core.xml', 20000).match(/<dc:creator[^>]*>([\s\S]*?)<\/dc:creator>/i) || [])[1] || '';
  const paras = [];
  const pRe = /<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g;
  let m;
  while ((m = pRe.exec(doc))) {
    const inner = m[1];
    // текст абзаца: w:t + табы/переносы
    let t = '';
    const re2 = /<w:(t|tab|br|cr)\b[^>]*?(?:\/>|>([\s\S]*?)<\/w:\1>)/g;
    let m2;
    while ((m2 = re2.exec(inner))) {
      if (m2[1] === 't') t += xmlDecode(m2[2] || '');
      else if (m2[1] === 'tab') t += '\t';
      else t += '\n';
    }
    paras.push(t);
  }
  const headersFooters = [];
  for (const name of zip.names) {
    if (/^word\/(header|footer)\d*\.xml$/.test(name)) {
      const x = zipReadText(zip, name, 200000);
      const ts = [];
      x.replace(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g, (mm, tt) => { ts.push(xmlDecode(tt)); return ''; });
      if (ts.join('').trim()) headersFooters.push(ts.join(' '));
    }
  }
  const notes = zipReadText(zip, 'word/footnotes.xml', 500000);
  let footnoteText = '';
  if (notes) {
    const arr = [];
    notes.replace(/<w:footnote\b[^>]*>([\s\S]*?)<\/w:footnote>/g, (mm, tt) => { const s = xmlText(tt); if (s) arr.push(s); return ''; });
    footnoteText = arr.join('\n');
  }
  let text = paras.join('\n');
  if (headersFooters.length) text = text + '\n\n' + headersFooters.join('\n');
  if (footnoteText) text = text + '\n\n' + footnoteText;
  text = normText(text);
  return { text: clampText(text), pages: pagesOf(text), title: xmlDecode(title).trim(), author: xmlDecode(author).trim() };
}

/* ---------------- XLSX ---------------- */

function parseXlsx(buf) {
  const zip = openZip(buf);
  const shared = [];
  const ss = zipReadText(zip, 'xl/sharedStrings.xml', 8 * 1024 * 1024);
  if (ss) {
    const re = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
    let m;
    while ((m = re.exec(ss))) {
      const ts = [];
      const r2 = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
      let m2;
      while ((m2 = r2.exec(m[1]))) ts.push(xmlDecode(m2[1]));
      shared.push(ts.join(''));
    }
  }
  const wb = zipReadText(zip, 'xl/workbook.xml', 2 * 1024 * 1024);
  const sheetNames = [];
  if (wb) wb.replace(/<sheet\b[^>]*\bname="([^"]*)"[^>]*>/g, (m, n) => { sheetNames.push(xmlDecode(n)); return ''; });
  const sheetFiles = zip.names.filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort((a, b) => {
    const na = Number((a.match(/sheet(\d+)/) || [])[1] || 0), nb = Number((b.match(/sheet(\d+)/) || [])[1] || 0);
    return na - nb;
  });
  const out = [];
  const maxSheets = Math.min(sheetFiles.length, 40);
  for (let si = 0; si < maxSheets; si++) {
    const xml = zipReadText(zip, sheetFiles[si], 8 * 1024 * 1024);
    if (!xml) continue;
    const rows = [];
    const rowRe = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
    let rm;
    while ((rm = rowRe.exec(xml))) {
      if (rows.length >= 4000) break;
      const cells = [];
      const cRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
      let cm;
      while ((cm = cRe.exec(rm[1]))) {
        const attrs = cm[1] || '';
        const inner = cm[2] || '';
        const type = (attrs.match(/\bt="([^"]+)"/) || [])[1] || '';
        let val = '';
        if (type === 'inlineStr') val = xmlText(inner);
        else {
          const v = (inner.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
          if (v != null) {
            if (type === 's') val = shared[Number(v)] != null ? shared[Number(v)] : '';
            else val = xmlDecode(v);
          } else if (type === 'str') val = xmlDecode((inner.match(/<t\b[^>]*>([\s\S]*?)<\/t>/) || [])[1] || '');
        }
        cells.push(val.replace(/\s+/g, ' ').trim());
      }
      while (cells.length && !cells[cells.length - 1]) cells.pop();
      if (cells.length) rows.push(cells.join('\t'));
    }
    if (rows.length) {
      const nm = sheetNames[si] || ('Лист ' + (si + 1));
      out.push('=== ' + nm + ' ===\n' + rows.join('\n'));
    }
  }
  if (!out.length) {
    // возможно, старый формат или пустой xlsx — попробуем прочитать как zip строки
    const junk = [];
    for (const n of zip.names.slice(0, 30)) {
      const b = zip.read(n);
      if (!b) continue;
      const s = b.toString('utf8').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      if (s) junk.push(s.slice(0, 2000));
    }
    if (junk.length) out.push(junk.join('\n'));
  }
  const text = normText(out.join('\n\n'));
  return { text: clampText(text), pages: pagesOf(text) };
}

/* ---------------- PPTX ---------------- */

function parsePptx(buf) {
  const zip = openZip(buf);
  const slides = zip.names.filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => {
    const na = Number((a.match(/slide(\d+)/) || [])[1] || 0), nb = Number((b.match(/slide(\d+)/) || [])[1] || 0);
    return na - nb;
  });
  if (!slides.length) throw new Error('В PPTX не найдены слайды');
  const out = [];
  for (const name of slides.slice(0, 200)) {
    const xml = zipReadText(zip, name, 2 * 1024 * 1024);
    if (!xml) continue;
    const paras = [];
    const pRe = /<a:p\b[^>]*>([\s\S]*?)<\/a:p>/g;
    let m;
    while ((m = pRe.exec(xml))) {
      const t = xmlText(m[1]);
      if (t.trim()) paras.push(t.trim());
    }
    if (!paras.length) continue;
    const num = Number((name.match(/slide(\d+)/) || [])[1] || out.length + 1);
    out.push('--- Слайд ' + num + ' ---\n' + paras.join('\n'));
  }
  let notes = [];
  for (const name of zip.names.filter((n) => /^ppt\/notesSlides\/notesSlide\d+\.xml$/.test(n)).sort()) {
    const xml = zipReadText(zip, name, 500000);
    const paras = [];
    let m; const pRe = /<a:p\b[^>]*>([\s\S]*?)<\/a:p>/g;
    while ((m = pRe.exec(xml))) { const t = xmlText(m[1]); if (t.trim()) paras.push(t.trim()); }
    if (paras.length) notes.push(paras.join('\n'));
  }
  let text = out.join('\n\n');
  if (notes.length) text += '\n\n=== Заметки к слайдам ===\n' + notes.join('\n');
  text = normText(text);
  return { text: clampText(text), pages: slides.length || pagesOf(text) };
}

/* ---------------- ODT ---------------- */

function parseOdt(buf) {
  const zip = openZip(buf);
  const content = zipReadText(zip, 'content.xml', 8 * 1024 * 1024);
  if (!content) throw new Error('В ODT не найден content.xml');
  const meta = zipReadText(zip, 'meta.xml', 20000);
  const title = (meta.match(/<dc:title[^>]*>([\s\S]*?)<\/dc:title>/i) || [])[1] || '';
  const author = (meta.match(/<dc:creator[^>]*>([\s\S]*?)<\/dc:creator>/i) || [])[1] || '';
  const paras = [];
  const pRe = /<text:(p|h)\b[^>]*>([\s\S]*?)<\/text:\1>/g;
  let m;
  while ((m = pRe.exec(content))) {
    const inner = m[2]
      .replace(/<text:tab[^>]*\/>/g, '\t')
      .replace(/<text:s[^>]*\/>/g, ' ')
      .replace(/<text:line-break[^>]*\/>/g, '\n')
      .replace(/<text:note\b[\s\S]*?<\/text:note>/g, '')
      .replace(/<[^>]+>/g, '');
    paras.push(xmlDecode(inner));
  }
  const text = normText(paras.join('\n'));
  return { text: clampText(text), pages: pagesOf(text), title: xmlDecode(title).trim(), author: xmlDecode(author).trim() };
}

/* ---------------- FB2 ---------------- */

function fb2Author(block) {
  if (!block) return '';
  const parts = [];
  const m1 = block.match(/<first-name[^>]*>([\s\S]*?)<\/first-name>/i); if (m1) parts.push(xmlDecode(m1[1]).trim());
  const m2 = block.match(/<middle-name[^>]*>([\s\S]*?)<\/middle-name>/i); if (m2 && xmlDecode(m2[1]).trim()) parts.push(xmlDecode(m2[1]).trim());
  const m3 = block.match(/<last-name[^>]*>([\s\S]*?)<\/last-name>/i); if (m3) parts.push(xmlDecode(m3[1]).trim());
  const nm = parts.filter(Boolean);
  if (nm.length >= 2) return nm[nm.length - 1] + ' ' + nm.slice(0, -1).map((x) => x[0] + '.').join(' ');
  return nm.join(' ');
}

function parseFb2Text(xml) {
  const src = String(xml || '');
  const title = xmlDecode((src.match(/<book-title[^>]*>([\s\S]*?)<\/book-title>/i) || [])[1] || '').trim();
  const authorBlock = (src.match(/<author>([\s\S]*?)<\/author>/i) || [])[1] || '';
  const author = fb2Author(authorBlock) || xmlDecode(authorBlock.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
  let body = src;
  const bodies = [];
  const bRe = /<body\b[^>]*>([\s\S]*?)<\/body>/gi;
  let m;
  while ((m = bRe.exec(src))) bodies.push(m[1]);
  if (bodies.length) body = bodies.join('\n');
  body = body
    .replace(/<binary\b[\s\S]*?<\/binary>/gi, ' ')
    .replace(/<section\b[^>]*>/gi, '\n\n')
    .replace(/<title\b[^>]*>([\s\S]*?)<\/title>/gi, (mm, t) => '\n\n' + t.replace(/<[^>]+>/g, ' ').trim() + '\n\n')
    .replace(/<subtitle\b[^>]*>([\s\S]*?)<\/subtitle>/gi, (mm, t) => '\n' + t.replace(/<[^>]+>/g, ' ').trim() + '\n')
    .replace(/<p\b[^>]*>([\s\S]*?)<\/p>/gi, (mm, t) => t.replace(/<[^>]+>/g, ' ') + '\n')
    .replace(/<poem\b[^>]*>/gi, '\n').replace(/<v\b[^>]*>([\s\S]*?)<\/v>/gi, (mm, t) => t + '\n')
    .replace(/<epigraph\b[^>]*>([\s\S]*?)<\/epigraph>/gi, (mm, t) => '\n' + t.replace(/<[^>]+>/g, ' ') + '\n')
    .replace(/<[^>]+>/g, ' ');
  const text = normText(xmlDecode(body));
  return { text: clampText(text), pages: pagesOf(text), title, author };
}

function parseFb2(buf) {
  // .fb2.zip: внутри zip лежит .fb2
  if (buf.length > 4 && buf[0] === 0x50 && buf[1] === 0x4B) {
    const zip = openZip(buf);
    const name = zip.names.find((n) => /\.fb2$/i.test(n)) || zip.names.find((n) => /\.xml$|\.txt$/i.test(n));
    if (!name) throw new Error('В архиве FB2 не найден файл .fb2');
    const b = zip.read(name);
    return parseFb2Text(booksFetch.decodeBuf(b));
  }
  return parseFb2Text(booksFetch.decodeBuf(buf));
}

/* ---------------- DOC (старый бинарный Word) ---------------- */

function extractStrings(buf, minLen) {
  // печатаемые ASCII/CP1251 последовательности
  const out = [];
  let cur = [];
  for (let i = 0; i < buf.length; i++) {
    const c = buf[i];
    if ((c >= 0x20 && c < 0x7F) || c === 0x09) cur.push(c);
    else if (c >= 0xC0) cur.push(c);
    else {
      if (cur.length >= (minLen || 4)) out.push(Buffer.from(cur).toString('latin1'));
      cur = [];
    }
  }
  if (cur.length >= (minLen || 4)) out.push(Buffer.from(cur).toString('latin1'));
  return out;
}

function extractUtf16Strings(buf, minLen) {
  const out = [];
  const dec = (bytes) => {
    const s = Buffer.from(bytes).toString('utf16le');
    return s;
  };
  let cur = [];
  for (let i = 0; i + 1 < buf.length; i += 2) {
    const c = buf.readUInt16LE(i);
    const ok = (c >= 0x20 && c < 0x7F) || c === 0x09 || (c >= 0x0400 && c <= 0x04FF) || c === 0x2014 || c === 0x2013 || c === 0xAB || c === 0xBB || c === 0x2026 || c === 0xA0;
    if (ok) cur.push(c);
    else {
      if (cur.length >= (minLen || 4)) out.push(String.fromCharCode.apply(null, cur));
      cur = [];
    }
  }
  if (cur.length >= (minLen || 4)) out.push(String.fromCharCode.apply(null, cur));
  return out;
}

function parseDoc(buf) {
  // эвристика: FIB Word — сначала попробуем строки UTF-16LE, затем 8-битные
  const ascii = extractStrings(buf, 5).map((s) => s.replace(/[\xC0-\xFF]/g, (ch) => {
    try { return new TextDecoder('windows-1251').decode(Buffer.from([ch.charCodeAt(0)])); } catch (e) { return ' '; }
  }));
  const wide = extractUtf16Strings(buf, 5);
  const pick = (arr) => arr.filter((s) => /[a-zA-Zа-яА-Я]{3,}/.test(s) && !/^(Word|Microsoft|Normal|Times New Roman|Calibri|Arial|Hyperlink|Default Paragraph Font|Body Text|Title|Heading)/i.test(s));
  const candidates = pick(wide).length > pick(ascii).length ? pick(wide) : pick(ascii);
  // убираем дубли подряд
  const lines = [];
  for (const l of candidates) {
    const t = l.replace(/\s+/g, ' ').trim();
    if (t && lines[lines.length - 1] !== t) lines.push(t);
  }
  const text = normText(lines.join('\n'));
  let note = '';
  if (text.length < 40) note = 'Текст из старого формата .doc извлечь не удалось — файл сохранён, его можно открыть в Word/LibreOffice.';
  return { text: clampText(text), pages: pagesOf(text), note };
}

/* ---------------- PDF ---------------- */

let pdfjsPromise = null;
function loadPdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      try {
        if (!globalThis.DOMMatrix) {
          globalThis.DOMMatrix = class DOMMatrix {
            constructor(init) {
              const a = Array.isArray(init) ? init : (init && init.a != null ? [init.a, init.b, init.c, init.d, init.e, init.f] : [1, 0, 0, 1, 0, 0]);
              this.a = a[0] || 0; this.b = a[1] || 0; this.c = a[2] || 0; this.d = a[3] || 0; this.e = a[4] || 0; this.f = a[5] || 0;
            }
            multiply() { return this; } translate() { return this; } scale() { return this; } invertSelf() { return this; }
            transformPoint(p) { return p; }
          };
        }
        if (!globalThis.Path2D) globalThis.Path2D = class Path2D { constructor() {} };
        if (!globalThis.ImageData) globalThis.ImageData = class ImageData { constructor() {} };
        const origWarn = console.warn;
        console.warn = function () { const a = arguments[0]; if (typeof a === 'string' && /napi-rs\/canvas|polyfill/.test(a)) return; return origWarn.apply(console, arguments); };
        const mod = await import('pdfjs-dist/legacy/build/pdf.mjs');
        return mod || null;
      } catch (e) {
        return null;
      }
    })();
  }
  return pdfjsPromise;
}

function pdfFallbackText(buf) {
  // без pdfjs: сканируем несжатые потоковые секции ...stream...endstream
  const out = [];
  const raw = buf.toString('latin1');
  const re = /stream\r?\n([\s\S]*?)endstream/g;
  let m;
  while ((m = re.exec(raw))) {
    const head = raw.slice(Math.max(0, m.index - 400), m.index);
    let s = m[1];
    if (/FlateDecode/.test(head)) {
      try { s = zlib.inflateSync(Buffer.from(m[1], 'latin1'), { maxOutputLength: 16 * 1024 * 1024 }).toString('latin1'); } catch (e) { continue; }
    }
    if (!/BT\b/.test(s)) continue;
    const chunks = [];
    const strRe = /\((?:\\.|[^\\()])*\)/g;
    let sm;
    // Tj / TJ / ' / "
    const ops = s.split(/\bET\b/);
    for (const op of ops) {
      if (!/BT\b/.test(op)) continue;
      let line = '';
      let tm;
      strRe.lastIndex = 0;
      while ((tm = strRe.exec(op))) {
        let val = tm[0].slice(1, -1)
          .replace(/\\([nrtbf])/g, (x, ch) => ({ n: '\n', r: '\r', t: '\t', b: ' ', f: ' ' }[ch] || ch))
          .replace(/\\([0-7]{1,3})/g, (x, o) => String.fromCharCode(parseInt(o, 8)))
          .replace(/\\\r?\n/g, '')
          .replace(/\\(.)/g, '$1');
        if (val.length) line += val;
        // сопоставляем оператор после строки
        const rest = op.slice(tm.index + tm[0].length, tm.index + tm[0].length + 12);
        if (/^\s*(Tj|Td|TD|T\*|T['"])/.test(rest) || /^\s*\]\s*TJ/.test(rest)) line += '\n';
      }
      if (line.trim()) chunks.push(line.trim());
      if (chunks.length) out.push(chunks.join(''));
    }
  }
  if (!out.length) return '';
  // Попытка интерпретировать как UTF-8 → CP1251
  const rawText = out.join('\n');
  try {
    const u = Buffer.from(rawText, 'latin1');
    const utf = new TextDecoder('utf-8', { fatal: false }).decode(u);
    const bad = (utf.match(/\uFFFD/g) || []).length;
    return bad < utf.length * 0.05 ? utf : new TextDecoder('windows-1251').decode(u);
  } catch (e) { return rawText; }
}

async function pdfjsText(buf) {
  const pdfjs = await loadPdfjs();
  if (!pdfjs) return null;
  const data = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  const doc = await pdfjs.getDocument({ data, useSystemFonts: false, isEvalSupported: false, disableFontFace: true, verbosity: 0, useWorkerFetch: false }).promise;
  const num = doc.numPages;
  const texts = [];
  const maxPages = Math.min(num, 3000);
  for (let p = 1; p <= maxPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent({ disableCombineTextItems: false, includeMarkedContent: false });
    let line = '';
    let prevY = null;
    for (const it of tc.items) {
      if (typeof it.str !== 'string') continue;
      const y = it.transform ? it.transform[5] : null;
      if (prevY != null && y != null && Math.abs(y - prevY) > 2 && line && !/\n$/.test(line)) line += '\n';
      line += it.str + (it.hasEOL ? '\n' : '');
      if (it.hasEOL) prevY = null; else prevY = y;
    }
    texts.push(line);
    try { page.cleanup(); } catch (e) {}
    await new Promise((r) => setImmediate(r));
  }
  try { await doc.destroy(); } catch (e) {}
  return { text: normText(texts.join('\n\n')), pages: num };
}

async function parsePdf(buf) {
  let res = null;
  try { res = await pdfjsText(buf); } catch (e) { res = null; }
  if (!res || !res.text || res.text.length < 20) {
    // fallback: жёсткий скан
    const fb = normText(pdfFallbackText(buf));
    if (fb.length > (res && res.text ? res.text.length : 0)) {
      res = { text: clampText(fb), pages: (res && res.pages) || Math.max(1, Math.ceil(fb.length / 1800)) };
      res.note = 'Текст извлечён упрощённым способом';
    }
  }
  if (!res) res = { text: '', pages: 0 };
  if (res.text) res.pages = res.pages || pagesOf(res.text);
  if (!res.text || res.text.length < 30) {
    res.note = 'PDF без текстового слоя (скан). Открывается во встроенном просмотрщике.';
    res.text = '';
  }
  return { text: res.text || '', pages: res.pages || 0, note: res.note || '' };
}

/* ---------------- ZIP-архив: пытаемся вытащить текст из вложенного документа ---------------- */

async function parseZip(buf) {
  const zip = openZip(buf);
  const names = zip.names;
  const target = names.find((n) => /\.(txt|md|html?|fb2|docx|pdf|rtf|odt|epub)$/i.test(n));
  if (!target) return { text: '', pages: 0, note: 'Архив сохранён как есть — скачайте и распакуйте.' };
  const sub = zip.read(target);
  if (!sub) return { text: '', pages: 0 };
  const ext = path.extname(target).toLowerCase();
  const r = await parseByExt(sub, ext);
  if (r.text || r.note) r.note = (r.note ? r.note + ' ' : '') + 'Текст взят из файла «' + target + '» в архиве.';
  return r;
}

/* ---------------- Точка входа ---------------- */

async function parseByExt(buf, ext) {
  ext = String(ext || '').toLowerCase();
  if (ext === '.txt' || ext === '.md' || ext === '.csv') {
    const t = normText(buf.toString('utf8').replace(/^\uFEFF/, '').replace(/\uFFFD/g, ''));
    // если UTF-8 «кривой» и похоже на cp1251
    let text = t;
    const badUtf = (buf.toString('utf8').match(/\uFFFD/g) || []).length;
    if (badUtf > 3 && badUtf > buf.length * 0.01) {
      try { text = normText(new TextDecoder('windows-1251').decode(buf)); } catch (e) {}
    }
    return { text: clampText(text), pages: pagesOf(text) };
  }
  if (ext === '.html' || ext === '.htm') {
    const r = htmlDecode(buf);
    const text = clampText(r.text);
    return { text, pages: pagesOf(text), title: r.title || '', author: '' };
  }
  if (ext === '.rtf') {
    const text = clampText(rtfToText(buf.toString('latin1')));
    return { text, pages: pagesOf(text) };
  }
  if (ext === '.docx') return parseDocx(buf);
  if (ext === '.xlsx') return parseXlsx(buf);
  if (ext === '.pptx') return parsePptx(buf);
  if (ext === '.odt') return parseOdt(buf);
  if (ext === '.epub') {
    const r = booksFetch.parseEpub(buf);
    const text = clampText(normText(r.text));
    return { text, pages: pagesOf(text), title: r.title || '', author: r.author || '' };
  }
  if (ext === '.fb2') return parseFb2(buf);
  if (ext === '.doc') return parseDoc(buf);
  if (ext === '.pdf') return parsePdf(buf);
  if (ext === '.zip') return parseZip(buf);
  if (ext === '.xls' || ext === '.ppt') {
    const r = parseDoc(buf);
    r.note = r.note || 'Старый бинарный формат — текст извлечён по строкам.';
    return r;
  }
  if (IMAGE_EXTS.includes(ext)) return { text: '', pages: 0, note: 'Изображение сохранено как файл.' };
  return { text: '', pages: 0, note: '' };
}

async function extractDocument(buf, ext, opts) {
  opts = opts || {};
  ext = String(ext || '').toLowerCase();
  const res = await parseByExt(buf, ext);
  let note = res.note || '';
  let text = res.text || '';
  if (!text && opts.tryRawText !== false && ['.doc', '.xls', '.ppt', '.docx', '.xlsx', '.pptx', '.pdf', '.odt', '.epub', '.rtf', '.fb2', '.zip'].includes(ext)) {
    // последняя попытка: если файл на самом деле текст/HTML
    const head = buf.slice(0, 2000).toString('latin1');
    if (/^%PDF/.test(head) || /^\xD0\xCF\x11\xE0/.test(head) || /^PK\u0003\u0004/.test(head)) {
      // бинарные сигнатуры — ничего не делаем
    } else if (/<html|<!doctype html/i.test(head)) {
      const r = htmlDecode(buf); text = clampText(r.text);
    } else {
      const s = normText(buf.toString('utf8')); if (s.length > 40) text = clampText(s);
    }
  }
  return { text, pages: res.pages || pagesOf(text), title: res.title || '', author: res.author || '', note };
}

module.exports = {
  ALLOWED_EXTS, BLOCKED_EXTS, TEXT_EXTS, IMAGE_EXTS, MIME_BY_EXT,
  isAllowedExt, mimeForExt, extractDocument, htmlMainText, rtfToText,
  parseDocx, parseXlsx, parsePptx, parseOdt, parseFb2, parseFb2Text, parseDoc, parsePdf, normText, pagesOf, xmlText
};
