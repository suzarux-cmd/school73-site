/* Прелоадер «Титульный лист».
   Показывает циферблат, словесный знак школы и линейку загрузки: считает
   прогресс до 100 %, меняет стадии и поднимает «штору» clip-path. Минимальное
   время показа — 4,2 с (при prefers-reduced-motion — 0,5 с, без анимаций).
   Без зависимости от библиотек. */
(function () {
    'use strict';

    var pl = document.getElementById('preloader');
    if (!pl) return;

    var body = document.body;
    var mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    var reduce = !!(mq && mq.matches);

    var MIN_SHOW = reduce ? 500 : 4200;
    var EXIT = reduce ? 0 : 900;
    var STAGES = [
        { at: 0, text: 'Открываем страницу' },
        { at: 950, text: 'Собираем разделы' },
        { at: 2000, text: 'Готовим документы' },
        { at: 3100, text: 'Последние штрихи' }
    ];

    var stageEl = document.getElementById('plStageText');
    var countEl = document.getElementById('plCount');
    var barEl = document.getElementById('plProgressBar');
    var outerEl = pl.querySelector('.pl-ring-progress');

    var start = now();
    var loaded = document.readyState === 'complete';
    var done = false;
    var raf = 0;
    var curStage = -1;
    var curCount = -1;

    /* Длительность показа доступна тестам и слою анимаций (js/motion.js). */
    window.__S73_PRELOAD_MS = MIN_SHOW;

    body.classList.add('pl-lock');

    function now() {
        return window.performance && performance.now ? performance.now() : Date.now();
    }

    /* Плавное торможение: быстро стартуем, мягко подходим к 100 % */
    function easeOutQuad(t) {
        return 1 - (1 - t) * (1 - t);
    }

    function apply(p) {
        var c = Math.round(p * 100);
        var cText = ('00' + c).slice(-3);
        if (cText !== curCount) {
            curCount = cText;
            if (countEl) countEl.textContent = cText;
        }
        if (barEl) barEl.style.transform = 'scaleX(' + p.toFixed(4) + ')';
        if (outerEl) outerEl.style.strokeDashoffset = (1 - p).toFixed(4);
    }

    function setStage(idx) {
        if (idx === curStage) return;
        curStage = idx;
        if (!stageEl) return;
        stageEl.textContent = STAGES[idx].text;
        if (!reduce && stageEl.animate) {
            stageEl.animate(
                [
                    { opacity: 0, transform: 'translate3d(0, 6px, 0)' },
                    { opacity: 1, transform: 'none' }
                ],
                { duration: 320, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' }
            );
        }
    }

    function stageIndex(elapsed) {
        var idx = 0;
        for (var i = 0; i < STAGES.length; i++) {
            if (elapsed >= STAGES[i].at) idx = i;
        }
        return idx;
    }

    function remove() {
        if (pl && pl.parentNode) pl.parentNode.removeChild(pl);
    }

    function finish() {
        if (done) return;
        done = true;
        if (raf) cancelAnimationFrame(raf);
        pl.classList.add('is-done');
        body.classList.remove('pl-lock');
        try {
            document.dispatchEvent(new CustomEvent('s73:preload-done'));
        } catch (e) {}
        if (EXIT <= 0) remove();
        else setTimeout(remove, EXIT);
    }

    function tick() {
        if (done) return;
        var elapsed = now() - start;
        var t = Math.max(0, Math.min(1, elapsed / MIN_SHOW));
        var p = easeOutQuad(t);
        /* Пока страница не загрузилась, счётчик не торопим — ждём на 90 % */
        if (!loaded) p = Math.min(p, 0.9);
        setStage(stageIndex(elapsed));
        apply(p);
        if (loaded && elapsed >= MIN_SHOW) {
            setStage(STAGES.length - 1);
            apply(1);
            finish();
            return;
        }
        raf = requestAnimationFrame(tick);
    }

    if (!loaded) {
        window.addEventListener('load', function () { loaded = true; }, { once: true });
    }
    /* Страховка: если событие load не пришло за 9 секунд — всё равно завершаем */
    setTimeout(function () { loaded = true; }, 9000);

    if (reduce) {
        apply(1);
        setStage(STAGES.length - 1);
        setTimeout(finish, MIN_SHOW);
    } else {
        apply(0);
        setStage(0);
        raf = requestAnimationFrame(tick);
    }
})();
