/* ============================================================
   Вспомогательные функции для разбора файлов (декодирование,
   HTML → текст, ZIP/EPUB). Раньше жили в books-fetch.js.
   ============================================================ */
'use strict';

const zlib = require('zlib');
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

module.exports = { decodeBuf, decodeEntities, htmlToText, readZipEntries, parseEpub };
