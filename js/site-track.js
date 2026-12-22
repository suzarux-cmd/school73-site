/* ============================================================
   Сбор статистики посещаемости (аналитика, фича 38)
   Отправляет анонимное событие просмотра страницы на сервер:
   /api/track (pageview) и /api/track/search (поисковый запрос).
   Не хранит персональных данных: только имя страницы,
   источник перехода, язык, размер окна и случайный ID сессии.
   ============================================================ */
(function () {
    'use strict';
    var ENDPOINT = '/api/track';
    var sid = '';
    try {
        sid = sessionStorage.getItem('s73-visit') || '';
        if (!sid) {
            sid = 'v' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
            sessionStorage.setItem('s73-visit', sid);
        }
    } catch (e) { sid = 'v' + Math.random().toString(36).slice(2, 10); }

    function send(payload, url) {
        try {
            var body = JSON.stringify(payload);
            if (navigator.sendBeacon) {
                var blob = new Blob([body], { type: 'application/json' });
                if (navigator.sendBeacon(url || ENDPOINT, blob)) return;
            }
            fetch(url || ENDPOINT, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: body,
                keepalive: true,
                credentials: 'same-origin'
            }).catch(function () {});
        } catch (e) {}
    }

    function pageName() {
        var h = window.location.hash || '';
        var m = h.match(/^#\/([a-z-]+)/);
        if (m) return m[1];
        var file = (window.location.pathname || '/').split('/').pop() || 'index.html';
        return file.replace(/\.html?$/i, '') || 'index';
    }

    function referrerKind() {
        try {
            var r = document.referrer || '';
            if (!r) return 'direct';
            var host = new URL(r).hostname.replace(/^www\./, '');
            if (host === window.location.hostname) return 'internal';
            if (/google|yandex|bing|duckduckgo|mail\.ru|search\.rambler/.test(host)) return 'search';
            return 'external';
        } catch (e) { return 'other'; }
    }

    var lastPage = '';
    var lastSent = 0;

    function trackPage() {
        var p = pageName();
        if (p === lastPage && Date.now() - lastSent < 1500) return;
        lastPage = p;
        lastSent = Date.now();
        send({
            type: 'pageview',
            page: p,
            ref: referrerKind(),
            sid: sid,
            lang: navigator.language || '',
            vw: window.innerWidth || 0,
            path: (window.location.pathname || '/').slice(0, 120)
        });
    }

    /* ловим запросы поиска внутри страницы (если поиск есть на странице) */
    function hookSearch() {
        document.addEventListener('s73:search', function (e) {
            var q = e && e.detail && e.detail.query ? String(e.detail.query) : '';
            if (!q) return;
            send({ type: 'search', q: q.slice(0, 120), page: pageName(), sid: sid }, ENDPOINT + '/search');
        });
    }

    document.addEventListener('DOMContentLoaded', function () {
        trackPage();
        hookSearch();
        window.addEventListener('hashchange', function () { setTimeout(trackPage, 30); });
    });
    window.addEventListener('pagehide', function () { trackPage(); });
})();
