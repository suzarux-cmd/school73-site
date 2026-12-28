/* ============================================================
   QR-код с адресом сайта на странице «Контакты»
   Генерируется локально на canvas (без внешних сервисов).
   Версия 3 (29x29), байтовый режим, уровень M, маска 2.
   ============================================================ */
(function () {
    'use strict';
    var URL_TEXT = 'school73.minobr63.ru';

    /* ---- Reed-Solomon над GF(256), полином 0x11D ---- */
    var EXP = new Uint8Array(512), LOG = new Uint8Array(256);
    (function () {
        var x = 1;
        for (var i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11D; }
        for (var j = 255; j < 512; j++) EXP[j] = EXP[j - 255];
    })();
    function gmul(a, b) { return (a && b) ? EXP[LOG[a] + LOG[b]] : 0; }
    function gpoly(deg) {
        var p = [1];
        for (var i = 0; i < deg; i++) {
            var q = new Array(p.length + 1).fill(0);
            for (var j = 0; j < p.length; j++) {
                q[j] ^= p[j];
                q[j + 1] ^= gmul(p[j], EXP[i]);
            }
            p = q;
        }
        return p;
    }
    function rsEncode(data, ecLen) {
        var gen = gpoly(ecLen);
        var res = data.concat(new Array(ecLen).fill(0));
        for (var i = 0; i < data.length; i++) {
            var coef = res[i];
            if (coef !== 0) for (var j = 0; j < gen.length; j++) res[i + j] ^= gmul(gen[j], coef);
        }
        return res.slice(data.length);
    }

    /* ---- данные: байтовый режим (Version 3-M: 44 слова данных) ---- */
    function dataBits(str) {
        var bytes = [];
        for (var i = 0; i < str.length; i++) {
            var c = str.charCodeAt(i);
            if (c < 128) bytes.push(c);
            else if (c < 2048) { bytes.push(192 | (c >> 6), 128 | (c & 63)); }
            else { bytes.push(224 | (c >> 12), 128 | ((c >> 6) & 63), 128 | (c & 63)); }
        }
        var bits = [];
        function push(val, len) { for (var k = len - 1; k >= 0; k--) bits.push((val >> k) & 1); }
        push(4, 4);            // режим 0100 = байты
        push(bytes.length, 8); // Version 3: счётчик 8 бит (ёмкость байтового режима 42)
        bytes.forEach(function (b) { push(b, 8); });
        var cap = 352; // Version 3-M: 44 слова данных * 8 бит
        for (var t = 0; t < 4 && bits.length < cap; t++) bits.push(0); // терминатор 0000
        while (bits.length % 8 !== 0) bits.push(0);
        var cw = [];
        for (var i2 = 0; i2 < bits.length; i2 += 8) {
            var v = 0;
            for (var k2 = 0; k2 < 8; k2++) v = (v << 1) | bits[i2 + k2];
            cw.push(v);
        }
        var pad = [0xEC, 0x11], pi = 0;
        while (cw.length < 44) { cw.push(pad[pi % 2]); pi++; }
        return cw;
    }

    /* Формат-информация: 2 бита уровня ECC + 3 бита маски, BCH(15,5) с
       порождающим полиномом 0x537, XOR с маской 0x5412.
       M (00) + маска 2 (010) → 0x5E7C (биты 0..14: 001111100111101). */
    function formatInfo(eccBits, maskId) {
        var data = ((eccBits & 3) << 3) | (maskId & 7);
        var rem = data << 10;
        for (var b = 14; b >= 10; b--) {
            if (rem & (1 << b)) rem ^= 0x537 << (b - 10);
        }
        return (((data << 10) | rem) ^ 0x5412) & 0x7FFF;
    }

    /* Матрица QR версии 3 (29x29), байтовый режим, уровень M, маска 2.
       Маска 2 по ISO/IEC 18004: (столбец % 3 == 0).
       Раскладка данных: пары столбцов справа налево, начиная с (28,27) снизу
       вверх; каждая следующая пара — в противоположном направлении; столбец 6
       (тайминг) пропускается. 70 кодовых слов = 560 бит + 7 remainder-бит (0). */
    function buildMatrix(text) {
        var N = 29; // версия 3
        var MASK = 2, ECC_M = 0;
        var data = dataBits(text == null ? URL_TEXT : String(text));
        var ec = rsEncode(data, 26);       // 3-M: 26 EC-слов
        var codewords = data.concat(ec);   // 44 + 26 = 70 слов = 560 бит
        var bits = [];
        codewords.forEach(function (b) { for (var k = 7; k >= 0; k--) bits.push((b >> k) & 1); });
        var M = [], fn = [];
        for (var r = 0; r < N; r++) {
            M.push(new Array(N).fill(0));
            fn.push(new Array(N).fill(false));
        }
        function setFn(r2, c2, v) {
            if (r2 < 0 || r2 >= N || c2 < 0 || c2 >= N) return;
            M[r2][c2] = v ? 1 : 0;
            fn[r2][c2] = true;
        }
        /* поисковики 7x7 + белые сепараторы (рамка 8x8 вокруг) */
        function finder(r0, c0) {
            for (var i = -1; i <= 7; i++) for (var j = -1; j <= 7; j++) {
                var on = 0;
                if (i >= 0 && i <= 6 && j >= 0 && j <= 6) {
                    if (i === 0 || i === 6 || j === 0 || j === 6) on = 1;
                    else if (i >= 2 && i <= 4 && j >= 2 && j <= 4) on = 1;
                }
                setFn(r0 + i, c0 + j, on);
            }
        }
        finder(0, 0); finder(0, N - 7); finder(N - 7, 0);
        /* тайминг-линии: строка 6 и столбец 6 между поисковиками */
        for (var t = 8; t <= N - 9; t++) {
            setFn(6, t, t % 2 === 0 ? 1 : 0);
            setFn(t, 6, t % 2 === 0 ? 1 : 0);
        }
        /* выравнивающий шаблон версии 3: центр (22,22), квадрат 5x5 */
        for (var ai = -2; ai <= 2; ai++) for (var aj = -2; aj <= 2; aj++) {
            setFn(22 + ai, 22 + aj, (Math.abs(ai) === 2 || Math.abs(aj) === 2 || (ai === 0 && aj === 0)) ? 1 : 0);
        }
        /* тёмный модуль: строка N-8=21, столбец 8 */
        setFn(N - 8, 8, 1);

        /* формат-информация: два экземпляра по 15 бит; бит i = (fmt >> i) & 1 */
        var fmt = formatInfo(ECC_M, MASK);
        /* экземпляр 1: вокруг верхнего левого поисковика */
        for (var i1 = 0; i1 <= 5; i1++) setFn(i1, 8, (fmt >> i1) & 1);
        setFn(7, 8, (fmt >> 6) & 1);
        setFn(8, 8, (fmt >> 7) & 1);
        setFn(8, 7, (fmt >> 8) & 1);
        for (var i2 = 9; i2 < 15; i2++) setFn(8, 14 - i2, (fmt >> i2) & 1);
        /* экземпляр 2: биты 0..7 — строка 8, столбцы 28..21 (MSB→LSB);
           биты 8..14 — столбец 8, строки 22..28 */
        for (var i3 = 0; i3 < 8; i3++) setFn(8, N - 1 - i3, (fmt >> i3) & 1);
        for (var i4 = 8; i4 < 15; i4++) setFn(N - 15 + i4, 8, (fmt >> i4) & 1);

        /* маска 2: столбец % 3 == 0 */
        function maskBit(r3, c3) { return (c3 % 3 === 0) ? 1 : 0; }

        /* данные: зигзаг по парам столбцов справа налево; функциональные модули
           и обе зоны формата (fn) пропускаются. 7 оставшихся ячеек (remainder
           bits версии 3) заполняются нулями и также маскируются. */
        var bi = 0;
        for (var right = N - 1; right >= 1; right -= 2) {
            if (right === 6) right = 5; // столбец 6 — тайминг-линия, пропускаем
            var upward = ((right + 1) & 2) === 0; // первая пара (28,27) — снизу вверх
            for (var vert = 0; vert < N; vert++) {
                var row = upward ? (N - 1 - vert) : vert;
                for (var j2 = 0; j2 < 2; j2++) {
                    var col = right - j2;
                    if (fn[row][col]) continue;
                    var bit = bi < bits.length ? bits[bi] : 0;
                    bi++;
                    M[row][col] = bit ^ maskBit(row, col);
                }
            }
        }
        /* контроль раскладки: 841 - 274 функциональных = 567 ячеек данных */
        if (bi !== 567) throw new Error('QR layout: ' + bi);
        return M;
    }

    function draw(canvas, text) {
        if (!canvas || !canvas.getContext) return false;
        var M;
        try { M = buildMatrix(text || URL_TEXT); } catch (e) { return false; }
        var N = M.length, quiet = 3, scale = Math.max(2, Math.floor(canvas.width / (N + quiet * 2)));
        var size = (N + quiet * 2) * scale;
        canvas.width = size; canvas.height = size;
        var ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fdf8ff'; ctx.fillRect(0, 0, size, size);
        ctx.fillStyle = '#2a2142';
        for (var r = 0; r < N; r++) for (var c = 0; c < N; c++) {
            if (M[r][c]) ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
        }
        return true;
    }

    function init() {
        var toggles = document.querySelectorAll('[data-qr-toggle]');
        Array.prototype.forEach.call(toggles, function (btn) {
            btn.addEventListener('click', function () {
                var id = btn.getAttribute('data-qr-toggle');
                var box = document.getElementById(id);
                if (!box) return;
                var hidden = box.hasAttribute('hidden');
                if (hidden) {
                    box.removeAttribute('hidden');
                    var canvas = box.querySelector('canvas');
                    if (canvas && !canvas.getAttribute('data-done')) {
                        draw(canvas, URL_TEXT);
                        canvas.setAttribute('data-done', '1');
                    }
                    btn.setAttribute('aria-expanded', 'true');
                } else {
                    box.setAttribute('hidden', '');
                    btn.setAttribute('aria-expanded', 'false');
                }
            });
        });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();

    window.SiteQR = { draw: draw, buildMatrix: buildMatrix, URL_TEXT: URL_TEXT };
})();
