'use strict';

const TABS = ['home', 'books', 'forum', 'history', 'news', 'users', 'settings'];

const Router = {
  current: 'home',
  switch(tab) {
    if (!TABS.includes(tab)) tab = 'home';
    this.current = tab;
    document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.id === 'tab-' + tab));
    document.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    const title = document.getElementById('pageTitle');
    const titles = { home: t('nav.home'), books: t('nav.books'), forum: t('nav.forum'),
      history: t('nav.history'), news: t('nav.news'), users: t('nav.users'), settings: t('nav.settings') };
    if (title) title.textContent = titles[tab] || '';
    document.querySelectorAll('.tab').forEach(el => { el.innerHTML = el.innerHTML; });
    if (tab === 'books') Books.render();
    if (tab === 'forum') Community.renderForum();
    if (tab === 'news') Community.renderNews();
    if (tab === 'users') Users.render();
    if (tab === 'settings') Settings.render();
    if (tab === 'home') Home.render();
    if (tab === 'history') Home.renderHistory();
    location.hash = '#/' + tab;
    this.closeDrawer();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  },
  closeDrawer() {
    document.getElementById('sidebar').classList.remove('open');
    document.getElementById('drawerOverlay').classList.remove('open');
  },
  init() {
    const hash = location.hash.replace(/^#\/?/, '') || 'home';
    this.switch(hash);
    window.addEventListener('hashchange', () => {
      const h = location.hash.replace(/^#\/?/, '') || 'home';
      if (h !== this.current) this.switch(h);
    });
    document.querySelectorAll('[data-tab]').forEach(btn => {
      btn.addEventListener('click', () => this.switch(btn.dataset.tab));
    });
  }
};

const Home = {
  render() {
    const root = document.getElementById('tab-home');
    const fav = (state.data.favorites || []).length;
    const done = Object.values(state.data.shelf || {}).filter(v => v === 'done').length;
    root.innerHTML = `
      <div class="hero">
        <div class="hero-eyebrow"><span class="eyebrow">${t('home.eyebrow')}</span></div>
        <h1 class="display">
          <span>${t('home.display.1')}</span><br>
          <span>${t('home.display.2')}</span><br>
          <span class="grad">${t('home.display.3')}</span>
        </h1>
        <p class="hero-sub">${t('home.sub')}</p>
        <div class="hero-actions">
          <button class="btn btn-primary btn-lg" data-tab="books">${t('home.cta.books')}</button>
          <button class="btn btn-lg" data-tab="news">${t('home.cta.news')}</button>
        </div>
        <div class="hero-stats">
          <div class="hero-stat"><div class="hero-stat-num">${pad2(state.books.length)}</div><div class="hero-stat-lbl">${t('home.stat.books')}</div></div>
          <div class="hero-stat"><div class="hero-stat-num">${pad2(state.news.length)}</div><div class="hero-stat-lbl">${t('home.stat.news')}</div></div>
          <div class="hero-stat"><div class="hero-stat-num">${pad2(done)}</div><div class="hero-stat-lbl">${t('home.stat.read')}</div></div>
          <div class="hero-stat"><div class="hero-stat-num">${pad2(fav)}</div><div class="hero-stat-lbl">${t('home.stat.fav')}</div></div>
        </div>
      </div>
    `;
    root.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => Router.switch(b.dataset.tab)));
  },

  renderHistory() {
    const root = document.getElementById('tab-history');
    root.innerHTML = `
      <div class="section-header">
        <div class="section-index"><span class="num">05</span><span class="sep">//</span><span>${t('nav.history')}</span></div>
        <h2 class="section-title">${t('history.title')}</h2>
      </div>
      <div class="card" style="max-width:720px">
        <p style="color:var(--text-muted);line-height:1.7">${t('history.placeholder')}</p>
      </div>
    `;
  }
};

const Users = {
  render() {
    const root = document.getElementById('tab-users');
    const list = state.users || [];
    root.innerHTML = `
      <div class="section-header">
        <div class="section-index"><span class="num">06</span><span class="sep">//</span><span>${t('nav.group.community')}</span></div>
        <h2 class="section-title">${t('users.title')}</h2>
      </div>
      <div class="users-list">
        ${list.map(u => `
          <div class="user-row">
            <div class="ur-avatar">${esc(u.login.charAt(0).toUpperCase())}</div>
            <div class="ur-info">
              <div class="ur-name">
                ${esc(u.login)}
                ${u.role === 'admin' ? '<span class="role-badge admin">ADMIN</span>' : ''}
                ${u.login === 'suzarux' ? '<span class="role-badge">ROOT</span>' : ''}
                <span class="role-badge vk">VK</span>
              </div>
              <div class="ur-bio">${esc(u.bio || '')}</div>
            </div>
          </div>`).join('')}
      </div>
    `;
  }
};

