/* ============================================================
   МБОУ «Школа №73» — слой движения «lilac spring» (liquid & spring)
   Подключается на всех страницах (defer), стили — css/motion.css.
   • появление контента: каскадный «пазл» карточек с пружиной (IntersectionObserver);
   • liquid-слой: блик-капля под курсором и волна-ripple от нажатия;
   • магнитные кнопки (пружинный интегратор);
   • «капля»-индикатор в навигации, скользящая за курсором и активной ссылкой;
   • наклон карточек за курсором и блик-прожектор;
   • liquid-переход смены темы (View Transitions, круг из кнопки темы);
   • прелоадер: пружинный вход ядра и фигур;
   • при prefers-reduced-motion — без анимаций (и без прелоадера).
   ============================================================ */
(function () {
    'use strict';

    var root = document.documentElement;
    if (!root) return;

    var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var finePointer = !!(window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches);

    /* ---------- Пружинный интегратор (mass-spring-damper) ---------- */

    function makeSpring(initial, cfg, onChange) {
        var k = cfg.k, c = cfg.c, m = cfg.m || 1;
        var x = initial, v = 0, target = initial, raf = 0, last = 0;
        function tick(now) {
            if (!last) last = now;
            var dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
            last = now;
            var steps = Math.max(1, Math.round(dt / (1 / 120)));
            var h = dt / steps;
            for (var i = 0; i < steps; i++) {
                var a = (-k * (x - target) - c * v) / m;
                v += a * h;
                x += v * h;
            }
            if (Math.abs(x - target) < 0.02 && Math.abs(v) < 0.05) {
                x = target; v = 0; raf = 0; last = 0;
                onChange(x);
                return;
            }
            onChange(x);
            raf = requestAnimationFrame(tick);
        }
        return {
            to: function (t) {
                target = t;
                if (!raf) { last = 0; raf = requestAnimationFrame(tick); }
            },
            snap: function (t) {
                if (raf) { cancelAnimationFrame(raf); raf = 0; }
                last = 0; target = t; x = t; v = 0;
                onChange(x);
            },
            value: function () { return x; }
        };
    }

    /* ---------- 1. Появление контента: каскадный «пазл» ---------- */

    /* .footer-bottom намеренно не анимируется появлением: он всегда в самом низу
       страницы и при rootMargin снизу не попадал в зону видимости — оставался
       невидимым и из-за сдвига transform давал пустую полосу под подвалом. */
    var REVEAL_SECTION = '.section, .page-hero, .footer-col, .lib-shell';
    var REVEAL_ITEM = '.tiles-grid > .tile, .quick-links > .tile, .cards-grid > .card, .people-grid > .person, .gallery > .gallery-item, .timeline > .timeline-item, .news-list > .news-item, .accordion > .accordion-item, .admin-card';
    var REVEAL_DURATION = 1180;

    function initReveal() {
        var els = document.querySelectorAll(REVEAL_SECTION + ',' + REVEAL_ITEM);
        if (!els.length) return;
        var list = [];
        Array.prototype.forEach.call(els, function (el) {
            if (el.classList.contains('mo-reveal') || el.closest('.preloader')) return;
            var item = el.matches(REVEAL_ITEM);
            var i = 0;
            if (item && el.parentElement) {
                i = Array.prototype.indexOf.call(el.parentElement.children, el);
                if (i < 0) i = 0;
                if (i > 14) i = 14;
            }
            el.style.setProperty('--mo-delay', (item ? i * 68 : 0) + 'ms');
            if (item) {
                el.style.setProperty('--mo-y0', '34px');
                el.style.setProperty('--mo-s0', '0.94');
                el.style.setProperty('--mo-rx0', el.matches('.gallery-item, .admin-card') ? '0deg' : '6deg');
                el.style.setProperty('--mo-rz0', (i % 2 === 0 ? '-0.8deg' : '0.8deg'));
                el.style.setProperty('--mo-blur0', '3px');
            } else {
                el.style.setProperty('--mo-y0', '26px');
                el.style.setProperty('--mo-s0', '0.99');
                el.style.setProperty('--mo-blur0', '4px');
            }
            el.classList.add('mo-reveal');
            list.push(el);
        });
        if (!list.length) return;

        function finish(el) {
            var d = parseFloat(el.style.getPropertyValue('--mo-delay')) || 0;
            setTimeout(function () { el.classList.add('mo-done'); }, d + REVEAL_DURATION + 140);
        }

        if (!('IntersectionObserver' in window)) {
            list.forEach(function (el) { el.classList.add('mo-in', 'mo-done'); });
            return;
        }

        var io = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (!entry.isIntersecting) return;
                var el = entry.target;
                if (el.classList.contains('mo-in')) { io.unobserve(el); return; }
                el.classList.add('mo-in');
                finish(el);
                io.unobserve(el);
            });
        }, { rootMargin: '0px 0px 0px 0px', threshold: 0.01 });

        list.forEach(function (el) { io.observe(el); });

        // Страховка: видимое, но ещё не показанное содержимое (например, после сбоя IO).
        setTimeout(function () {
            list.forEach(function (el) {
                if (el.classList.contains('mo-in')) return;
                var r = el.getBoundingClientRect();
                if (r.width === 0 && r.height === 0) return;
                if (r.top < window.innerHeight * 0.95 && r.bottom > 0) {
                    el.classList.add('mo-in');
                    finish(el);
                    io.unobserve(el);
                }
            });
        }, 2400);
    }

    /* ---------- 2. Liquid-слой: капля-блик и волна от нажатия ---------- */

    var LIQUID_SEL = '.btn, .contact-action, .brow-pill, .gallery-tab, .calc-tab, .calc-reset, .doc-chip, .doc-link, ' +
        '.site-search-chip, .site-search-close, .info-modal-close, .prof-close, .lightbox-btn, .nav-more-btn, ' +
        '.pill, .tag, .lib-btn, .mod-tab, .auth-tab, .auth-close, .auth-submit';

    function bindLiquid(el) {
        if (!el || el.dataset.moLiquid) return;
        el.dataset.moLiquid = '1';
        el.classList.add('mo-liquid');
        var blob = el.querySelector(':scope > .mo-blob');
        if (!blob) {
            blob = document.createElement('span');
            blob.className = 'mo-blob';
            blob.setAttribute('aria-hidden', 'true');
            el.insertBefore(blob, el.firstChild);
        }
        el.addEventListener('pointerenter', function (e) {
            if (e.pointerType === 'touch') return;
            el.classList.add('is-mo-hover');
        });
        el.addEventListener('pointermove', function (e) {
            if (e.pointerType === 'touch') return;
            var r = el.getBoundingClientRect();
            el.style.setProperty('--mo-x', (e.clientX - r.left).toFixed(1) + 'px');
            el.style.setProperty('--mo-y', (e.clientY - r.top).toFixed(1) + 'px');
        });
        function leave() { el.classList.remove('is-mo-hover'); }
        el.addEventListener('pointerleave', leave);
        el.addEventListener('pointercancel', leave);
        el.addEventListener('pointerdown', function (e) {
            var r = el.getBoundingClientRect();
            el.style.setProperty('--mo-rx', (e.clientX - r.left).toFixed(1) + 'px');
            el.style.setProperty('--mo-ry', (e.clientY - r.top).toFixed(1) + 'px');
            var ripple = document.createElement('span');
            ripple.className = 'mo-ripple';
            ripple.setAttribute('aria-hidden', 'true');
            el.appendChild(ripple);
            var gone = false;
            function remove() {
                if (gone) return;
                gone = true;
                if (ripple.parentNode) ripple.parentNode.removeChild(ripple);
            }
            ripple.addEventListener('animationend', remove);
            setTimeout(remove, 980);
        });
    }

    /* ---------- 3. Магнитные кнопки ---------- */

    function bindMagnet(el) {
        if (!el || el.dataset.moMagnet) return;
        el.dataset.moMagnet = '1';
        var cfg = { k: 250, c: 16, m: 0.9 };
        var sx = makeSpring(0, cfg, function (v) { el.style.setProperty('--mo-dx', v.toFixed(2) + 'px'); });
        var sy = makeSpring(0, cfg, function (v) { el.style.setProperty('--mo-dy', v.toFixed(2) + 'px'); });
        el.addEventListener('pointermove', function (e) {
            if (e.pointerType === 'touch') return;
            var r = el.getBoundingClientRect();
            if (!r.width || !r.height) return;
            var x = (e.clientX - r.left) / r.width - 0.5;
            var y = (e.clientY - r.top) / r.height - 0.5;
            sx.to(Math.max(-3, Math.min(3, x * 6)));
            sy.to(Math.max(-2.5, Math.min(2.5, y * 5)));
        });
        function home() { sx.to(0); sy.to(0); }
        el.addEventListener('pointerleave', home);
        el.addEventListener('pointercancel', home);
    }

    /* ---------- 4. «Капля» в навигации ---------- */

    function initNavDrop() {
        var ul = document.querySelector('#siteNav .nav-links');
        if (!ul || !finePointer) return;
        var drop = document.createElement('span');
        drop.className = 'mo-nav-drop';
        drop.setAttribute('aria-hidden', 'true');
        ul.insertBefore(drop, ul.firstChild);

        var top = 0, cur = null, timer = 0;
        /* Чуть демпфированнее, чем раньше: подчёркивание приходит к пункту
           без «качелей» туда-обратно, но сохраняет мягкую пружину. */
        var NAV_SPRING = { k: 380, c: 34, m: 1 };
        var sx = makeSpring(0, NAV_SPRING, function (v) {
            drop.style.transform = 'translate3d(' + v.toFixed(2) + 'px,' + top.toFixed(2) + 'px,0)';
        });
        var sw = makeSpring(0, NAV_SPRING, function (v) {
            drop.style.width = Math.max(0, v).toFixed(2) + 'px';
        });

        function measure(a) {
            if (!a || !a.getBoundingClientRect) return null;
            var r = a.getBoundingClientRect();
            if (r.width < 2) return null;
            var ur = ul.getBoundingClientRect();
            return { left: r.left - ur.left, width: r.width, top: (ul.clientHeight - 34) / 2 };
        }
        function activeLink() { return ul.querySelector(':scope > li > a.active'); }
        function place(a, animate) {
            var m = measure(a);
            if (!m) { if (!cur) setOn(false); return; }
            top = m.top;
            setOn(true);
            if (animate) { sx.to(m.left); sw.to(m.width); }
            else { sx.snap(m.left); sw.snap(m.width); }
        }
        function linkFrom(target) {
            if (!target || !target.closest) return null;
            var a = target.closest('a');
            if (!a || !a.parentElement || a.parentElement.parentElement !== ul) return null;
            return a;
        }
        function setOn(on) {
            if (on === drop.classList.contains('is-on')) return;
            drop.classList.toggle('is-on', on);
        }
        /* Возврат подчёркивания «на место»: если курсор всё ещё над каким-то
           пунктом — остаёмся под ним, иначе — под активным пунктом. */
        function restore(delay) {
            clearTimeout(timer);
            timer = setTimeout(function () {
                if (cur && cur.isConnected && measure(cur)) { place(cur, true); }
                else { cur = null; place(activeLink(), true); }
            }, delay);
        }

        ul.addEventListener('pointerover', function (e) {
            var a = linkFrom(e.target);
            if (!a || a === cur) return;
            var m = measure(a);
            if (!m) return;
            cur = a; top = m.top;
            clearTimeout(timer);
            setOn(true);
            /* Подчёркивание ровно по ширине пункта и плавно перетекает к нему */
            sx.to(m.left);
            sw.to(m.width);
        });
        ul.addEventListener('pointerleave', function () {
            cur = null;
            clearTimeout(timer);
            place(activeLink(), true);
        });
        window.addEventListener('resize', function () { cur = null; place(activeLink(), false); });
        window.addEventListener('hashchange', function () { restore(90); });
        ul.addEventListener('click', function (e) { if (linkFrom(e.target)) restore(170); });
        if ('MutationObserver' in window) {
            /* Следим только за реальными изменениями пунктов (active, скрытие
               лишних), но НЕ за самим подчёркиванием: его class/style меняются
               на каждом наведении и раньше сбрасывали пружину назад к активному
               пункту — из-за этого подводка «скакала туда-сюда». */
            new MutationObserver(function (muts) {
                for (var i = 0; i < muts.length; i++) {
                    var t = muts[i].target;
                    if (t === drop || drop.contains(t)) continue;
                    restore(100);
                    return;
                }
            }).observe(ul, {
                attributes: true, attributeFilter: ['class'], subtree: true
            });
        }
        place(activeLink(), false);
        setTimeout(function () { if (!cur) place(activeLink(), false); }, 450);
        setTimeout(function () { if (!cur) place(activeLink(), true); }, 1500);
        window.__s73NavDrop = function () { place(activeLink(), false); };
    }

    /* ---------- 5. Наклон карточек за курсором и блик-прожектор ---------- */

    var CARD_SEL = '.card, .tile, .lg-card, .quick-link, .accordion-item, .news-item, .timeline-item, .person, .director-card, .admin-card';
    var TILT_SEL = '.tile, .card, .quick-link, .person, .director-card, .admin-card';

    function initCardSpotlight() {
        if (!finePointer) return;
        var rafId = 0, pending = null, hot = null;
        function resetTilt(t) {
            if (!t) return;
            t.style.setProperty('--mo-tx', '0deg');
            t.style.setProperty('--mo-ty', '0deg');
        }
        function apply(ev) {
            var t = ev.target && ev.target.closest ? ev.target.closest(CARD_SEL) : null;
            if (t && t.closest('.preloader')) t = null;
            if (hot && hot !== t) { resetTilt(hot); hot = null; }
            if (!t) return;
            hot = t;
            var r = t.getBoundingClientRect();
            if (!r.width || !r.height) return;
            var x = ev.clientX - r.left, y = ev.clientY - r.top;
            t.style.setProperty('--mo-mx', x.toFixed(1) + 'px');
            t.style.setProperty('--mo-my', y.toFixed(1) + 'px');
            if (t.matches && t.matches(TILT_SEL)) {
                var nx = (y / r.height - 0.5) * 2;
                var ny = (x / r.width - 0.5) * 2;
                t.style.setProperty('--mo-tx', (nx * 1.2).toFixed(2) + 'deg');
                t.style.setProperty('--mo-ty', (ny * 1.4).toFixed(2) + 'deg');
            }
        }
        document.addEventListener('pointermove', function (e) {
            if (e.pointerType === 'touch') return;
            pending = e;
            if (rafId) return;
            rafId = requestAnimationFrame(function () { rafId = 0; if (pending) apply(pending); });
        }, { passive: true });
        document.documentElement.addEventListener('mouseleave', function () {
            if (hot) { resetTilt(hot); hot = null; }
        });
    }

    /* ---------- 6. Liquid-переход смены темы ---------- */

    function initThemeRipple() {
        function isDark() { return root.getAttribute('data-theme') === 'dark'; }

        function toggle(dark, which) {
            if (dark) root.setAttribute('data-theme', 'dark');
            else root.removeAttribute('data-theme');
            try { window.localStorage.setItem('school73-theme', dark ? 'dark' : 'light'); } catch (e) {}
            if (which === 'admin') return;
            var btn = document.getElementById('themeToggle');
            if (btn) {
                btn.setAttribute('aria-pressed', dark ? 'true' : 'false');
                btn.title = dark ? 'Включить светлую тему' : 'Включить тёмную тему';
            }
        }
        function wiggle(btn) {
            btn.classList.add('is-spinning');
            setTimeout(function () { btn.classList.remove('is-spinning'); }, 820);
        }

        document.addEventListener('click', function (e) {
            var btn = e.target && e.target.closest ? e.target.closest('#themeToggle, #adminThemeToggle') : null;
            if (!btn) return;
            e.preventDefault();
            e.stopPropagation();
            if (e.stopImmediatePropagation) e.stopImmediatePropagation();

            var which = btn.id === 'adminThemeToggle' ? 'admin' : 'site';
            var next = !isDark();

            if (reduce || !document.startViewTransition) {
                toggle(next, which);
                if (!reduce) wiggle(btn);
                return;
            }

            var r = btn.getBoundingClientRect();
            var x = r.left + r.width / 2, y = r.top + r.height / 2;
            var rad = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
            root.style.setProperty('--mo-vtx', x.toFixed(1) + 'px');
            root.style.setProperty('--mo-vty', y.toFixed(1) + 'px');
            root.style.setProperty('--mo-vt-r', Math.ceil(rad + 60) + 'px');

            var vt = null;
            try {
                vt = document.startViewTransition(function () {
                    toggle(next, which);
                    wiggle(btn);
                });
            } catch (err) {
                toggle(next, which);
                cleanup();
                return;
            }
            function cleanup() {
                root.style.removeProperty('--mo-vtx');
                root.style.removeProperty('--mo-vty');
                root.style.removeProperty('--mo-vt-r');
            }
            if (vt && vt.finished && vt.finished.finally) vt.finished.finally(cleanup);
            else if (vt && vt.finished) vt.finished.then(cleanup, cleanup);
            else cleanup();
        }, true);
    }

    /* ---------- 7. Усиление динамических элементов ---------- */

    function enhance() {
        var nodes = document.querySelectorAll(LIQUID_SEL);
        for (var i = 0; i < nodes.length; i++) bindLiquid(nodes[i]);
        if (finePointer) {
            var btns = document.querySelectorAll('.btn');
            for (var j = 0; j < btns.length; j++) bindMagnet(btns[j]);
        }
        var stagger = document.querySelectorAll('.page :is(.btn, .contact-action, .gallery-tab, .calc-tab, .calc-reset, .doc-chip)');
        for (var k = 0; k < stagger.length; k++) {
            var el = stagger[k];
            if (el.dataset.moStagger) continue;
            el.dataset.moStagger = '1';
            var p = el.parentElement;
            var idx = p ? Array.prototype.indexOf.call(p.children, el) : 0;
            if (idx < 0) idx = 0;
            el.style.setProperty('--mo-bd', String(Math.min(idx, 9)));
        }
    }

    /* ---------- 9. Запуск ---------- */

    function whenReady(cb) {
        var done = false;
        function fire() {
            if (done) return;
            done = true;
            document.removeEventListener('s73:preload-done', fire);
            cb();
        }
        if (!document.getElementById('preloader')) { fire(); return; }
        document.addEventListener('s73:preload-done', fire);
        /* Страховка: если прелоадер не подал сигнал (ошибка загрузки скрипта) —
           показываем контент после его минимальной длительности + запас */
        var fallback = Math.max(2700, (window.__S73_PRELOAD_MS || 0) + 700);
        setTimeout(fire, fallback);
    }

    function init() {
        if (reduce) {
            // Без анимаций: прелоадер не показываем, контент виден сразу.
            var pl = document.getElementById('preloader');
            if (pl && pl.parentNode) pl.parentNode.removeChild(pl);
            document.body.classList.remove('pl-lock');
            initThemeRipple();
            return;
        }

        root.classList.add('mo-ready');
        initNavDrop();
        initCardSpotlight();
        initThemeRipple();
        enhance();

        if ('MutationObserver' in window) {
            var moRaf = 0;
            var mo = new MutationObserver(function () {
                if (moRaf) return;
                moRaf = requestAnimationFrame(function () { moRaf = 0; enhance(); });
            });
            mo.observe(document.body, { childList: true, subtree: true });
        }

        whenReady(function () {
            root.classList.add('mo-go');
            initReveal();
        });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
