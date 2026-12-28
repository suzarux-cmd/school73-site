/* ============================================================
   Школа №73 — ВЕРХНИЙ СЛАЙДЕР «Подробнее» (hero-strip, v2.0)
   Только главная страница (index.html); подключается с defer.
   Стили: css/hero-strip.css.

   Разметка (генерируется один раз, руками не трогается):
     .page-brow
       button.brow-pill[type=button][aria-expanded][aria-controls="brow-<page>"]
       .brow-list#brow-<page>[role=region][aria-hidden] > .brow-track > span.pill ...

   Поведение:
     • наведение (точный указатель) — открытие с коротким намерением (70 мс),
       закрытие после ухода курсора (220 мс);
     • клик — закрепляет открытый список (pin); повторный клик — закрывает
       (и не даёт наведению тут же открыть его снова, пока курсор не уйдёт);
     • Tab → фокус на кнопке открывает список; Enter/Space — переключает;
       Escape — закрывает и возвращает фокус на кнопку; уход фокуса — закрывает;
     • клик вне слайдера или смена страницы (#hash) — закрывает;
     • открыт всегда только один слайдер;
     • тач: тап = клик (открыть/закрыть), наведения нет.
   ============================================================ */
(function () {
  'use strict';

  var FINE = window.matchMedia ? window.matchMedia('(hover: hover) and (pointer: fine)') : null;
  var OPEN_DELAY = 70;          // задержка намерения при наведении
  var CLOSE_DELAY = 220;        // пауза после ухода курсора
  var FOCUS_CLOSE_DELAY = 120;  // пауза после ухода фокуса

  var LABEL_OPEN = 'Подробнее о разделе';
  var LABEL_CLOSED = 'Свернуть «Подробнее»';

  var strips = [];
  var keyboard = false; // последним действием была клавиатура (Tab и т.п.)
  var hoverMuted = false; // после смены страницы наведение не открывает слайдер, пока курсор не сдвинется

  function finePointer() {
    return !!(FINE && FINE.matches);
  }

  function isKeyboardKey(key) {
    if (!key) return false;
    if (key === 'Tab' || key === 'Enter' || key === ' ' || key === 'Spacebar') return true;
    if (key.indexOf('Arrow') === 0) return true;
    return key === 'Home' || key === 'End' || key === 'PageUp' || key === 'PageDown';
  }

  /* ---------- закрытие всех, кроме указанного ---------- */
  function closeOthers(except) {
    strips.forEach(function (o) {
      if (o === except) return;
      if (!o.isOpen() && !o.brow.classList.contains('is-open')) return;
      o.pinned = false;
      o.hoverOpen = false;
      o.kbFocus = false;
      o.hoverSuppressed = false;
      o.clearTimers();
      o.paint(false);
    });
  }

  function closeAll() {
    strips.forEach(function (o) {
      o.pinned = false;
      o.hoverOpen = false;
      o.kbFocus = false;
      o.hoverSuppressed = false;
      o.clearTimers();
      o.paint(false);
    });
  }

  /* ---------- привязка одного .page-brow ---------- */
  function bind(brow) {
    if (brow.__heroStrip) return brow.__heroStrip;
    var btn = brow.querySelector('.brow-pill');
    var list = brow.querySelector('.brow-list');
    if (!btn || !list) return null; // это не слайдер (например, быстрые переходы библиотеки/форума)

    var pills = Array.prototype.slice.call(list.querySelectorAll('.pill'));
    pills.forEach(function (p, i) { p.style.setProperty('--i', String(i)); });

    var s = {
      brow: brow,
      btn: btn,
      list: list,
      pins: pills,
      pinned: false,         // закреплён кликом / Enter
      hoverOpen: false,      // открыт наведением
      kbFocus: false,        // открыт клавиатурным фокусом
      hoverSuppressed: false,// курсор ещё не покинул слайдер после закрытия кликом/Esc
      suppressFocus: false,  // разовый флаг: не открывать от программного фокуса
      openTimer: null,
      closeTimer: null
    };

    s.isOpen = function () { return s.pinned || s.hoverOpen || s.kbFocus; };

    s.clearTimers = function () {
      if (s.openTimer) { clearTimeout(s.openTimer); s.openTimer = null; }
      if (s.closeTimer) { clearTimeout(s.closeTimer); s.closeTimer = null; }
    };

    s.paint = function (open) {
      brow.classList.toggle('is-open', open);
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      btn.setAttribute('aria-label', open ? LABEL_CLOSED : LABEL_OPEN);
      list.setAttribute('aria-hidden', open ? 'false' : 'true');
    };

    s.sync = function () {
      var open = s.isOpen();
      if (open) closeOthers(s);
      s.paint(open);
    };

    function scheduleClose(ms) {
      if (s.closeTimer) { clearTimeout(s.closeTimer); s.closeTimer = null; }
      s.closeTimer = setTimeout(function () {
        s.closeTimer = null;
        if (s.pinned || s.kbFocus) return;
        s.sync();
      }, ms);
    }

    /* --- указатель: намерение открыть --- */
    brow.addEventListener('pointerenter', function (e) {
      if (!finePointer()) return;
      if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
      if (s.closeTimer) { clearTimeout(s.closeTimer); s.closeTimer = null; }
      if (hoverMuted) return; // курсор «унаследован» от прошлой страницы (layout сменился под ним)
      if (s.hoverSuppressed || s.hoverOpen || s.openTimer) return;
      s.openTimer = setTimeout(function () {
        s.openTimer = null;
        if (s.hoverSuppressed || hoverMuted) return;
        if (brow.matches && !brow.matches(':hover')) return;
        s.hoverOpen = true;
        s.sync();
      }, OPEN_DELAY);
    });

    /* --- указатель ушёл: закрыть с паузой, если не закреплён --- */
    brow.addEventListener('pointerleave', function () {
      s.hoverSuppressed = false;
      if (s.openTimer) { clearTimeout(s.openTimer); s.openTimer = null; }
      if (s.hoverOpen) s.hoverOpen = false;
      if (!s.pinned && !s.kbFocus) scheduleClose(CLOSE_DELAY);
      else if (!s.isOpen()) s.sync();
    });

    /* --- клавиатурный фокус --- */
    brow.addEventListener('focusin', function () {
      if (!keyboard || s.suppressFocus) return;
      if (s.closeTimer) { clearTimeout(s.closeTimer); s.closeTimer = null; }
      if (s.kbFocus) return;
      s.kbFocus = true;
      s.sync();
    });

    brow.addEventListener('focusout', function (e) {
      if (e.relatedTarget && brow.contains(e.relatedTarget)) return;
      if (s.kbFocus) s.kbFocus = false;
      if (!s.pinned) scheduleClose(FOCUS_CLOSE_DELAY);
    });

    /* --- клик по кнопке --- */
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      var fromKeyboard = e.detail === 0; // Enter/Space на кнопке (или программный click())
      if (fromKeyboard) {
        if (s.isOpen()) {
          // закрыть; фокус остаётся на кнопке, повторный Enter откроет снова
          s.pinned = false;
          s.hoverOpen = false;
          s.kbFocus = false;
          s.clearTimers();
          s.sync();
        } else {
          s.pinned = true;
          s.sync();
        }
        return;
      }
      // мышь / тач
      if (s.pinned) {
        s.pinned = false;
        s.kbFocus = false;
        if (finePointer()) {
          // не даём наведению сразу же открыть снова — до ухода курсора
          s.hoverOpen = false;
          s.hoverSuppressed = true;
        }
        s.clearTimers();
        s.sync();
      } else {
        // открыт наведением / фокусом — закрепляем; закрыт — открываем и закрепляем
        s.pinned = true;
        s.sync();
      }
    });

    brow.__heroStrip = s;
    s.paint(false);
    return s;
  }

  /* ---------- глобальные слушатели ---------- */

  // модальность ввода + закрытие по клику вне слайдера
  document.addEventListener('pointerdown', function (e) {
    keyboard = false;
    strips.forEach(function (o) {
      o.kbFocus = false;
      if (o.brow.contains(e.target)) return;
      if (!o.isOpen() && !o.brow.classList.contains('is-open')) return;
      o.pinned = false;
      o.hoverOpen = false;
      o.hoverSuppressed = false;
      o.clearTimers();
      o.paint(false);
    });
  }, true);

  document.addEventListener('keydown', function (e) {
    if (isKeyboardKey(e.key)) keyboard = true;
    if (e.key !== 'Escape' && e.key !== 'Esc') return;
    strips.forEach(function (o) {
      if (!o.isOpen() && !o.brow.classList.contains('is-open')) return;
      var hadFocus = o.brow.contains(document.activeElement);
      o.pinned = false;
      o.hoverOpen = false;
      o.kbFocus = false;
      o.clearTimers();
      o.hoverSuppressed = !!(o.brow.matches && o.brow.matches(':hover'));
      o.paint(false);
      if (hadFocus) {
        o.suppressFocus = true;
        try { o.btn.focus({ preventScroll: true }); } catch (err) { try { o.btn.focus(); } catch (err2) {} }
        o.suppressFocus = false;
      }
    });
  }, true);

  /* смена страницы: закрыть всё и не открывать по «унаследованному» наведению */
  window.addEventListener('hashchange', function () {
    hoverMuted = true;
    document.addEventListener('pointermove', function unmuteHover() { hoverMuted = false; }, { once: true, capture: true, passive: true });
    closeAll();
  });

  /* ---------- запуск ---------- */
  function init() {
    var nodes = document.querySelectorAll('.page-brow');
    Array.prototype.forEach.call(nodes, function (brow) {
      if (!brow.querySelector('.brow-list .brow-track')) return;
      var o = bind(brow);
      if (o) strips.push(o);
    });

    window.S73HeroStrip = {
      version: '2.0',
      count: strips.length,
      closeAll: closeAll,
      state: function () {
        return strips.map(function (o) {
          return {
            id: o.list.id,
            open: o.isOpen() || o.brow.classList.contains('is-open'),
            pinned: o.pinned,
            hover: o.hoverOpen,
            focus: o.kbFocus,
            ariaExpanded: o.btn.getAttribute('aria-expanded'),
            ariaHidden: o.list.getAttribute('aria-hidden')
          };
        });
      }
    };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
