/* ============================================================
   Помощник.txt — 3D-проекция круга с эмоциями + маршрутный лист.
   Круг рисуется на 2D-канвасе с 3D-проекцией (перспектива,
   вращение, глубина, свет/тень). Эмоции — параметры 3D-сцены
   (наклон, масштаб, форма рта/бровей, искры, капли пота).
   Маршрутный лист: до нажатия помощник молчит, после нажатия
   по порядку рассказывает о сайте; клик — следующий пункт.
   ============================================================ */
(function () {
  'use strict';

  var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  /* ---------------- Маршрутный лист (порядок обхода сайта) ---------------- */
  var ROUTE = [
    { slug: 'home', title: 'Главная', text: 'Начнём с главной. Здесь крупный заголовок школы и «бровь» — сворачиваемая плашка с фактами: 1960 год, 1–11 классы, адрес. Нажми или наведи на неё — раскроется список.' },
    { slug: '', target: '.quick-links', title: 'Разделы сайта', text: 'Чуть ниже — разбивка всего сайта на разделы: «О школе», «История и люди», «Приём в 1-й класс», «Школьная жизнь», «Образование», «Родителям», «Ученикам», «Сервисы». Карточка подтягивается за курсором.' },
    { slug: 'about', title: 'О школе', text: 'В этом разделе — официальные сведения: структура, документы, образовательные стандарты, материально-техническое обеспечение, финансы и питание. Нажми на карточку — откроется окно с данными с официального сайта.' },
    { slug: 'history', title: 'История и люди', text: 'Летопись с 1960 года, директора, администрация и педагогический состав: 42 карточки сотрудников в трёх группах. У каждой — должность и фото или аватар с инициалами.' },
    { slug: 'admission', title: 'Приём в 1-й класс', text: 'Документы для приёма, график, вакантные места и приём иностранных граждан. Подать заявление можно лично, через МФЦ или Госуслуги.' },
    { slug: 'life', title: 'Школьная жизнь', text: 'Новости, фото и видео школьных праздников, спортивные и волонтёрские события. Свежие новости подгружаются с сервера публикаций.' },
    { slug: 'programs', title: 'Образование и программы', text: 'Профминимум, профильные смены, функциональная грамотность, ВПР, наставничество, олимпиады и профориентация. Клик по карточке открывает пояснение.' },
    { slug: 'parents', title: 'Родителям', text: 'Аккордеоны с памятками для родителей: приём в школу, психологическая помощь, безопасность дорожного движения, налоги и взносы.' },
    { slug: 'students', title: 'Ученикам', text: 'Цифровая библиотека, профориентация, олимпиады, памятки по безопасности и калькулятор баллов ЕГЭ/ОГЭ. Введи баллы по предметам — посчитаю сумму, средний балл и проверю порог.' },
    { slug: 'extra', title: 'Сервисы', text: 'АСУ РСО, противодействие коррупции, школьный театр, спортивный клуб, музей, служба примирения, информационная безопасность и другие сервисы школы.' },
    { slug: 'documents', title: 'Документы', text: 'Устав, лицензия, аккредитация, локальные акты и предписания. Документы можно открыть прямо здесь или на официальном сайте.' },
    { slug: 'contacts', title: 'Контакты', text: 'Адрес: 443105, г. Самара, ул. Майская, 47. Телефон: +7 (846) 933-21-58. Почта: school73-samara@mail.ru и school_73@samara.edu.ru.' },
    { slug: '', target: '#/library', title: 'Онлайн-библиотека', text: 'Новинка: онлайн-библиотека с входом через ВК, школьной литературой и учебниками, заметками, выделениями текста и персональными настройками читалки.' },
    { slug: '', target: '#/forum', title: 'Форум', text: 'Школьный онлайн-форум: темы, ответы, оценка сообщений. Вход через ВК, а у администратора — строка «/suzarux» в адресе для управления модераторами, банами и мутами.' },
    { slug: '', target: '#themeToggle', title: 'Тёмная тема', text: 'Кнопка наверху переключает светлую и тёмную тему. Выбор запоминается в браузере. А ещё на сайте можно нажать Escape — закрыть окно, или свернуть меню на телефоне.' }
  ];

  var FACES = {
    neutral: { mouth: 'smile', brow: 0, mood: 0 },
    happy: { mouth: 'open', brow: -0.15, mood: 1 },
    curious: { mouth: 'smile', brow: 0.1, mood: 0.3, look: 0.55 },
    surprised: { mouth: 'o', brow: -0.3, mood: 0.6, wide: 1.15 },
    sad: { mouth: 'sad', brow: 0.35, mood: -0.8, droop: 1 },
    thinking: { mouth: 'flat', brow: 0.05, mood: -0.1, spinner: 0.8 },
    wink: { mouth: 'open', brow: -0.1, mood: 1, wink: 1 }
  };

  /* ---------------- 3D-круг на canvas ---------------- */
  var renderer = null;
  var lastFace = 'neutral';

  function lerp(a, b, t) { return a + (b - a) * t; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  function buildRenderer(canvas) {
    var css = getComputedStyle(document.documentElement);
    function col(name, fb) { return (css.getPropertyValue(name) || '').trim() || fb; }

    var ctx = canvas.getContext('2d');
    if (!ctx) return null;
    var DPR = Math.min(window.devicePixelRatio || 1, 2);
    var S = 64; // CSS размер круга
    canvas.width = S * DPR;
    canvas.height = S * DPR;
    var mctx = ctx;
    mctx.scale(DPR, DPR);
    function setSize(cssSize) {
      var s = Math.max(24, Math.round(cssSize));
      if (S === s) return;
      S = s;
      canvas.width = S * DPR;
      canvas.height = S * DPR;
      canvas.style.width = S + 'px';
      canvas.style.height = S + 'px';
      mctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    }

    var st = {
      rx: -0.18, ry: 0.2,        // наклон проекции
      trx: -0.18, try_: 0.2,
      spin: 0,                   // непрерывное вращение газа
      scale: 1, tscale: 1,
      px: 0, py: 0,              // параллакс за курсором
      tpx: 0, tpy: 0,
      mood: 0, tmood: 0,
      brow: 0, tbrow: 0,
      look: 0, tlook: 0,
      wide: 1, twide: 1,
      wink: 0, twink: 0,
      mouth: 'smile', tmouth: 'smile',
      spinner: 0, tspinner: 0,
      droop: 0, tdroop: 0,
      puls: 0
    };

    var A = 27;          // радиус круга
    var R = A * 0.17;    // радиус сферы газа

    function P(x, y, z) {
      // поворот вокруг X (rx) и Y (ry)
      var cx = Math.cos(st.rx), sx = Math.sin(st.rx);
      var cy = Math.cos(st.ry), sy = Math.sin(st.ry);
      var y1 = y * cx - z * sx;
      var z1 = y * sx + z * cx;
      var x2 = x * cy + z1 * sy;
      var z2 = -x * sy + z1 * cy;
      var f = 3.4;
      var k = f / (f + z2);
      return { x: x2 * k, y: y1 * k, z: z2, k: k };
    }

    function blobPoint(u, v) {
      // u — угол в плоскости xz, v — угол подъёма
      var cu = Math.cos(u), su = Math.sin(u);
      var cv = Math.cos(v), sv = Math.sin(v);
      var rr = A * 0.55;
      var x = rr * cv * cu;
      var z = rr * cv * su;
      var y = rr * sv;
      // вытянутая «капля» газа
      var blob = 1 + 0.12 * Math.sin(u * 3 + st.spin * 0.6) + 0.08 * Math.cos(v * 2 + st.spin * 0.4);
      return { x: x * blob, y: y * blob, z: z * blob };
    }

    var gas = [];
    var GAS_N = 9;
    for (var i = 0; i < GAS_N; i++) {
      gas.push({
        u: (i / GAS_N) * Math.PI * 2,
        v: Math.sin(i * 1.7) * 0.9,
        size: 0.7 + (i % 3) * 0.22,
        speed: 0.35 + (i % 4) * 0.07
      });
    }

    var sparks = [];
    var SPARK_N = 14;
    for (var k = 0; k < SPARK_N; k++) {
      var a = (k / SPARK_N) * Math.PI * 2;
      sparks.push({ a: a, r: A * (1.08 + (k % 5) * 0.09), s: 0.9 + (k % 3) * 0.5, tw: k * 0.7 });
    }

    function draw(now) {
      var t = now || performance.now();
      var dt = 1 / 60;

      // плавное приближение параметров
      st.rx = lerp(st.rx, st.trx, 0.09);
      st.ry = lerp(st.ry, st.try_, 0.09);
      st.scale = lerp(st.scale, st.tscale, 0.12);
      st.px = lerp(st.px, st.tpx, 0.1);
      st.py = lerp(st.py, st.tpy, 0.1);
      st.mood = lerp(st.mood, st.tmood, 0.1);
      st.brow = lerp(st.brow, st.tbrow, 0.12);
      st.look = lerp(st.look, st.tlook, 0.1);
      st.wide = lerp(st.wide, st.twide, 0.12);
      st.wink = lerp(st.wink, st.twink, 0.15);
      st.spinner = lerp(st.spinner, st.tspinner, 0.08);
      st.droop = lerp(st.droop, st.tdroop, 0.1);
      st.puls += dt;
      if (!reduce) st.spin += 0.006;

      ctx.clearRect(0, 0, S, S);
      ctx.save();
      var k = S / 64;
      ctx.translate(S / 2 + st.px * 4 * k, S / 2 + st.py * 4 * k);
      ctx.scale(k * st.scale, k * st.scale);

      var accent = col('--accent', '#6f9d9d');
      var accentSoft = col('--accent-soft', '#e3efee');
      var accentInk = col('--accent-ink', '#3c6666');

      // тень под диском
      var sh = P(0, A * 1.12, 0);
      var g = ctx.createRadialGradient(sh.x, sh.y, 1, sh.x, sh.y, A * 0.9);
      g.addColorStop(0, 'rgba(40,60,70,0.28)');
      g.addColorStop(1, 'rgba(40,60,70,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(sh.x, sh.y, A * 0.8, A * 0.24, 0, 0, Math.PI * 2);
      ctx.fill();

      // газ внутри круга (3D-точки за и перед)
      for (var pass = 0; pass < 2; pass++) {
        for (var gi = 0; gi < gas.length; gi++) {
          var gp = gas[gi];
          var bp = blobPoint(gp.u + st.spin * gp.speed, gp.v);
          var pp = P(bp.x, bp.y, bp.z);
          var isBack = pp.z < 0;
          if ((pass === 0) !== isBack) continue;
          var rad = Math.max(0.8, R * gp.size * pp.k);
          var gr = ctx.createRadialGradient(pp.x, pp.y, 0, pp.x, pp.y, rad);
          var alpha = (0.22 + 0.16 * pp.k) * (isBack ? 0.55 : 1);
          gr.addColorStop(0, 'rgba(111,157,157,' + alpha.toFixed(3) + ')');
          gr.addColorStop(0.65, 'rgba(140,175,215,' + (alpha * 0.65).toFixed(3) + ')');
          gr.addColorStop(1, 'rgba(140,175,215,0)');
          ctx.fillStyle = gr;
          ctx.beginPath();
          ctx.arc(pp.x, pp.y, rad * 1.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // основа диска: проекция окружности — эллипс с перспективным наклоном
      var tilt = Math.sin(st.rx) * 0.55 + st.py * 0.25;
      var ry = A * (1 - Math.abs(tilt) * 0.35);
      var bodyGrad = ctx.createLinearGradient(-A, -ry, A, ry);
      bodyGrad.addColorStop(0, 'rgba(255,255,255,0.96)');
      bodyGrad.addColorStop(0.5, 'rgba(240,247,246,0.94)');
      bodyGrad.addColorStop(1, 'rgba(214,231,230,0.92)');
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.ellipse(0, 0, A, ry, 0, 0, Math.PI * 2);
      ctx.fill();

      // обод с 3D-краем (тёмная нижняя грань)
      var edgeGrad = ctx.createLinearGradient(0, -ry, 0, ry);
      edgeGrad.addColorStop(0, 'rgba(255,255,255,0.9)');
      edgeGrad.addColorStop(0.55, accent);
      edgeGrad.addColorStop(1, accentInk);
      ctx.strokeStyle = edgeGrad;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(0, 0, A, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(-0.6, -0.6, A - 2.4, ry - 2.4, 0, Math.PI * 1.05, Math.PI * 1.95);
      ctx.stroke();

      // искры-эмоции (только когда счастлив)
      var sparkA = clamp(st.mood, 0, 1);
      if (sparkA > 0.05) {
        for (var si = 0; si < sparks.length; si++) {
          var sp = sparks[si];
          var tw = 0.5 + 0.5 * Math.sin(t * 0.004 + sp.tw);
          var ang = sp.a + Math.sin(t * 0.001 + si) * 0.1;
          var sx = Math.cos(ang) * sp.r;
          var sy = Math.sin(ang) * sp.r * (ry / A) * 1.06;
          var sz = (1.4 + sp.s * 0.5) * tw;
          ctx.fillStyle = 'rgba(255,255,255,' + (0.55 * sparkA * tw).toFixed(3) + ')';
          star(sx, sy, sz * 2.2, sz * 0.8, 4);
          ctx.fillStyle = 'rgba(111,157,157,' + (0.5 * sparkA * tw).toFixed(3) + ')';
          star(sx, sy, sz * 1.2, sz * 0.45, 4);
        }
      }

      // глаза: 3D-смещение за курсором + моргание
      var blinkCycle = (t % 4200) / 4200;
      var blink = blinkCycle > 0.94 ? Math.max(0.15, Math.abs(Math.cos((blinkCycle - 0.94) / 0.06 * Math.PI))) : 1;
      if (reduce) blink = 1;
      var lx = st.look * 2.6 + Math.sin(st.spin * 3.1) * 1.2;
      var ly = -1 - st.brow * 1.5;
      var eyeY = -7 + st.droop * 1.5;
      ctx.fillStyle = accentInk;
      for (var e = 0; e < 2; e++) {
        var ex = e ? 8.6 : -8.6;
        var wW = st.wide * 5.2;
        var wH = 6.4 * blink * (st.wide > 1.05 ? 1.08 : 1);
        ctx.beginPath();
        ctx.ellipse(ex, eyeY, wW, wH, 0, 0, Math.PI * 2);
        ctx.fill();
        // блик
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        ctx.beginPath();
        ctx.arc(ex + lx * 0.5 - 1.6, eyeY + ly - 1.8, 1.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = accentInk;
        if (st.wink > 0.5 && e === 1) {
          // подмигивание: рисуем дужку поверх правого глаза
          ctx.fillStyle = 'rgba(240,247,246,1)';
          ctx.beginPath();
          ctx.ellipse(ex, eyeY, wW + 2, wH + 2, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = accentInk;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.arc(ex, eyeY + 2, 4.4, Math.PI * 1.12, Math.PI * 1.88);
          ctx.stroke();
          ctx.fillStyle = accentInk;
        }
      }

      // брови
      var browY = eyeY - 9.5 - st.brow * 4;
      var browTilt = st.brow * 2.2 + st.droop * 2.4;
      ctx.strokeStyle = accentInk;
      ctx.lineWidth = 2.1;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-13.5, browY - browTilt);
      ctx.quadraticCurveTo(-9.5, browY - 2.2, -5.2, browY + st.brow * 1.2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(13.5, browY - browTilt);
      ctx.quadraticCurveTo(9.5, browY - 2.2, 5.2, browY + st.brow * 1.2);
      ctx.stroke();

      // рот
      var my = 9 + st.droop * 1.2;
      ctx.strokeStyle = accentInk;
      ctx.fillStyle = accentInk;
      ctx.lineWidth = 2.2;
      if (st.mouth === 'open') {
        var ow = 7.6 + st.mood * 0.6, oh = 5.2 + st.mood * 2.2;
        ctx.beginPath();
        ctx.ellipse(0, my, ow, oh, 0, 0, Math.PI * 2);
        ctx.fill();
        // язык-полумесяц
        ctx.fillStyle = 'rgba(255,255,255,0.28)';
        ctx.beginPath();
        ctx.ellipse(0, my + oh * 0.45, ow * 0.6, oh * 0.4, 0, 0, Math.PI);
        ctx.fill();
      } else if (st.mouth === 'o') {
        ctx.beginPath();
        ctx.ellipse(0, my, 3.6, 4.4, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (st.mouth === 'sad') {
        ctx.beginPath();
        ctx.arc(0, my + 5.4, 6.6, Math.PI * 1.18, Math.PI * 1.82);
        ctx.stroke();
      } else if (st.mouth === 'flat') {
        ctx.beginPath();
        ctx.moveTo(-5.5, my);
        ctx.lineTo(5.5, my);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(0, my - 3.6, 6.4 + st.mood * 0.8, Math.PI * 0.2, Math.PI * 0.8);
        ctx.stroke();
      }

      // капля пота (грусть / раздумье)
      if (st.droop > 0.25) {
        ctx.fillStyle = 'rgba(90,148,210,' + (0.75 * st.droop).toFixed(3) + ')';
        ctx.beginPath();
        ctx.moveTo(20, -2);
        ctx.quadraticCurveTo(24, 5, 20, 7.5);
        ctx.quadraticCurveTo(16, 5, 20, -2);
        ctx.fill();
      }

      // раздумье: вращающиеся точки над головой
      if (st.spinner > 0.05) {
        for (var d = 0; d < 3; d++) {
          var dh = d * 2.2;
          var dy = -A - 4 - Math.sin(t * 0.004 * 2 + dh) * (2.6 * st.spinner);
          ctx.fillStyle = 'rgba(111,157,157,' + (0.85 * st.spinner).toFixed(3) + ')';
          ctx.beginPath();
          ctx.arc(-7.5 + d * 7.5, dy, 2.1, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // блик-линза
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.ellipse(-A * 0.36, -ry * 0.45, A * 0.34, ry * 0.22, -0.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    function star(x, y, r1, r2, n) {
      ctx.beginPath();
      for (var i = 0; i < n * 2; i++) {
        var rr = i % 2 === 0 ? r1 : r2;
        var a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2 + st.spin * 2;
        var px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    }

    var raf = 0;
    var running = true;
    function loop(now) {
      if (!running) return;
      draw(now);
      raf = requestAnimationFrame(loop);
    }
    if (!reduce) raf = requestAnimationFrame(loop);
    else draw(0);

    return {
      canvas: canvas,
      setFace: function (name) {
        var f = FACES[name] || FACES.neutral;
        st.tmouth = f.mouth; st.tbrow = f.brow; st.tmood = f.mood || 0;
        st.tlook = f.look || 0; st.twide = f.wide || 1; st.twink = f.wink || 0;
        st.tspinner = f.spinner || 0; st.tdroop = f.droop || 0;
        st.trx = -0.18 + (f.brow || 0) * 0.3;
      },
      setMood: function (m) { st.tmood = m; },
      setSize: setSize,
      setPos: function (x, y) { st.tpx = x || 0; st.tpy = y || 0; },
      setPointer: function (dx, dy) { st.tpx = clamp(dx || 0, -1, 1); st.tpy = clamp(dy || 0, -1, 1); },
      pulse: function () {
        st.puls = 0;
        st.tscale = 1.16;
        st.trx = -0.42; st.try_ = 0.5;
        setTimeout(function () { st.tscale = 1; st.trx = -0.18; st.try_ = 0.2; }, 260);
      },
      lookAt: function (dx, dy) {
        st.tpx += clamp(dx || 0, -0.25, 0.25);
        st.tpy += clamp(dy || 0, -0.25, 0.25);
      },
      stop: function () { running = false; cancelAnimationFrame(raf); }
    };
  }

  /* ---------------- UI помощника ---------------- */
  var bubble, textEl, charEl, titleEl, assistantEl, faceEl, titleTextEl;
  var current = null;   // текущий пункт маршрутного листа
  var started = false;
  var hideTimer = 0;
  var typingEl = null;

  function setExpanded(on) {
    if (charEl) charEl.classList.toggle('is-expanded', !!on);
    if (assistantEl) assistantEl.classList.toggle('is-expanded', !!on);
    if (bubble) bubble.classList.toggle('is-expanded', !!on);
    if (renderer && renderer.setSize) renderer.setSize(on ? 96 : 64);
    var cvEl = charEl && charEl.querySelector('.assistant-canvas');
    if (cvEl && cvEl.style) cvEl.style.opacity = on ? '1' : '.35';
    if (faceEl) { faceEl.style.opacity = on ? '0' : '.92'; faceEl.style.display = on ? 'none' : ''; }
  }

  function show(title, text, face) {
    if (typingEl && typingEl._timer) clearInterval(typingEl._timer);
    if (renderer) renderer.setFace(face || 'neutral');
    if (titleEl) titleEl.textContent = '> ПОМОЩНИК.TXT';
    textEl.innerHTML = '<span class="bubble-tag">' + (title || '') + '</span> <span class="bubble-type"></span>';
    typingEl = textEl.querySelector('.bubble-type');
    bubble.classList.add('visible', 'is-expanded');
    setExpanded(true);
    typeText(text);
    if (renderer && renderer.setFace) {
      renderer.setFace(face || 'happy');
      setTimeout(function () {
        if (bubble && bubble.classList.contains('visible')) renderer.setFace('happy');
      }, 1200);
    }
  }

  function typeText(text) {
    if (!typingEl) return;
    if (reduce) { typingEl.textContent = text; return; }
    var i = 0;
    typingEl.textContent = '';
    var timer = setInterval(function () {
      if (!typingEl) { clearInterval(timer); return; }
      i += 2;
      typingEl.textContent = text.slice(0, i);
      if (i >= text.length) clearInterval(timer);
    }, 18);
    typingEl._timer = timer;
  }

  function hide() {
    /* сообщение остаётся до следующего нажатия на помощника */
  }

  function goTo(item) {
    // навигация: маршрут #/slug (как у роутера сайта)
    if (!item) return;
    var face = null;
    if (item.slug) {
      if (location.hash !== '#/' + item.slug) {
        location.hash = '#/' + item.slug;
        face = 'surprised'; // эмоция при переходе
      }
    } else if (item.target) {
      if (item.target.indexOf('#/') === 0) {
        if (location.hash !== item.target) {
          location.hash = item.target;
          face = 'surprised';
        }
      } else {
        var el = document.querySelector(item.target);
        if (el) {
          el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
          face = 'curious';
        }
      }
    }
    // временно показать эмоцию перехода, затем вернуть обычную (если она не «думает»)
    if (face && renderer) {
      renderer.setFace(face);
      setTimeout(function () { if (bubble && bubble.classList.contains('visible')) renderer.setFace('happy'); }, 750);
    }
  }

  function nextStep() {
    if (!started) { started = true; current = -1; }
    if (current == null) current = -1;
    current++;
    if (current >= ROUTE.length) {
      show('Маршрут пройден', 'Вот и всё! Маршрут закончен. Нажми на меня ещё раз — начну с начала.', 'happy');
      current = -1;
      return;
    }
    var item = ROUTE[current];
    goTo(item);
    show(item.title, item.text, current === 0 ? 'wink' : (item.slug === 'students' ? 'thinking' : 'happy'));
    hide();
  }

  function init() {
    assistantEl = document.getElementById('assistant');
    bubble = document.getElementById('assistantBubble');
    textEl = document.getElementById('assistantText');
    charEl = document.getElementById('assistantChar');
    titleEl = bubble ? bubble.querySelector('.bubble-title') : null;
    if (!bubble || !textEl || !charEl) return;
    if (titleEl) titleEl.textContent = '> ПОМОЩНИК.TXT';
    titleTextEl = titleEl ? titleEl.firstChild : null;

    // 3D-канвас + старое текстовое лицо >_ (возвращаем старый стиль)
    var cv = document.createElement('canvas');
    cv.className = 'assistant-canvas';
    cv.setAttribute('aria-hidden', 'true');
    faceEl = document.createElement('span');
    faceEl.className = 'assistant-face';
    faceEl.id = 'assistantFace';
    faceEl.textContent = '>_';
    charEl.innerHTML = '';
    charEl.appendChild(cv);
    charEl.appendChild(faceEl);
    renderer = buildRenderer(cv);
    if (cv && cv.style) { cv.style.opacity = '.35'; }

    // молчим до первого клика: никаких всплывающих сообщений и автопоказа
    if (renderer) renderer.setFace('neutral');

    function onClick(e) {
      e.preventDefault();
      if (renderer) renderer.pulse();
      nextStep();
    }
    charEl.addEventListener('click', onClick);
    charEl.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(e); }
    });

    // параллакс 3D-круга за курсором
    document.addEventListener('pointermove', function (e) {
      if (!renderer || e.pointerType === 'touch') return;
      var r = charEl.getBoundingClientRect();
      var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      var dx = clamp((e.clientX - cx) / 220, -1, 1);
      var dy = clamp((e.clientY - cy) / 220, -1, 1);
      if (renderer.setPointer) renderer.setPointer(dx, dy);
    }, { passive: true });

    // эмоции реагируют на наведение на ключевые зоны страницы
    var busyFace = null;
    document.addEventListener('pointerover', function (e) {
      if (!renderer || e.pointerType === 'touch') return;
      var t = e.target;
      if (!t || !t.closest) return;
      var face = null;
      if (t.closest('a, button, .card, .tile, .nav-links a, [data-open-book], .forum-topic')) face = 'curious';
      else if (t.closest('input, textarea, select')) face = 'thinking';
      if (face && face !== busyFace) {
        busyFace = face;
        renderer.setFace(face);
      }
    }, { passive: true });
    document.addEventListener('pointerout', function (e) {
      if (!renderer || e.pointerType === 'touch') return;
      var t = e.target;
      if (!t || !t.closest) return;
      if (t.closest('a, button, .card, .tile, .nav-links a, [data-open-book], .forum-topic, input, textarea, select')) {
        if (busyFace) { busyFace = null; renderer.setFace('neutral'); }
      }
    }, { passive: true });

    // убрать старый текстовый помощник, если он ещё живой
    if (window.__assistantLegacy) window.__assistantLegacy = false;
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.__assistant3d = { ROUTE: ROUTE, nextStep: nextStep };
})();
