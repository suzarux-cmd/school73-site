/* МБОУ «Школа №73» — основные скрипты объединённого сайта.
   Одна страница (index.html) с маршрутами #/...: каждая «страница» — блок
   .page[data-page]. Здесь: тема, роутер, сворачиваемая навигация, мобильное
   меню, выпадающий список «⋯», фотогалерея с лайтбоксом, аккордеоны и
   контактная форма (mailto). */
(function () {
    'use strict';

    var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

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
        var btn = document.getElementById('themeToggle');
        if (btn) {
            btn.setAttribute('aria-pressed', theme === 'dark' ? 'true' : 'false');
            btn.title = theme === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему';
        }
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
            });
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
        return 'home';
    }

    function setActiveNav(slug) {
        $$('.nav-links a').forEach(function (a) {
            var is = (a.getAttribute('href') === '#/' + slug);
            a.classList.toggle('active', is);
            if (is) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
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
            if (scrollTo === true) {
                window.scrollTo({ top: 0, behavior: 'auto' });
            } else {
                var target = document.getElementById(scrollTo);
                if (!target) target = document.getElementById(slug + '-' + scrollTo);
                if (target) scrollToTarget(target);
                else window.scrollTo({ top: 0, behavior: 'auto' });
            }
        }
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

        document.addEventListener('click', function (e) {
            if (!e.target.closest) return;
            /* ссылки/кнопки с data-scroll — переход к секции (возможно, на другой странице) */
            var trigger = e.target.closest('button[data-scroll], a[data-scroll]');
            if (trigger) {
                var scroll = trigger.getAttribute('data-scroll');
                var href = trigger.getAttribute('href');
                var tEl = document.getElementById(scroll);
                if (tEl) { e.preventDefault(); scrollToTarget(tEl, 110); return; }
                if (href) {
                    e.preventDefault();
                    var slug = href.replace(/^#\//, '');
                    if (PAGES[slug]) {
                        window.location.hash = '#/' + slug;
                        window.setTimeout(function () {
                            var t = document.getElementById(scroll) || document.getElementById(slug + '-' + scroll);
                            if (t) scrollToTarget(t, 110);
                        }, 80);
                    }
                    if (href === scroll) return;
                    return;
                }
            }
            /* внутренние якоря внутри страницы: #docs-N, #main-info ... */
            var a = e.target.closest('a[href^="#"]');
            if (!a) return;
            var h = a.getAttribute('href');
            if (!h || h.length < 2 || h.charAt(0) !== '#' || h.charAt(1) === '/') return;
            var t = document.getElementById(h.slice(1));
            if (t) {
                e.preventDefault();
                scrollToTarget(t, 110);
                try { history.replaceState(null, '', h); } catch (err) {}
            }
        });
    }

    /* ============================================================
       Сворачиваемая навигация: прячется при прокрутке вниз
       ============================================================ */
    function initNavAutoHide() {
        var nav = document.getElementById('siteNav');
        if (!nav) return;
        var lastY = window.pageYOffset || 0;
        var hidden = false;
        var ticking = false;

        function update() {
            ticking = false;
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
            }
            lastY = y;
        }

        window.addEventListener('scroll', function () {
            if (ticking) return;
            ticking = true;
            window.requestAnimationFrame(update);
        }, { passive: true });
        window.addEventListener('resize', update, { passive: true });
    }

    /* ============================================================
       Вход/профиль в шапке
       ============================================================ */
    function initNavAuth() {
        var tools = document.querySelector('.nav-tools');
        if (!tools || !window.SiteAuth || typeof window.SiteAuth.mountAuthButton !== 'function') return;
        window.SiteAuth.mountAuthButton(tools);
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
            });
        }
    }

    /* ============================================================
       Панель навигации: если пункты не влезают в строку —
       прячем их в «⋯», чтобы ссылки не наезжали на логотип и кнопки.
       ============================================================ */
    function initNavOverflow() {
        var nav = document.getElementById('siteNav');
        var ul = nav && $('.nav-links', nav);
        if (!ul) return;
        var links = $$(':scope > li', ul).filter(function (li) {
            return !li.classList.contains('nav-more') && li.querySelector('a');
        });
        if (links.length < 2) return;

        var more = document.createElement('li');
        more.className = 'nav-more';
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'nav-more-btn';
        btn.setAttribute('aria-haspopup', 'true');
        btn.setAttribute('aria-expanded', 'false');
        btn.setAttribute('aria-label', 'Показать остальные разделы');
        btn.textContent = '⋯';
        var list = document.createElement('div');
        list.className = 'nav-more-list';
        more.appendChild(btn);
        more.appendChild(list);

        function signature(hidden) {
            return hidden.map(function (li) { return li.textContent.trim(); }).join('|');
        }

        /* порядок и содержимое скрытых пунктов сохраняем как в меню */
        function buildList(hidden) {
            var sig = signature(hidden);
            if (list.__sig === sig) return;
            list.innerHTML = '';
            hidden.forEach(function (li) {
                var link = li.querySelector('a');
                if (!link) return;
                var a = document.createElement('a');
                a.href = link.getAttribute('href');
                a.innerHTML = link.innerHTML;
                a.className = link.className;
                a.addEventListener('click', function () { setOpen(false); });
                list.appendChild(a);
            });
            list.__sig = sig;
        }

        var isOpen = false;
        function setOpen(open) {
            isOpen = !!open;
            more.classList.toggle('is-open', isOpen);
            btn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
        }

        btn.addEventListener('click', function (e) {
            e.preventDefault();
            e.stopPropagation();
            setOpen(!isOpen);
        });
        document.addEventListener('click', function (e) {
            if (!more.contains(e.target)) setOpen(false);
        });
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape') setOpen(false);
        });

        function layout() {
            var vw = window.innerWidth || document.documentElement.clientWidth;
            if (vw <= 1250) {
                more.classList.add('is-hidden');
                ul.classList.remove('has-more');
                links.forEach(function (li) { li.style.display = ''; });
                if (list.innerHTML) list.innerHTML = '';
                list.__sig = '';
                setOpen(false);
                return;
            }
            links.forEach(function (li) { li.style.display = ''; });
            more.classList.add('is-hidden');
            ul.classList.remove('has-more');
            var gap = parseFloat(window.getComputedStyle(ul).columnGap || 0) || 0;
            var avail = ul.clientWidth;
            var base = 0;
            links.forEach(function (li) { base += li.getBoundingClientRect().width + gap; });
            if (base <= avail) {
                ul.classList.remove('has-more');
                if (list.innerHTML) list.innerHTML = '';
                list.__sig = '';
                setOpen(false);
                return;
            }
            /* показываем «⋯» и убираем пункты с конца, пока всё не уложится */
            var MORE_W = 34 + 2 + gap; /* кнопка + рамка */
            more.classList.remove('is-hidden');
            ul.classList.add('has-more');
            var hidden = [];
            for (var i = links.length - 1; i >= 0 && base + MORE_W > avail; i--) {
                var w = links[i].getBoundingClientRect().width + gap;
                links[i].style.display = 'none';
                hidden.unshift(links[i]);
                base -= w;
                avail = ul.clientWidth;
            }
            buildList(hidden);
        }

        ul.appendChild(more);

        var raf = 0;
        function schedule() {
            if (raf) return;
            raf = window.requestAnimationFrame(function () { raf = 0; layout(); });
        }
        if (window.ResizeObserver) {
            var ro = new ResizeObserver(schedule);
            ro.observe(ul);
            ro.observe(nav);
        }
        window.addEventListener('resize', schedule);
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(schedule);
        window.__s73NavLayout = layout;
        layout();
        window.setTimeout(layout, 400);
        window.setTimeout(layout, 1400);
    }

    /* ============================================================
       Фотогалерея: альбомы и лайтбокс
       ============================================================ */
    function initGallery() {
        var tabs = $$('.gallery-tab');
        var gallery = document.getElementById('schoolGallery');
        var empty = document.getElementById('galleryEmpty');
        var lb = document.getElementById('lightbox');
        if (!gallery) return;

        var items = $$('.gallery-item', gallery);
        var img = document.getElementById('lightboxImg');
        var cap = document.getElementById('lightboxCaption');
        var cnt = document.getElementById('lightboxCounter');
        var visible = items.slice();
        var index = 0;

        function applyFilter(album) {
            visible = [];
            items.forEach(function (it) {
                var match = album === 'all' || it.getAttribute('data-album') === album;
                it.classList.toggle('is-hidden', !match);
                if (match) visible.push(it);
            });
            if (empty) empty.hidden = visible.length > 0;
        }

        tabs.forEach(function (tab) {
            tab.addEventListener('click', function () {
                tabs.forEach(function (t) {
                    var on = t === tab;
                    t.classList.toggle('is-active', on);
                    t.setAttribute('aria-selected', on ? 'true' : 'false');
                });
                applyFilter(tab.getAttribute('data-album') || 'all');
            });
        });

        function show(i) {
            if (!img || !visible.length) return;
            index = (i + visible.length) % visible.length;
            var it = visible[index];
            var src = it.getAttribute('data-src') || (it.querySelector('img') ? it.querySelector('img').getAttribute('src') : '');
            var caption = it.getAttribute('data-caption') || '';
            var pic = it.querySelector('img');
            img.src = src || '';
            img.alt = pic ? (pic.getAttribute('alt') || caption) : caption;
            if (cap) cap.textContent = caption;
            if (cnt) cnt.textContent = (index + 1) + ' / ' + visible.length;
        }

        function open(i) {
            if (!lb || !img) return;
            show(i);
            lb.hidden = false;
            lb.classList.add('is-open');
            lb.setAttribute('aria-hidden', 'false');
            document.body.style.overflow = 'hidden';
        }

        function close() {
            if (!lb) return;
            lb.hidden = true;
            lb.classList.remove('is-open');
            lb.setAttribute('aria-hidden', 'true');
            document.body.style.overflow = '';
        }

        items.forEach(function (it) {
            it.addEventListener('click', function () { open(visible.indexOf(it)); });
            it.addEventListener('keydown', function (e) {
                if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(visible.indexOf(it)); }
            });
        });

        if (lb) {
            lb.addEventListener('click', function (e) {
                if (e.target === lb || (e.target.closest && e.target.closest('[data-lb-close]'))) close();
                else if (e.target.closest && e.target.closest('[data-lb-prev]')) show(index - 1);
                else if (e.target.closest && e.target.closest('[data-lb-next]')) show(index + 1);
            });
            document.addEventListener('keydown', function (e) {
                if (lb.hidden) return;
                if (e.key === 'Escape') close();
                else if (e.key === 'ArrowLeft') show(index - 1);
                else if (e.key === 'ArrowRight') show(index + 1);
            });
        }

        applyFilter('all');
    }

    /* ============================================================
       Аккордеоны
       ============================================================ */
    function initAccordions() {
        $$('.accordion-header').forEach(function (btn) {
            var item = btn.closest('.accordion-item');
            var content = item ? item.querySelector('.accordion-content') : null;
            if (!content) return;
            btn.addEventListener('click', function () {
                var open = !content.classList.contains('open');
                content.classList.toggle('open', open);
                if (item) item.classList.toggle('open', open);
                btn.setAttribute('aria-expanded', open ? 'true' : 'false');
                if (open) {
                    content.style.maxHeight = content.scrollHeight + 'px';
                } else {
                    // Плавное закрытие: фиксируем текущую высоту и сжимаем её до нуля пружиной.
                    content.style.maxHeight = content.scrollHeight + 'px';
                    void content.offsetHeight;
                    content.style.maxHeight = '0px';
                }
            });
            content.addEventListener('transitionend', function (e) {
                if (e.propertyName !== 'max-height') return;
                content.style.maxHeight = content.classList.contains('open') ? 'none' : '';
            });
        });
    }

    /* ============================================================
       Контактная форма → письмо в почтовый клиент
       ============================================================ */
    function initForm() {
        $$('form.contact-form').forEach(function (form) {
            form.addEventListener('submit', function (e) {
                e.preventDefault();
                if (!form.reportValidity()) return;
                var data = new FormData(form);
                var get = function (k) { return (data.get(k) || '').toString().trim(); };
                var alumni = form.hasAttribute('data-alumni-form');
                var subject = (alumni ? 'Анкета выпускника' : 'Сообщение с сайта') +
                    (get('name') ? ' — ' + get('name') : '');
                var lines = [];
                if (get('name')) lines.push('Имя: ' + get('name'));
                if (get('pet')) lines.push('Питомец: ' + get('pet'));
                if (get('year')) lines.push('Год выпуска: ' + get('year'));
                if (get('email')) lines.push('E-mail: ' + get('email'));
                if (get('message')) lines.push('', 'Сообщение:', get('message'));
                window.location.href = 'mailto:school73-samara@mail.ru?subject=' +
                    encodeURIComponent(subject) + '&body=' + encodeURIComponent(lines.join('\n'));
            });
        });
    }

    /* ============================================================
       Запуск
       ============================================================ */
    function init() {
        initTheme();
        initRouter();
        initNavAutoHide();
        initMobile();
        initNavAuth();
        initNavOverflow();
        initAccordions();
        initForm();
        initGallery();
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