const Settings = {
  render() {
    const root = document.getElementById('tab-settings');
    const s = state.data.settings;
    const isAuth = !!state.user;
    root.innerHTML = `
      <div class="section-header">
        <div class="section-index"><span class="num">07</span><span class="sep">//</span><span>${t('settings.title')}</span></div>
        <h2 class="section-title">${t('settings.title')}</h2>
      </div>
      <div class="settings-single">

        <section class="settings-section">
          <h4>01 · ${t('settings.appearance')}</h4>
          <div class="setting-row">
            <div><div class="setting-label">${t('settings.theme')}</div></div>
            <div class="pill-group" data-ctl="theme">
              <button class="pill ${s.theme === 'light' ? 'active' : ''}" data-val="light">${t('settings.theme.light')}</button>
              <button class="pill ${s.theme === 'dark' ? 'active' : ''}" data-val="dark">${t('settings.theme.dark')}</button>
            </div>
          </div>
          <div class="setting-row">
            <div><div class="setting-label">${t('settings.accent')}</div></div>
            <div class="swatches" data-ctl="accent">
              ${['violet', 'blue', 'green', 'pink'].map(c =>
                `<button class="swatch ${s.accent === c ? 'active' : ''}" data-color="${c}" aria-label="${c}"></button>`
              ).join('')}
            </div>
          </div>
          <div class="setting-row">
            <div><div class="setting-label">${t('settings.density')}</div></div>
            <div class="pill-group" data-ctl="density">
              ${['compact', 'normal', 'spacious'].map(d =>
                `<button class="pill ${s.density === d ? 'active' : ''}" data-val="${d}">${d.charAt(0).toUpperCase()}</button>`
              ).join('')}
            </div>
          </div>
          <div class="setting-row">
            <div><div class="setting-label">${t('settings.zoom')}</div></div>
            <div class="font-size-row">
              <button class="btn btn-ghost btn-sm" data-ctl="zoom" data-delta="-0.05">−</button>
              <span class="font-size-value">${Math.round(s.zoom * 100)}%</span>
              <button class="btn btn-ghost btn-sm" data-ctl="zoom" data-delta="0.05">+</button>
            </div>
          </div>
          <div class="setting-row">
            <div><div class="setting-label">${t('settings.fontSize')}</div></div>
            <div class="font-size-row">
              <button class="btn btn-ghost btn-sm" data-ctl="fontSize" data-delta="-1">−</button>
              <span class="font-size-value">${s.fontSize}</span>
              <button class="btn btn-ghost btn-sm" data-ctl="fontSize" data-delta="1">+</button>
            </div>
          </div>
          <div class="setting-row">
            <div><div class="setting-label">${t('settings.radius')}</div></div>
            <div class="pill-group" data-ctl="radius">
              ${[0, 1, 2].map(r => `<button class="pill ${s.radius === r ? 'active' : ''}" data-val="${r}">${r}</button>`).join('')}
            </div>
          </div>
        </section>

        <section class="settings-section">
          <h4>02 · ${t('settings.layout')}</h4>
          <div class="setting-row">
            <div><div class="setting-label">${t('settings.hotbar')}</div></div>
            <div class="pill-group" data-ctl="hotbar">
              <button class="pill ${s.hotbar === 'top' ? 'active' : ''}" data-val="top">${t('settings.hotbar.top')}</button>
              <button class="pill ${s.hotbar === 'bottom' ? 'active' : ''}" data-val="bottom">${t('settings.hotbar.bottom')}</button>
            </div>
          </div>
          <div class="setting-row">
            <div><div class="setting-label">${t('settings.sidebar')}</div></div>
            <div class="pill-group" data-ctl="sidebar">
              <button class="pill ${s.sidebar === 'left' ? 'active' : ''}" data-val="left">${t('settings.sidebar.left')}</button>
              <button class="pill ${s.sidebar === 'right' ? 'active' : ''}" data-val="right">${t('settings.sidebar.right')}</button>
            </div>
          </div>
        </section>

        <section class="settings-section">
          <h4>03 · ${t('settings.lang')}</h4>
          <div class="setting-row">
            <div><div class="setting-label">${t('settings.lang')}</div><div class="setting-desc">${t('settings.lang.d')}</div></div>
            <div class="pill-group" data-ctl="language">
              ${[['ru', 'RU'], ['en', 'EN'], ['zh', '中文'], ['tt', 'ТАТ']].map(([code, label]) =>
                `<button class="pill ${s.language === code ? 'active' : ''}" data-val="${code}">${label}</button>`
              ).join('')}
            </div>
          </div>
        </section>

        <section class="settings-section">
          <h4>04 · ${t('settings.reader')}</h4>
          <div class="setting-row">
            <div><div class="setting-label">${t('settings.reader.font')}</div></div>
            <div class="pill-group" data-ctl="readerFont">
              <button class="pill ${s.readerFont === 'mono' ? 'active' : ''}" data-val="mono">Mono</button>
              <button class="pill ${s.readerFont === 'serif' ? 'active' : ''}" data-val="serif">Serif</button>
            </div>
          </div>
          <div class="setting-row">
            <div><div class="setting-label">${t('settings.reader.size')}</div></div>
            <div class="font-size-row">
              <button class="btn btn-ghost btn-sm" data-ctl="readerFontSize" data-delta="-1">−</button>
              <span class="font-size-value">${s.readerFontSize}</span>
              <button class="btn btn-ghost btn-sm" data-ctl="readerFontSize" data-delta="1">+</button>
            </div>
          </div>
        </section>

        <section class="settings-section">
          <h4>05 · ${t('settings.behavior')}</h4>
          ${[['showAvatars', 'settings.avatars'], ['animations', 'settings.animations'], ['toasts', 'settings.toasts'], ['confirm', 'settings.confirm']].map(([k, l]) => `
            <div class="setting-row">
              <div><div class="setting-label">${t(l)}</div></div>
              <button class="switch ${s[k] ? 'on' : ''}" data-switch="${k}" aria-pressed="${s[k]}"></button>
            </div>
          `).join('')}
        </section>

        <section class="settings-section">
          <h4>06 · ${t('settings.account')}</h4>
          <div class="setting-row">
            <div style="flex:1">
              <div class="setting-label">${isAuth ? esc(state.name || state.user) : 'Гость'}</div>
              <div class="setting-desc">${isAuth ? '@' + esc(state.user) : '—'}</div>
            </div>
            <div style="display:flex;gap:8px">
              ${isAuth
                ? `<button class="btn btn-ghost btn-sm" id="accLogout">${t('auth.logout')}</button>`
                : `<button class="btn btn-primary btn-sm" id="accLogin">${t('auth.vk')}</button>`}
            </div>
          </div>
          <div class="setting-row">
            <div><div class="setting-label">${t('settings.reset')}</div></div>
            <button class="btn btn-ghost btn-sm" id="resetSettings">${t('settings.reset.btn')}</button>
          </div>
        </section>

        <section class="settings-section">
          <h4>07 · ${t('settings.about')}</h4>
          <div class="about-release">Библиотека №73 &gt; <span class="grad">Релиз v1.0</span> &lt;</div>
          <div class="about-line">2026 МБОУ Школа г.о. Самара</div>
          <div class="about-line contacts">
            <div style="font-size:10px;color:var(--text-subtle);letter-spacing:.1em;text-transform:uppercase;margin-bottom:4px">Контакты</div>
            <div>Telegram: <a href="https://t.me/suzarux" target="_blank" rel="noopener">@suzarux</a></div>
            <div>Email: <a href="mailto:bajbekovrail@gmail.com">bajbekovrail@gmail.com</a></div>
          </div>
        </section>

      </div>
    `;
    this.bind();
  },

  bind() {
    document.querySelectorAll('[data-ctl]').forEach(el => {
      const ctl = el.dataset.ctl;
      if (el.classList.contains('pill-group')) {
        el.querySelectorAll('.pill').forEach(p => {
          p.addEventListener('click', () => {
            const val = ctl === 'radius' ? +p.dataset.val : p.dataset.val;
            state.data.settings[ctl] = val;
            this.apply();
            doSave();
            if (ctl === 'language') { this.applyLang(); this.render(); Router.switch(Router.current); }
            else this.render();
          });
        });
      } else if (el.classList.contains('swatches')) {
        el.querySelectorAll('.swatch').forEach(p => {
          p.addEventListener('click', () => {
            state.data.settings[ctl] = p.dataset.color;
            this.apply();
            doSave();
            this.render();
          });
        });
      } else if (el.tagName === 'BUTTON') {
        el.addEventListener('click', () => {
          const delta = +el.dataset.delta;
          if (ctl === 'zoom') {
            state.data.settings.zoom = Math.max(0.85, Math.min(1.3, +(state.data.settings.zoom + delta).toFixed(2)));
          } else if (ctl === 'fontSize' || ctl === 'readerFontSize') {
            const cur = state.data.settings[ctl];
            const min = ctl === 'fontSize' ? 12 : 13;
            const max = ctl === 'fontSize' ? 18 : 28;
            state.data.settings[ctl] = Math.max(min, Math.min(max, cur + delta));
          }
          this.apply();
          doSave();
          this.render();
        });
      }
    });
    document.querySelectorAll('[data-switch]').forEach(sw => {
      sw.addEventListener('click', () => {
        const key = sw.dataset.switch;
        state.data.settings[key] = !state.data.settings[key];
        this.apply();
        doSave();
        this.render();
      });
    });
    const loginBtn = document.getElementById('accLogin');
    if (loginBtn) loginBtn.addEventListener('click', () => Auth.show());
    const logoutBtn = document.getElementById('accLogout');
    if (logoutBtn) logoutBtn.addEventListener('click', () => Auth.logout());
    document.getElementById('resetSettings').addEventListener('click', () => {
      if (state.data.settings.confirm && !confirm('Сбросить настройки?')) return;
      state.data.settings = { ...DEFAULTS };
      this.apply();
      doSave();
      this.applyLang();
      Router.switch('settings');
    });
  },

  apply() {
    const s = state.data.settings;
    const root = document.documentElement;
    root.dataset.theme = s.theme;
    root.dataset.accent = s.accent;
    root.dataset.density = s.density;
    root.dataset.radius = String(s.radius);
    root.dataset.hotbar = s.hotbar;
    root.dataset.sidebar = s.sidebar;
    root.dataset.animations = s.animations ? 'on' : 'off';
    root.style.setProperty('--zoom', s.zoom);
    root.style.fontSize = s.fontSize + 'px';
  },

  applyLang() {
    document.querySelectorAll('[data-i18n]').forEach(el => {
      const k = el.dataset.i18n;
      const v = t(k);
      if (v !== k) el.textContent = v;
    });
  }
};

