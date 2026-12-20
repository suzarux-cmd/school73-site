/* ============================================================
   Аккаунт школы №73: вход через ВК (VK ID OAuth) + демо-вход,
   общий для библиотеки и форума.
   window.SiteAuth: { ready(), user(), vkConfigured(), refresh(),
                      loginVk(returnTo), loginDemo(name, vkId), logout(),
                      onChange(fn), initials(name) }
   ============================================================ */
(function () {
  'use strict';

  var state = { user: null, vkConfigured: false, loaded: false };
  var listeners = [];
  var pending = null;

  function api(path, opts) {
    opts = opts || {};
    var init = { method: opts.method || 'GET', credentials: 'same-origin', headers: { Accept: 'application/json' } };
    if (opts.body != null) {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(opts.body);
    }
    return fetch(path, init).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (data) {
        if (!r.ok) { var err = new Error(data && data.error ? data.error : ('Ошибка ' + r.status)); err.status = r.status; err.data = data; throw err; }
        return data;
      });
    });
  }

  function emit() { listeners.forEach(function (fn) { try { fn(state.user); } catch (e) {} }); }

  function refresh() {
    if (pending) return pending;
    pending = api('/api/auth/me').then(function (d) {
      state.user = d.user || null;
      state.vkConfigured = !!d.vkConfigured;
      state.loaded = true;
      pending = null;
      emit();
      return state;
    }).catch(function () {
      state.loaded = true; pending = null; emit(); return state;
    });
    return pending;
  }

  function ready() {
    return state.loaded ? Promise.resolve(state) : refresh();
  }

  function currentPath() {
    return '/' + (location.hash || '#/home');
  }

  function loginVk(returnTo) {
    var to = returnTo || currentPath();
    // При настроенном VK — редирект на OAuth VK ID; иначе демо-вход
    if (state.vkConfigured) {
      location.href = '/api/auth/vk/login?returnTo=' + encodeURIComponent(to);
      return Promise.resolve();
    }
    return new Promise(function (resolve, reject) {
      var name = window.prompt('Вход через ВК пока не настроен на сервере.\nДемо-вход: введите ваше имя (или ID ВК):', '');
      if (name == null) { resolve(null); return; }
      loginDemo(name, /^\d+$/.test(name.trim()) ? name.trim() : '').then(resolve, reject);
    });
  }

  function loginDemo(name, vkId) {
    return api('/api/auth/demo', { method: 'POST', body: { name: name || '', vkId: vkId || '' } }).then(function (d) {
      state.user = d.user || null;
      state.loaded = true;
      emit();
      return state.user;
    });
  }

  function logout() {
    return api('/api/auth/logout', { method: 'POST', body: {} }).then(function () {
      state.user = null;
      emit();
    });
  }

  function onChange(fn) { listeners.push(fn); return function () { listeners = listeners.filter(function (f) { return f !== fn; }); }; }

  function initials(name) {
    var parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    return (parts.slice(0, 2).map(function (p) { return p[0].toUpperCase(); }).join('')) || '?';
  }

  function avatarHtml(u, cls) {
    var tag = cls || 'avatar';
    if (!u) return '';
    var style = ' style="' + (u.color && !u.avatar ? 'background:' + u.color : '') + '"';
    if (u.avatar) return '<span class="' + tag + '"' + style + '><img src="' + escAttr(u.avatar) + '" alt=""></span>';
    return '<span class="' + tag + '"' + style + '>' + escHtml(initials(u.name)) + '</span>';
  }

  function escHtml(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function escAttr(s) { return escHtml(s); }

  window.SiteAuth = {
    ready: ready, refresh: refresh, user: function () { return state.user; },
    vkConfigured: function () { return state.vkConfigured; },
    loginVk: loginVk, loginDemo: loginDemo, logout: logout,
    onChange: onChange, api: api, initials: initials, avatarHtml: avatarHtml, escHtml: escHtml
  };

  refresh();
})();
