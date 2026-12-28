/* МБОУ «Школа №73» — motion.js: жидкие и пружинные анимации (liquid & spring).
   Работает поверх css/motion.css (подключается после официального слоя).
   Ничего не блокирует: если что-то недоступно (нет IntersectionObserver,
   prefers-reduced-motion, грубый указатель), соответствующий эффект просто
   выключается, а сайт продолжает работать как обычно.

   Компоненты:
     1. Физические пружины (stiffness / damping / mass) на requestAnimationFrame.
     2. Каскадное появление блоков при прокрутке (IntersectionObserver).
     3. Магнитные кнопки .btn (--mo-dx / --mo-dy).
     4. Жидкие блики и волны нажатия .mo-liquid (--mo-x / --mo-y, .mo-ripple).
     5. Жидкий индикатор активного пункта навигации (.mo-nav-drop).
     6. Подсветка карточек под курсором (--mo-mx / --mo-my).
     7. Смена темы через View Transitions: круг «раскрывается» из кнопки.
     8. Каскадный вход фигур прелоадера (--i). */
(function () {
    'use strict';

    var doc = document;
    var root = doc.documentElement;
    var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var finePointer = !!(window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches);
    var hasIO = typeof IntersectionObserver === 'function';
    var SPRING_SOFT = { k: 180, c: 24, m: 1 };   /* мягкая, почти без перелёта */
    var SPRING_NAV = { k: 320, c: 24, m: 1 };    /* отзывчивая для индикатора */

    function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

    /* ============================================================
       1. Физическая пружина
       ============================================================ */
    function makeSpring(initial, cfg, onChange) {
        var st = { x: initial, v: 0, target: initial, raf: 0, last: 0 };
        var k = cfg.k, c = cfg.c, m = cfg.m || 1;

        function step(now) {
            st.raf = 0;
            var dt = (now - st.last) / 1000;
            st.last = now;
            if (!(dt > 0)) dt = 1 / 60;
            if (dt > 0.05) dt = 0.05;
            var steps = Math.max(1, Math.ceil(dt / (1 / 120)));
            var h = dt / steps;
            for (var i = 0; i < steps; i++) {
                var a = (-k * (st.x - st.target) - c * st.v) / m;
                st.v += a * h;
                st.x += st.v * h;
            }
            var done = Math.abs(st.v) < 0.03 && Math.abs(st.x - st.target) < 0.08;
            if (done) { st.x = st.target; st.v = 0; onChange(st.x, true); return; }
            onChange(st.x, false);
            st.raf = window.requestAnimationFrame(step);
        }

        st.to = function (target) {
            st.target = target;
            if (!st.raf) {
                st.last = window.performance && performance.now ? performance.now() : Date.now();
                st.raf = window.requestAnimationFrame(step);
            }
        };
        st.snap = function (value) {
            if (st.raf) window.cancelAnimationFrame(st.raf);
            st.raf = 0;
            st.x = value; st.target = value; st.v = 0;
            onChange(value, true);
        };
        return st;
    }

    /* ============================================================
       2. Каскадное появление при прокрутке
       ============================================================ */
    function initReveal() {
        if (!hasIO) return;
        var sel = '.section, .page-hero, .footer-col, .footer-bottom, .lib-shell, .admin-card';
        var els = Array.prototype.slice.call(doc.querySelectorAll(sel));
        if (!els.length) return;

        var io = new IntersectionObserver(function (entries) {
            entries.forEach(function (en) {
                if (en.isIntersecting) {
                    en.target.classList.add('mo-in');
                    io.unobserve(en.target);
                }
            });
        }, { rootMargin: '0px 0px -7% 0px', threshold: 0.01 });

        /* Каскад: задержка растёт с номером блока внутри одного родителя
           (герой страницы → первый блок → второй…), но не больше 6 шагов. */
        var counters = new Map();
        els.forEach(function (el) {
            el.classList.add('mo-reveal');
            var parent = el.parentElement || doc.body;
            var n = counters.get(parent) || 0;
            counters.set(parent, n + 1);
            el.style.setProperty('--mo-delay', Math.min(n, 6) * 65 + 'ms');
            io.observe(el);
        });

        /* Страховка: если IO не успел (печать, скрытая вкладка), показываем всё,
           что уже находится в видимой области. */
        window.setTimeout(function () {
            els.forEach(function (el) {
                if (el.classList.contains('mo-in')) return;
                var r = el.getBoundingClientRect();
                if (r.top < window.innerHeight * 0.92 && r.bottom > 0) el.classList.add('mo-in');
            });
        }, 2200);
    }

    /* ============================================================
       3. Магнитные кнопки .btn
       ============================================================ */
    function bindMagnet(el) {
        if (el.__moMag) return;
        el.__moMag = true;
        if (!finePointer) return;
        var x = makeSpring(0, { k: 250, c: 16, m: 0.9 }, function (v) {
            el.style.setProperty('--mo-dx', v.toFixed(2) + 'px');
        });
        var y = makeSpring(0, { k: 250, c: 16, m: 0.9 }, function (v) {
            el.style.setProperty('--mo-dy', v.toFixed(2) + 'px');
        });
        var rect = null;
        el.addEventListener('pointerenter', function (e) {
            if (e.pointerType && e.pointerType !== 'mouse') return;
            rect = el.getBoundingClientRect();
        });
        el.addEventListener('pointermove', function (e) {
            if (e.pointerType && e.pointerType !== 'mouse') return;
            if (!rect) rect = el.getBoundingClientRect();
            var cx = rect.left + rect.width / 2;
            var cy = rect.top + rect.height / 2;
            x.to(clamp((e.clientX - cx) * 0.22, -5, 5));
            y.to(clamp((e.clientY - cy) * 0.3, -4.5, 4.5));
        });
        el.addEventListener('pointerleave', function () {
            rect = null;
            x.to(0);
            y.to(0);
        });
        el.addEventListener('pointercancel', function () {
            rect = null;
            x.to(0);
            y.to(0);
        });
    }

    /* ============================================================
       4. Жидкие блики и волны нажатия
       ============================================================ */
    var LIQUID_SEL = '.btn, .contact-action, .brow-pill, .gallery-tab, .calc-tab, .calc-reset, ' +
        '.doc-chip, .doc-link, .site-search-chip, .site-search-close, .info-modal-close, .prof-close, ' +
        '.lightbox-btn, .nav-more-btn, .pill, .tag, .lib-btn, .mod-tab, .auth-tab, .auth-close, .auth-submit';

    function bindLiquid(el) {
        if (el.dataset.moLiquid === '1') return;
        el.dataset.moLiquid = '1';
        el.classList.add('mo-liquid');

        var blob = doc.createElement('span');
        blob.className = 'mo-blob';
        blob.setAttribute('aria-hidden', 'true');
        el.appendChild(blob);

        el.addEventListener('pointermove', function (e) {
            var r = el.getBoundingClientRect();
            el.style.setProperty('--mo-x', (e.clientX - r.left).toFixed(0) + 'px');
            el.style.setProperty('--mo-y', (e.clientY - r.top).toFixed(0) + 'px');
        });
        el.addEventListener('pointerenter', function (e) {
            if (e.pointerType === 'touch') return;
            el.classList.add('is-mo-hover');
        });
        el.addEventListener('pointerleave', function () {
            el.classList.remove('is-mo-hover');
        });

        el.addEventListener('pointerdown', function (e) {
            var r = el.getBoundingClientRect();
            el.style.setProperty('--mo-rx', (e.clientX - r.left).toFixed(0) + 'px');
            el.style.setProperty('--mo-ry', (e.clientY - r.top).toFixed(0) + 'px');
            var rip = doc.createElement('span');
            rip.className = 'mo-ripple';
            rip.setAttribute('aria-hidden', 'true');
            el.appendChild(rip);
            var kill = function () { if (rip.parentNode) rip.parentNode.removeChild(rip); };
            rip.addEventListener('animationend', kill);
            window.setTimeout(kill, 950);
        });
    }

    /* ============================================================
       5. Жидкий индикатор навигации
       ============================================================ */
    function initNavDrop() {
        var ul = doc.querySelector('#siteNav .nav-links');
        if (!ul) return;

        var drop = doc.createElement('span');
        drop.className = 'mo-nav-drop';
        drop.setAttribute('aria-hidden', 'true');
        ul.insertBefore(drop, ul.firstChild);

        var cur = null;            /* ссылка, под которой сейчас плашка */
        function apply() {
            drop.style.transform = 'translate3d(' + sx.x.toFixed(2) + 'px, 0, 0)';
            drop.style.width = Math.max(0, sw.x).toFixed(2) + 'px';
        }
        var sx = makeSpring(0, SPRING_NAV, apply);
        var sw = makeSpring(0, SPRING_NAV, apply);

        function measure(link) {
            var r = link.getBoundingClientRect();
            var u = ul.getBoundingClientRect();
            return { left: r.left - u.left, width: r.width, top: (u.height - 32) / 2, visible: link.offsetParent !== null && r.width > 2 };
        }

        function place(link, animate) {
            if (!link) { drop.classList.remove('is-on'); cur = null; return; }
            var m = measure(link);
            if (!m.visible) { drop.classList.remove('is-on'); cur = null; return; }
            drop.style.top = Math.max(0, m.top).toFixed(1) + 'px';
            if (!animate) { sx.snap(m.left); sw.snap(m.width); }
            else { sx.to(m.left); sw.to(m.width); }
            drop.classList.add('is-on');
            cur = link;
        }

        function activeLink() { return ul.querySelector(':scope > li > a.active'); }

        Array.prototype.forEach.call(ul.querySelectorAll(':scope > li > a'), function (a) {
            a.addEventListener('pointerenter', function () {
                if (!finePointer) return;
                var m = measure(a);
                if (!m.visible) return;
                drop.style.top = Math.max(0, m.top).toFixed(1) + 'px';
                sx.to(m.left);
                /* капля: плашка вытягивается шире ссылки, затем пружина
                   возвращает её к точной ширине — эффект жидкого перетекания. */
                sw.to(m.width * 1.16);
                window.setTimeout(function () {
                    if (cur === a && a.matches(':hover')) sw.to(m.width);
                }, 150);
                drop.classList.add('is-on');
                cur = a;
            });
            a.addEventListener('pointerleave', function () {
                if (cur === a) place(activeLink(), true);
            });
        });

        ul.addEventListener('pointerleave', function () {
            place(activeLink(), true);
        });

        window.addEventListener('resize', function () { place(cur || activeLink(), false); }, { passive: true });
        window.addEventListener('hashchange', function () { window.setTimeout(function () { place(activeLink(), true); }, 80); });
        doc.addEventListener('click', function () { window.setTimeout(function () { place(activeLink(), true); }, 140); });

        /* первичная установка — без анимации; повтор после раскладки навигации */
        place(activeLink(), false);
        window.setTimeout(function () { place(activeLink(), false); }, 450);
        window.setTimeout(function () { place(activeLink(), true); }, 1500);
    }

    /* ============================================================
       6. Подсветка карточек под курсором
       ============================================================ */
    function initCardSpotlight() {
        if (!finePointer) return;
        var CARD_SEL = '.card, .tile, .lg-card, .quick-link, .accordion-item, .news-item, .timeline-item, .person, .director-card, .admin-card';
        var queued = false, last = null;
        doc.addEventListener('pointermove', function (e) {
            if (e.pointerType && e.pointerType !== 'mouse') return;
            last = e;
            if (queued) return;
            queued = true;
            window.requestAnimationFrame(function () {
                queued = false;
                var t = last && last.target && last.target.closest ? last.target.closest(CARD_SEL) : null;
                if (!t) return;
                var r = t.getBoundingClientRect();
                t.style.setProperty('--mo-mx', (last.clientX - r.left).toFixed(0) + 'px');
                t.style.setProperty('--mo-my', (last.clientY - r.top).toFixed(0) + 'px');
            });
        }, { passive: true });
    }

    /* ============================================================
       7. Смена темы: круговая View Transition
       ============================================================ */
    function initThemeRipple() {
        var STORAGE_KEY = 'school73-theme';

        function isDark() { return root.getAttribute('data-theme') === 'dark'; }

        function applyTheme(theme) {
            if (theme === 'dark') root.setAttribute('data-theme', 'dark');
            else root.removeAttribute('data-theme');
            var btn = doc.getElementById('themeToggle');
            if (btn) {
                btn.setAttribute('aria-pressed', theme === 'dark' ? 'true' : 'false');
                btn.title = theme === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему';
            }
        }

        function toggle(which) {
            var dark = isDark();
            if (which === 'admin') {
                /* то же, что делает admin.js: переключение и запись в localStorage */
                if (dark) root.removeAttribute('data-theme'); else root.setAttribute('data-theme', 'dark');
                try { localStorage.setItem(STORAGE_KEY, dark ? 'light' : 'dark'); } catch (e) {}
            } else {
                var next = dark ? 'light' : 'dark';
                try { localStorage.setItem(STORAGE_KEY, next); } catch (e) {}
                applyTheme(next);
            }
        }

        function wiggle(btn) {
            btn.classList.add('is-spinning');
            window.setTimeout(function () { btn.classList.remove('is-spinning'); }, 800);
        }

        function go(btn, which) {
            if (reduce || !doc.startViewTransition) { toggle(which); wiggle(btn); return; }
            var r = btn.getBoundingClientRect();
            var x = r.left + r.width / 2;
            var y = r.top + r.height / 2;
            var rad = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
            var rs = root.style;
            rs.setProperty('--mo-vtx', x.toFixed(0) + 'px');
            rs.setProperty('--mo-vty', y.toFixed(0) + 'px');
            rs.setProperty('--mo-vt-r', rad.toFixed(0) + 'px');
            var vt;
            try {
                vt = doc.startViewTransition(function () { toggle(which); wiggle(btn); });
            } catch (e) { toggle(which); wiggle(btn); return; }
            var cleanup = function () {
                rs.removeProperty('--mo-vtx');
                rs.removeProperty('--mo-vty');
                rs.removeProperty('--mo-vt-r');
            };
            if (vt && vt.finished && vt.finished.finally) vt.finished.finally(cleanup);
            else window.setTimeout(cleanup, 1000);
        }

        /* capture-фаза на document: перехватываем клик раньше обработчиков
           main.js / admin.js, потому что смена темы должна происходить внутри
           startViewTransition (снимок «после»), иначе переход не анимируется. */
        doc.addEventListener('click', function (e) {
            var btn = e.target && e.target.closest ? e.target.closest('#themeToggle, #adminThemeToggle') : null;
            if (!btn) return;
            if (e.button !== undefined && e.button !== 0) return;
            e.stopPropagation();
            if (e.preventDefault) e.preventDefault();
            go(btn, btn.id === 'adminThemeToggle' ? 'admin' : 'site');
        }, true);
    }

    /* ============================================================
       8. Прелоадер: каскад фигур
       ============================================================ */
    function initPreloaderMotion() {
        var pl = doc.getElementById('preloader');
        if (!pl) return;
        var shapes = pl.querySelectorAll('.pl-rotor .pl-shape, .pl-rotor .pl-dot, .pl-rotor .pl-ringlet');
        Array.prototype.forEach.call(shapes, function (el, i) {
            el.style.setProperty('--i', String(i % 24));
        });
    }

    /* ============================================================
       Запуск
       ============================================================ */
    function enhance() {
        var els = doc.querySelectorAll(LIQUID_SEL);
        for (var i = 0; i < els.length; i++) bindLiquid(els[i]);
        var btns = doc.querySelectorAll('.btn');
        for (var j = 0; j < btns.length; j++) bindMagnet(btns[j]);
    }

    function init() {
        var plEl = doc.getElementById('preloader');
        if (reduce) {
            /* без анимаций: прелоадер не должен зависнуть поверх страницы */
            if (plEl) {
                try { if (plEl.parentNode) plEl.parentNode.removeChild(plEl); } catch (e) {}
                doc.body.classList.remove('pl-lock');
            }
        }
        initThemeRipple();

        if (reduce) {
            /* всё выключено: никаких reveal-классов, бликов, индикаторов */
            return;
        }

        root.classList.add('mo-ready');
        initReveal();
        initNavDrop();
        initCardSpotlight();
        initPreloaderMotion();
        enhance();

        /* динамические блоки (поиск, библиотека, форум, модалки, уведомления):
           переподключаем liquid-блики после каждого изменения DOM. */
        var pending = false;
        if (typeof MutationObserver === 'function') {
            var mo = new MutationObserver(function () {
                if (pending) return;
                pending = true;
                window.requestAnimationFrame(function () { pending = false; enhance(); });
            });
            mo.observe(doc.body, { childList: true, subtree: true });
        }

        /* Страховка для печати/скриншотов: после полной загрузки показать
           всё, что уже попадает в видимую область. */
        window.addEventListener('load', function () {
            window.setTimeout(function () {
                Array.prototype.forEach.call(doc.querySelectorAll('.mo-reveal:not(.mo-in)'), function (el) {
                    var r = el.getBoundingClientRect();
                    if (r.top < window.innerHeight * 0.95 && r.bottom > -20) el.classList.add('mo-in');
                });
            }, 900);
        });
    }

    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init);
    else init();
})();