const Auth = {
  show() {
    document.getElementById('authOverlay').classList.add('open');
  },
  hide() {
    document.getElementById('authOverlay').classList.remove('open');
  },
  async vk(login, name) {
    try {
      const r = await api('/api/auth/vk', { method: 'POST', body: { login, name } });
      state.user = r.user;
      state.role = r.role;
      state.name = r.name;
      state.isAdmin = r.admin;
      state.csrf = r.csrf;
      await loadUserData();
      Settings.apply();
      updateUserSlot();
      this.hide();
      document.getElementById('vkModal').classList.remove('open');
      Router.switch('home');
      toast('OK', 'ok');
    } catch (e) {
      toast('Не удалось войти', 'err');
    }
  },
  async logout() {
    try {
      await api('/api/auth/logout', { method: 'POST' });
    } catch (e) { /* noop */ }
    state.user = null;
    state.role = 'guest';
    state.isAdmin = false;
    state.data = { settings: { ...DEFAULTS }, favorites: [], bookmarks: [], progress: {}, shelf: {}, notes: {}, highlights: {} };
    updateUserSlot();
    Settings.apply();
    Router.switch('home');
  }
};

function updateUserSlot() {
  const av = document.getElementById('userAvatar');
  const nm = document.getElementById('userName');
  const rl = document.getElementById('userRole');
  if (state.user) {
    av.textContent = (state.name || state.user).charAt(0).toUpperCase();
    nm.textContent = state.name || state.user;
    rl.textContent = state.isAdmin ? 'ADMIN' : 'USER';
    rl.className = 'user-role' + (state.isAdmin ? ' admin' : '');
  } else {
    av.textContent = '?';
    nm.textContent = 'Гость';
    rl.textContent = 'GUEST';
    rl.className = 'user-role';
  }
  const dl = document.getElementById('dropLogin');
  const dlo = document.getElementById('dropLogout');
  if (dl) dl.style.display = state.user ? 'none' : '';
  if (dlo) dlo.style.display = state.user ? '' : 'none';
}

