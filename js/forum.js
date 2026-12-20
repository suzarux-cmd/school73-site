/* ============================================================
   Школьный онлайн-форум (#/forum)
   - вход через ВК (SiteAuth);
   - темы, ответы, оценки;
   - страница с припиской «/suzarux» (#/suzarux) даёт полные
     права администратора: назначение модераторов, баны и муты
     на время или навсегда.
   ============================================================ */
(function () {
  'use strict';

  var A = window.SiteAuth;
  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };
  var esc = function (s) { return A.escHtml(s); };

  var state = {
    topics: [], categories: [], topic: null, posts: [], me: null, ext: null, isAdmin: false, isMod: false,
    adminUsers: [], sort: 'last', cat: '', query: '', adminOpen: false, inited: false, claiming: false
  };

  function fmt(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d)) return String(iso);
    var dd = ('0' + d.getDate()).slice(-2), mm = ('0' + (d.getMonth() + 1)).slice(-2);
    return dd + '.' + mm + '.' + d.getFullYear() + ' ' + ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
  }
  function roleBadges(roles) {
    return (roles || []).map(function (r) {
      if (r === 'admin' || r === 'owner') return '<span class="forum-badge admin">админ</span>';
      if (r === 'moderator') return '<span class="forum-badge mod">модератор</span>';
      return '';
    }).join('');
  }
  function avatarOf(u) {
    if (!u) return '<span class="fp-avatar">?</span>';
    if (u.avatar) return '<span class="fp-avatar"><img src="' + esc(u.avatar) + '" alt=""></span>';
    return '<span class="fp-avatar" style="background:' + esc(u.color || 'var(--accent)') + '">' + esc(A.initials(u.name)) + '</span>';
  }

  /* ---------------- загрузка ---------------- */
  function loadTopics() {
    var qs = '?sort=' + encodeURIComponent(state.sort) + (state.cat ? '&category=' + encodeURIComponent(state.cat) : '') + (state.query ? '&q=' + encodeURIComponent(state.query) : '');
    return A.api('/api/forum/topics' + qs).then(function (d) {
      state.topics = d.items || [];
      state.categories = d.categories || [];
      renderTopics();
    }).catch(function (e) { var h = $('#forumTopics'); if (h) h.innerHTML = '<p class="lib-empty">' + esc(e.message) + '</p>'; });
  }

  function loadUser() {
    return A.ready().then(function () {
      var u = A.user();
      state.me = u;
      if (!u) { state.ext = null; state.isAdmin = false; state.isMod = false; renderAuth(); renderAdmin(); renderNewTopic(); return; }
      return A.api('/api/forum/me').then(function (d) {
        state.me = d.user || u; state.ext = d.forum || null; state.isAdmin = !!d.isAdmin; state.isMod = !!d.isMod;
        renderAuth(); renderAdmin(); renderNewTopic();
        if (state.isAdmin) loadAdminUsers();
      }).catch(function () { renderAuth(); });
    });
  }

  function loadStats() {
    return A.api('/api/forum/stats').then(function (d) {
      var el = $('#forumStats');
      if (!el) return;
      el.innerHTML = '<div class="forum-stat"><b>' + d.topics + '</b><span>тем</span></div>' +
        '<div class="forum-stat"><b>' + d.posts + '</b><span>сообщений</span></div>' +
        '<div class="forum-stat"><b>' + d.users + '</b><span>участников</span></div>' +
        '<div class="forum-stat"><b>' + (d.mods || []).length + '</b><span>модераторов</span></div>';
    }).catch(function () {});
  }

  function claimAdmin() {
    if (state.claiming) return;
    state.claiming = true;
    A.ready().then(function () {
      if (!A.user()) {
        state.claiming = false;
        // нужен вход, чтобы получить права: уводим в ВК (или демо-вход)
        A.loginVk('/#/suzarux').then(function () {
          if (A.user()) claimAdmin();
        }, function () {});
        return;
      }
      return A.api('/api/forum/admin/claim', { method: 'POST', body: { secret: 'suzarux' } }).then(function (d) {
        state.claiming = false;
        if (d.ok) { loadUser().then(function () { loadAdminUsers(); }); }
      }).catch(function (e) { state.claiming = false; alert(e.message || 'Не удалось получить права'); });
    });
  }

  /* ---------------- отрисовка ---------------- */
  function renderAuth() {
    var box = $('#forumAuth');
    if (!box) return;
    var u = state.me;
    if (!u) {
      box.innerHTML = '<div class="lib-authbox"><p>Войдите через ВК, чтобы создавать темы и отвечать.</p>' +
        '<button class="vk-btn" type="button" data-vk-login>Войти через ВК</button></div>';
      return;
    }
    var badges = [];
    if (state.isAdmin) badges.push('<span class="forum-badge admin">администратор</span>');
    else if (state.isMod) badges.push('<span class="forum-badge mod">модератор</span>');
    if (state.ext && state.ext.ban) badges.push('<span class="forum-badge banned">забанен</span>');
    if (state.ext && state.ext.mute) badges.push('<span class="forum-badge muted">мут</span>');
    box.innerHTML = '<div class="lib-auth">' + A.avatarHtml(u) +
      '<span class="who"><b>' + esc(u.name) + '</b><small>' + (u.demo ? 'демо-аккаунт' : 'аккаунт ВК') + '</small></span>' +
      badges.join(' ') +
      '<button class="btn vk-btn ghost" type="button" data-vk-logout style="padding:.42rem .8rem;font-size:.78rem">Выйти</button></div>';
  }

  function renderTopics() {
    var holder = $('#forumTopics');
    if (!holder) return;
    if (!state.topics.length) { holder.innerHTML = '<p class="lib-empty">Тем пока нет — создайте первую!</p>'; return; }
    var cats = {}; (state.categories || []).forEach(function (c) { cats[c.id] = c.title; });
    holder.innerHTML = state.topics.map(function (t) {
      var tags = '';
      if (t.pinned) tags += '<span class="forum-tag pin">закреплено</span>';
      if (t.locked) tags += '<span class="forum-tag lock">закрыто</span>';
      return '<button type="button" class="forum-topic" data-topic="' + esc(t.id) + '">' +
        avatarOf(t.author) +
        '<span class="ft-main"><span class="ft-title">' + esc(t.title) + '</span>' +
        '<span class="ft-meta">' + tags +
        '<span class="forum-tag">' + esc(cats[t.category] || 'Общее') + '</span>' +
        '<span>' + esc(t.author ? t.author.name : 'Гость') + '</span>' + roleBadges(t.roles) +
        '<span>' + fmt(t.lastActivity) + '</span></span></span>' +
        '<span class="ft-stats">' + t.replies + ' отв.<br>' + (t.views || 0) + ' прочм.</span>' +
        '</button>';
    }).join('');
  }

  function renderNewTopic() {
    var box = $('#forumNew');
    if (!box) return;
    var u = state.me;
    var can = !!u && !(state.ext && (state.ext.ban || state.ext.mute));
    if (!can) {
      if (state.me) {
        box.innerHTML = '<p class="lib-empty">Сейчас вы не можете создавать темы (бан или мут).</p>';
      } else {
        box.innerHTML = '<div class="lib-authbox"><p>Войдите через ВК, чтобы создавать темы и отвечать.</p>' +
          '<button class="vk-btn" type="button" data-vk-login>Войти через ВК</button></div>';
      }
      return;
    }
    if (box.getAttribute('data-open') !== '1') {
      box.innerHTML = '<button class="btn vk-btn" type="button" id="forumNewToggle" style="padding:.45rem .9rem;font-size:.8rem">+ Новая тема</button>' +
        '<div class="glass" id="forumNewWrap" style="display:none;padding:1rem"><h3 class="lib-section-title">Новая тема</h3>' +
        '<form class="forum-new" id="forumNewForm">' + newTopicFields() + '</form></div>';
      return;
    }
    box.innerHTML = '<div class="glass" style="padding:1rem"><h3 class="lib-section-title">Новая тема</h3>' +
      '<form class="forum-new" id="forumNewForm">' + newTopicFields() + '</form></div>';
  }
  function newTopicFields() {
    var cats = state.categories || [];
    return '<input name="title" placeholder="Заголовок темы" maxlength="160" required>' +
      '<select name="category">' + cats.map(function (c) { return '<option value="' + esc(c.id) + '">' + esc(c.title) + '</option>'; }).join('') + '</select>' +
      '<textarea name="text" placeholder="Текст темы…" required></textarea>' +
      '<div style="display:flex;gap:.4rem"><button class="btn vk-btn" type="submit" style="padding:.45rem .9rem;font-size:.8rem">Опубликовать</button>' +
      '<button class="btn vk-btn ghost" type="button" id="forumNewCancel" style="padding:.45rem .9rem;font-size:.8rem">Отмена</button></div>' +
      '<p id="forumNewErr" style="color:#b0413e;font-size:.78rem;margin:0"></p>';
  }

  function renderTopicView() {
    var view = $('#forumTopicView');
    if (!view) return;
    var t = state.topic;
    if (!t) { view.innerHTML = ''; view.hidden = true; return; }
    view.hidden = false;
    var canReply = !!state.me && !t.locked && !(state.ext && (state.ext.ban || state.ext.mute));
    var postsHtml = (state.posts || []).map(function (p, i) {
      var canManage = state.isMod || (state.me && p.author && p.author.id === state.me.id);
      return '<div class="forum-post" data-post="' + esc(p.id) + '">' + avatarOf(p.author) +
        '<div class="fp-main"><div class="fp-head"><b>' + esc(p.author ? p.author.name : 'Гость') + '</b>' + roleBadges(p.roles) +
        (i === 0 ? '<span class="forum-badge">автор темы</span>' : '') +
        '<span>' + fmt(p.createdAt) + '</span></div>' +
        '<div class="fp-body">' + esc(p.body) + '</div>' +
        '<div class="fp-actions"><button type="button" data-vote="' + esc(p.id) + '" data-dir="up">👍 <span>' + (p.likes || 0) + '</span></button>' +
        '<button type="button" data-vote="' + esc(p.id) + '" data-dir="down">👎</button>' +
        (canManage ? '<button type="button" data-post-del="' + esc(p.id) + '">Удалить</button>' : '') +
        '</div></div></div>';
    }).join('');
    view.innerHTML = '<div class="glass" style="padding:1rem;display:flex;flex-direction:column;gap:.7rem">' +
      '<div style="display:flex;gap:.5rem;align-items:center;flex-wrap:wrap"><button class="btn vk-btn ghost" type="button" id="forumBack" style="padding:.35rem .7rem;font-size:.78rem">← К списку тем</button>' +
      '<h3 style="margin:0;font-size:1.1rem;flex:1 1 220px">' + esc(t.title) + '</h3>' +
      (state.isMod ? '<button class="btn vk-btn ghost" type="button" data-topic-pin style="padding:.35rem .7rem;font-size:.75rem">' + (t.pinned ? 'Открепить' : 'Закрепить') + '</button>' +
        '<button class="btn vk-btn ghost" type="button" data-topic-lock style="padding:.35rem .7rem;font-size:.75rem">' + (t.locked ? 'Открыть' : 'Закрыть') + '</button>' : '') +
      '</div>' +
      '<div style="display:flex;flex-direction:column;gap:.5rem">' + postsHtml + '</div>' +
      (canReply ? '<form class="forum-reply" id="forumReplyForm"><textarea name="body" placeholder="Ваш ответ…" required></textarea>' +
        '<div style="display:flex;gap:.4rem;margin-top:.4rem"><button class="btn vk-btn" type="submit" style="padding:.42rem .8rem;font-size:.78rem">Ответить</button></div>' +
        '<p id="forumReplyErr" style="color:#b0413e;font-size:.78rem;margin:.3rem 0 0"></p></form>' :
        (t.locked ? '<p style="font-size:.8rem;color:var(--muted)">Тема закрыта для ответов.</p>' : '<p style="font-size:.8rem;color:var(--muted)">Войдите через ВК' + (state.ext && state.ext.mute ? ' (сейчас у вас мут)' : '') + ', чтобы ответить.</p>')) +
      '</div>';
  }

  /* ---------------- админ-панель ---------------- */
  function renderAdmin() {
    var box = $('#forumAdmin');
    if (!box) return;
    var show = state.isAdmin || state.adminOpen;
    if (!show) { box.innerHTML = ''; box.hidden = true; return; }
    box.hidden = false;
    if (!state.isAdmin) {
      box.innerHTML = '<div class="glass" style="padding:1rem"><h3 class="lib-section-title">Права администратора</h3>' +
        '<p style="font-size:.82rem;color:var(--text-soft)">Откройте страницу с припиской <b>«/suzarux»</b> в конце адреса, чтобы получить полные права администратора: назначение модераторов, баны и муты.</p>' +
        (state.me ? '<button class="btn vk-btn" type="button" id="forumClaimBtn" style="padding:.42rem .8rem;font-size:.78rem">Получить права администратора</button>'
          : '<p style="font-size:.82rem;color:var(--text-soft)">Для получения прав нужно войти через ВК.</p>' +
            '<button class="btn vk-btn" type="button" id="forumClaimBtn" style="padding:.42rem .8rem;font-size:.78rem">Войти через ВК и стать администратором</button>') +
        '</div>';
      return;
    }
    box.innerHTML = '<div class="glass" style="padding:1rem"><div style="display:flex;align-items:center;gap:.5rem;flex-wrap:wrap;margin-bottom:.6rem">' +
      '<h3 class="lib-section-title" style="margin:0">Панель администратора</h3>' +
      '<span class="forum-badge admin">/suzarux</span>' +
      '<button class="btn vk-btn ghost" type="button" id="forumAdminRefresh" style="padding:.3rem .6rem;font-size:.72rem;margin-left:auto">Обновить</button></div>' +
      '<p style="font-size:.78rem;color:var(--muted);margin:0 0 .6rem">Назначайте модераторов, выдавайте баны и муты (на время или навсегда).</p>' +
      '<div class="forum-admin-list" id="forumAdminList">' + renderAdminList() + '</div></div>';
  }

  function renderAdminList() {
    var list = state.adminUsers || [];
    if (!list.length) return '<p class="lib-empty" style="padding:.4rem">Пользователей пока нет.</p>';
    return list.map(function (it) {
      var u = it.user, f = it.forum || {};
      var role = (f.roles || []).includes('admin') ? 'admin' : ((f.roles || []).includes('moderator') ? 'moderator' : 'user');
      var states = '';
      if (f.ban) states += '<span class="forum-badge banned">бан' + (f.ban.permanent ? ' навсегда' : ' до ' + fmt(new Date(f.ban.until)) + '</span>') + '</span>';
      if (f.mute) states += '<span class="forum-badge muted">мут' + (f.mute.permanent ? ' навсегда' : ' до ' + fmt(new Date(f.mute.until))) + '</span>';
      var isAdminRole = role === 'admin';
      return '<div class="forum-admin-item">' +
        '<div class="fa-head">' + avatarOf(u) + '<b>' + esc(u.name) + '</b>' + roleBadges(f.roles) + states +
        '<span style="color:var(--muted);font-size:.7rem">' + esc(u.id) + '</span></div>' +
        '<div class="fa-actions">' +
        (isAdminRole ? '' : '<button type="button" data-role="moderator" data-uid="' + esc(u.id) + '">' + (role === 'moderator' ? 'Снять модератора' : 'Назначить модератором') + '</button>') +
        '<select data-dur="ban-' + esc(u.id) + '"><option value="forever">навсегда</option><option value="1">1 час</option><option value="24">24 часа</option><option value="168">7 дней</option><option value="720">30 дней</option></select>' +
        '<button type="button" class="danger" data-sanction="ban" data-uid="' + esc(u.id) + '">' + (f.ban ? 'Снять бан' : 'Забанить') + '</button>' +
        '<select data-dur="mute-' + esc(u.id) + '"><option value="forever">навсегда</option><option value="1">1 час</option><option value="24">24 часа</option><option value="168">7 дней</option></select>' +
        '<button type="button" class="danger" data-sanction="mute" data-uid="' + esc(u.id) + '">' + (f.mute ? 'Снять мут' : 'Замутить') + '</button>' +
        '</div></div>';
    }).join('');
  }

  function loadAdminUsers() {
    return A.api('/api/forum/admin/users').then(function (d) {
      state.adminUsers = d.items || [];
      renderAdmin();
    }).catch(function () {});
  }

  /* ---------------- действия ---------------- */
  function openTopic(id) {
    return A.api('/api/forum/topics/' + id).then(function (d) {
      state.topic = d.topic; state.posts = d.posts || [];
      var listBox = $('#forumListView'); if (listBox) listBox.hidden = true;
      renderTopicView();
    }).catch(function (e) { alert(e.message || 'Тема не найдена'); });
  }
  function backToList() {
    state.topic = null;
    var listBox = $('#forumListView'); if (listBox) listBox.hidden = false;
    renderTopicView();
    loadTopics();
  }

  function bindOnce() {
    if (state.inited) return;
    state.inited = true;
    var page = $('#forumPage');
    if (!page) return;

    page.addEventListener('click', function (e) {
      var t = e.target;
      if (t.closest('[data-vk-login]')) { A.loginVk(); return; }
      if (t.closest('[data-vk-logout]')) { A.logout().then(function () { loadUser(); }); return; }
      if (t.closest('#forumNewToggle')) { var b = $('#forumNew'); if (b) { b.setAttribute('data-open', '1'); renderNewTopic(); } return; }
      if (t.closest('#forumNewCancel')) { var b2 = $('#forumNew'); if (b2) { b2.setAttribute('data-open', '0'); renderNewTopic(); } return; }
      if (t.closest('#forumBack')) { backToList(); return; }
      if (t.closest('#forumClaimBtn')) { claimAdmin(); return; }
      if (t.closest('#forumAdminRefresh')) { loadAdminUsers(); return; }
      var topicBtn = t.closest('[data-topic]');
      if (topicBtn) { openTopic(topicBtn.getAttribute('data-topic')); return; }
      var voteBtn = t.closest('[data-vote]');
      if (voteBtn) {
        if (!A.user()) { alert('Войдите через ВК, чтобы голосовать.'); return; }
        A.api('/api/forum/posts/' + voteBtn.getAttribute('data-vote'), { method: 'POST', body: { vote: voteBtn.getAttribute('data-dir') } }).then(function () { if (state.topic) openTopic(state.topic.id); }).catch(function (er) { alert(er.message || 'Ошибка'); });
        return;
      }
      var delPost = t.closest('[data-post-del]');
      if (delPost) {
        if (!confirm('Удалить сообщение?')) return;
        A.api('/api/forum/posts/' + delPost.getAttribute('data-post-del'), { method: 'DELETE' }).then(function () { if (state.topic) openTopic(state.topic.id); }).catch(function (er) { alert(er.message || 'Ошибка'); });
        return;
      }
      if (t.closest('[data-topic-pin]')) {
        var tp = state.topic; if (!tp) return;
        A.api('/api/forum/topics/' + tp.id, { method: 'PATCH', body: { pinned: !tp.pinned } }).then(function () { openTopic(tp.id); }).catch(function (er) { alert(er.message); });
        return;
      }
      if (t.closest('[data-topic-lock]')) {
        var tl = state.topic; if (!tl) return;
        A.api('/api/forum/topics/' + tl.id, { method: 'PATCH', body: { locked: !tl.locked } }).then(function () { openTopic(tl.id); }).catch(function (er) { alert(er.message); });
        return;
      }
      var roleBtn = t.closest('[data-role]');
      if (roleBtn) {
        var uid = roleBtn.getAttribute('data-uid');
        var isModNow = roleBtn.textContent.indexOf('Снять') === 0;
        A.api('/api/forum/admin/roles', { method: 'POST', body: { userId: uid, role: roleBtn.getAttribute('data-role'), value: !isModNow } })
          .then(function () { loadAdminUsers(); loadUser(); })
          .catch(function (er) { alert(er.message || 'Ошибка'); });
        return;
      }
      var sanBtn = t.closest('[data-sanction]');
      if (sanBtn) {
        var kind = sanBtn.getAttribute('data-sanction');
        var suid = sanBtn.getAttribute('data-uid');
        var sel = page.querySelector('[data-dur="' + kind + '-' + suid + '"]');
        var durVal = sel ? sel.value : 'forever';
        var removing = sanBtn.textContent.indexOf('Снять') === 0;
        var payload = { userId: suid };
        if (removing) { payload.remove = true; }
        else if (durVal === 'forever') { payload.permanent = true; }
        else { payload.hours = Number(durVal); }
        A.api('/api/forum/admin/' + kind, { method: 'POST', body: payload })
          .then(function () { loadAdminUsers(); loadStats(); })
          .catch(function (er) { alert(er.message || 'Ошибка'); });
        return;
      }
      var list = t.closest('[data-forum-sort]');
      if (list) {
        state.sort = list.getAttribute('data-forum-sort'); loadTopics();
        $$('[data-forum-sort]', page).forEach(function (s) { s.classList.toggle('is-active', s === list); });
        return;
      }
    });

    page.addEventListener('submit', function (e) {
      var form = e.target;
      if (form.id === 'forumNewForm') {
        e.preventDefault();
        var fd = new FormData(form);
        var err = $('#forumNewErr');
        A.api('/api/forum/topics', { method: 'POST', body: { title: fd.get('title'), category: fd.get('category'), text: fd.get('text') } })
          .then(function (d) {
            var box = $('#forumNew'); box.setAttribute('data-open', '0'); renderNewTopic();
            loadTopics(); loadStats();
            if (d.topic) openTopic(d.topic.id);
          }).catch(function (er) { if (err) err.textContent = er.message || 'Не удалось создать тему'; });
        return;
      }
      if (form.id === 'forumReplyForm') {
        e.preventDefault();
        if (!state.topic) return;
        var fd2 = new FormData(form);
        var err2 = $('#forumReplyErr');
        A.api('/api/forum/topics/' + state.topic.id + '/posts', { method: 'POST', body: { body: fd2.get('body') } })
          .then(function () { openTopic(state.topic.id); loadStats(); })
          .catch(function (er) { if (err2) err2.textContent = er.message || 'Не удалось ответить'; });
        return;
      }
    });

    var search = $('#forumSearch');
    if (search) {
      var timer = 0;
      search.addEventListener('input', function () { state.query = search.value || ''; clearTimeout(timer); timer = setTimeout(loadTopics, 250); });
    }
    var catSel = $('#forumCat');
    if (catSel) catSel.addEventListener('change', function () { state.cat = catSel.value || ''; loadTopics(); });

    A.onChange(function () { loadUser(); });

    // Админ-маршрут «/suzarux»: только после подтверждения вошедшего пользователя
  }

  function init() {
    var page = $('#forumPage');
    if (!page) return;
    bindOnce();
    var catSel = $('#forumCat');
    if (catSel) {
      A.api('/api/forum/topics').then(function (d) {
        state.categories = d.categories || [];
        catSel.innerHTML = '<option value="">Все разделы</option>' + state.categories.map(function (c) { return '<option value="' + esc(c.id) + '">' + esc(c.title) + '</option>'; }).join('');
      }).catch(function () {});
    }
    loadTopics();
    loadStats();
    loadUser();
  }

  function openRoute(skip) {
    var h = location.hash;
    if (h !== '#/forum' && h !== '#/suzarux') return;
    var same = state.lastSlug === h;
    state.lastSlug = h;
    if (h === '#/suzarux') {
      state.adminOpen = true;
      var go = function () {
        A.ready().then(function () {
          if (A.user()) claimAdmin();
          return loadUser();
        }).then(function () {
          loadStats(); renderNewTopic(); renderAdmin();
          if (state.isAdmin) loadAdminUsers();
        });
      };
      if (same) { renderAdmin(); return; }
      if (skip) {
        /* прямой заход по ссылке «…/#/suzarux»: если сессии нет —
           показываем панель с кнопкой «Войти как администратор» (она
           сама отправит в ВК и после входа применит права) */
        A.ready().then(function () {
          if (!A.user()) {
            loadUser();
          } else {
            go();
          }
        });
        return;
      }
      go();
    } else {
      state.adminOpen = false;
      renderAdmin();
      init();
    }
  }

  window.addEventListener('hashchange', function () { openRoute(false); });
  openRoute(true);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.ForumApp = { state: state, refresh: loadTopics };
})();
