/* ============================================================
   Школьный онлайн-форум — отдельная страница forum.html
   - внутренний аккаунт сайта (SiteAuth, без ВК);
   - темы, ответы, оценки;
   - жалобы на сообщения, скрытие сообщений модератором;
   - панель модерации: жалобы, бан-лист, журнал действий;
   - панель администратора: роли, баны и муты.
   ============================================================ */
(function () {
  'use strict';

  var A = window.SiteAuth;
  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };
  var esc = function (s) { return A.escHtml(s); };

  var state = {
    topics: [], categories: [], topic: null, posts: [], me: null, ext: null, isAdmin: false, isMod: false,
    adminUsers: [], sort: 'last', cat: '', query: '', inited: false,
    reports: [], reportFilter: 'open', modBans: [], modLog: [], modTab: 'reports'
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
    return '<span class="fp-avatar" style="background:' + esc(u.color || '#1f4e8c') + '">' + esc(A.initials(u.name)) + '</span>';
  }
  function canTopicDelete(t) {
    var me = state.me;
    if (!me || !t) return false;
    if (state.isMod || state.isAdmin) return true;
    var authorId = (t.author && t.author.id) || t.authorId || '';
    return !!authorId && authorId === me.id;
  }
  function authorLink(u, fallbackName) {
    var name = u ? (u.name || 'Гость') : (fallbackName || 'Гость');
    var html = '<b>' + esc(name) + '</b>';
    if (u && u.id && window.SiteProfile) return '<a class="forum-author-link" href="#" data-profile-open="' + esc(u.id) + '" title="Открыть профиль">' + html + '</a>';
    return html;
  }

  /* ---------------- адресация темы: forum.html#/topic/<id> ----------------
     На такие адреса ссылаются уведомления форума; при открытии темы
     адрес обновляется, при возврате к списку — очищается. */
  function topicIdFromHash() {
    var m = String(window.location.hash || '').match(/^#\/topic\/([A-Za-z0-9_-]+)\/?$/);
    return m ? decodeURIComponent(m[1]) : '';
  }
  function clearTopicHash() {
    if (!window.location.hash) return;
    try {
      if (window.history && window.history.replaceState) window.history.replaceState(null, '', window.location.pathname + window.location.search);
      else window.location.hash = '';
    } catch (e) { try { window.location.hash = ''; } catch (e2) {} }
  }
  function onHashChange() {
    var id = topicIdFromHash();
    if (id) {
      if (!state.topic || String(state.topic.id) !== String(id)) openTopic(id, { fromHash: true });
    } else if (state.topic) {
      backToList({ fromHash: true });
    }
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
      if (!u) {
        state.ext = null; state.isAdmin = false; state.isMod = false;
        renderAuth(); renderAdmin(); renderNewTopic(); renderTopicView(); renderTopics();
        return;
      }
      return A.api('/api/forum/me').then(function (d) {
        state.me = d.user || u; state.ext = d.forum || null; state.isAdmin = !!d.isAdmin; state.isMod = !!d.isMod;
        renderAuth(); renderAdmin(); renderNewTopic(); renderTopics();
        if (state.topic) openTopic(state.topic.id);
        if (state.isAdmin) loadAdminUsers();
        if (state.isMod) loadModData();
      }).catch(function () { renderAuth(); renderNewTopic(); renderAdmin(); renderTopics(); });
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

  /* ---------------- отрисовка ---------------- */
  function renderAuth() {
    var box = $('#forumAuth');
    if (!box) return;
    var u = state.me;
    if (!u) {
      box.innerHTML = '<div class="lib-authbox"><p>Войдите в аккаунт, чтобы создавать темы и отвечать.</p>' +
        '<button class="lib-btn" type="button" data-login>Войти</button>' +
        '<button class="lib-btn ghost" type="button" data-register>Регистрация</button></div>';
      return;
    }
    var badges = [];
    if (state.isAdmin) badges.push('<span class="forum-badge admin">администратор</span>');
    else if (state.isMod) badges.push('<span class="forum-badge mod">модератор</span>');
    if (state.ext && state.ext.ban) badges.push('<span class="forum-badge banned">забанен</span>');
    if (state.ext && state.ext.mute) badges.push('<span class="forum-badge muted">мут</span>');
    box.innerHTML = '<div class="lib-auth">' + A.avatarHtml(u) +
      '<span class="who"><b>' + esc(u.name) + '</b><small>' + esc(u.login) + '</small></span>' +
      badges.join(' ') +
      '<button class="btn lib-btn ghost lib-btn-sm" type="button" data-logout>Выйти</button></div>';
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
      return '<div class="forum-topic-row">' +
        '<button type="button" class="forum-topic" data-topic="' + esc(t.id) + '">' +
        avatarOf(t.author) +
        '<span class="ft-main"><span class="ft-title">' + esc(t.title) + '</span>' +
        '<span class="ft-meta">' + tags +
        '<span class="forum-tag">' + esc(cats[t.category] || 'Общее') + '</span>' +
        '<span>' + esc(t.author ? t.author.name : 'Гость') + '</span>' + roleBadges(t.roles) +
        '<span>' + fmt(t.lastActivity) + '</span></span></span>' +
        '<span class="ft-stats">' + t.replies + ' отв.<br>' + (t.views || 0) + ' прочм.</span>' +
        '</button>' +
        (canTopicDelete(t) ? '<button type="button" class="ft-del" data-topic-list-del="' + esc(t.id) + '" title="Удалить публикацию" aria-label="Удалить публикацию">✕</button>' : '') +
        '</div>';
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
        box.innerHTML = '<div class="lib-authbox"><p>Войдите в аккаунт, чтобы создавать темы и отвечать.</p>' +
          '<button class="lib-btn" type="button" data-login>Войти</button></div>';
      }
      return;
    }
    if (box.getAttribute('data-open') !== '1') {
      box.innerHTML = '<button class="btn lib-btn lib-btn-md" type="button" id="forumNewToggle">+ Новая тема</button>' +
        '<div class="glass forum-new-wrap" id="forumNewWrap" hidden><h3 class="lib-section-title">Новая тема</h3>' +
        '<form class="forum-new" id="forumNewForm">' + newTopicFields() + '</form></div>';
      return;
    }
    box.innerHTML = '<div class="glass forum-new-wrap"><h3 class="lib-section-title">Новая тема</h3>' +
      '<form class="forum-new" id="forumNewForm">' + newTopicFields() + '</form></div>';
  }
  function newTopicFields() {
    var cats = state.categories || [];
    return '<input name="title" placeholder="Заголовок темы" maxlength="160" required>' +
      '<select name="category">' + cats.map(function (c) { return '<option value="' + esc(c.id) + '">' + esc(c.title) + '</option>'; }).join('') + '</select>' +
      '<textarea name="text" placeholder="Текст темы…" required></textarea>' +
      '<div class="forum-new-actions"><button class="btn lib-btn lib-btn-md" type="submit">Опубликовать</button>' +
      '<button class="btn lib-btn ghost lib-btn-md" type="button" id="forumNewCancel">Отмена</button></div>' +
      '<p id="forumNewErr" class="forum-form-error"></p>';
  }

  function renderTopicView() {
    var view = $('#forumTopicView');
    if (!view) return;
    var t = state.topic;
    if (!t) { view.innerHTML = ''; view.hidden = true; return; }
    view.hidden = false;
    var canReply = !!state.me && !t.locked && !(state.ext && (state.ext.ban || state.ext.mute));
    var postsHtml = (state.posts || []).map(function (p, i) {
      var isOwn = !!(state.me && p.author && p.author.id === state.me.id);
      var canManage = state.isMod || isOwn;
      var canReport = !!state.me && !isOwn && !p.hidden;
      return '<div class="forum-post' + (p.hidden ? ' is-hidden' : '') + '" data-post="' + esc(p.id) + '">' + avatarOf(p.author) +
        '<div class="fp-main"><div class="fp-head">' + authorLink(p.author) + roleBadges(p.roles) +
        (i === 0 ? '<span class="forum-badge">автор темы</span>' : '') +
        (p.hidden ? '<span class="forum-badge hidden-badge">скрыто</span>' : '') +
        '<span>' + fmt(p.createdAt) + '</span></div>' +
        '<div class="fp-body">' + esc(p.body) + '</div>' +
        '<div class="fp-actions"><button type="button" class="' + (p.userVote > 0 ? 'is-voted ' : '') + '" data-vote="' + esc(p.id) + '" data-dir="up" aria-pressed="' + (p.userVote > 0 ? 'true' : 'false') + '">👍 <span>' + (p.likes || 0) + '</span></button>' +
        '<button type="button" class="' + (p.userVote < 0 ? 'is-voted ' : '') + '" data-vote="' + esc(p.id) + '" data-dir="down" aria-pressed="' + (p.userVote < 0 ? 'true' : 'false') + '">👎</button>' +
        (canReport ? '<button type="button" data-report="' + esc(p.id) + '">Жалоба</button>' : '') +
        (state.isMod ? '<button type="button" data-hide="' + esc(p.id) + '" data-hidden="' + (p.hidden ? '1' : '0') + '">' + (p.hidden ? 'Показать' : 'Скрыть') + '</button>' : '') +
        (canManage ? '<button type="button" data-post-del="' + esc(p.id) + '">Удалить</button>' : '') +
        '</div></div></div>';
    }).join('');
    var canTopicDel = !!state.me && (state.isMod || (t.author && t.author.id === state.me.id));
    view.innerHTML = '<div class="glass forum-topic-card">' +
      '<div class="forum-topic-head"><button class="btn lib-btn ghost lib-btn-sm" type="button" id="forumBack">← К списку тем</button>' +
      '<h3 class="forum-topic-title">' + esc(t.title) + '</h3>' +
      (state.isMod ? '<button class="btn lib-btn ghost lib-btn-xs" type="button" data-topic-pin>' + (t.pinned ? 'Открепить' : 'Закрепить') + '</button>' +
        '<button class="btn lib-btn ghost lib-btn-xs" type="button" data-topic-lock>' + (t.locked ? 'Открыть' : 'Закрыть') + '</button>' : '') +
      (canTopicDel ? '<button class="btn lib-btn ghost lib-btn-xs forum-danger-btn" type="button" data-topic-del>Удалить публикацию</button>' : '') +
      '</div>' +
      '<div class="forum-posts">' + postsHtml + '</div>' +
      (canReply ? '<form class="forum-reply" id="forumReplyForm"><textarea name="body" placeholder="Ваш ответ…" required></textarea>' +
        '<div class="forum-reply-actions"><button class="btn lib-btn lib-btn-sm" type="submit">Ответить</button></div>' +
        '<p id="forumReplyErr" class="forum-form-error forum-reply-error"></p></form>' :
        (t.locked ? '<p class="forum-note">Тема закрыта для ответов.</p>' : '<p class="forum-note">Войдите в аккаунт' + (state.ext && state.ext.mute ? ' (сейчас у вас мут)' : '') + ', чтобы ответить.</p>')) +
      '</div>';
  }

  /* ---------------- панель модерации / администратора ---------------- */
  function renderAdmin() {
    var box = $('#forumAdmin');
    if (!box) return;
    if (!state.isMod && !state.isAdmin) { box.innerHTML = ''; box.hidden = true; return; }
    box.hidden = false;
    var tabs = '<div class="mod-tabs" role="tablist">' +
      '<button type="button" class="mod-tab' + (state.modTab === 'reports' ? ' is-active' : '') + '" data-mod-tab="reports">Жалобы</button>' +
      '<button type="button" class="mod-tab' + (state.modTab === 'bans' ? ' is-active' : '') + '" data-mod-tab="bans">Бан-лист</button>' +
      '<button type="button" class="mod-tab' + (state.modTab === 'log' ? ' is-active' : '') + '" data-mod-tab="log">Журнал</button>' +
      '</div>';
    var body = '';
    if (state.modTab === 'reports') body = renderReports();
    else if (state.modTab === 'bans') body = renderModBans();
    else body = renderModLog();
    var adminBlock = '';
    if (state.isAdmin) {
      adminBlock = '<div class="mod-section" id="forumAdminUsers">' + '<div class="mod-subhead">' +
        '<h4 class="mod-subtitle">Пользователи и роли</h4>' +
        '<button class="btn lib-btn ghost lib-btn-xs mod-refresh" type="button" id="forumAdminRefresh">Обновить</button></div>' +
        '<p class="mod-hint">Назначайте модераторов, выдавайте баны и муты (на время или навсегда).</p>' +
        '<div class="forum-admin-list" id="forumAdminList">' + renderAdminList() + '</div></div>';
    }
    box.innerHTML = '<div class="glass mod-panel">' +
      '<div class="mod-head">' +
      '<h3 class="lib-section-title mod-title">' + (state.isAdmin ? 'Панель администратора' : 'Панель модератора') + '</h3>' +
      (state.isAdmin ? '<span class="forum-badge admin">администратор</span>' : '<span class="forum-badge mod">модератор</span>') +
      '<button class="btn lib-btn ghost lib-btn-xs mod-refresh" type="button" id="forumModRefresh">Обновить</button></div>' +
      tabs + '<div class="mod-body">' + body + '</div>' + adminBlock + '</div>';
  }

  function renderReports() {
    var items = state.reports || [];
    var filters = '<div class="mod-filters">' +
      ['open', 'all', 'hidden', 'dismissed'].map(function (f) {
        var label = { open: 'Открытые', all: 'Все', hidden: 'Скрытые', dismissed: 'Отклонённые' }[f];
        return '<button type="button" class="mod-filter' + (state.reportFilter === f ? ' is-active' : '') + '" data-report-filter="' + f + '">' + label + '</button>';
      }).join('') + '</div>';
    if (!items.length) return filters + '<p class="lib-empty is-compact">Жалоб нет — всё чисто.</p>';
    return filters + '<div class="mod-list">' + items.map(function (it) {
      var r = it.report || {}, p = it.post || {}, t = it.topic || {};
      var status = r.status || 'open';
      return '<div class="mod-item" data-report-item="' + esc(r.id) + '">' +
        '<div class="mod-item-head"><span class="forum-badge ' + (status === 'open' ? 'muted' : 'admin') + '">' + esc({ open: 'открыта', hidden: 'скрыто', dismissed: 'отклонена' }[status] || status) + '</span>' +
        '<span class="mod-when">' + fmt(r.at) + '</span>' +
        '<span class="mod-who">жалоба от ' + esc(r.byName || r.byLogin || 'пользователя') + '</span></div>' +
        '<div class="mod-reason"><b>Причина:</b> ' + esc(r.reason || 'не указана') + '</div>' +
        '<div class="mod-post-body">' + esc(p.body || '') + '</div>' +
        '<div class="mod-item-meta">Тема: <b>' + esc(t.title || '—') + '</b> · автор: ' + esc(it.author ? it.author.name : 'Гость') +
        ((t.id || p.topicId) ? ' · <button type="button" class="mod-link" data-report-go="' + esc(t.id || p.topicId) + '">открыть тему</button>' : '') + '</div>' +
        '<div class="mod-item-actions">' +
        (status === 'open' ? '<button type="button" class="danger" data-report-hide="' + esc(r.id) + '">Скрыть сообщение</button>' +
          '<button type="button" data-report-dismiss="' + esc(r.id) + '">Отклонить</button>' : '') +
        (p.id && state.isMod ? '<button type="button" data-hide="' + esc(p.id) + '" data-hidden="' + (p.hidden ? '1' : '0') + '">' + (p.hidden ? 'Показать сообщение' : 'Скрыть сообщение') + '</button>' : '') +
        '</div></div>';
    }).join('') + '</div>';
  }

  function renderModBans() {
    var items = state.modBans || [];
    if (!items.length) return '<p class="lib-empty is-compact">Активных банов и мутов нет.</p>';
    return '<div class="mod-list">' + items.map(function (it) {
      var u = it.user || {}, s = it.sanction || {};
      return '<div class="mod-item"><div class="mod-item-head"><b>' + esc(u.name || '') + '</b>' +
        '<span class="forum-badge ' + (it.kind === 'ban' ? 'banned' : 'muted') + '">' + (it.kind === 'ban' ? 'бан' : 'мут') + '</span>' +
        '<span class="mod-when">' + (s.permanent || !s.until ? 'навсегда' : 'до ' + fmt(s.until)) + '</span></div>' +
        (s.reason ? '<div class="mod-reason">Причина: ' + esc(s.reason) + '</div>' : '') +
        '<div class="mod-item-meta">' + esc(u.login || u.id || '') + '</div></div>';
    }).join('') + '</div>';
  }

  function renderModLog() {
    var items = state.modLog || [];
    if (!items.length) return '<p class="lib-empty is-compact">Журнал пока пуст.</p>';
    return '<div class="mod-list">' + items.map(function (x) {
      return '<div class="mod-item mod-log-item"><div class="mod-item-head"><span class="forum-badge">' + esc(x.action || '') + '</span>' +
        '<span class="mod-when">' + fmt(x.at) + '</span></div>' +
        '<div class="mod-item-meta"><b>' + esc(x.actor && x.actor.name ? x.actor.name : '') + '</b>' + (x.details ? ' — ' + esc(x.details) : '') + '</div></div>';
    }).join('') + '</div>';
  }

  function renderAdminList() {
    var list = state.adminUsers || [];
    if (!list.length) return '<p class="lib-empty is-compact">Пользователей пока нет.</p>';
    return list.map(function (it) {
      var u = it.user, f = it.forum || {};
      var role = (f.roles || []).includes('admin') || (f.roles || []).includes('owner') ? 'admin' : ((f.roles || []).includes('moderator') ? 'moderator' : 'user');
      var states = '';
      if (f.ban) states += '<span class="forum-badge banned">бан' + (f.ban.permanent ? ' навсегда' : ' до ' + fmt(f.ban.until)) + '</span>';
      if (f.mute) states += '<span class="forum-badge muted">мут' + (f.mute.permanent ? ' навсегда' : ' до ' + fmt(f.mute.until)) + '</span>';
      return '<div class="forum-admin-item">' +
        '<div class="fa-head">' + avatarOf(u) + '<b>' + esc(u.name) + '</b>' + roleBadges(f.roles) + states +
        '<span class="fa-login">' + esc(u.login || u.id) + '</span></div>' +
        '<div class="fa-actions">' +
        (role === 'admin' ? '' : '<button type="button" data-role="moderator" data-uid="' + esc(u.id) + '">' + (role === 'moderator' ? 'Снять модератора' : 'Назначить модератором') + '</button>') +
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

  function loadModData() {
    if (!state.isMod) return Promise.resolve();
    var p1 = A.api('/api/forum/admin/reports?status=' + encodeURIComponent(state.reportFilter)).then(function (d) { state.reports = d.items || []; }).catch(function () {});
    var p2 = A.api('/api/forum/admin/bans').then(function (d) { state.modBans = d.items || []; }).catch(function () {});
    var p3 = A.api('/api/forum/admin/log').then(function (d) { state.modLog = d.items || []; }).catch(function () {});
    return Promise.all([p1, p2, p3]).then(function () { renderAdmin(); });
  }

  /* ---------------- действия ---------------- */
  function openTopic(id, opts) {
    opts = opts || {};
    var switching = !state.topic || String(state.topic.id) !== String(id);
    return A.api('/api/forum/topics/' + encodeURIComponent(id)).then(function (d) {
      state.topic = d.topic; state.posts = d.posts || [];
      var listBox = $('#forumListView'); if (listBox) listBox.hidden = true;
      renderTopicView();
      /* Синхронизируем адрес: forum.html#/topic/<id> */
      var tid = String(state.topic && state.topic.id != null ? state.topic.id : id);
      if (topicIdFromHash() !== tid) {
        try { window.location.hash = '#/topic/' + encodeURIComponent(tid); } catch (e) {}
      }
      /* Переход из списка (или из панели модерации) — прокручиваем к теме;
         при повторной отрисовке после голоса/жалобы позицию не сбрасываем. */
      if (switching && !opts.fromHash) {
        var view = $('#forumTopicView');
        if (view && view.getBoundingClientRect) {
          var y = view.getBoundingClientRect().top + (window.pageYOffset || 0) - 90;
          if (y > 0) window.scrollTo(0, y);
        }
      }
    }).catch(function (e) {
      alert((e && e.message) || 'Тема не найдена');
      if (opts.fromHash) clearTopicHash();
    });
  }
  function backToList(opts) {
    opts = opts || {};
    state.topic = null;
    var listBox = $('#forumListView'); if (listBox) listBox.hidden = false;
    renderTopicView();
    if (!opts.fromHash) clearTopicHash();
    loadTopics();
  }

  function bindOnce() {
    if (state.inited) return;
    state.inited = true;
    var page = $('#forumPage');
    if (!page) return;

    page.addEventListener('click', function (e) {
      var t = e.target;
      if (t.closest('[data-login]')) { A.openAuthModal({ mode: 'login' }); return; }
      if (t.closest('[data-register]')) { A.openAuthModal({ mode: 'register' }); return; }
      if (t.closest('[data-logout]')) { A.logout().then(function () { loadUser(); }); return; }
      if (t.closest('#forumNewToggle')) { var b = $('#forumNew'); if (b) { b.setAttribute('data-open', '1'); renderNewTopic(); } return; }
      if (t.closest('#forumNewCancel')) { var b2 = $('#forumNew'); if (b2) { b2.setAttribute('data-open', '0'); renderNewTopic(); } return; }
      if (t.closest('#forumBack')) { backToList(); return; }
      if (t.closest('#forumAdminRefresh')) { loadAdminUsers(); return; }
      if (t.closest('#forumModRefresh')) { loadModData(); return; }
      var tabBtn = t.closest('[data-mod-tab]');
      if (tabBtn) { state.modTab = tabBtn.getAttribute('data-mod-tab'); renderAdmin(); return; }
      var filterBtn = t.closest('[data-report-filter]');
      if (filterBtn) { state.reportFilter = filterBtn.getAttribute('data-report-filter'); loadModData(); return; }
      var profBtn = t.closest('[data-profile-open]');
      if (profBtn) {
        var pid = profBtn.getAttribute('data-profile-open');
        if (window.SiteProfile && window.SiteProfile.open) { window.SiteProfile.open(pid); return; }
      }
      var listDel = t.closest('[data-topic-list-del]');
      if (listDel) {
        var ldt = state.topics.filter(function (x) { return x.id === listDel.getAttribute('data-topic-list-del'); })[0];
        if (!ldt) return;
        if (!confirm('Удалить публикацию «' + ldt.title + '»? Все сообщения темы будут удалены.')) return;
        A.api('/api/forum/topics/' + ldt.id, { method: 'DELETE' }).then(function () { loadTopics(); loadStats(); }).catch(function (er) { alert(er.message || 'Ошибка'); });
        return;
      }
      var goBtn = t.closest('[data-report-go]');
      if (goBtn) { openTopic(goBtn.getAttribute('data-report-go')); return; }
      var reportBtn = t.closest('[data-report]');
      if (reportBtn) {
        if (!state.me) { alert('Войдите в аккаунт, чтобы пожаловаться на сообщение.'); return; }
        var reason = prompt('Опишите причину жалобы (необязательно):', '');
        if (reason === null) return;
        A.api('/api/forum/posts/' + reportBtn.getAttribute('data-report') + '/report', { method: 'POST', body: { reason: reason.trim() } })
          .then(function () { alert('Жалоба отправлена модераторам.'); if (state.topic) openTopic(state.topic.id); })
          .catch(function (er) { alert(er.message || 'Не удалось отправить жалобу'); });
        return;
      }
      var hideBtn = t.closest('[data-hide]');
      if (hideBtn) {
        var hideNow = hideBtn.getAttribute('data-hidden') === '1';
        var payload = { hidden: !hideNow, reason: '' };
        if (!hideNow) { var r2 = prompt('Причина скрытия сообщения:', ''); if (r2 === null) return; payload.reason = r2.trim(); }
        A.api('/api/forum/posts/' + hideBtn.getAttribute('data-hide') + '/hide', { method: 'POST', body: payload })
          .then(function () { if (state.topic) openTopic(state.topic.id); loadModData(); })
          .catch(function (er) { alert(er.message || 'Ошибка'); });
        return;
      }
      var rHide = t.closest('[data-report-hide]');
      if (rHide) {
        var r3 = prompt('Причина скрытия сообщения:', ''); if (r3 === null) return;
        A.api('/api/forum/reports/' + rHide.getAttribute('data-report-hide'), { method: 'POST', body: { status: 'hidden', reason: r3.trim() } })
          .then(function () { loadModData(); if (state.topic) openTopic(state.topic.id); })
          .catch(function (er) { alert(er.message || 'Ошибка'); });
        return;
      }
      var rDis = t.closest('[data-report-dismiss]');
      if (rDis) {
        A.api('/api/forum/reports/' + rDis.getAttribute('data-report-dismiss'), { method: 'POST', body: { status: 'dismissed' } })
          .then(function () { loadModData(); }).catch(function (er) { alert(er.message || 'Ошибка'); });
        return;
      }
      var topicBtn = t.closest('[data-topic]');
      if (topicBtn) { openTopic(topicBtn.getAttribute('data-topic')); return; }
      var voteBtn = t.closest('[data-vote]');
      if (voteBtn) {
        if (!A.user()) { alert('Войдите в аккаунт, чтобы голосовать.'); return; }
        if (voteBtn.disabled) return;
        var voteOrig = voteBtn.innerHTML;
        voteBtn.disabled = true;
        A.api('/api/forum/posts/' + voteBtn.getAttribute('data-vote'), { method: 'POST', body: { vote: voteBtn.getAttribute('data-dir') } }).then(function () { if (state.topic) openTopic(state.topic.id); }).catch(function (er) { voteBtn.disabled = false; voteBtn.innerHTML = voteOrig; alert(er.message || 'Ошибка'); });
        return;
      }
      var delPost = t.closest('[data-post-del]');
      if (delPost) {
        if (!confirm('Удалить сообщение?')) return;
        A.api('/api/forum/posts/' + delPost.getAttribute('data-post-del'), { method: 'DELETE' }).then(function () { if (state.topic) openTopic(state.topic.id); }).catch(function (er) { alert(er.message || 'Ошибка'); });
        return;
      }
      if (t.closest('[data-topic-del]')) {
        var td = state.topic; if (!td) return;
        if (!confirm('Удалить публикацию «' + td.title + '»? Все сообщения темы будут удалены.')) return;
        A.api('/api/forum/topics/' + td.id, { method: 'DELETE' }).then(function () { backToList(); }).catch(function (er) { alert(er.message || 'Ошибка'); });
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
          .then(function () { loadAdminUsers(); loadStats(); loadModData(); })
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

    window.addEventListener('hashchange', onHashChange);
    A.onChange(function () { loadUser(); });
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
    var deepTopic = topicIdFromHash();
    if (deepTopic) openTopic(deepTopic, { fromHash: true });
  }

  window.ForumApp = { state: state, refresh: loadTopics };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
