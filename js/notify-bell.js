/* ============================================================
   Колокольчик уведомлений в шапке (фича 34)
   Добавляет кнопку с колокольчиком и счётчиком непрочитанных
   в блок .nav-tools (рядом с поиском/темой). Доступен только
   авторизованным пользователям; обновляется раз в 60 сек.
   ============================================================ */
(function () {
    'use strict';
    var A = window.SiteAuth || null;
    if (!A) return;
    var wrap = null, btn = null, badge = null, panel = null, open = false, timer = null;

    function api(path, opts) {
        if (A.api) return A.api(path, opts);
        return fetch(path, { credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: opts && opts.body ? JSON.stringify(opts.body) : undefined, method: (opts && opts.method) || 'GET' })
            .then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error(d.error || ('HTTP ' + r.status)); return d; }); });
    }

    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
    function when(iso) {
        var d = new Date(iso);
        if (isNaN(d.getTime())) return '';
        var diff = (Date.now() - d.getTime()) / 1000;
        if (diff < 60) return 'только что';
        if (diff < 3600) return Math.floor(diff / 60) + ' мин назад';
        if (diff < 86400) return Math.floor(diff / 3600) + ' ч назад';
        return d.toLocaleDateString('ru-RU') + ' ' + d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    }

    function ensureButton() {
        if (btn) return;
        var tools = document.querySelector('.nav-tools');
        if (!tools) return;
        wrap = document.createElement('div');
        wrap.className = 'notify-wrap';
        btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'nav-tool notify-btn';
        btn.id = 'notifyBtn';
        btn.setAttribute('aria-label', 'Уведомления');
        btn.setAttribute('aria-expanded', 'false');
        btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 17h12l-1.5-2.2V10a4.5 4.5 0 0 0-9 0v4.8z"/><path d="M10 17a2 2 0 0 0 4 0"/><path d="M12 4.2V3"/></svg><span class="notify-badge" hidden>0</span>';
        badge = btn.querySelector('.notify-badge');
        panel = document.createElement('div');
        panel.className = 'notify-panel';
        panel.id = 'notifyPanel';
        panel.hidden = true;
        panel.innerHTML = '<div class="notify-head"><b>Уведомления</b><div class="notify-head-actions"><button type="button" class="notify-read-all">Прочитать все</button></div></div><div class="notify-list" id="notifyList"><p class="notify-empty">Загрузка…</p></div>';
        wrap.appendChild(btn);
        wrap.appendChild(panel);
        var before = tools.querySelector('#siteAuthBtn');
        if (before) tools.insertBefore(wrap, before); else tools.appendChild(wrap);
        btn.addEventListener('click', function (e) { e.stopPropagation(); togglePanel(); });
        document.addEventListener('click', function (e) { if (open && !wrap.contains(e.target)) closePanel(); });
        panel.addEventListener('click', function (e) {
            if (e.target.closest('.notify-read-all')) { markAll(); return; }
            var rm = e.target.closest('[data-notify-del]');
            if (rm) {
                e.stopPropagation();
                api('/api/notifications/' + rm.getAttribute('data-notify-del'), { method: 'DELETE' }).then(load).catch(function () {});
                return;
            }
            var it = e.target.closest('.notify-item');
            if (it) {
                var id = it.getAttribute('data-id');
                var href = it.getAttribute('data-href') || '';
                api('/api/notifications/read', { method: 'POST', body: { id: id } }).then(function () {
                    if (href) { closePanel(); window.location.href = href; } else load();
                }).catch(function () {});
            }
        });
    }

    function setBadge(unread) {
        if (!badge) return;
        if (unread > 0) { badge.hidden = false; badge.textContent = unread > 99 ? '99+' : String(unread); }
        else { badge.hidden = true; }
    }

    function render(data) {
        var list = document.getElementById('notifyList');
        if (!list) return;
        var items = (data && data.items) || [];
        if (!items.length) { list.innerHTML = '<p class="notify-empty">Новых уведомлений нет</p>'; return; }
        list.innerHTML = items.slice(0, 30).map(function (n) {
            return '<div class="notify-item' + (n.read ? '' : ' unread') + '" data-id="' + esc(n.id) + '" data-href="' + esc(n.href || '') + '" role="button" tabindex="0">' +
                '<div class="notify-item-top"><span class="notify-kind">' + esc(n.kind || 'system') + '</span><span class="notify-when">' + esc(when(n.at)) + '</span>' +
                '<button type="button" class="notify-del" data-notify-del="' + esc(n.id) + '" aria-label="Удалить">×</button></div>' +
                '<div class="notify-title">' + esc(n.title) + '</div>' +
                (n.text ? '<div class="notify-text">' + esc(n.text) + '</div>' : '') +
                '</div>';
        }).join('');
    }

    function load() {
        if (!A.user() || !btn) return;
        api('/api/notifications?limit=30').then(function (d) {
            setBadge(d.unread || 0);
            if (open) render(d);
        }).catch(function () {});
    }

    function markAll() {
        api('/api/notifications/read', { method: 'POST', body: { all: true } }).then(function () { load(); }).catch(function () {});
    }

    function togglePanel() {
        open = !open;
        if (panel) panel.hidden = !open;
        if (btn) btn.setAttribute('aria-expanded', String(open));
        if (open) {
            load();
            if (panel) panel.scrollIntoView({ block: 'nearest' });
        }
    }
    function closePanel() {
        open = false;
        if (panel) panel.hidden = true;
        if (btn) btn.setAttribute('aria-expanded', 'false');
    }

    function updateVisibility() {
        if (A.user()) {
            ensureButton();
            if (wrap) wrap.hidden = false;
            load();
        } else {
            if (wrap) wrap.hidden = true;
            closePanel();
        }
    }

    function init() {
        if (A.onChange) A.onChange(updateVisibility);
        if (A.ready) A.ready().then(updateVisibility);
        updateVisibility();
        if (!timer) timer = setInterval(function () { if (A.user() && document.visibilityState !== 'hidden') load(); }, 60000);
        document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && open) closePanel(); });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