async function loadUserData() {
  if (!state.user) return;
  try {
    const r = await api('/api/data');
    state.data = { settings: { ...DEFAULTS }, ...r.data };
    state.data.settings = { ...DEFAULTS, ...(state.data.settings || {}) };
    state.data.notes = state.data.notes || {};
    state.data.highlights = state.data.highlights || {};
  } catch (e) { /* noop */ }
}

function initClock() {
  function tick() {
    const now = new Date();
    const el = document.getElementById('clock');
    if (el) el.textContent = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
  }
  tick();
  setInterval(tick, 30000);
}

async function init() {
  hydrateIcons();
  initClock();
  Settings.applyLang();

  document.querySelectorAll('[data-i18n]').forEach(el => {
    const k = el.dataset.i18n;
    const v = t(k);
    if (v !== k) el.textContent = v;
  });

  try {
    const csrf = await api('/api/csrf');
    state.csrf = csrf.token;
  } catch (e) { /* noop */ }

  try {
    const me = await api('/api/me');
    if (me.user) {
      state.user = me.user;
      state.role = me.role;
      state.name = me.name;
      state.isAdmin = me.admin;
      await loadUserData();
    }
  } catch (e) { /* noop */ }

  Settings.apply();
  Settings.applyLang();
  updateUserSlot();

  try {
    const booksR = await api('/api/books');
    state.books = booksR.books || [];
  } catch (e) { /* noop */ }

  await Community.loadNews();
  await Community.loadForum();

  try {
    const usersR = await api('/api/users').catch(() => ({ users: [] }));
    state.users = usersR.users || [];
  } catch (e) { state.users = []; }

  Home.render();
  Router.init();

  // Events
  document.getElementById('menuBtn').addEventListener('click', () => {
    document.getElementById('sidebar').classList.add('open');
    document.getElementById('drawerOverlay').classList.add('open');
  });
  document.getElementById('drawerOverlay').addEventListener('click', () => Router.closeDrawer());

  document.getElementById('vkLoginBtn').addEventListener('click', () => {
    Auth.hide();
    document.getElementById('vkModal').classList.add('open');
  });
  document.getElementById('authSkip').addEventListener('click', () => {
    sessionStorage.setItem('lib73:skip', '1');
    Auth.hide();
  });
  document.querySelectorAll('[data-vk-login]').forEach(b => {
    b.addEventListener('click', () => Auth.vk(b.dataset.vkLogin, b.dataset.vkName));
  });

  document.getElementById('userBtn').addEventListener('click', e => {
    e.stopPropagation();
    document.getElementById('userDropdown').classList.toggle('open');
  });
  document.addEventListener('click', e => {
    if (!e.target.closest('#userBtn') && !e.target.closest('#userDropdown')) {
      document.getElementById('userDropdown').classList.remove('open');
    }
  });
  document.getElementById('dropLogin').addEventListener('click', () => { document.getElementById('userDropdown').classList.remove('open'); Auth.show(); });
  document.getElementById('dropLogout').addEventListener('click', () => { document.getElementById('userDropdown').classList.remove('open'); Auth.logout(); });

  document.getElementById('uploadForm').addEventListener('submit', e => Books.submitUpload(e));

  Books.init();
  Notes.init();
  Highlights.init();
  Community.init();

  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    document.querySelectorAll('.modal-overlay.open').forEach(m => m.classList.remove('open'));
    document.getElementById('vkModal').classList.remove('open');
    if (document.getElementById('reader').classList.contains('open')) Books.closeReader();
  });

  if (!state.user && !sessionStorage.getItem('lib73:skip')) {
    setTimeout(() => Auth.show(), 400);
  }

  // apply reader font
  const rt = document.getElementById('readerText');
  if (rt) {
    rt.style.fontFamily = state.data.settings.readerFont === 'mono' ? 'var(--font-mono)' : 'var(--font-serif)';
    rt.style.fontSize = (state.data.settings.readerFontSize || 18) + 'px';
  }
}

document.addEventListener('DOMContentLoaded', init);

window.addEventListener('beforeunload', () => {
  if (state.user && state.data) {
    // best-effort flush
    try { saveState(); } catch (e) {}
  }
});