/* ============================================================
   Парсер новостей официального сайта https://school73.minobr63.ru/ (WordPress).
   Используется сервером для ленты «свежих новостей» (/api/official-news).
   Работает на встроенных модулях Node (fetch доступен в Node 18+).
   ============================================================ */
'use strict';

const SITE = 'https://school73.minobr63.ru';

function stripTags(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&laquo;/gi, '«').replace(/&raquo;/gi, '»').replace(/&mdash;/gi, '—')
    .replace(/&ndash;/gi, '–').replace(/&hellip;/gi, '…').replace(/&quot;/gi, '"')
    .replace(/&#039;|&apos;/gi, "'").replace(/&amp;/gi, '&')
    .replace(/&#(\d+);/g, (m, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchOfficialNews(limit) {
  limit = limit || 30;
  const res = await fetch(SITE + '/news/', {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; School73SiteBot/1.0)' },
    signal: AbortSignal.timeout(15000)
  });
  if (!res.ok) throw new Error('Сайт школы ответил ' + res.status);
  const html = await res.text();
  const items = [];
  const seen = new Set();

  function normDate(s) {
    const m = String(s || '').match(/(\d{2})\.(\d{2})\.(\d{4})/);
    return m ? m[3] + '-' + m[2] + '-' + m[1] : '';
  }

  // 1) Goodwork-тема официального сайта: блоки .gdlr-core-blog-grid
  const gridRe = /<div class="gdlr-core-blog-grid\b[\s\S]*?(?=<div class="gdlr-core-item-list|<div class="gdlr-core-blog-grid\b|$)/gi;
  const grids = html.match(gridRe) || [];
  for (const grid of grids) {
    const titleM = grid.match(/<h[1-4][^>]*class="[^"]*gdlr-core-blog-title[^"]*"[^>]*>\s*<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
    if (!titleM) continue;
    const title = stripTags(titleM[2]);
    if (!title) continue;
    let url = titleM[1];
    if (url.charAt(0) === '/') url = SITE + url;
    const dateM = grid.match(/class="[^"]*gdlr-core-blog-info-date[^"]*"[\s\S]*?<a[^>]*>([^<]+)<\/a>/i);
    const date = normDate(dateM ? dateM[1] : '');
    const contM = grid.match(/<div class="gdlr-core-blog-content"[^>]*>([\s\S]*?)<div class="clear"><\/div>/i);
    const excerpt = contM ? stripTags(contM[1]).slice(0, 300) : '';
    const imgM = grid.match(/<img[^>]+src="([^"]+)"/i);
    const image = imgM ? imgM[1] : '';
    if (seen.has(url)) continue;
    seen.add(url);
    items.push({ title: title.slice(0, 200), excerpt, date, image, url });
    if (items.length >= limit) break;
  }

  // 2) Если лента не найдена, разбираем список ссылок на записи /news/<slug>/
  if (!items.length) {
    const re = /<a[^>]+href="(https?:\/\/school73\.minobr63\.ru\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
    let m;
    while ((m = re.exec(html))) {
      const title = stripTags(m[2]);
      const url = m[1];
      if (title.length < 12 || seen.has(url)) continue;
      if (!/\/news\/|\/\d{4}\/\d{2}\//.test(url)) continue;
      seen.add(url);
      items.push({ title: title.slice(0, 200), excerpt: '', date: '', image: '', url });
      if (items.length >= limit) break;
    }
  }

  return items.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
}

module.exports = { fetchOfficialNews, stripTags, SITE };
