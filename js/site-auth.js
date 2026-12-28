/* ============================================================
   Внутренняя система аккаунтов школы №73 (без ВК).
   Общая для библиотеки, форума и страницы управления.
   window.SiteAuth: { ready(), user(), refresh(), login(login,password),
                       register(login,password,name), logout(),
                       changePassword(current,next), onChange(fn),
                       openAuthModal(opts), initials(name), avatarHtml(u,cls) }
   ============================================================ */
(function () {
  'use strict';

  var state = { user: null, loaded: false };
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

  function login(loginName, password) {
    return api('/api/auth/login', { method: 'POST', body: { login: loginName || '', password: password || '' } }).then(function (d) {
      state.user = d.user || null;
      state.loaded = true;
      emit();
      return state.user;
    });
  }

  function register(loginName, password, name) {
    return api('/api/auth/register', { method: 'POST', body: { login: loginName || '', password: password || '', name: name || '' } }).then(function (d) {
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

  function changePassword(currentPassword, newPassword) {
    return api('/api/auth/password', { method: 'POST', body: { currentPassword: currentPassword || '', newPassword: newPassword || '' } });
  }

  function onChange(fn) { listeners.push(fn); return function () { listeners = listeners.filter(function (f) { return f !== fn; }); }; }

  function initials(name) {
    var parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    return (parts.slice(0, 2).map(function (p) { return p[0].toUpperCase(); }).join('')) || '?';
  }

  function escHtml(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function escAttr(s) { return escHtml(s); }

  function avatarHtml(u, cls) {
    var tag = cls || 'avatar';
    if (!u) return '';
    var style = ' style="' + (u.color && !u.avatar ? 'background:' + u.color : '') + '"';
    var badge = (u.isAdmin || u.role === 'owner') ? '<span class="avatar-crown" title="Администратор">★</span>' : '';
    if (u.avatar) return '<span class="' + tag + '"' + style + '><img src="' + escAttr(u.avatar) + '" alt="">' + badge + '</span>';
    return '<span class="' + tag + '"' + style + '>' + escHtml(initials(u.name)) + badge + '</span>';
  }

  /* ---------- панель аккаунта (кнопка + меню) ---------- */
  function ensureAuthStyles() {
    if (document.getElementById('siteAuthStyles')) return;
    var st = document.createElement('style');
    st.id = 'siteAuthStyles';
    st.textContent = [
      '.site-auth-btn{display:inline-flex;align-items:center;gap:.45rem;padding:.4rem .7rem;border-radius: 4px;border:1px solid var(--line);background:var(--surface);color:var(--text);font:inherit;font-size:.8rem;font-weight:600;cursor:pointer;transition:border-color .15s,background .15s}',
      '.site-auth-btn:hover{border-color:var(--accent);background:var(--accent-soft)}',
      '.site-auth-avatar{width:24px;height:24px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-size:.68rem;font-weight:700;color:#f6f6f6;background:var(--accent);flex:none;overflow:hidden}',
      '.site-auth-avatar img{width:100%;height:100%;object-fit:cover;display:block}',
      '.site-auth-btn .auth-logout{color:var(--muted);font-weight:500}',
      '.auth-modal{position:fixed;inset:0;z-index:3000;display:none;align-items:center;justify-content:center;padding:1rem;background:rgba(36,36,36,.62)}',
      '.auth-modal.is-open{display:flex}',
      '.auth-card{width:min(420px,100%);background:var(--surface-strong,#f4f4f4);color:var(--text);border:1px solid var(--line);border-top:4px solid var(--accent);border-radius: 6px;padding:1.4rem 1.3rem 1rem;box-shadow:0 18px 48px rgba(48,48,48,.28);position:relative}',
      '.auth-tabs{display:flex;gap:.4rem;margin-bottom:1rem}',
      '.auth-tab{flex:1;padding:.55rem .6rem;border-radius: 4px;border:1px solid var(--line);background:transparent;color:var(--text);font:inherit;font-weight:600;font-size:.86rem;cursor:pointer}',
      '.auth-tab.is-active{background:var(--accent);color:#f6f6f6;border-color:var(--accent)}',
      '.auth-form{display:flex;flex-direction:column;gap:.7rem}',
      '.auth-form label{display:flex;flex-direction:column;gap:.3rem;font-size:.78rem;font-weight:600;color:var(--muted)}',
      '.auth-form input{font:inherit;font-size:.95rem;padding:.6rem .75rem;border-radius: 4px;border:1px solid var(--border-strong,#bbbbbb);background:var(--surface-inset,#ebebeb);color:var(--text)}',
      '.auth-form input:focus{outline:none;border-color:var(--accent);box-shadow:0 0 0 2px var(--accent-soft)}',
      '.auth-submit{width:100%;border-radius: 4px}',
      '.auth-err{color:#474747;font-size:.8rem;min-height:1.1em}',
      '.auth-close{position:absolute;top:.45rem;right:.6rem;border:0;background:transparent;color:var(--muted);font-size:1.4rem;cursor:pointer;line-height:1}',
      '.auth-note{font-size:.72rem;color:var(--muted);line-height:1.5;margin:.8rem 0 0}',
      '.avatar-crown{position:absolute;top:-4px;right:-4px;font-size:.6rem;color:#b4b4b4}'
    ].join('');
    document.head.appendChild(st);
  }

  function mountAuthButton(container) {
    if (!container) return;
    ensureAuthStyles();
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'site-auth-btn';
    btn.id = 'siteAuthBtn';
    container.appendChild(btn);
    function paint() {
      var u = state.user;
      btn.onclick = null;
      if (u) {
        btn.innerHTML = (u.avatar
          ? '<span class="site-auth-avatar site-auth-avatar-img"><img src="' + escAttr(u.avatar) + '" alt=""></span>'
          : '<span class="site-auth-avatar"' + (u.color ? ' style="background:' + u.color + '"' : '') + '>' + escHtml(initials(u.name)) + '</span>') +
          '<span>' + escHtml(u.name) + (u.isAdmin ? ' ★' : '') + '</span>';
        btn.title = 'Ваш аккаунт: ' + u.login + '. Нажмите, чтобы открыть профиль';
        btn.onclick = function (e) {
          e.stopPropagation();
          if (window.SiteProfile && window.SiteProfile.openMe) window.SiteProfile.openMe();
        };
      } else {
        btn.innerHTML = '<span>Войти</span>';
        btn.title = 'Вход и регистрация (внутренний аккаунт сайта)';
        btn.onclick = function () { openAuthModal({}); };
      }
    }
    function doLogout(e) {
      if (e && e.stopPropagation) e.stopPropagation();
      if (!confirm('Выйти из аккаунта?')) return;
      logout().then(function () { paint(); });
    }
    if (window.SiteProfile) mountAuthButton._doLogout = doLogout;
    paint();
    onChange(paint);
    mountAuthButton._paint = paint;
    mountAuthButton._doLogout = doLogout;
  }

  /* ---------- модальное окно входа/регистрации ---------- */
  var modalEl = null;

  function buildModal() {
    if (modalEl) return modalEl;
    modalEl = document.createElement('div');
    modalEl.className = 'auth-modal';
    modalEl.setAttribute('role', 'dialog');
    modalEl.setAttribute('aria-modal', 'true');
    modalEl.innerHTML =
      '<div class="auth-card">' +
        '<button class="auth-close" type="button" aria-label="Закрыть">×</button>' +
        '<div class="auth-tabs">' +
          '<button type="button" class="auth-tab is-active" data-auth-tab="login">Вход</button>' +
          '<button type="button" class="auth-tab" data-auth-tab="register">Регистрация</button>' +
        '</div>' +
        '<form class="auth-form" id="authLoginForm">' +
          '<label>Логин<input name="login" autocomplete="username" required minlength="3" maxlength="24" placeholder="Например, ivanov"></label>' +
          '<label>Пароль<input name="password" type="password" autocomplete="current-password" required minlength="8" placeholder="Не короче 8 символов"></label>' +
          '<div class="auth-err" role="alert"></div>' +
          '<button class="btn auth-submit" type="submit">Войти</button>' +
        '</form>' +
        '<form class="auth-form" id="authRegisterForm" hidden>' +
          '<label>Логин<input name="login" autocomplete="username" required minlength="3" maxlength="24" placeholder="Латинские буквы, цифры, _ - ."></label>' +
          '<label>Имя (необязательно)<input name="name" maxlength="60" placeholder="Как к вам обращаться"></label>' +
          '<label>Пароль<input name="password" type="password" autocomplete="new-password" required minlength="8" placeholder="Минимум 8 символов, буквы и цифры"></label>' +
          '<div class="auth-err" role="alert"></div>' +
          '<button class="btn auth-submit" type="submit">Зарегистрироваться</button>' +
        '</form>' +
        '<p class="auth-note">Пароль хранится только в виде зашифрованного хэша (scrypt). Аккаунт один для сайта, библиотеки и форума.</p>' +
      '</div>';
    document.body.appendChild(modalEl);
    modalEl.addEventListener('click', function (e) {
      if (e.target === modalEl || (e.target.closest && e.target.closest('.auth-close'))) closeAuthModal();
    });
    modalEl.addEventListener('click', function (e) {
      var tab = e.target.closest && e.target.closest('[data-auth-tab]');
      if (!tab) return;
      var mode = tab.getAttribute('data-auth-tab');
      modalEl.querySelectorAll('.auth-tab').forEach(function (t) { t.classList.toggle('is-active', t.getAttribute('data-auth-tab') === mode); });
      modalEl.querySelector('#authLoginForm').hidden = mode !== 'login';
      modalEl.querySelector('#authRegisterForm').hidden = mode !== 'register';
      modalEl.querySelectorAll('.auth-err').forEach(function (el) { el.textContent = ''; });
    });
    modalEl.querySelector('#authLoginForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var f = e.target, errEl = f.querySelector('.auth-err');
      errEl.textContent = '';
      var btn = f.querySelector('.auth-submit'); btn.disabled = true;
      login(f.login.value.trim(), f.password.value).then(function () {
        closeAuthModal();
        if (typeof modalEl._onDone === 'function') { var fn = modalEl._onDone; modalEl._onDone = null; fn(); }
      }).catch(function (err) { errEl.textContent = err.message; btn.disabled = false; });
    });
    modalEl.querySelector('#authRegisterForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var f = e.target, errEl = f.querySelector('.auth-err');
      errEl.textContent = '';
      var btn = f.querySelector('.auth-submit'); btn.disabled = true;
      register(f.login.value.trim(), f.password.value, f.name.value.trim()).then(function () {
        closeAuthModal();
        if (typeof modalEl._onDone === 'function') { var fn = modalEl._onDone; modalEl._onDone = null; fn(); }
      }).catch(function (err) { errEl.textContent = err.message; btn.disabled = false; });
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && modalEl && modalEl.classList.contains('is-open')) closeAuthModal(); });
    return modalEl;
  }

  function openAuthModal(opts) {
    opts = opts || {};
    var m = buildModal();
    m._onDone = opts.onDone || null;
    var mode = opts.mode === 'register' ? 'register' : 'login';
    m.querySelectorAll('.auth-tab').forEach(function (t) { t.classList.toggle('is-active', t.getAttribute('data-auth-tab') === mode); });
    m.querySelector('#authLoginForm').hidden = mode !== 'login';
    m.querySelector('#authRegisterForm').hidden = mode !== 'register';
    m.querySelectorAll('.auth-err').forEach(function (el) { el.textContent = ''; });
    m.classList.add('is-open');
    var first = m.querySelector(mode === 'login' ? '#authLoginForm input' : '#authRegisterForm input');
    if (first) setTimeout(function () { first.focus(); }, 60);
  }
  function closeAuthModal() { if (modalEl) { modalEl.classList.remove('is-open'); modalEl._onDone = null; } }

  window.SiteAuth = {
    ready: ready, refresh: refresh, user: function () { return state.user; },
    login: login, register: register, logout: logout, changePassword: changePassword,
    onChange: onChange, api: api, initials: initials, avatarHtml: avatarHtml,
    escHtml: escHtml, openAuthModal: openAuthModal, closeAuthModal: closeAuthModal,
    mountAuthButton: mountAuthButton
  };

  refresh();
})();
