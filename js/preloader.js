/* ============================================================
   Прелоадер: показывается при загрузке страницы, скрывается
   после window.load (но не раньше MIN_SHOW), затем удаляется из DOM.
   Разметка .preloader и стили — в official.css (раздел 20).
   ============================================================ */
(function () {
    'use strict';
    var pl = document.getElementById('preloader');
    if (!pl) return;
    var body = document.body;
    var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var MIN_SHOW = reduce ? 450 : 1500;
    var FADE = reduce ? 0 : 650;
    var start = (window.performance && performance.now) ? performance.now() : Date.now();
    var done = false;
    body.classList.add('pl-lock');

    function hide() {
        if (done) return;
        done = true;
        var now = (window.performance && performance.now) ? performance.now() : Date.now();
        var wait = Math.max(0, MIN_SHOW - (now - start));
        setTimeout(function () {
            pl.classList.add('is-done');
            body.classList.remove('pl-lock');
            // Событие для слоя движения: после него запускается появление контента.
            try { document.dispatchEvent(new CustomEvent('s73:preload-done')); } catch (e) { /* старые браузеры */ }
            setTimeout(function () {
                if (pl && pl.parentNode) pl.parentNode.removeChild(pl);
            }, FADE);
        }, wait);
    }

    if (document.readyState === 'complete') hide();
    else window.addEventListener('load', hide, { once: true });
    // Страховка, если загрузка затянулась (например, внешний ресурс).
    setTimeout(hide, 6000);
})();
