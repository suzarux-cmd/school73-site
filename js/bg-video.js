/* js/bg-video.js — фоновое видео под тему сайта.
   Светлая тема: assets/video/light-bg.mp4 (сиренево-голубые блики).
   Тёмная тема:  assets/video/dark-bg.mp4 (чёрный фон, фиолетово-синие пятна).
   Слой .bg-video лежит под контентом; скрипт только подменяет источник при смене
   data-theme (main.js / admin.js / motion.js) и не вмешивается в остальную логику.
   При prefers-reduced-motion видео не загружается: фоном служит статичный постер. */
(function () {
  'use strict';

  var wrap = document.querySelector('.bg-video');
  if (!wrap) return;
  var video = wrap.querySelector('video');
  if (!video) return;

  var SRC = { light: 'assets/video/light-bg.mp4', dark: 'assets/video/dark-bg.mp4' };
  var POSTER = { light: 'assets/img/bg-light-poster.jpg', dark: 'assets/img/bg-dark-poster.jpg' };
  var current = null;
  var reduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

  function theme() {
    return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  }

  function apply() {
    var th = theme();
    if (th === current) return;
    current = th;
    video.setAttribute('poster', POSTER[th]);
    if (reduce && reduce.matches) {
      /* Без анимации: видео скрыто стилями (.bg-video video { display: none }),
         фоном остаётся постер из .bg-video в official.css. */
      try { video.pause(); } catch (e) {}
      video.removeAttribute('src');
      return;
    }
    video.muted = true;
    video.defaultMuted = true;
    video.setAttribute('muted', '');
    video.loop = true;
    video.playsInline = true;
    if (video.getAttribute('src') !== SRC[th]) video.src = SRC[th];
    var p = video.play();
    if (p && typeof p.catch === 'function') p.catch(function () {});
  }

  /* Управляем воспроизведением сами: звук всегда выключен, видео зациклено. */
  video.removeAttribute('autoplay');

  var mo = new MutationObserver(apply);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  if (reduce && reduce.addEventListener) reduce.addEventListener('change', apply);
  else if (reduce && reduce.addListener) reduce.addListener(apply);

  document.addEventListener('visibilitychange', function () {
    if (!current || (reduce && reduce.matches)) return;
    if (document.hidden) { try { video.pause(); } catch (e) {} }
    else { var p = video.play(); if (p && typeof p.catch === 'function') p.catch(function () {}); }
  });

  apply();
})();
