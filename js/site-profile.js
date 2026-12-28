/* ============================================================
   SiteProfile — система профилей: просмотр, своя страница
   (описание, аватарка, статус, достижения), жалоба на профиль.
   Публичный интерфейс: window.SiteProfile = { open(id), openMe(), close(), refreshMe() }
   ============================================================ */
(function () {
  'use strict';
  var A = window.SiteAuth;
  if (!A) return;
  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };
  var esc = function (s) { return A.escHtml(s == null ? '' : s); };

  var COLORS = ['#3d47b8', '#4a55c8', '#5b4bc8', '#2b3390', '#6a5cc0', '#4b4fb8', '#6a7ee0', '#1b1f5a'];
  var state = { profile: null, isMe: false, modal: null, statusTimer: null };
  var MAX_AVATAR = 220 * 1024;

  function roleLabel(p) {
    if (!p) return 'Участник';
    if (p.role === 'owner') return 'Владелец сайта';
    if (p.isAdmin) return 'Администратор';
    if (p.isMod) return 'Модератор';
    return 'Участник форума';
  }
  function roleBadge(p) {
    if (!p) return '';
    if (p.role === 'owner' || p.isAdmin) return '<span class="prof-badge admin">' + esc(roleLabel(p)) + '</span>';
    if (p.isMod) return '<span class="prof-badge mod">Модератор</span>';
    return '';
  }
  function avatarHtml(p, cls) {
    if (p && p.avatar) return '<span class="prof-avatar ' + (cls || '') + '"><img src="' + esc(p.avatar) + '" alt="Аватар"></span>';
    return '<span class="prof-avatar ' + (cls || '') + '" style="background:' + esc((p && p.color) || 'var(--accent)') + '">' + esc(A.initials((p && p.name) || '?')) + '</span>';
  }
  function fmt(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d)) return '';
    return ('0' + d.getDate()).slice(-2) + '.' + ('0' + (d.getMonth() + 1)).slice(-2) + '.' + d.getFullYear();
  }

  function ensureModal() {
    if (state.modal) return state.modal;
    var el = document.createElement('div');
    el.className = 'prof-modal';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = '<div class="prof-backdrop" data-prof-close></div><div class="prof-card glass" role="document">' +
      '<button class="prof-close" type="button" data-prof-close aria-label="Закрыть">✕</button>' +
      '<div class="prof-head" id="profHead"></div><div class="prof-body" id="profBody"></div></div>';
    document.body.appendChild(el);
    state.modal = el;
    el.addEventListener('click', function (e) {
      if (e.target.closest('[data-prof-close]')) close();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && el.classList.contains('is-open')) close();
    });
    return el;
  }

  function close() {
    if (state.modal) { state.modal.classList.remove('is-open'); state.modal.setAttribute('aria-hidden', 'true'); }
    document.body.classList.remove('prof-open');
    if (state.statusTimer) { clearTimeout(state.statusTimer); state.statusTimer = null; }
  }

  function headHtml(p) {
    return avatarHtml(p, 'big') +
      '<div class="prof-head-main"><div class="prof-name">' + esc(p.name || p.login || 'Пользователь') + ' ' + roleBadge(p) + '</div>' +
      '<div class="prof-login">@' + esc(p.login || 'участник') + '</div>' +
      '<div class="prof-status">' + (p.status ? esc(p.status) : '<span class="prof-status-empty">Статус не указан</span>') + '</div></div>';
  }

  function viewBody(p, isMe) {
    var ach = (p.achievements || []).map(function (a) {
      return '<li><b>' + esc(a.title) + '</b>' + (a.year ? ' <span class="prof-year">' + esc(a.year) + '</span>' : '') +
        (a.description ? '<div class="prof-ach-desc">' + esc(a.description) + '</div>' : '') + '</li>';
    }).join('');
    return '<div class="prof-section"><h4>О себе</h4><p class="prof-desc">' + (p.description ? esc(p.description) : '<span class="prof-muted">Описание пока не заполнено.</span>') + '</p></div>' +
      '<div class="prof-section"><h4>Достижения</h4>' + (ach ? '<ul class="prof-ach">' + ach + '</ul>' : '<p class="prof-muted">Достижений пока нет.</p>') + '</div>' +
      '<div class="prof-meta">На сайте с ' + esc(fmt(p.createdAt) || '—') + '</div>' +
      '<div class="prof-actions">' +
      (isMe ? '<button class="btn lib-btn" type="button" data-prof-edit>Редактировать профиль</button>' :
        (A.user() ? '<button class="btn lib-btn ghost" type="button" data-prof-report>Пожаловаться</button>' : '<span class="prof-muted">Войдите, чтобы пожаловаться на профиль.</span>')) +
      '<button class="btn lib-btn ghost" type="button" data-prof-close>Закрыть</button></div>';
  }

  function editBody(p) {
    var ach = (p.achievements || []).map(function (a) {
      return '<li data-ach="' + esc(a.id) + '"><span><b>' + esc(a.title) + '</b>' + (a.year ? ' · ' + esc(a.year) : '') +
        (a.description ? '<div class="prof-ach-desc">' + esc(a.description) + '</div>' : '') + '</span>' +
        '<button class="prof-ach-del" type="button" data-ach-del="' + esc(a.id) + '" aria-label="Удалить достижение">✕</button></li>';
    }).join('');
    var colors = COLORS.map(function (c) {
      return '<button type="button" class="prof-color' + ((p.color || '') === c ? ' is-on' : '') + '" data-prof-color="' + c + '" style="background:' + c + '" aria-label="Цвет ' + c + '"></button>';
    }).join('');
    return '<form class="prof-form" id="profEditForm">' +
      '<label>Имя<input name="name" maxlength="60" value="' + esc(p.name || '') + '" required></label>' +
      '<label>Статус<input name="status" maxlength="120" value="' + esc(p.status || '') + '" placeholder="Например: ученик 9 «А»"></label>' +
      '<label>О себе<textarea name="description" maxlength="600" rows="3" placeholder="Пара слов о себе">' + esc(p.description || '') + '</textarea></label>' +
      '<div class="prof-avatar-edit"><span class="prof-sublabel">Аватарка</span>' +
      '<div class="prof-avatar-row">' + avatarHtml(p, 'big') + '<div class="prof-avatar-btns">' +
      '<label class="btn lib-btn ghost prof-pick">Выбрать фото<input type="file" id="profAvatarFile" accept="image/png,image/jpeg,image/webp,image/gif" hidden></label>' +
      (p.avatar ? '<button class="btn lib-btn ghost" type="button" data-prof-avatar-clear>Убрать фото</button>' : '') +
      '</div></div>' +
      '<div class="prof-colors" id="profColors">' + colors + '</div>' +
      '<p class="prof-hint">Можно выбрать фото (до 220 КБ) или просто цвет без фото.</p></div>' +
      '<label class="prof-check"><input type="checkbox" name="profilePublic"' + (p.profilePublic !== false ? ' checked' : '') + '> Показывать профиль другим</label>' +
      '<label class="prof-check"><input type="checkbox" name="showAchievements"' + (p.showAchievements !== false ? ' checked' : '') + '> Показывать достижения</label>' +
      '<div class="prof-section"><h4>Достижения</h4>' + (ach ? '<ul class="prof-ach prof-ach-edit">' + ach + '</ul>' : '<p class="prof-muted">Достижений пока нет.</p>') +
      '<div class="prof-add-ach"><input name="achTitle" maxlength="160" placeholder="Название"><input name="achYear" maxlength="20" placeholder="Год"><input name="achDesc" maxlength="500" placeholder="Описание (необязательно)">' +
      '<button class="btn lib-btn ghost" type="button" data-ach-add>Добавить достижение</button></div></div>' +
      '<p class="prof-msg" id="profMsg"></p>' +
      '<div class="prof-actions"><button class="btn lib-btn" type="submit">Сохранить</button><button class="btn lib-btn ghost" type="button" data-prof-view>Отмена</button></div>' +
      '</form>';
  }

  function render() {
    var el = ensureModal();
    var p = state.profile;
    var head = $('#profHead', el), body = $('#profBody', el);
    if (!p) {
      head.innerHTML = '';
      body.innerHTML = window.SiteProfile._editMode ? '' : '<p class="prof-muted">Профиль недоступен.</p>';
      return;
    }
    head.innerHTML = headHtml(p);
    body.innerHTML = window.SiteProfile._editMode ? editBody(p) : viewBody(p, state.isMe);
  }

  function setMsg(text, bad) {
    var m = $('#profMsg');
    if (!m) return;
    m.textContent = text || '';
    m.className = 'prof-msg' + (bad ? ' bad' : '');
  }

  function loadProfile(id) {
    return A.api('/api/profile/' + encodeURIComponent(id)).then(function (d) {
      state.profile = d.profile;
      var u = A.user();
      state.isMe = !!(u && d.profile && u.id === d.profile.id);
    });
  }

  function open(id) {
    if (!A) return;
    var el = ensureModal();
    window.SiteProfile._editMode = false;
    var uid = id || (A.user() && A.user().id);
    if (!uid) { el.classList.add('is-open'); state.profile = null; render(); return; }
    loadProfile(uid).then(function () {
      el.classList.add('is-open'); el.setAttribute('aria-hidden', 'false');
      document.body.classList.add('prof-open');
      render();
    }).catch(function (e) {
      state.profile = null;
      el.classList.add('is-open'); el.setAttribute('aria-hidden', 'false');
      $('#profHead', el).innerHTML = '';
      $('#profBody', el).innerHTML = '<p class="prof-muted">' + esc(e.message || 'Профиль недоступен') + '</p>';
    });
  }

  function openMe() {
    if (!A || !A.user()) return;
    open(A.user().id);
  }

  function refreshMe() {
    if (!A || !A.user()) return Promise.resolve();
    return loadProfile(A.user().id).then(function () { if (state.modal && state.modal.classList.contains('is-open')) render(); });
  }

  /* --- действия --- */
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var modal = t.closest('.prof-modal');
    if (!modal) return;

    if (t.closest('[data-prof-edit]')) {
      window.SiteProfile._editMode = true; render(); return;
    }
    if (t.closest('[data-prof-view]')) {
      window.SiteProfile._editMode = false; render(); return;
    }
    if (t.closest('[data-prof-report]')) {
      if (!A.user()) { alert('Войдите в аккаунт, чтобы пожаловаться.'); return; }
      var p = state.profile; if (!p) return;
      var reason = prompt('Опишите причину жалобы на профиль «' + (p.name || p.login) + '» (необязательно):', '');
      if (reason === null) return;
      A.api('/api/profile/report/' + encodeURIComponent(p.id), { method: 'POST', body: { reason: reason.trim() } })
        .then(function () { setMsg('Жалоба отправлена модераторам.'); alert('Жалоба отправлена модераторам.'); })
        .catch(function (er) { alert(er.message || 'Не удалось отправить жалобу'); });
      return;
    }
    var delBtn = t.closest('[data-ach-del]');
    if (delBtn && state.profile) {
      A.api('/api/profile/achievement/' + delBtn.getAttribute('data-ach-del'), { method: 'DELETE' })
        .then(function (d) { state.profile = d.profile; render(); }).catch(function (er) { alert(er.message || 'Ошибка'); });
      return;
    }
    var addBtn = t.closest('[data-ach-add]');
    if (addBtn) {
      var form = $('#profEditForm'); if (!form) return;
      var title = form.elements.achTitle.value.trim();
      if (!title) { setMsg('Укажите название достижения.', true); return; }
      A.api('/api/profile/achievement', { method: 'POST', body: { title: title, year: form.elements.achYear.value.trim(), description: form.elements.achDesc.value.trim() } })
        .then(function (d) { state.profile = d.profile; render(); }).catch(function (er) { setMsg(er.message || 'Ошибка', true); });
      return;
    }
    var clearBtn = t.closest('[data-prof-avatar-clear]');
    if (clearBtn && state.profile) {
      A.api('/api/profile/avatar', { method: 'DELETE', body: {} })
        .then(function (d) { state.profile = d.profile; render(); }).catch(function (er) { alert(er.message || 'Ошибка'); });
      return;
    }
    var colBtn = t.closest('[data-prof-color]');
    if (colBtn && state.profile) {
      var c = colBtn.getAttribute('data-prof-color');
      A.api('/api/profile/avatar', { method: 'POST', body: { color: c } })
        .then(function (d) { state.profile = d.profile; render(); }).catch(function (er) { alert(er.message || 'Ошибка'); });
      return;
    }
  });

  document.addEventListener('change', function (e) {
    var t = e.target;
    if (!t || t.id !== 'profAvatarFile' || !t.files || !t.files[0]) return;
    var file = t.files[0];
    if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) { alert('Поддерживаются только PNG, JPG, WEBP, GIF'); return; }
    if (file.size > MAX_AVATAR) { alert('Файл слишком большой (до 220 КБ)'); return; }
    var rd = new FileReader();
    rd.onload = function () {
      A.api('/api/profile/avatar', { method: 'POST', body: { dataUrl: String(rd.result) } })
        .then(function (d) { state.profile = d.profile; render(); })
        .catch(function (er) { alert(er.message || 'Ошибка'); });
    };
    rd.readAsDataURL(file);
  });

  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (!form || form.id !== 'profEditForm') return;
    e.preventDefault();
    if (!state.profile) return;
    var payload = {
      name: form.elements.name.value.trim(),
      status: form.elements.status.value.trim(),
      description: form.elements.description.value.trim(),
      profilePublic: !!form.elements.profilePublic.checked,
      showAchievements: !!form.elements.showAchievements.checked
    };
    A.api('/api/profile/settings', { method: 'PUT', body: payload }).then(function (d) {
      state.profile = d.profile;
      window.SiteProfile._editMode = false;
      render();
      if (A.refresh) A.refresh();
    }).catch(function (er) { setMsg(er.message || 'Не удалось сохранить', true); });
  });

  window.SiteProfile = { open: open, openMe: openMe, close: close, refreshMe: refreshMe, _editMode: false };
})();
