/* Поиск по сайту МБОУ «Школа №73» (index.html, library.html, forum.html).
   Открывается кнопкой в шапке, по Ctrl+K (⌘K) и по «/» вне полей ввода.
   Индекс: window.__SEARCH_INDEX (js/search-index.js) + данные из DOM текущей
   страницы (на случай, если статический индекс не загрузился).
   Книги и темы форума дозагружаются через API (/api/library/books,
   /api/forum/topics): статика /data/** закрыта сервером.
   Выполненный запрос анонсируется событием document «s73:search»
   ({ detail: { query, q, page } }) — его слушает js/site-track.js.
   Публичный API: window.SiteSearch = { open, close, toggle, search, normalize, items, count, _scrollToEl } */
(function () {
    'use strict';

    var HINTS = ['школа', 'приём', 'расписание', 'директор', 'библиотека', 'ЕГЭ'];
    var LIMIT = 40;
    var STORE_TARGET = 'school73-search-target';

    var modal = null, input = null, body = null, btn = null;
    var isOpen = false, lastFocus = null, active = -1, currentResults = [], currentQuery = '';
    var ready = false, liveItems = [], staticItems = [];

    function $(sel, ctx) { return (ctx || document).querySelector(sel); }
    function $$(sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); }

    /* ---------- нормализация (как в scripts/build-search-index.js) ---------- */
    var WORD_RE = /[a-zа-я0-9]/;

    /* Возвращает { n: 'нормализованная строка', map: [индекс исходного символа для каждого символа n] } */
    function normMap(s) {
        var out = '', map = [], src = String(s || ''), lastSpace = true, i, c;
        for (i = 0; i < src.length; i++) {
            c = src.charAt(i).toLowerCase();
            if (c === 'ё') c = 'е';
            if (WORD_RE.test(c)) { out += c; map.push(i); lastSpace = false; }
            else if (!lastSpace) { out += ' '; map.push(i); lastSpace = true; }
        }
        while (out && out.charAt(out.length - 1) === ' ') { out = out.slice(0, -1); map.pop(); }
        return { n: out, map: map };
    }
    function normalize(s) { return normMap(s).n; }
    function tokensOf(s) {
        return normalize(s).split(' ').filter(function (t) { return t.length > 0; });
    }

    /* ---------- экранирование и подсветка ---------- */
    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    /* Подсветка: ищем токены в нормализованной строке, переносим на исходные
       индексы (map), накладываем маски, режем исходный текст на куски. */
    function highlight(text, tokens) {
        text = String(text || '');
        if (!tokens || !tokens.length) return esc(text);
        var nm = normMap(text), n = nm.n, map = nm.map;
        var mask = new Array(text.length), i, k, pos;
        for (k = 0; k < tokens.length; k++) {
            var t = tokens[k];
            if (!t) continue;
            pos = 0;
            while ((pos = n.indexOf(t, pos)) >= 0) {
                var a = map[pos], b = map[Math.min(n.length, pos + t.length) - 1];
                if (b === undefined) b = text.length - 1;
                for (i = a; i <= b && i < text.length; i++) mask[i] = 1;
                pos += t.length;
            }
        }
        var out = '', open = false, i2 = 0;
        function flush(end) {
            if (end > i2) {
                if (open) out += '</mark>';
                out += esc(text.slice(i2, end));
                i2 = end;
                open = false;
            }
        }
        for (i = 0; i < text.length; i++) {
            if (mask[i]) {
                flush(i);
                if (!open) { out += '<mark class="ss-mark">'; open = true; }
            } else if (open) {
                out += '</mark>'; open = false;
            }
        }
        if (open) out += '</mark>';
        if (i2 < text.length) out += esc(text.slice(i2));
        return out;
    }

    /* ---------- сбор данных ---------- */
    function loadStaticIndex() {
        var idx = window.__SEARCH_INDEX;
        if (!idx) { staticItems = []; return; }
        var list = Array.isArray(idx) ? idx : (idx.items || []);
        staticItems = list.map(function (it) {
            return Object.assign({}, it, {
                nt: normalize(it.title || ''),
                nk: normalize((it.title || '') + ' ' + (it.desc || '') + ' ' + (it.section || ''))
            });
        });
    }

    /* Дополнение из DOM текущей страницы: используется до/вместо статического индекса.
       .page[data-page] ищем по всему документу: на index.html не один <main>
       (у главной свой <main>), поэтому поиск внутри первого <main> давал 0 страниц. */
    function collectLive() {
        var out = [];
        /* SPA-страница index.html */
        var pages = $$('.page[data-page]');
        if (pages.length) {
            pages.forEach(function (page) {
                var slug = page.getAttribute('data-page') || '';
                var name = page.getAttribute('data-title') || slug;
                if (!slug) return;
                out.push({ kind: 'page', slug: slug, section: name, title: name });
                $$('.section-title, .tile-title', page).forEach(function (h) {
                    var t = (h.textContent || '').replace(/\s+/g, ' ').trim();
                    if (!t || /^Разделы сайта$/i.test(t)) return;
                    var desc = '';
                    var sub = h.parentElement && h.parentElement.querySelector('.section-subtitle');
                    if (sub) desc = (sub.textContent || '').replace(/\s+/g, ' ').trim();
                    out.push({ kind: 'section', slug: slug, section: name, title: t, desc: desc });
                });
            });
        } else {
            /* library.html / forum.html */
            var h1 = $('h1') || $('main h1');
            if (h1) out.push({ kind: 'page', slug: '', section: (h1.textContent || '').trim(), title: (h1.textContent || '').trim(), href: location.pathname.split('/').pop() || 'index.html' });
        }
        /* Футер (только на index.html). Цель якоря — footer#site-footer;
           если id ещё не проставлен, openResult/consumeStoredTarget найдут <footer>. */
        var footer = document.querySelector('footer');
        if (footer && pages.length) {
            $$('.footer-col h4', footer).forEach(function (h) {
                var t = (h.textContent || '').trim();
                if (t) out.push({ kind: 'anchor', slug: 'home', id: footer.id || 'site-footer', section: 'Контакты', title: t, desc: 'Футер сайта' });
            });
        }
        return out;
    }

    /* Книги/форум: данные могли появиться позже (после загрузки статического
       индекса) — дозагружаем из API один раз за жизнь страницы. */
    function canFetch() {
        return !!(window.fetch && /^https?:$/i.test(location.protocol || ''));
    }
    function apiGet(url) {
        return fetch(url, { cache: 'no-store', headers: { Accept: 'application/json' }, credentials: 'same-origin' })
            .then(function (r) { return r.ok ? r.json() : null; })
            .catch(function () { return null; });
    }
    function authorName(a) {
        if (!a) return '';
        if (typeof a === 'string') return a;
        return a.name || a.nickname || a.nick || a.login || '';
    }

    function loadItemsFromApi() {
        /* книги: GET /api/library/books → { items: [...] } */
        if (canFetch() && !window.__siteSearchBooksTried) {
            window.__siteSearchBooksTried = true;
            apiGet('/api/library/books').then(function (raw) {
                if (!raw) return;
                var arr = Array.isArray(raw) ? raw : (raw.items || raw.books || []);
                if (!Array.isArray(arr)) return;
                var have = {};
                staticItems.concat(liveItems).forEach(function (it) { if (it.kind === 'book') have[it.title] = 1; });
                var added = 0;
                arr.forEach(function (b) {
                    if (!b || !b.title || have[b.title]) return;
                    have[b.title] = 1;
                    var d = [b.author, b.subject, b.grade, b.description].filter(Boolean).join(' · ');
                    liveItems.push({ kind: 'book', slug: 'library', href: 'library.html', id: 'libCatalog' + (b.id ? '-' + b.id : ''), section: 'Онлайн-библиотека', title: String(b.title), desc: d });
                    added++;
                });
                if (added && isOpen) render(input ? input.value : '');
            });
        }
        /* форум: GET /api/forum/topics → { items: [темы], categories: [{id, title}] } */
        if (canFetch() && !window.__siteSearchForumTried) {
            window.__siteSearchForumTried = true;
            apiGet('/api/forum/topics').then(function (raw) {
                if (!raw) return;
                var cats = Array.isArray(raw.categories) ? raw.categories : [];
                var topics = Array.isArray(raw.items) ? raw.items : (Array.isArray(raw.topics) ? raw.topics : []);
                var catTitle = {};
                cats.forEach(function (c) { if (c && c.id != null) catTitle[String(c.id)] = String(c.title || c.name || ''); });
                var have = {};
                staticItems.concat(liveItems).forEach(function (it) { if (it.kind === 'forum') have[it.title] = 1; });
                var added = 0;
                cats.forEach(function (c) {
                    if (c && c.title && !have[String(c.title)]) {
                        have[String(c.title)] = 1;
                        liveItems.push({ kind: 'forum', slug: 'forum', href: 'forum.html', id: 'forumCat', section: 'Онлайн-форум', title: String(c.title), desc: 'Категория форума' });
                        added++;
                    }
                });
                topics.forEach(function (t) {
                    if (!t || !t.title) return;
                    var title = String(t.title);
                    if (have[title]) return;
                    have[title] = 1;
                    var ct = catTitle[String(t.category != null ? t.category : '')] || '';
                    var au = authorName(t.author);
                    var desc = [ct ? 'Тема в категории «' + ct + '»' : 'Тема форума', au ? 'автор: ' + au : ''].filter(Boolean).join(' · ');
                    liveItems.push({ kind: 'forum', slug: 'forum', href: 'forum.html', id: 'forumTopic' + (t.id ? '-' + t.id : ''), section: 'Онлайн-форум', title: title, desc: desc });
                    added++;
                });
                if (added && isOpen) render(input ? input.value : '');
            });
        }
    }

    function ensureReady() {
        if (ready) return;
        ready = true;
        loadStaticIndex();
        liveItems = collectLive();
        loadItemsFromApi();
    }

    function getItems() {
        ensureReady();
        var map = {}, out = [];
        /* приоритет: статический индекс + живой DOM (без дублей) */
        staticItems.concat(liveItems).forEach(function (it) {
            var key = (it.kind || 'section') + '|' + (it.slug || '') + '|' + (it.id || '') + '|' + (it.href || '') + '|' + (it.key || '') + '|' + (it.title || '');
            if (map[key]) return;
            map[key] = 1;
            if (!it.nt) {
                it.nt = normalize(it.title || '');
                it.nk = normalize((it.title || '') + ' ' + (it.desc || '') + ' ' + (it.section || ''));
            }
            out.push(it);
        });
        return out;
    }

    /* ---------- поиск ---------- */
    function rank(it, tokens, phrase) {
        var nt = it.nt || '', nk = it.nk || '';
        var score = 0;
        for (var i = 0; i < tokens.length; i++) {
            var t = tokens[i];
            var inT = nt.indexOf(t) >= 0, inK = nk.indexOf(t) >= 0;
            if (!inT && !inK) return -1;
            if (inT) {
                score += 8;
                if (nt.indexOf(t) === 0) score += 6;
                if (new RegExp('(^| )' + t).test(nt)) score += 3;
                if (nt === t) score += 10;
            } else score += 3;
            if (tokens.length > 1 && nk.indexOf(t) >= 0) score += 1;
        }
        if (phrase && nk.indexOf(phrase) >= 0) score += 8;
        if (it.kind === 'page') score += 6;
        else if (it.kind === 'section') score += 3;
        else if (it.kind === 'book') score += 1;
        else if (it.kind === 'info') score += 2;
        if (it.title && it.title.length > 60) score -= 2;
        return score;
    }

    function search(query) {
        var tokens = tokensOf(query);
        var phrase = normalize(query);
        var all = getItems();
        if (!tokens.length) return [];
        var scored = [];
        for (var i = 0; i < all.length; i++) {
            var s = rank(all[i], tokens, phrase);
            if (s >= 0) scored.push({ it: all[i], s: s });
        }
        scored.sort(function (a, b) {
            if (b.s !== a.s) return b.s - a.s;
            return String(a.it.title).localeCompare(String(b.it.title), 'ru');
        });
        return scored.slice(0, LIMIT).map(function (x) { return x.it; });
    }

    /* ---------- разметка результатов ---------- */
    var KIND_GROUP = { page: 'Разделы сайта', link: 'Разделы сайта', anchor: 'Разделы сайта', section: 'Страницы', info: 'Официальный сайт', doc: 'Документы', book: 'Книги', forum: 'Форум', external: 'Ресурсы' };
    var KIND_ORDER = ['Разделы сайта', 'Страницы', 'Официальный сайт', 'Документы', 'Книги', 'Форум', 'Ресурсы'];

    function iconSvg(kind) {
        var p = {
            page: '<path d="M4 5h7l3 3v11H4z"/><path d="M11 5v3h3"/>',
            section: '<path d="M5 6h14M5 12h14M5 18h9"/>',
            book: '<path d="M4 5.5c2.6-1 5.2-1 7.5.3v13c-2.3-1.3-4.9-1.3-7.5-.3z"/><path d="M20 5.5c-2.6-1-5.2-1-7.5.3v13c2.3-1.3 4.9-1.3 7.5-.3z"/>',
            info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 10.5v5M12 7.4v.2"/>',
            doc: '<path d="M6 3.5h8l4 4v13H6z"/><path d="M14 3.5v4h4"/>',
            forum: '<path d="M4 6h16v9H9l-5 4z"/>',
            external: '<path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/>'
        }[kind] || '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.4-4.4"/>';
        return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>';
    }

    function renderHints() {
        var h = '';
        h += '<p class="site-search-hint-label">Популярные запросы</p>';
        h += '<div class="site-search-hints">';
        HINTS.forEach(function (q) {
            h += '<button class="site-search-chip" type="button" data-ss-hint="' + esc(q) + '">' + esc(q) + '</button>';
        });
        h += '</div>';
        h += '<p class="site-search-meta">Поиск по разделам, документам, официальным сведениям и книгам. Например: «приём в 1 класс», «расписание», «устав».</p>';
        return h;
    }

    /* ---------- аналитика поиска ----------
       Событие «s73:search» слушает js/site-track.js (POST /api/track/search).
       Отправляем один раз на выполненный запрос: когда пользователь закончил
       печатать (пауза), либо сразу по Enter / клику по результату.
       Повтор того же запроса в пределах 1,5 с не отправляется. */
    var TRACK_PAUSE = 700;
    var TRACK_DEDUPE = 1500;
    var trackTimer = null, lastTrackedKey = '', lastTrackedAt = 0;

    function trackSearchNow(q) {
        if (trackTimer) { clearTimeout(trackTimer); trackTimer = null; }
        q = String(q == null ? '' : q).replace(/\s+/g, ' ').trim();
        var key = normalize(q);
        if (!key) return;
        var now = Date.now();
        if (key === lastTrackedKey && now - lastTrackedAt < TRACK_DEDUPE) return;
        lastTrackedKey = key;
        lastTrackedAt = now;
        try {
            document.dispatchEvent(new CustomEvent('s73:search', { detail: { query: q, q: q, page: currentPageName() } }));
        } catch (e) {}
    }
    function scheduleSearchTrack(q) {
        if (trackTimer) { clearTimeout(trackTimer); trackTimer = null; }
        q = String(q == null ? '' : q).replace(/\s+/g, ' ').trim();
        if (!q || !normalize(q)) return;
        trackTimer = setTimeout(function () { trackTimer = null; trackSearchNow(q); }, TRACK_PAUSE);
    }

    function render(query) {
        var q = String(query || '').trim();
        currentQuery = q;
        var tokens = tokensOf(q);
        if (!tokens.length) {
            currentResults = [];
            active = -1;
            if (trackTimer) { clearTimeout(trackTimer); trackTimer = null; }
            if (input) input.removeAttribute('aria-activedescendant');
            body.innerHTML = renderHints();
            bindHints();
            return;
        }
        var res = search(q);
        currentResults = res;
        active = res.length ? 0 : -1;
        scheduleSearchTrack(q);
        if (!res.length) {
            if (input) input.removeAttribute('aria-activedescendant');
            body.innerHTML = '<div class="site-search-empty">Ничего не найдено по запросу «' + esc(q) + '»<br><small>Попробуйте другие слова: «приём», «документы», «библиотека», «директор».</small></div>';
            return;
        }
        var groups = {}, order = [];
        res.forEach(function (it) {
            var g = KIND_GROUP[it.kind] || 'Страницы';
            if (!groups[g]) { groups[g] = []; order.push(g); }
            groups[g].push(it);
        });
        order.sort(function (a, b) { return KIND_ORDER.indexOf(a) - KIND_ORDER.indexOf(b); });
        /* Отображаемый порядок — по группам (KIND_ORDER), а не по score. Раньше
           currentResults оставался в порядке score, а data-ss-idx/active считались
           в порядке DOM: клик или Enter по видимому результату могли открыть
           ДРУГОЙ пункт, если группировка меняла порядок. Выравниваем. */
        var ordered = [];
        order.forEach(function (g) { ordered = ordered.concat(groups[g]); });
        currentResults = ordered;
        var n = 0, html = '';
        order.forEach(function (g) {
            var list = groups[g];
            html += '<div class="site-search-group"><div class="site-search-group-title">' + esc(g) + '</div><div class="site-search-results">';
            list.forEach(function (it) {
                var idx = n++;
                var uid = 'ss-opt-' + idx;
                var snippet = it.desc || '';
                html += '<div class="site-search-item' + (idx === 0 ? ' is-active' : '') + '" role="option" id="' + uid + '" aria-selected="' + (idx === 0 ? 'true' : 'false') + '" data-ss-idx="' + idx + '" tabindex="-1">' +
                    '<span class="site-search-item-ico" aria-hidden="true">' + iconSvg(it.kind) + '</span>' +
                    '<span class="site-search-item-main">' +
                    '<span class="site-search-item-head"><span class="site-search-item-crumb">' + esc(it.section || g) + '</span></span>' +
                    '<span class="site-search-item-title">' + highlight(it.title || '', tokens) + '</span>' +
                    (snippet ? '<span class="site-search-item-snippet">' + highlight(snippet, tokens) + '</span>' : '') +
                    '</span>' +
                    '<span class="site-search-item-arrow" aria-hidden="true">↗</span>' +
                    '</div>';
            });
            html += '</div></div>';
        });
        body.innerHTML = '<p class="site-search-meta">Найдено: ' + res.length + (res.length >= LIMIT ? '+' : '') + '</p>' + html;
        input.setAttribute('aria-activedescendant', 'ss-opt-0');
        bindItems();
        scrollActiveIntoView();
    }

    function bindHints() {
        $$('[data-ss-hint]', body).forEach(function (b) {
            b.addEventListener('click', function () {
                input.value = b.getAttribute('data-ss-hint') || '';
                input.focus();
                render(input.value);
                trackSearchNow(input.value);
            });
        });
    }

    function bindItems() {
        $$('.site-search-item', body).forEach(function (el) {
            el.addEventListener('click', function (e) { e.preventDefault(); activate(parseInt(el.getAttribute('data-ss-idx'), 10), true); });
            el.addEventListener('mousemove', function () {
                var idx = parseInt(el.getAttribute('data-ss-idx'), 10);
                if (idx !== active) setActive(idx, false);
            });
        });
    }

    function setActive(idx, scroll) {
        var list = $$('.site-search-item', body);
        if (!list.length) { active = -1; if (input) input.removeAttribute('aria-activedescendant'); return; }
        if (idx < 0) idx = list.length - 1;
        if (idx >= list.length) idx = 0;
        active = idx;
        list.forEach(function (el, i) {
            var on = i === idx;
            el.classList.toggle('is-active', on);
            el.setAttribute('aria-selected', on ? 'true' : 'false');
        });
        input.setAttribute('aria-activedescendant', list[idx].id);
        if (scroll !== false) list[idx].scrollIntoView({ block: 'nearest' });
    }
    function scrollActiveIntoView() { setActive(active, true); }

    /* ---------- навигация к результату ---------- */
    function currentPageName() {
        var p = (location.pathname || '').split('/').pop();
        return p || 'index.html';
    }
    function isIndexPage() { return currentPageName() === 'index.html' || currentPageName() === ''; }

    function scrollToEl(el, delay) {
        function go() {
            if (!el || !el.getBoundingClientRect) return;
            /* переход на другую страницу SPA мог ещё не применить — повтор через кадр */
            if (el.offsetParent === null) {
                var tries = 0;
                (function retry() {
                    if (el.offsetParent === null && tries < 6) { tries++; setTimeout(retry, 90); return; }
                    if (el.offsetParent === null) return;
                    doScroll(el);
                })();
                return;
            }
            doScroll(el);
        }
        function doScroll(node) {
            var y = node.getBoundingClientRect().top + (window.pageYOffset || 0) - 96;
            try { window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' }); }
            catch (e) { window.scrollTo(0, Math.max(0, y)); }
        }
        if (delay) setTimeout(go, delay); else go();
    }

    function storeTarget(v) {
        try { sessionStorage.setItem(STORE_TARGET, v); } catch (e) {}
    }

    /* Надёжный поиск цели перехода. Старый индекс пишет id 'site-footer',
       а у <footer> id может ещё не быть — тогда целью считаем сам <footer>. */
    function resolveTarget(id, it) {
        if (!id) return null;
        id = String(id);
        var el = document.getElementById(id);
        if (el) return el;
        if (id === 'site-footer' || /footer/i.test(id) || (it && it.section === 'Контакты')) {
            return document.querySelector('footer');
        }
        return null;
    }

    /* Открыть модалку официального сайта (index.html) с запасными вариантами:
       __siteOpenModal (js/site-extras.js) → клик по карточке-триггеру → якорь/главная. */
    function openInfoModal(key, id, it) {
        key = String(key || '').replace(/[^a-z0-9-]/gi, '');
        var opened = false;
        if (key && typeof window.__siteOpenModal === 'function') {
            try { opened = window.__siteOpenModal(key) !== false; } catch (e) {}
        }
        if (!opened && key) {
            var trg = null;
            try { trg = document.querySelector('.lg-card[href="#' + key + '"], .doc-chip[href="#' + key + '"], [data-modal="' + key + '"]'); } catch (e) {}
            if (trg && trg.click) { trg.click(); opened = true; }
        }
        if (!opened) {
            var el = resolveTarget(id || key, it);
            if (el) scrollToEl(el, 80);
            else if (isIndexPage() && location.hash !== '#/home') location.hash = '#/home';
        }
    }

    /* После загрузки страницы: проскроллить к сохранённой цели */
    function consumeStoredTarget() {
        var v = null;
        try { v = sessionStorage.getItem(STORE_TARGET); sessionStorage.removeItem(STORE_TARGET); } catch (e) {}
        if (!v) return;
        if (v.indexOf('modal:') === 0) {
            var k = v.slice(6);
            setTimeout(function () { openInfoModal(k, k, null); }, 350);
            return;
        }
        var target = resolveTarget(v, null);
        if (!target) return;
        setTimeout(function () { scrollToEl(target, 60); }, 380);
    }

    function openResult(it) {
        if (!it) return;
        close(true);
        var href = it.href || '';
        /* Внешние ссылки */
        if (/^https?:\/\//i.test(href)) { window.open(href, '_blank', 'noopener'); return; }
        if (/^mailto:|^tel:/i.test(href)) { location.href = href; return; }

        /* Книги — на странице библиотеки */
        if (it.kind === 'book') {
            var bookHash = it.id ? '#' + it.id : '#libCatalog';
            if (currentPageName() === 'library.html') {
                if (it.id && document.getElementById(it.id)) scrollToEl(document.getElementById(it.id), 80);
                else window.scrollTo({ top: 0, behavior: 'auto' });
                return;
            }
            storeTarget(it.id || 'libCatalog');
            location.href = 'library.html' + bookHash;
            return;
        }
        /* Форум */
        if (it.kind === 'forum') {
            if (currentPageName() === 'forum.html') {
                if (it.id && document.getElementById(it.id)) scrollToEl(document.getElementById(it.id), 80);
                else window.scrollTo({ top: 0, behavior: 'auto' });
                return;
            }
            storeTarget(it.id || '');
            location.href = 'forum.html';
            return;
        }
        /* Модалка официального сайта */
        if (it.kind === 'info') {
            if (isIndexPage()) {
                var slug = it.slug || 'home';
                if (location.hash !== '#/' + slug) location.hash = '#/' + slug;
                setTimeout(function () { openInfoModal(it.key, it.id, it); }, 220);
            } else {
                storeTarget('modal:' + it.key);
                location.href = 'index.html#/' + (it.slug || 'home');
            }
            return;
        }
        /* Якорь на index.html (разделы раздела) */
        var slug = it.slug || '';
        if (it.kind === 'page' && !slug) { location.href = href || 'index.html'; return; }
        if (it.kind === 'anchor' || it.kind === 'section' || it.kind === 'link' || it.kind === 'doc') {
            if (isIndexPage()) {
                if (slug && location.hash !== '#/' + slug) location.hash = '#/' + slug;
                if (it.id) {
                    setTimeout(function () {
                        var el = resolveTarget(it.id, it);
                        if (el) scrollToEl(el, 80);
                        else window.scrollTo({ top: 0, behavior: 'auto' });
                    }, 220);
                } else if (!slug) {
                    window.scrollTo({ top: 0, behavior: 'auto' });
                }
                return;
            }
            storeTarget(it.id || '');
            location.href = 'index.html' + (slug ? '#/' + slug : '');
            return;
        }
        if (href) { location.href = href; return; }
        if (slug) {
            if (isIndexPage()) {
                location.hash = '#/' + slug;
                if (it.id) setTimeout(function () { var el = resolveTarget(it.id, it); if (el) scrollToEl(el, 100); }, 240);
            } else {
                storeTarget(it.id || '');
                location.href = 'index.html#/' + slug;
            }
        }
    }

    function activate(idx, byUser) {
        var it = currentResults[idx];
        if (!it) return;
        if (byUser) trackSearchNow(currentQuery);
        openResult(it);
    }

    /* ---------- открытие/закрытие ---------- */
    function open() {
        if (!modal) return;
        ensureReady();
        /* мобильное меню не должно оставаться под окном поиска */
        var ml = document.getElementById('navLinks');
        var mt = document.getElementById('mobileToggle');
        if (ml && ml.classList.contains('show')) {
            ml.classList.remove('show');
            if (mt) { mt.setAttribute('aria-expanded', 'false'); mt.textContent = '☰'; }
        }
        isOpen = true;
        lastFocus = document.activeElement;
        modal.classList.add('is-open');
        modal.setAttribute('aria-hidden', 'false');
        document.body.classList.add('search-open');
        if (input) {
            input.setAttribute('aria-expanded', 'true');
            setTimeout(function () { input.focus(); if (input.value) input.select(); }, 40);
        }
        if (!input || !input.value) render('');
    }
    function close(silent) {
        if (!modal) return;
        if (!isOpen) return;
        isOpen = false;
        modal.classList.remove('is-open');
        modal.setAttribute('aria-hidden', 'true');
        document.body.classList.remove('search-open');
        if (input) input.setAttribute('aria-expanded', 'false');
        if (!silent && lastFocus && lastFocus.focus) { try { lastFocus.focus(); } catch (e) {} }
    }
    function toggle() { if (isOpen) close(); else open(); }

    function isTypingTarget(el) {
        if (!el) return false;
        var tag = (el.tagName || '').toLowerCase();
        if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
        if (el.isContentEditable) return true;
        if (el.closest && el.closest('[contenteditable="true"]')) return true;
        return false;
    }

    function init() {
        modal = document.getElementById('siteSearchModal');
        input = document.getElementById('siteSearchInput');
        body = document.getElementById('siteSearchResults');
        btn = document.getElementById('navSearchBtn');
        if (!modal || !input || !body) return;

        if (btn && !btn._ssBound) {
            btn._ssBound = true;
            btn.addEventListener('click', function (e) { e.preventDefault(); open(); });
        }

        modal.addEventListener('click', function (e) {
            if (e.target === modal || (e.target.closest && e.target.closest('[data-search-close]'))) { e.preventDefault(); close(); }
        });
        input.addEventListener('input', function () { render(input.value); });
        input.addEventListener('keydown', function (e) {
            if (e.key === 'ArrowDown') { e.preventDefault(); setActive(active + 1, true); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(active - 1, true); }
            else if (e.key === 'Enter') {
                e.preventDefault();
                if (active >= 0) activate(active, true);
                else trackSearchNow(currentQuery);
            }
            else if (e.key === 'Escape') { e.preventDefault(); close(); }
        });

        document.addEventListener('keydown', function (e) {
            if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'k' || e.key === 'K' || e.code === 'KeyK')) {
                e.preventDefault(); open(); return;
            }
            if (e.key === 'Escape' && isOpen) { e.preventDefault(); close(); return; }
            if (e.key === '/' && !isTypingTarget(e.target) && !e.ctrlKey && !e.metaKey && !e.altKey) {
                e.preventDefault(); open();
            }
        });

        render('');
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();

    consumeStoredTarget();

    window.SiteSearch = {
        open: open,
        close: function () { close(); },
        toggle: toggle,
        search: search,
        normalize: normalize,
        items: function () { return getItems(); },
        count: function () { return getItems().length; },
        _scrollToEl: scrollToEl
    };
})();
