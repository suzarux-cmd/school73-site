/* МБОУ «Школа №73» — переход между основным сайтом и подстраницами
   (библиотека, форум, главная).
   По клику на такую ссылку показываем «шторку»-заставку с названием страницы
   назначения: она мгновенно подхватывает переход, а затем браузер загружает
   документ, где уже стоит собственный (короткий) прелоадер этой страницы.
   Возврат на главную с подстраниц помечается флагом s73-return-fast в
   sessionStorage — тогда js/preloader.js показывает заставку главной короче.
   При prefers-reduced-motion шторка не используется (обычный переход).
   Без зависимости от библиотек. */
(function () {
    'use strict';

    var mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    var reduce = !!(mq && mq.matches);

    var LEAD = 360;                 /* длительность подъёма шторки, мс */
    var FALLBACK = 640;             /* страховка, если transitionend не пришёл, мс */
    var FLAG = 's73-return-fast';   /* флаг «вернулись с подстраницы» */

    var VARIANTS = {
        library: {
            overline: 'МБОУ «Школа №73» · г. о. Самара',
            name: 'Онлайн-библиотека',
            place: 'Читаем вместе'
        },
        forum: {
            overline: 'МБОУ «Школа №73» · г. о. Самара',
            name: 'Онлайн-форум',
            place: 'Школьное сообщество'
        },
        main: {
            overline: 'Муниципальное бюджетное общеобразовательное учреждение',
            name: 'Школа №73',
            place: 'г. о. Самара · с 1960 года'
        }
    };

    function pageKey(pathname) {
        var p = String(pathname || '').split('/').pop().toLowerCase();
        if (p === 'library.html') return 'library';
        if (p === 'forum.html') return 'forum';
        if (p === '' || p === 'index.html') return 'main';
        return '';
    }

    var here = pageKey(window.location.pathname);
    var curtain = null;
    var leaving = false;

    function ensureCurtain() {
        if (curtain) return curtain;
        curtain = document.createElement('div');
        curtain.className = 'pt-curtain';
        curtain.id = 'ptCurtain';
        curtain.setAttribute('aria-hidden', 'true');
        curtain.innerHTML =
            '<div class="pt-grid" aria-hidden="true"></div>' +
            '<div class="pt-stage" aria-hidden="true">' +
                '<div class="pt-dial"><svg viewBox="0 0 360 360" fill="none" aria-hidden="true" focusable="false">' +
                    '<circle class="pt-ring pt-ring-outer" cx="180" cy="180" r="172"/>' +
                    '<circle class="pt-ring pt-ticks" cx="180" cy="180" r="160" pathLength="60" stroke-dasharray="0.5 0.5"/>' +
                    '<circle class="pt-ring pt-ring-inner" cx="180" cy="180" r="112"/>' +
                    '<g class="pt-sweep"><circle class="pt-sweep-arc" cx="180" cy="180" r="112" pathLength="1" stroke-dasharray="0.1 0.9"/></g>' +
                    '<ellipse class="pt-orbit" cx="180" cy="180" rx="132" ry="50" transform="rotate(-18 180 180)"/>' +
                    '<circle class="pt-sat" cx="305.5" cy="139.2" r="3.4"/>' +
                    '<circle class="pt-sat" cx="54.5" cy="220.8" r="2.2"/>' +
                    '<rect class="pt-badge" x="132" y="132" width="96" height="96" rx="9"/>' +
                    '<text class="pt-badge-num" x="180" y="193.5" text-anchor="middle">73</text>' +
                '</svg></div>' +
                '<p class="pt-overline"></p>' +
                '<p class="pt-name"></p>' +
                '<p class="pt-place"></p>' +
            '</div>';
        document.body.appendChild(curtain);
        return curtain;
    }

    function showCurtain(v, cb) {
        var c = ensureCurtain();
        var t = c.querySelector('.pt-overline');
        var n = c.querySelector('.pt-name');
        var p = c.querySelector('.pt-place');
        if (t) t.textContent = v.overline;
        if (n) n.textContent = v.name;
        if (p) p.textContent = v.place;
        c.classList.remove('is-in');
        void c.offsetWidth; /* перезапуск перехода clip-path */

        var fired = false;
        function go() {
            if (fired) return;
            fired = true;
            c.removeEventListener('transitionend', onEnd);
            if (cb) cb();
        }
        function onEnd(e) {
            if (e.target === c && e.propertyName === 'clip-path') go();
        }
        c.addEventListener('transitionend', onEnd);
        window.requestAnimationFrame(function () { c.classList.add('is-in'); });
        /* Шторка поднимается за LEAD мс; переходим, как только она закроет экран
           (transitionend), либо по страховке FALLBACK, если событие не пришло. */
        window.setTimeout(go, FALLBACK);
    }

    document.addEventListener('click', function (e) {
        if (e.defaultPrevented || e.button !== 0) return;
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
        if (!a) return;
        if (a.target && a.target !== '_self') return;
        if (a.hasAttribute('download')) return;
        var raw = a.getAttribute('href');
        if (!raw || raw.charAt(0) === '#' || /^(mailto:|tel:|javascript:)/i.test(raw)) return;

        var url;
        try { url = new URL(raw, window.location.href); } catch (err) { return; }
        if (url.origin !== window.location.origin) return;

        var dest = pageKey(url.pathname);
        if (!dest || dest === here) return; /* внутренние якоря и переходы по хэшу не трогаем */

        if (leaving) { e.preventDefault(); return; }
        leaving = true;

        if (dest === 'main') {
            try { window.sessionStorage.setItem(FLAG, '1'); } catch (err) {}
        }
        if (reduce) return; /* без анимаций: обычный переход, прелоадер страницы короткий */

        e.preventDefault();
        var href = url.href;
        showCurtain(VARIANTS[dest], function () { window.location.href = href; });
    });

    /* Возврат из bfcache: убираем шторку и снимаем блокировку */
    window.addEventListener('pageshow', function (e) {
        if (!e.persisted) return;
        leaving = false;
        if (curtain) curtain.classList.remove('is-in');
    });

    /* Шторку создаём заранее (она полностью обрезана clip-path и не видна):
       так её первая отрисовка не задерживает старт перехода по клику. */
    if (document.body) ensureCurtain();
})();
