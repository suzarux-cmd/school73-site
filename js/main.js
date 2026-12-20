/* МБОУ «Школа №73» — скрипты объединённого сайта.
   Одна страница (index.html) с маршрутами #/...: каждая «страница» — блок
   .page[data-page]. Реальный Liquid Glass (backdrop-filter + SVG-рефракция по карте смещений),
   появление элементов через Motion, тема, сворачиваемая навигация, аккордеоны. */
(function () {
    'use strict';

    var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var M = window.Motion || null;
    var LG = window.LiquidGlassEngine || null;

    function $(sel, ctx) { return (ctx || document).querySelector(sel); }
    function $$(sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); }

    /* ============================================================
       Тема
       ============================================================ */
    var STORAGE_KEY = 'school73-theme';

    function isDarkTheme() {
        return document.documentElement.getAttribute('data-theme') === 'dark';
    }

    function applyTheme(theme) {
        var root = document.documentElement;
        if (theme === 'dark') root.setAttribute('data-theme', 'dark');
        else root.removeAttribute('data-theme');
        updateGlassForTheme(theme);
        var btn = document.getElementById('themeToggle');
        if (btn) {
            btn.setAttribute('aria-pressed', theme === 'dark' ? 'true' : 'false');
            btn.title = theme === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему';
        }
        syncBgVideos();
    }

    function initTheme() {
        var saved = null;
        try { saved = window.localStorage.getItem(STORAGE_KEY); } catch (e) {}
        var prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
        applyTheme(saved || (prefersDark ? 'dark' : 'light'));

        var btn = document.getElementById('themeToggle');
        if (btn) {
            btn.addEventListener('click', function () {
                var next = isDarkTheme() ? 'light' : 'dark';
                try { window.localStorage.setItem(STORAGE_KEY, next); } catch (e) {}
                applyTheme(next);
                if (M && !reduce) {
                    btn.classList.remove('is-spinning');
                    void btn.offsetWidth;
                    btn.classList.add('is-spinning');
                    window.setTimeout(function () { btn.classList.remove('is-spinning'); }, 750);
                }
            });
        }
    }

    /* ============================================================
       Фоновые видео: ребёнок + абстракция, свои варианты под тему
       ============================================================ */
    var BG_SRC = {
        'child-light': {
            light: 'assets/video/children-dusk.mp4',
            dark: 'assets/video/children-dusk.mp4'
        },
        'light-circles.mp4': {
            light: '',
            dark: ''
        }
    };

    function syncBgVideos() {
        var videos = $$('.bg-video');
        var dark = isDarkTheme();
        videos.forEach(function (v) {
            v.muted = true;
            v.setAttribute('muted', '');
            v.loop = true;
            v.setAttribute('loop', '');
            v.setAttribute('playsinline', '');
            var key = v.dataset.bg || '';
            var map = BG_SRC[key] || { light: key, dark: key };
            var src = dark ? map.dark : map.light;
            var alt = dark ? map.light : map.dark;
            if (!src) { v.removeAttribute('src'); v.style.display = 'none'; return; }
            /* Фоновое видео (с filter: blur(...) transform: scale) в Chromium даёт
               чёрные полосы на страницах с длинным контентом. Под градиентным
               фоном .bg-stack вид остаётся чистым. */
            v.removeAttribute('src');
            v.style.display = 'none';
        });
    }

    function initBgVideos() {
        var videos = $$('.bg-video');
        if (!videos.length) return;
        syncBgVideos();
        videos.forEach(function (v) {
            v.addEventListener('canplay', function () { v.classList.add('is-ready'); });
        });
    }

    /* ============================================================
       Liquid Glass: линза на весь элемент стекла.

       Слой .lg-refract лежит под содержимым, получает
       backdrop-filter (фон размывается и растушёвывается контуром
       стекла), а SVG-фильтр (filter) применяется ПОСЛЕ него и
       преломляет уже размытый фон по карте смещений: у краёв
       смещение сильное (линза), в центре — нулевое, плюс
       хроматическая кайма и блик.
       ============================================================ */
    var glassReady = true;
    var glassSE = (typeof CSS !== 'undefined' && CSS.supports) ? CSS.supports('filter', 'url(#x)') : false;

    /* геометрия краёв: 0 — в центре элемента, 1 — на краю */
    /* фон под стеклом подбирается под тему: тёмный/светлый + прозрачность */
    var GLASS_THEME = {
        dark: { fill: 'rgba(22,26,38,0.42)', blur: 11, sat: 1.35, rim: 'rgba(255,255,255,0.16)', edge: 'rgba(255,255,255,0.26)', edgeDark: 'rgba(0,0,0,0.35)' },
        light: { fill: 'rgba(255,255,255,0.10)', blur: 9, sat: 1.35, rim: 'rgba(255,255,255,0.26)', edge: 'rgba(255,255,255,0.75)', edgeDark: 'rgba(40,50,70,0.14)' }
    };

    function updateGlassForTheme(themeName) {
        var t = GLASS_THEME[themeName === 'dark' ? 'dark' : 'light'];
        var nav = document.querySelector('#siteNav .nav-container');
        if (nav) {
            nav.style.background = t.fill;
            nav.style.webkitBackdropFilter = 'blur(' + t.blur + 'px) saturate(' + t.sat + ')';
            nav.style.backdropFilter = 'blur(' + t.blur + 'px) saturate(' + t.sat + ')';
        }
    }

    function edgeField(dx, dy, halfW, halfH, depth, radius) {
        var ix = Math.max(0, halfW - depth);
        var iy = Math.max(0, halfH - depth);
        var rr = Math.max(0, Math.min(radius, ix, iy));
        var ax = Math.max(Math.abs(dx) - ix, 0);
        var ay = Math.max(Math.abs(dy) - iy, 0);
        var d = Math.sqrt(ax * ax + ay * ay) + Math.max(Math.abs(dx) - halfW, Math.abs(dy) - halfH);
        var x = d - rr;
        return x > 0 ? 1 : Math.sqrt(x * x) / depth;
    }

    /* карта смещений: R — сдвиг по X, G — сдвиг по Y, B — маска края (для блика) */
    function buildDispMap(w, h, depth, radius) {
        var q = 256;
        var c = document.createElement('canvas');
        c.width = q; c.height = q;
        var ctx = c.getContext('2d');
        var img = ctx.createImageData(q, q);
        var data = img.data;
        var halfW = w / 2, halfH = h / 2;
        var clampR = Math.min(radius, halfW, halfH);
        for (var y = 0; y < q; y++) {
            var dy = ((y + 0.5) / q * 2 - 1) * halfH;
            for (var x = 0; x < q; x++) {
                var dx = ((x + 0.5) / q * 2 - 1) * halfW;
                var f = edgeField(dx, dy, halfW, halfH, depth, clampR);
                var i = (y * q + x) * 4;
                /* вне скруглённого контура — нейтральный серый */
                var ax = Math.max(Math.abs(dx) - (halfW - clampR), 0);
                var ay = Math.max(Math.abs(dy) - (halfH - clampR), 0);
                var inside = (ax * ax + ay * ay) < clampR * clampR || Math.abs(dx) <= halfW && Math.abs(dy) <= halfH && (ax === 0 || ay === 0) && (ax * ax + ay * ay) <= clampR * clampR * 1.001;
                var nx = dx / halfW, ny = dy / halfH;
                var mag = Math.sqrt(nx * nx + ny * ny) || 1;
                var s = f * 0.5;
                var ox = (inside ? nx / mag : 0) * s;
                var oy = (inside ? ny / mag : 0) * s;
                data[i] = Math.round((0.5 + ox) * 255);
                data[i + 1] = Math.round((0.5 + oy) * 255);
                data[i + 2] = Math.round((inside ? Math.min(1, f * 1.15) : 0) * 255);
                data[i + 3] = 255;
            }
        }
        ctx.putImageData(img, 0, 0);
        return c.toDataURL('image/png');
    }

    function buildGlassFilter(id, w, h, mapUrl, pad) {
        w += pad * 2; h += pad * 2;
        var ns = 'http://www.w3.org/2000/svg';
        var svg = document.createElementNS(ns, 'svg');
        svg.setAttribute('width', '0');
        svg.setAttribute('height', '0');
        svg.setAttribute('aria-hidden', 'true');
        svg.style.position = 'absolute';
        svg.style.width = '0';
        svg.style.height = '0';
        svg.style.overflow = 'hidden';
        svg.style.pointerEvents = 'none';
        var defs = document.createElementNS(ns, 'defs');
        var f = document.createElementNS(ns, 'filter');
        f.setAttribute('id', id);
        f.setAttribute('filterUnits', 'userSpaceOnUse');
        f.setAttribute('primitiveUnits', 'userSpaceOnUse');
        f.setAttribute('color-interpolation-filters', 'sRGB');
        f.setAttribute('x', String(pad));
        f.setAttribute('y', String(pad));
        f.setAttribute('width', String(w));
        f.setAttribute('height', String(h));

        var feImg = document.createElementNS(ns, 'feImage');
        feImg.setAttribute('href', mapUrl);
        feImg.setAttribute('preserveAspectRatio', 'none');
        feImg.setAttribute('x', String(pad));
        feImg.setAttribute('y', String(pad));
        feImg.setAttribute('width', String(w));
        feImg.setAttribute('height', String(h));
        feImg.setAttribute('result', 'map');
        f.appendChild(feImg);

        var disp = document.createElementNS(ns, 'feDisplacementMap');
        disp.setAttribute('in', 'SourceGraphic');
        disp.setAttribute('in2', 'map');
        disp.setAttribute('scale', String(Math.min(w, h) * 0.6));
        disp.setAttribute('xChannelSelector', 'R');
        disp.setAttribute('yChannelSelector', 'G');
        disp.setAttribute('result', 'disp');
        f.appendChild(disp);

        var ccm = document.createElementNS(ns, 'feColorMatrix');
        ccm.setAttribute('in', 'map');
        ccm.setAttribute('type', 'matrix');
        ccm.setAttribute('values', '0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 1 0 -0.97');
        ccm.setAttribute('result', 'mask');
        f.appendChild(ccm);

        var spec = document.createElementNS(ns, 'feComponentTransfer');
        spec.setAttribute('in', 'mask');
        spec.setAttribute('result', 'spec');
        var g = document.createElementNS(ns, 'feFuncA');
        g.setAttribute('type', 'linear');
        g.setAttribute('slope', '1.6');
        g.setAttribute('intercept', '-0.5');
        spec.appendChild(g);
        f.appendChild(spec);

        var comp = document.createElementNS(ns, 'feComposite');
        comp.setAttribute('in', 'spec');
        comp.setAttribute('in2', 'disp');
        comp.setAttribute('operator', 'arithmetic');
        comp.setAttribute('k1', '0');
        comp.setAttribute('k2', '0.15');
        comp.setAttribute('k3', '1');
        comp.setAttribute('k4', '0');
        comp.setAttribute('result', 'out');
        f.appendChild(comp);

        defs.appendChild(f);
        svg.appendChild(defs);
        return svg;
    }

    var glassCount = 0;
    var glassMapCache = {};

    function applyGlass(el) {
        if (!glassSE || reduce || el._glassDone) return;
        /* SVG-��������� (feImage + feDisplacementMap) � Chromium ������ ������ ������ ��� ������ �� ��������� � ������� ���������, ������� ��������� ������ CSS backdrop-filter �� ���������. */
        if (!el.classList.contains('nav-container')) return;
        el._glassDone = true;
    }

    function applyGlassAll() {
        var nav = document.querySelector('#siteNav .nav-container');
        if (nav) applyGlass(nav);
        var nodes = $$('.lg-panel, .lg-card, .quick-link, .tile, .news-item, .info-cell');
        for (var i = 0; i < nodes.length; i++) {
            if (nodes[i] !== nav) applyGlass(nodes[i]);
        }
    }

    function refreshGlassFor(page) {
        if (!glassSE) return;
        if (!page) return;
        var nodes = $$('.lg-panel, .lg-card, .quick-link, .tile, .news-item, .info-cell', page);
        for (var i = 0; i < nodes.length; i++) applyGlass(nodes[i]);
    }

    function initGlass() { applyGlassAll(); }

    /* Линза стоит по центру: следования за курсором нет (убрано по просьбе) */
    function initGlassPointer() {}

    /* ============================================================
       Появление элементов (Motion.animate с переходом opacity/transform,
       если Motion недоступен — плавный CSS-transition)
       ============================================================ */
    var revealKinds = {
        'fade-up': { y: 26, x: 0 },
        'fade-down': { y: -22, x: 0 },
        'fade-left': { x: 26, y: 0 },
        'fade-right': { x: -26, y: 0 },
        'zoom-in': { scale: 1.06, y: 0 },
        'fade': { x: 0, y: 0 }
    };

    function revealFinish(el) {
        el.dataset.revealed = '1';
        el.classList.remove('is-revealing');
        el.style.opacity = '';
        el.style.transform = '';
        el.style.transition = '';
        el.style.willChange = '';
    }

    function revealShow(el, delay) {
        /* data-revealed: 0 — ждёт показа, 1 — уже показан/показывается */
        if (!el || el.dataset.revealed === '1' || el.dataset.revealed === '2') return;
        el.dataset.revealed = '1';

        if (reduce) { revealFinish(el); return; }

        var kind = revealKinds[el.getAttribute('data-reveal')] || revealKinds['fade-up'];
        var d = (delay != null ? delay : parseInt(el.getAttribute('data-reveal-delay') || '0', 10)) || 0;

        el.classList.add('is-revealing');
        el.style.opacity = '0';
        el.style.transform = 'translate3d(' + (kind.x || 0) + 'px,' + (kind.y || 0) + 'px,0)' + (kind.scale ? ' scale(' + kind.scale + ')' : '');
        el.style.transition = 'none';
        void el.offsetWidth; /* зафиксировать стартовый кадр */

        var duration = 700;
        /* включить transition только после фиксации стартового кадра */
        el.style.transition = 'opacity ' + duration + 'ms cubic-bezier(0.22, 1, 0.36, 1) ' + d + 'ms, transform ' + duration + 'ms cubic-bezier(0.22, 1, 0.36, 1) ' + d + 'ms';
        el.style.opacity = '1';
        el.style.transform = 'translate3d(0,0,0) scale(1)';
        window.setTimeout(function () { revealFinish(el); }, duration + d + 120);
    }

    function initReveal(root) {
        var els = $$('[data-reveal]', root || document);
        els.forEach(function (el) {
            if (el.dataset.revealed === undefined) el.dataset.revealed = '0';
        });
        var pending = els.filter(function (el) { return el.dataset.revealed === '0'; });
        if (!pending.length) return;

        if (reduce) { pending.forEach(revealFinish); return; }

        /* страховка: всё, что не показано за 4 с, показываем принудительно */
        window.setTimeout(function () {
            pending.forEach(function (el) {
                if (el.dataset.revealed === '0') { el.dataset.revealed = '1'; revealFinish(el); }
            });
        }, 4000);

        var vh = window.innerHeight || 900;
        var offscreen = [];
        var firstIdx = 0;
        pending.forEach(function (el) {
            var r = el.getBoundingClientRect();
            if (r.top < vh * 1.05 && r.bottom > -40) {
                revealShow(el, Math.min(firstIdx * 70, 500));
                firstIdx++;
            } else {
                offscreen.push(el);
            }
        });

        if (offscreen.length && typeof IntersectionObserver === 'function') {
            var io = new IntersectionObserver(function (entries) {
                entries.forEach(function (entry) {
                    if (entry.isIntersecting) {
                        io.unobserve(entry.target);
                        revealShow(entry.target, 0);
                    }
                });
            }, { rootMargin: '0px 0px -10% 0px', threshold: 0.05 });
            offscreen.forEach(function (el) { io.observe(el); });
        } else if (offscreen.length) {
            offscreen.forEach(function (el) { revealShow(el, 0); });
        }
    }

    /* ============================================================
       Роутер: #/slug — показ нужной .page, активный пункт меню
       ============================================================ */
    var PAGES = {};
    var TITLES = {};

    function collectPages() {
        $$('.page').forEach(function (p) {
            var slug = p.getAttribute('data-page');
            if (!slug) return;
            PAGES[slug] = p;
            TITLES[slug] = p.getAttribute('data-title') || '';
        });
    }

    function currentSlug() {
        var h = window.location.hash || '';
        var m = h.match(/^#\/([a-z-]+)/);
        if (m && PAGES[m[1]]) return m[1];
        if (m && m[1] === 'suzarux') return 'forum';
        return 'home';
    }

    function setActiveNav(slug) {
        var navSlug = slug;
        if (slug === 'suzarux') navSlug = 'forum';
        $$('.nav-links a').forEach(function (a) {
            var is = (a.getAttribute('href') === '#/' + navSlug);
            a.classList.toggle('active', is);
            if (is) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
        });
        $$('.nav-shortcut').forEach(function (a) {
            a.classList.toggle('active', a.getAttribute('href') === '#/' + slug);
        });
    }

    function scrollToTarget(el, offset) {
        if (!el) return;
        var y = el.getBoundingClientRect().top + window.pageYOffset - (offset || 96);
        window.scrollTo({ top: Math.max(0, y), behavior: reduce ? 'auto' : 'smooth' });
    }

    function handleRoute(scrollTo) {
        var slug = currentSlug();
        var page = PAGES[slug];
        if (!page) return;
        Object.keys(PAGES).forEach(function (k) {
            PAGES[k].hidden = (k !== slug);
        });
        var cs = document.querySelector('.contacts-section');
        if (cs) cs.hidden = (slug !== 'home');
        document.title = 'МБОУ «Школа №73» г.о. Самара — ' + (TITLES[slug] || 'Школьный сайт');
        setActiveNav(slug);

        /* закрыть мобильное меню при переходе */
        var navLinks = $('.nav-links');
        var mToggle = document.getElementById('mobileToggle');
        if (navLinks && navLinks.classList.contains('show')) {
            navLinks.classList.remove('show');
            if (mToggle) { mToggle.setAttribute('aria-expanded', 'false'); mToggle.textContent = '☰'; }
        }

        if (scrollTo) {
            var target = null;
            if (scrollTo === true) {
                window.scrollTo({ top: 0, behavior: 'auto' });
            } else {
                target = document.getElementById(scrollTo);
                if (!target) {
                    var slugPrefix = slug + '-' + scrollTo;
                    target = document.getElementById(slugPrefix);
                }
                if (target) scrollToTarget(target);
                else window.scrollTo({ top: 0, behavior: 'auto' });
            }
        }

        /* пересоздать стекло для элементов новой страницы */
        refreshGlassFor(page);
        initReveal(page);
    }

    function initRouter() {
        collectPages();
        handleRoute(true);

        window.addEventListener('hashchange', function () {
            var h = window.location.hash || '';
            /* маршрутные ссылки вида #/slug; якоря внутри страницы (#main-info) НЕ меняют страницу */
            if (!/^#\/[a-z-]+/.test(h)) return;
            handleRoute(true);
        });

        /* клики по ссылкам с data-scroll — переход на страницу и прокрутка к секции */
        document.addEventListener('click', function (e) {
            var brow = e.target.closest ? e.target.closest('button[data-scroll], a[data-scroll]') : null;
            if (brow) {
                var scroll = brow.getAttribute('data-scroll');
                var hrefB = brow.getAttribute('href');
                var tEl = document.getElementById(scroll);
                if (tEl) { e.preventDefault(); scrollToTarget(tEl, 110); return; }
                if (hrefB) { e.preventDefault(); window.location.hash = hrefB; return; }
            }
            var a = e.target.closest ? e.target.closest('a[data-scroll]') : null;
            if (a) {
                e.preventDefault();
                var href = a.getAttribute('href') || '#/home';
                var scroll = a.getAttribute('data-scroll');
                var slug = href.replace(/^#\//, '');
                window.location.hash = '#/' + slug;
                if (!PAGES[slug]) return;
                window.setTimeout(function () {
                    var t = document.getElementById(scroll) || document.getElementById(slug + '-' + scroll);
                    if (t) scrollToTarget(t, 110);
                }, 80);
                return;
            }
            /* внутренние якоря внутри страницы: #docs-N, #main-info ... */
            var h = a && a.getAttribute ? a.getAttribute('href') : null;
            if (h && h.charAt(0) === '#' && h.length > 1 && h.charAt(1) !== '/') {
                var t = document.getElementById(h.slice(1));
                if (t) {
                    e.preventDefault();
                    scrollToTarget(t, 110);
                    try { history.replaceState(null, '', h); } catch (err) {}
                }
            }
        });
    }

    /* ============================================================
       Сворачиваемая навигация: прячется вниз экрана при прокрутке вниз
       ============================================================ */
    function initNavAutoHide() {
        var nav = document.getElementById('siteNav');
        if (!nav) return;
        var lastY = window.pageYOffset || 0;
        var hidden = false;

        function update() {
            var y = window.pageYOffset || 0;
            if (Math.abs(y - lastY) < 1) return;
            var delta = y - lastY;
            var next;
            if (y < 80) next = false;
            else if (delta > 6) next = true;
            else if (delta < -4) next = false;
            else next = hidden;
            if (next !== hidden) {
                hidden = next;
                nav.classList.toggle('nav-hidden', hidden);
                var shortcuts = document.getElementById('navShortcuts');
                if (shortcuts) shortcuts.classList.toggle('nav-hidden', hidden);
            }
            lastY = y;
        }

        window.addEventListener('scroll', update, { passive: true });
        window.addEventListener('resize', update, { passive: true });
        /* Позиция опрашивается из общего тикера (js/main.js ниже):
           обработчик скрытия и синхронизация стекла в одном кадре. */
        window.__dshOnScrollTick = update;
        window.addEventListener('load', function () { setTimeout(update, 60); });
        window.addEventListener('scroll', function () { update(); update(); }, { passive: true });
    }

    /* ============================================================
       Мобильное меню
       ============================================================ */
    function initMobile() {
        var toggle = document.getElementById('mobileToggle');
        var navLinks = $('.nav-links');
        if (toggle && navLinks) {
            toggle.addEventListener('click', function () {
                var open = navLinks.classList.toggle('show');
                toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
                toggle.textContent = open ? '✕' : '☰';
                /* Плавное появление меню только через CSS-анимацию,
                   чтобы не зависеть от Motion и не блокировать клики. */
            });
        }
    }

    /* ============================================================
       Аккордеоны (без пружинных дёрганий)
       ============================================================ */
    function initAccordions() {
        $$('.accordion-header').forEach(function (btn) {
            btn.addEventListener('click', function () {
                var item = btn.parentElement;
                var content = btn.nextElementSibling;
                if (!content) return;
                var isOpen = content.classList.contains('open');
                var targetH = isOpen ? '0px' : content.scrollHeight + 'px';
                content.classList.toggle('open', !isOpen);
                if (item) item.classList.toggle('open', !isOpen);
                btn.setAttribute('aria-expanded', !isOpen ? 'true' : 'false');
                content.style.maxHeight = targetH;
                if (!isOpen) {
                    content.addEventListener('transitionend', function onEnd(ev) {
                        if (ev.propertyName === 'max-height') {
                            content.style.maxHeight = 'none';
                            content.removeEventListener('transitionend', onEnd);
                        }
                    });
                }
            });
        });
    }

    /* ============================================================
       Форма обратной связи (mailto)
       ============================================================ */
    function initForm() {
        var form = $('.contact-form');
        if (!form) return;
        form.addEventListener('submit', function (e) {
            e.preventDefault();
            var name = (form.querySelector('[name="name"]') || {}).value || '';
            var pet = (form.querySelector('[name="pet"]') || {}).value || '';
            var email = (form.querySelector('[name="email"]') || {}).value || '';
            var msg = (form.querySelector('[name="message"]') || {}).value || '';
            var body = 'Имя: ' + name + '\n' + (pet ? 'Ребёнок: ' + pet + '\n' : '') + 'E-mail: ' + email + '\n\n' + msg;
            window.location.href = 'mailto:school73-samara@mail.ru?subject=' + encodeURIComponent('Обращение с сайта школы №73') + '&body=' + encodeURIComponent(body);
        });
    }

    /* ============================================================
       Старт
       ============================================================ */
    document.addEventListener('DOMContentLoaded', function () {
        initTheme();
        initBgVideos();
        initRouter();
        initGlass();
        glassReady = true;
        refreshGlassFor(PAGES[currentSlug()] || document);
        initGlassPointer();
        initNavAutoHide();
        if (!window.__dshScrollTicker) {
            window.__dshScrollTicker = setInterval(function () {
                if (window.__dshOnScrollTick) window.__dshOnScrollTick();
            }, 40);
            (function loop() {
                if (window.__dshOnScrollTick) window.__dshOnScrollTick();
                window.requestAnimationFrame(loop);
            })();
        }
        initMobile();
        initAccordions();
        initForm();
    });
})();
