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

    function buildMatrix(text) {
        var N = 29; // версия 3
        var data = dataBits(text);
        var ec = rsEncode(data, 26);       // 3-M: 26 EC-слов
        var codewords = data.concat(ec);   // 70 слов = 560 бит
        var bits = [];
        codewords.forEach(function (b) { for (var k = 7; k >= 0; k--) bits.push((b >> k) & 1); });
        var M = [];
        for (var r = 0; r < N; r++) { M.push(new Array(N).fill(null)); }
        function setFn(r2, c2, v) { if (r2 >= 0 && r2 < N && c2 >= 0 && c2 < N) M[r2][c2] = v; }
        function finder(r0, c0) {
            for (var i = -1; i <= 7; i++) for (var j = -1; j <= 7; j++) {
                var on = 0;
                if (i >= 0 && i <= 6 && j >= 0 && j <= 6) {
                    if (i === 0 || i === 6 || j === 0 || j === 6) on = 1;
                    else if (i >= 2 && i <= 4 && j >= 2 && j <= 4) on = 1;
                    else on = 0;
                }
                setFn(r0 + i, c0 + j, on ? 1 : 0);
            }
        }
        finder(0, 0); finder(0, N - 7); finder(N - 7, 0);
        // тайминг
        for (var t = 8; t < N - 8; t++) { setFn(6, t, t % 2 === 0 ? 1 : 0); setFn(t, 6, t % 2 === 0 ? 1 : 0); }
        // выравнивание Version 3: центр (22,22), квадрат 5x5 (строки/столбцы 20..24)
        for (var i3 = -2; i3 <= 2; i3++) for (var j3 = -2; j3 <= 2; j3++) {
            var on3 = (Math.abs(i3) === 2 || Math.abs(j3) === 2 || (i3 === 0 && j3 === 0)) ? 1 : 0;
            setFn(22 + i3, 22 + j3, on3);
        }
        setFn(N - 8, 8, 1); // тёмный модуль

        // маска 2: (row + col) % 3 == 0
        function maskBit(r3, c3) { return ((r3 + c3) % 3 === 0) ? 1 : 0; }

        // раскладка: столбцы парами справа налево (зигзаг), внутри каждого — сверху вниз или снизу вверх.
        // Функциональные модули (поисковики+сепараторы, тайминг, выравнивание) уже заданы в M != null
        // и пропускаются; зоны формата — отдельная проверка (ниже в ней нет данных).
        var reserved = M.map(function (row) { return row.map(function (v) { return v !== null; }); });
        for (var fa = 0; fa < 9; fa++) { reserved[fa][8] = true; reserved[8][fa] = true; }
        for (var fb = 0; fb < 8; fb++) { reserved[8][N - 1 - fb] = true; reserved[N - 1 - fb][8] = true; }
        var bi = 0;
        for (var base = N - 1; base >= 0; base -= 2) {
            if (base === 6) base = 5; // столбец 6 — тайминг-линия, пропускаем, сдвигаемся влево
            var col = base;
            var upward = (((base + 1) & 2) !== 0);
            for (var k = 0; k < N; k++) {
                var row = upward ? (N - 1 - k) : k;
                var cols = [col, col - 1];
                for (var ci = 0; ci < 2; ci++) {
                    var c = cols[ci];
                    if (c < 0 || c >= N) continue;
                    if (reserved[row][c]) continue;
                    var bit = bi < bits.length ? bits[bi] : 0;
                    bi++;
                    M[row][c] = bit ^ maskBit(row, c);
                }
            }
        }

        // формат-информация (уровень M = 00, маска 2 = 010)
        var fmtData = 0b00010;
        var rem = fmtData << 10;
        for (var b = 14; b >= 10; b--) { if (rem & (1 << b)) rem ^= 0b10100110111 << (b - 10); }
        var fmt = ((fmtData << 10) | rem) ^ 0b101010000010010;
        // экземпляр 1: биты 0..14 вокруг верхнего левого поисковика
        for (var i4 = 0; i4 <= 5; i4++) setFn(i4, 8, (fmt >> i4) & 1);
        setFn(7, 8, (fmt >> 6) & 1);
        setFn(8, 8, (fmt >> 7) & 1);
        setFn(8, 7, (fmt >> 8) & 1);
        for (var i5 = 9; i5 < 15; i5++) setFn(8, 14 - i5, (fmt >> i5) & 1);
        // экземпляр 2: биты 0..7 -> строка 8 (столбцы N-8..N-1); биты 8..14 -> столбец 8 (строки N-7..N-1)
        for (var i6 = 0; i6 < 8; i6++) setFn(8, N - 8 + i6, (fmt >> i6) & 1);
        for (var i7 = 8; i7 < 15; i7++) setFn(N - 15 + i7, 8, (fmt >> i7) & 1);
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
        ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, size, size);
        ctx.fillStyle = '#111111';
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
