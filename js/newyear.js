/* ============================================================
   НОВОГОДНЯЯ АТМОСФЕРА — скрипт декора (подключается к css/newyear.css)
   Создаёт: снежинки, звёзды, гирлянду под шапкой и ёлку в углу.
   Отключается удалением <link css/newyear.css> и <script js/newyear.js>.
   ============================================================ */
(function () {
  /* Новогодний слой включается только вместе с css/newyear.css:
     уберите <link rel="stylesheet" href="css/newyear.css"> из index.html —
     и снег, гирлянда, ёлка и звёзды исчезнут вместе с праздничным стилем. */
  if (!document.querySelector('link[rel="stylesheet"][href*="newyear"]')) return;

  var reduce = false;
  try { reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}

  function rnd(a, b) { return a + Math.random() * (b - a); }

  function buildFx() {
    if (document.getElementById('newyearFx')) return;
    var fx = document.createElement('div');
    fx.id = 'newyearFx';
    fx.setAttribute('aria-hidden', 'true');
    document.body.appendChild(fx);

    var w = window.innerWidth || 1280;
    var h = window.innerHeight || 800;
    var isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    var snowCount = Math.max(14, Math.min(46, Math.round(w / 34)));
    var flakeCount = Math.max(4, Math.min(12, Math.round(w / 160)));

    var i, el, s;
    for (i = 0; i < snowCount; i++) {
      el = document.createElement('span');
      el.className = 'ny-snow';
      s = rnd(2, 5.5);
      el.style.left = rnd(0, 100) + 'vw';
      el.style.width = s + 'px';
      el.style.height = s + 'px';
      el.style.opacity = rnd(0.35, 0.9);
      el.style.setProperty('--drift', rnd(-60, 60) + 'px');
      el.style.setProperty('--spin', rnd(-360, 360) + 'deg');
      el.style.animationDuration = rnd(9, 24) + 's';
      el.style.animationDelay = rnd(0, 14) + 's';
      fx.appendChild(el);
    }
    for (i = 0; i < flakeCount; i++) {
      el = document.createElement('span');
      el.className = 'ny-flake';
      el.textContent = '\u2744';
      el.style.left = rnd(0, 100) + 'vw';
      el.style.fontSize = rnd(14, 30) + 'px';
      el.style.setProperty('--drift', rnd(-80, 80) + 'px');
      el.style.setProperty('--spin', rnd(-180, 180) + 'deg');
      el.style.animationDuration = rnd(16, 34) + 's';
      el.style.animationDelay = rnd(0, 18) + 's';
      fx.appendChild(el);
    }
    var stars = Math.max(10, Math.min(28, Math.round(w / 70)));
    for (i = 0; i < stars; i++) {
      el = document.createElement('span');
      el.className = 'ny-star';
      el.style.left = rnd(0, 100) + 'vw';
      el.style.top = rnd(0, 100) + 'vh';
      el.style.animationDelay = rnd(0, 4) + 's';
      el.style.opacity = isDark ? rnd(0.4, 0.9) : rnd(0.2, 0.5);
      fx.appendChild(el);
    }

    // гирлянда под шапкой
    if (!document.querySelector('.ny-garland')) {
      var gar = document.createElement('div');
      gar.className = 'ny-garland';
      gar.setAttribute('aria-hidden', 'true');
      gar.innerHTML = garlandSvg();
      document.body.appendChild(gar);
      var nav = document.getElementById('siteNav');
      var place = function () { if (nav) gar.style.top = (nav.offsetHeight + 2) + 'px'; };
      place();
      window.addEventListener('resize', place, { passive: true });
    }
    // ёлка в углу
    if (!document.querySelector('.ny-tree')) {
      var tree = document.createElement('div');
      tree.className = 'ny-tree';
      tree.setAttribute('aria-hidden', 'true');
      tree.innerHTML = treeSvg();
      document.body.appendChild(tree);
    }
  }

  function garlandSvg() {
    var colors = ['#e9c46a', '#8fb4e6', '#f4a6a6', '#9fe0c0', '#fff4d6'];
    var parts = [];
    var n = 27;
    for (var i = 0; i < n; i++) {
      var x = (i + 0.5) / n * 1600;
      var y = 24 + Math.sin(i / n * Math.PI * 6) * 10 + 14;
      var c = colors[i % colors.length];
      parts.push('<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="4.6" fill="' + c + '" opacity="0.95" class="bulb" style="animation:nyBulb ' + (1.6 + (i % 5) * 0.35) + 's ease-in-out ' + (i * 0.12) + 's infinite"/>');
    }
    return '<svg viewBox="0 0 1600 54" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">' +
      '<path d="M0 26 Q 100 46 200 28 T 400 28 T 600 28 T 800 28 T 1000 28 T 1200 28 T 1400 28 T 1600 26" fill="none" stroke="rgba(111,151,201,0.55)" stroke-width="2"/>' +
      parts.join('') + '</svg>';
  }

  function treeSvg() {
    return '<svg viewBox="0 0 54 78" xmlns="http://www.w3.org/2000/svg">' +
      '<g class="star"><path d="M27 3l2.6 6.2 6.7.5-5.1 4.3 1.6 6.5L27 17l-5.8 3.5 1.6-6.5-5.1-4.3 6.7-.5z" fill="#e9c46a"/></g>' +
      '<path d="M27 16 L38 42 L30 42 L42 66 L12 66 L24 42 L16 42 Z" fill="#4a86c8"/>' +
      '<path d="M27 16 L38 42 L30 42 L42 66 L27 66 Z" fill="#3a72b0" opacity=".55"/>' +
      '<rect x="24" y="66" width="6" height="9" rx="2" fill="#8a6a3f"/>' +
      '<circle cx="27" cy="26" r="2.2" fill="#e9c46a"/><circle cx="22" cy="38" r="2" fill="#f4a6a6"/>' +
      '<circle cx="32" cy="50" r="2.2" fill="#e9c46a"/><circle cx="19" cy="60" r="2" fill="#9fe0c0"/>' +
      '<circle cx="34" cy="62" r="2" fill="#fff4d6"/>' +
      '</svg>';
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', buildFx);
  else buildFx();

  // пересчёт при смене темы/размера не нужен — снежинки живут в vh/vw
  window.__newyear = { active: true };
})();
