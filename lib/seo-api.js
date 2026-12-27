/* ============================================================
   SEO-файлы (фича 32): robots.txt, sitemap.xml, JSON-LD
   Страницы сайта — SPA-разделы по адресам /#/slug, поэтому в
   sitemap попадает главный URL с перечислением разделов в комментарии
   и все отдельные HTML-страницы (library.html, forum.html).
   ============================================================ */
'use strict';

/* Адрес официального сайта школы — единый источник в news-parser.js. */
const { SITE } = require('./news-parser.js');

const SITEMAP_EXTRA = [
  { loc: SITE + '/library.html', priority: '0.6' },
  { loc: SITE + '/forum.html', priority: '0.6' }
];

function robotsTxt() {
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /admin.html',
    'Disallow: /api/',
    'Disallow: /data/',
    'Disallow: /scripts/',
    'Disallow: /node_modules/',
    '',
    'Sitemap: ' + SITE + '/sitemap.xml',
    ''
  ].join('\n');
}

function sitemapXml(pages) {
  const today = new Date().toISOString().slice(0, 10);
  const urls = [];
  urls.push('  <url>\n    <loc>' + SITE + '/</loc>\n    <lastmod>' + today + '</lastmod>\n' +
    '    <changefreq>weekly</changefreq>\n    <priority>1.0</priority>\n  </url>');
  (pages || []).forEach((p) => {
    if (!p || !p.slug || !p.title) return;
    urls.push('  <url>\n    <loc>' + SITE + '/#/' + p.slug + '</loc>\n    <lastmod>' + today + '</lastmod>\n' +
      '    <changefreq>monthly</changefreq>\n    <priority>' + (p.slug === 'home' ? '1.0' : '0.7') + '</priority>\n  </url>');
  });
  SITEMAP_EXTRA.forEach((e) => {
    urls.push('  <url>\n    <loc>' + e.loc + '</loc>\n    <lastmod>' + today + '</lastmod>\n' +
      '    <changefreq>weekly</changefreq>\n    <priority>' + e.priority + '</priority>\n  </url>');
  });
  return '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls.join('\n') + '\n</urlset>\n';
}

module.exports = { robotsTxt, sitemapXml, SITE };
