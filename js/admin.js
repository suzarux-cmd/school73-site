/* ==========================================================================
   js/admin.js — логика панели управления школой (МБОУ «Школа №73»)
   Извлечено из inline <script> в admin.html (без изменения поведения).
   Зависимости: js/site-auth.js (window.SiteAuth) должен быть загружен раньше.
   Загружается в конце <body> после site-auth.js — DOM уже разобран.
   ========================================================================== */
    (function () {
      var A = window.SiteAuth;
      var $ = function (s, c) { return (c || document).querySelector(s); };
      var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };
      var esc = function (s) { return A.escHtml(s); };
      function say(el, text, ok) { el.textContent = text; el.className = 'admin-msg ' + (ok ? 'ok' : 'bad'); }

      /* ---------------- вход / выход ---------------- */
      function refreshAuth() {
        var u = A.user();
        $('#authLoggedOut').hidden = !!u;
        $('#authLoggedIn').hidden = !u;
        if (u) {
          $('#whoBox').innerHTML = A.avatarHtml(u) + '<b>' + esc(u.name) + '</b> ' + (u.isAdmin ? '<span class="badge">администратор</span>' : '');
        }
        ['#analyticsCard', '#b0b0b0kupCard', '#kbCard', '#activityCard', '#notifyCard'].forEach(function (sel) {
          var el = $(sel);
          if (el) el.hidden = !(u && u.isAdmin);
        });
        var prCard = $('#profileReportsCard');
        if (prCard) prCard.hidden = !(u && (u.isAdmin || u.isMod));
        if (u && (u.isAdmin || u.isMod)) loadProfileReports();
        if (u && u.isAdmin) {
          loadAnalytics();
          loadBackups();
          loadKb();
          loadActivity();
        }
      }
      A.onChange(refreshAuth);
      A.ready().then(refreshAuth);

      $('#tabLoginBtn').addEventListener('click', function () {
        $('#loginForm').hidden = false; $('#regForm').hidden = true;
        $('#tabLoginBtn').classList.remove('ghost'); $('#tabRegBtn').classList.add('ghost');
      });
      $('#tabRegBtn').addEventListener('click', function () {
        $('#loginForm').hidden = true; $('#regForm').hidden = false;
        $('#tabLoginBtn').classList.add('ghost'); $('#tabRegBtn').classList.remove('ghost');
      });

      $('#loginForm').addEventListener('submit', function (e) {
        e.preventDefault();
        var f = e.target;
        A.login(f.login.value.trim(), f.password.value).then(function (u) {
          say($('#authMsg'), 'Вы вошли как ' + u.name, true);
          f.reset();
          refreshAuth();
          loadNews();
        }).catch(function (er) { say($('#authMsg'), er.message, false); });
      });
      $('#regForm').addEventListener('submit', function (e) {
        e.preventDefault();
        var f = e.target;
        A.register(f.login.value.trim(), f.password.value, f.name.value.trim()).then(function (u) {
          say($('#regMsg'), 'Аккаунт создан: ' + u.name, true);
          f.reset();
          refreshAuth();
          loadNews();
        }).catch(function (er) { say($('#regMsg'), er.message, false); });
      });
      $('#logoutBtn').addEventListener('click', function () {
        A.logout().then(function () { refreshAuth(); loadNews(); });
      });
      $('#pwBtn').addEventListener('click', function () {
        var cur = $('#curPw').value, nw = $('#newPw').value;
        A.changePassword(cur, nw).then(function () {
          say($('#pwMsg'), 'Пароль изменён', true);
          $('#curPw').value = ''; $('#newPw').value = '';
        }).catch(function (er) { say($('#pwMsg'), er.message, false); });
      });

      /* ---------------- новости ---------------- */
      function api(method, url, body) {
        return fetch(url, {
          method: method,
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: body ? JSON.stringify(body) : undefined
        }).then(function (r) {
          return r.json().then(function (d) { if (!r.ok) throw new Error(d.error || ('HTTP ' + r.status)); return d; });
        });
      }
      function fmtDate(d) { var m = String(d || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[3] + '.' + m[2] + '.' + m[1] : String(d || ''); }

      function loadNews() {
        fetch('/api/news').then(function (r) { return r.json(); }).then(function (d) {
          var box = $('#newsList');
          if (!d.items || !d.items.length) { box.textContent = 'Пока нет опубликованных новостей.'; return; }
          box.innerHTML = d.items.map(function (n) {
            var img = n.image || (n.images && n.images[0]) || '';
            if (img && /^https?:/i.test(img)) img = '/api/vknews/img?u=' + encodeURIComponent(img);
            return '<div class="admin-item"><div class="row">' +
              (img ? '<img class="thumb" src="' + esc(img) + '" alt="">' : '') +
              '<div><h3>' + esc(n.title) + (n.source === 'vk' ? '<span class="badge">ВК</span>' : '') + '</h3><small>' + esc(n.date) + '</small><p>' + esc(n.excerpt) + '</p></div></div>' +
              '<button class="btn lib-btn ghost" data-del="' + esc(n.id) + '">Удалить</button></div>';
          }).join('');
        }).catch(function (e) { $('#newsList').textContent = 'Ошибка загрузки: ' + e.message; });
      }
      function loadOfficial() {
        fetch('/api/official-news').then(function (r) { return r.json(); }).then(function (d) {
          var box = $('#officialList');
          if (!d.items || !d.items.length) { box.textContent = d.error ? ('Не удалось получить новости: ' + d.error) : 'Новостей нет.'; return; }
          box.innerHTML = d.items.map(function (n) {
            return '<div class="off-item"><div><a href="' + esc(n.url) + '" target="_blank" rel="noopener"><b>' + esc(n.title) + '</b></a><br><small>' + esc(n.date) + ' — ' + esc((n.excerpt || '').slice(0, 140)) + '</small></div>' +
              '<button class="btn lib-btn ghost" data-import="' + esc(n.title) + '" data-date="' + esc(n.date) + '" data-excerpt="' + esc(n.excerpt) + '" data-url="' + esc(n.url) + '" data-image="' + esc(n.image || '') + '">В редактор</button></div>';
          }).join('');
        }).catch(function (e) { $('#officialList').textContent = 'Ошибка загрузки: ' + e.message; });
      }

      $('#newsForm').addEventListener('submit', function (e) {
        e.preventDefault();
        var f = e.target;
        var body = { title: f.title.value, date: f.date.value, excerpt: f.excerpt.value, url: f.url.value, image: f.image.value };
        api('POST', '/api/news', body).then(function () {
          say($('#newsMsg'), 'Новость опубликована', true);
          f.reset(); $('#newsForm').date.value = new Date().toISOString().slice(0, 10);
          loadNews();
        }).catch(function (err) { say($('#newsMsg'), err.message, false); });
      });

      /* ---------------- новости ВК ---------------- */
      var vkItems = [];
      function renderVk(d) {
        var box = $('#vkList');
        vkItems = d.items || [];
        if (!vkItems.length) { box.textContent = d.error ? ('Не удалось получить записи: ' + d.error) : 'Записей не найдено.'; return; }
        box.innerHTML = vkItems.map(function (n, i) {
          var img = n.image || (n.images && n.images[0]) || '';
          if (img && /^https?:/i.test(img)) img = '/api/vknews/img?u=' + encodeURIComponent(img);
          return '<div class="off-item"><div class="row">' +
            (img ? '<img class="thumb" src="' + esc(img) + '" alt="">' : '') +
            '<div><b>' + esc(n.title) + '</b>' + (n.imported ? '<span class="badge">уже на сайте</span>' : '') +
            '<br><small>' + esc(fmtDate(n.date)) + '</small>' +
            '<p class="txt">' + esc((n.excerpt || '').slice(0, 220)) + ((n.excerpt || '').length > 220 ? '…' : '') + '</p>' +
            '<small>' + ((n.images || []).length ? 'фото: ' + n.images.length : 'без фото') + '</small></div></div>' +
            '<div class="off-actions off-actions-col">' +
            '<button class="btn lib-btn" type="button" data-vk-import="' + i + '"' + (n.imported ? ' disabled' : '') + '>' + (n.imported ? 'Уже на сайте' : 'Перенести') + '</button>' +
            '<a class="btn lib-btn ghost" href="' + esc(n.url || '#') + '" target="_blank" rel="noopener">Открыть</a>' +
            '</div></div>';
        }).join('');
      }
      function loadVk(force) {
        var box = $('#vkList');
        box.textContent = 'Загружаем записи сообщества…';
        fetch('/api/vknews/feed?limit=20' + (force ? '&force=1' : '')).then(function (r) { return r.json(); }).then(function (d) {
          renderVk(d);
          if (d.error) say($('#vkMsg'), 'Часть данных могла не загрузиться: ' + d.error, false);
          else say($('#vkMsg'), 'Загружено записей: ' + (d.items || []).length, true);
        }).catch(function (e) { box.textContent = 'Ошибка: ' + e.message; });
      }
      $('#vkLoad').addEventListener('click', function () { loadVk(true); });
      $('#vkImportAll').addEventListener('click', function () {
        var ids = vkItems.filter(function (n) { return !n.imported; }).map(function (n) { return n.vkId; });
        if (!ids.length) { say($('#vkMsg'), 'Нет новых записей для переноса', false); return; }
        api('POST', '/api/vknews/import', { postIds: ids }).then(function (d) {
          say($('#vkMsg'), 'Перенесено: ' + d.added + ', пропущено: ' + d.skipped, true);
          loadVk(false); loadNews();
        }).catch(function (er) { say($('#vkMsg'), er.message, false); });
      });
      document.addEventListener('click', function (e) {
        var del = e.target.closest && e.target.closest('[data-del]');
        if (del) {
          if (!confirm('Удалить новость?')) return;
          api('DELETE', '/api/news/' + encodeURIComponent(del.getAttribute('data-del'))).then(function () { loadNews(); })
            .catch(function (err) { say($('#newsMsg'), err.message, false); });
          return;
        }
        var imp = e.target.closest && e.target.closest('[data-import]');
        if (imp) {
          var f = $('#newsForm');
          f.title.value = imp.getAttribute('data-import');
          f.date.value = imp.getAttribute('data-date');
          f.excerpt.value = imp.getAttribute('data-excerpt');
          f.url.value = imp.getAttribute('data-url');
          f.image.value = imp.getAttribute('data-image');
          f.scrollIntoView({ behavior: 'smooth' });
          return;
        }
        var vkBtn = e.target.closest && e.target.closest('[data-vk-import]');
        if (vkBtn) {
          var item = vkItems[Number(vkBtn.getAttribute('data-vk-import'))];
          if (!item) return;
          vkBtn.disabled = true; vkBtn.textContent = 'Переносим…';
          api('POST', '/api/vknews/import', { postIds: [item.vkId] }).then(function (d) {
            say($('#vkMsg'), d.added ? 'Новость перенесена на сайт' : 'Эта запись уже есть на сайте', true);
            loadVk(false); loadNews();
          }).catch(function (er) { vkBtn.disabled = false; vkBtn.textContent = 'Перенести'; say($('#vkMsg'), er.message, false); });
        }
      });

      $('#newsForm').date.value = new Date().toISOString().slice(0, 10);
      loadNews();
      loadOfficial();

      /* ---------------- внутренний чат (модераторы и администраторы) ---------------- */
      var chatTimer = null;
      var chatLastSeq = 0;
      var chatSeen = {};
      var chatMeId = null;

      function chatCanUse(u) { return !!(u && (u.isAdmin || u.isMod)); }
      function fmtChatTime(iso) {
        try {
          var d = new Date(iso);
          var hh = String(d.getHours()).padStart(2, '0');
          var mm = String(d.getMinutes()).padStart(2, '0');
          var dd = String(d.getDate()).padStart(2, '0');
          var mo = String(d.getMonth() + 1).padStart(2, '0');
          return dd + '.' + mo + ' ' + hh + ':' + mm;
        } catch (e) { return ''; }
      }
      function renderChat(list, me) {
        var box = $('#chatList');
        if (!box) return;
        if (!list.length) { box.innerHTML = '<div class="chat-empty">Пока нет сообщений. Напишите первым!</div>'; return; }
        box.innerHTML = list.map(function (m) {
          var mine = me && m.userId === me.id;
          var roleLabel = m.role === 'owner' ? 'владелец' : (m.isAdmin || m.role === 'admin' ? 'администратор' : 'модератор');
          return '<div class="chat-msg' + (mine ? ' mine' : '') + '" data-chat-id="' + esc(m.id) + '">' +
            '<div class="who">' + esc(m.name) + ' <span class="badge">' + roleLabel + '</span> <span class="when">' + esc(fmtChatTime(m.createdAt)) + '</span></div>' +
            '<p class="txt">' + esc(m.text) + '</p></div>';
        }).join('');
        box.scrollTop = box.scrollHeight;
      }
      function loadChat(afterSeq, silent) {
        fetch('/api/chat/messages?limit=200' + (afterSeq ? '&after=' + afterSeq : ''), { credentials: 'same-origin' })
          .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
          .then(function (res) {
            var d = res.d || {};
            if (!res.ok) {
              if (!silent) say($('#chatMsg'), d.error || 'Чат недоступен', false);
              return;
            }
            chatMeId = d.me && d.me.id;
            var msgs = d.messages || [];
            if (afterSeq) {
              if (!msgs.length) return;
              var box = $('#chatList');
              var have = {};
              $$('.chat-msg[data-chat-id]', box).forEach(function (el) { have[el.getAttribute('data-chat-id')] = true; });
              var fresh = msgs.filter(function (m) { return !have[m.id]; });
              if (!fresh.length) return;
              if (box.querySelector('.chat-empty')) box.innerHTML = '';
              fresh.forEach(function (m) {
                var mine = chatMeId && m.userId === chatMeId;
                var roleLabel = m.role === 'owner' ? 'владелец' : (m.isAdmin || m.role === 'admin' ? 'администратор' : 'модератор');
                var div = document.createElement('div');
                div.className = 'chat-msg' + (mine ? ' mine' : '');
                div.setAttribute('data-chat-id', m.id);
                div.innerHTML = '<div class="who">' + esc(m.name) + ' <span class="badge">' + roleLabel + '</span> <span class="when">' + esc(fmtChatTime(m.createdAt)) + '</span></div><p class="txt">' + esc(m.text) + '</p>';
                box.appendChild(div);
              });
              box.scrollTop = box.scrollHeight;
            } else {
              renderChat(msgs, d.me);
            }
            if (d.lastSeq) chatLastSeq = Math.max(chatLastSeq, d.lastSeq);
          })
          .catch(function (e) { if (!silent) say($('#chatMsg'), 'Ошибка чата: ' + e.message, false); });
      }
      function startChatPolling() {
        if (chatTimer) { clearInterval(chatTimer); chatTimer = null; }
        loadChat(0, false);
        chatTimer = setInterval(function () {
          if (!document.hidden && chatCanUse(A.user()) && $('#chatCard') && !$('#chatCard').hidden) loadChat(chatLastSeq, true);
        }, 4000);
      }
      function stopChatPolling() {
        if (chatTimer) { clearInterval(chatTimer); chatTimer = null; }
        chatLastSeq = 0;
      }
      function updateChatVisibility() {
        var u = A.user();
        var can = chatCanUse(u);
        var card = $('#chatCard');
        if (card) card.hidden = !can;
        if (can) startChatPolling(); else stopChatPolling();
      }
      A.onChange(function () { refreshAuth(); updateChatVisibility(); });
      document.addEventListener('visibilitychange', function () {
        if (!document.hidden && chatCanUse(A.user()) && $('#chatCard') && !$('#chatCard').hidden) loadChat(chatLastSeq, true);
      });
      function sendChat() {
        var input = $('#chatInput');
        var text = String(input.value || '').trim();
        if (!text) { say($('#chatMsg'), 'Напишите текст сообщения', false); return; }
        say($('#chatMsg'), 'Отправляем…', true);
        api('POST', '/api/chat/send', { text: text }).then(function () {
          input.value = '';
          say($('#chatMsg'), '', true);
          loadChat(chatLastSeq, true);
        }).catch(function (er) { say($('#chatMsg'), er.message || 'Не удалось отправить', false); });
      }
      $('#chatSend').addEventListener('click', sendChat);
      $('#chatInput').addEventListener('keydown', function (e) {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); sendChat(); }
      });
      updateChatVisibility();

      /* ============================================================
         Аналитика (фича 32)
         ============================================================ */
      function fmtNum(n) { return Number(n || 0).toLocaleString('ru-RU'); }
      function loadAnalytics() {
        var sel = $('#analyticsDays');
        if (!sel || !A.user() || !A.user().isAdmin) return;
        var body = $('#analyticsBody');
        if (!body) return;
        body.innerHTML = '<p class="hint">Загрузка…</p>';
        api('GET', '/api/admin/analytics?days=' + encodeURIComponent(sel.value)).then(function (d) {
          var t = d.totals || {};
          var max = 1;
          (d.series || []).forEach(function (s) { if (s.views > max) max = s.views; });
          var bars = (d.series || []).slice(-30).map(function (s) {
            var h = Math.max(4, Math.round((s.views || 0) / max * 100));
            return '<div class="an-bar" title="' + esc(s.date) + ': ' + fmtNum(s.views) + ' просмотров"><span style="height:' + h + '%"></span></div>';
          }).join('');
          var pages = (d.topPages || []).map(function (p) {
            return '<div class="an-row"><b>' + esc(p.page) + '</b><span>' + fmtNum(p.views) + ' просм. · ' + fmtNum(p.visitors) + ' посет.</span></div>';
          }).join('') || '<p class="hint">Пока нет данных.</p>';
          var queries = (d.topQueries || []).map(function (q) {
            return '<div class="an-row"><b>' + esc(q.q) + '</b><span>' + fmtNum(q.count) + ' запросов' + (q.zero ? ' · без результатов' : '') + '</span></div>';
          }).join('') || '<p class="hint">Пока нет данных.</p>';
          body.innerHTML = '<div class="an-cards">' +
            '<div class="an-card"><b>' + fmtNum(t.views) + '</b><span>просмотров за период</span></div>' +
            '<div class="an-card"><b>' + fmtNum(t.visitors) + '</b><span>уникальных посетителей</span></div>' +
            '<div class="an-card"><b>' + fmtNum(t.allTimeViews) + '</b><span>просмотров всего</span></div>' +
            '<div class="an-card"><b>' + fmtNum(d.days) + '</b><span>дней в отчёте</span></div>' +
            '</div>';
          if (bars) body.innerHTML += '<div class="an-chart">' + bars + '</div>';
          body.innerHTML += '<div class="admin-grid"><div><h3 class="admin-subtitle">Популярные страницы</h3>' + pages + '</div>' +
            '<div><h3 class="admin-subtitle">Поисковые запросы</h3>' + queries + '</div></div>';
        }).catch(function (e) { body.innerHTML = '<p class="admin-msg bad">' + esc(e.message) + '</p>'; });
      }
      (function bindAnalytics() {
        var sel = $('#analyticsDays');
        if (sel) sel.addEventListener('change', loadAnalytics);
        var r = $('#analyticsRefresh'); if (r) r.addEventListener('click', loadAnalytics);
        var c = $('#analyticsCsv'); if (c) c.addEventListener('click', function () { window.location.href = '/api/admin/analytics/export?format=csv&days=' + encodeURIComponent(sel ? sel.value : 30); });
        var j = $('#analyticsJson'); if (j) j.addEventListener('click', function () { window.location.href = '/api/admin/analytics/export?format=json&days=' + encodeURIComponent(sel ? sel.value : 30); });
        var rs = $('#analyticsReset'); if (rs) rs.addEventListener('click', function () {
          if (!confirm('Сбросить всю статистику посещений?')) return;
          api('POST', '/api/admin/analytics/reset', {}).then(function () { say($('#analyticsMsg'), 'Статистика сброшена', true); loadAnalytics(); }).catch(function (e) { say($('#analyticsMsg'), e.message, false); });
        });
      })();

      /* ============================================================
         Резервные копии (фича 36)
         ============================================================ */
      function fmtBytes(n) {
        n = Number(n || 0);
        if (n < 1024) return n + ' Б';
        if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' КБ';
        return (n / 1024 / 1024).toFixed(2) + ' МБ';
      }
      function loadBackups() {
        if (!A.user() || !A.user().isAdmin) return;
        var box = $('#b0b0b0kupList');
        if (!box) return;
        api('GET', '/api/admin/backup/list').then(function (d) {
          var box2 = $('#b0b0b0kupList');
          if (!box2) return;
          var items = d.items || d.backups || d.files || [];
          var info = $('#b0b0b0kupInfo');
          if (info) {
            var st = d.settings || {};
            info.textContent = 'Автокопии: ' + (st.enabled ? 'включены' : 'выключены') + ', каждые ' + (st.everyHours || 24) + ' ч, хранить ' + (st.keep || 10) + ' шт. ' +
              (st.lastRun ? ' Последняя: ' + fmtDate(st.lastRun) : '');
          }
          api('GET', '/api/admin/backup/info').then(function (inf) {
            var st = inf.settings || {};
            var el = $('#b0b0b0kupInfo');
            if (el) el.textContent = 'Автокопии: ' + (st.enabled ? 'включены' : 'выключены') + ', каждые ' + (st.everyHours || 24) + ' ч, хранить ' + (st.keep || 10) + ' шт. ' +
              (st.lastRun ? ' Последняя: ' + fmtDate(st.lastRun) : '');
            var en = $('#b0b0b0kupEnabled'); if (en) en.value = st.enabled ? '1' : '0';
            var ev = $('#b0b0b0kupEvery'); if (ev) ev.value = String(st.everyHours || 24);
            var kp = $('#b0b0b0kupKeep'); if (kp) kp.value = String(st.keep || 10);
          }).catch(function () {});
          if (!items.length) { box2.innerHTML = '<p class="hint">Резервных копий пока нет — нажмите «Сделать копию сейчас».</p>'; return; }
          box2.innerHTML = items.map(function (b, i) {
            var name = b.name || b.file || (typeof b === 'string' ? b : '');
            var when = b.createdAt || b.date || '';
            var size = b.bytes || b.size || 0;
            return '<div class="off-item"><div><b>' + esc(name) + '</b><br><small>' + esc(fmtDate(when)) + ' · ' + fmtBytes(size) + '</small></div>' +
              '<div class="off-actions">' +
              '<a class="btn lib-btn ghost" href="/api/admin/backup/download/' + encodeURIComponent(name) + '">Скачать</a>' +
              '<button class="btn lib-btn ghost btn-danger" type="button" data-backup-del="' + esc(name) + '">Удалить</button></div></div>';
          }).join('');
        }).catch(function (e) { box.innerHTML = '<p class="admin-msg bad">' + esc(e.message) + '</p>'; });
      }
      (function bindBackups() {
        var run = $('#b0b0b0kupRun'); if (run) run.addEventListener('click', function () {
          say($('#b0b0b0kupMsg'), 'Создаём копию…', true);
          api('POST', '/api/admin/backup/run', {}).then(function (d) {
            say($('#b0b0b0kupMsg'), 'Копия создана: ' + (d.name || d.file || 'Готово'), true);
            loadBackups();
          }).catch(function (e) { say($('#b0b0b0kupMsg'), e.message, false); });
        });
        var sv = $('#b0b0b0kupSave'); if (sv) sv.addEventListener('click', function () {
          api('POST', '/api/admin/backup/auto', {
            enabled: $('#b0b0b0kupEnabled').value === '1',
            everyHours: Number($('#b0b0b0kupEvery').value),
            keep: Number($('#b0b0b0kupKeep').value)
          }).then(function () { say($('#b0b0b0kupMsg'), 'Настройки сохранены', true); loadBackups(); })
            .catch(function (e) { say($('#b0b0b0kupMsg'), e.message, false); });
        });
        /* Удаление резервной копии: DELETE /api/admin/backup/:file (lib/backup-api.js).
           Список перерисовывается заново, поэтому обработчик делегирован на #b0b0b0kupList. */
        var list = $('#b0b0b0kupList');
        if (list) list.addEventListener('click', function (e) {
          var btn = e.target.closest && e.target.closest('[data-backup-del]');
          if (!btn || btn.disabled) return;
          var file = btn.getAttribute('data-backup-del') || '';
          if (!file) return;
          if (!confirm('Удалить резервную копию ' + file + '? Восстановить её будет нельзя.')) return;
          btn.disabled = true;
          say($('#b0b0b0kupMsg'), 'Удаляем копию…', true);
          api('DELETE', '/api/admin/backup/' + encodeURIComponent(file)).then(function () {
            say($('#b0b0b0kupMsg'), 'Копия удалена: ' + file, true);
            loadBackups();
          }).catch(function (er) {
            btn.disabled = false;
            say($('#b0b0b0kupMsg'), er.message || 'Не удалось удалить копию', false);
          });
        });
      })();

      /* ============================================================
         База знаний (фича 38)
         ============================================================ */
      var kbItems = [], kbEditing = null;
      function kbRender() {
        var box = $('#kbList');
        if (!box) return;
        if (!kbItems.length) { box.innerHTML = '<p class="hint">Статей пока нет — создайте первую.</p>'; return; }
        box.innerHTML = kbItems.map(function (a) {
          return '<div class="kb-item"><div class="kb-head"><b>' + esc(a.title) + '</b>' +
            (a.category ? '<span class="badge">' + esc(a.category) + '</span>' : '') +
            (a.tags && a.tags.length ? '<small>' + esc((a.tags || []).join(', ')) + '</small>' : '') +
            '<span class="kb-actions"><button class="btn lib-btn ghost btn-sm" type="button" data-kb-edit="' + esc(a.id) + '">Изменить</button>' +
            '<button class="btn lib-btn ghost btn-sm btn-danger" type="button" data-kb-del="' + esc(a.id) + '">Удалить</button></span></div>' +
            '<p class="kb-body">' + esc(a.body || '').slice(0, 260) + ((a.body || '').length > 260 ? '…' : '') + '</p></div>';
        }).join('');
      }
      function loadKb() {
        if (!A.user() || !A.user().isAdmin) return;
        var q = $('#kbSearch') ? $('#kbSearch').value.trim() : '';
        var cat = $('#kbCat') ? $('#kbCat').value : '';
        var qs = '?limit=100' + (q ? '&q=' + encodeURIComponent(q) : '') + (cat ? '&cat=' + encodeURIComponent(cat) : '');
        api('GET', '/api/admin/kb' + qs).then(function (d) {
          kbItems = d.items || [];
          kbRender();
          var sel = $('#kbCat');
          if (sel && d.categories) {
            var cur = sel.value;
            sel.innerHTML = '<option value="">Все категории</option>' + d.categories.map(function (c) { return '<option value="' + esc(c) + '">' + esc(c) + '</option>'; }).join('');
            sel.value = cur;
          }
        }).catch(function (e) { var b = $('#kbList'); if (b) b.innerHTML = '<p class="admin-msg bad">' + esc(e.message) + '</p>'; });
      }
      function kbOpenEditor(item) {
        var ed = $('#kbEditor');
        if (!ed) return;
        kbEditing = item || null;
        ed.hidden = false;
        $('#kbTitle').value = item ? item.title : '';
        $('#kbCategory').value = item ? (item.category || '') : '';
        $('#kbTags').value = item && item.tags ? (item.tags || []).join(', ') : '';
        $('#kbOrder').value = item ? (item.order || 100) : 100;
        $('#kbBody').value = item ? (item.body || '') : '';
        say($('#kbMsg'), '', true);
        ed.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
      (function bindKb() {
        var s = $('#kbSearch'); if (s) { var tm = 0; s.addEventListener('input', function () { clearTimeout(tm); tm = setTimeout(loadKb, 300); }); }
        var c = $('#kbCat'); if (c) c.addEventListener('change', loadKb);
        var n = $('#kbNew'); if (n) n.addEventListener('click', function () { kbOpenEditor(null); });
        var cn = $('#kbCancel'); if (cn) cn.addEventListener('click', function () { $('#kbEditor').hidden = true; });
        var sv = $('#kbSave'); if (sv) sv.addEventListener('click', function () {
          var body = {
            title: $('#kbTitle').value.trim(),
            category: $('#kbCategory').value.trim() || 'Общее',
            tags: $('#kbTags').value.split(',').map(function (x) { return x.trim(); }).filter(Boolean),
            order: Number($('#kbOrder').value) || 100,
            body: $('#kbBody').value
          };
          if (!body.title) { say($('#kbMsg'), 'Укажите заголовок', false); return; }
          var p = kbEditing ? api('PUT', '/api/admin/kb/' + encodeURIComponent(kbEditing.id), body) : api('POST', '/api/admin/kb', body);
          p.then(function () { say($('#kbMsg'), 'Сохранено', true); $('#kbEditor').hidden = true; loadKb(); })
            .catch(function (e) { say($('#kbMsg'), e.message, false); });
        });
        document.addEventListener('click', function (e) {
          var ed = e.target.closest && e.target.closest('[data-kb-edit]');
          if (ed) {
            var id = ed.getAttribute('data-kb-edit');
            var item = kbItems.filter(function (x) { return x.id === id; })[0];
            if (item) kbOpenEditor(item);
            return;
          }
          var dl = e.target.closest && e.target.closest('[data-kb-del]');
          if (dl) {
            if (!confirm('Удалить статью?')) return;
            api('DELETE', '/api/admin/kb/' + encodeURIComponent(dl.getAttribute('data-kb-del'))).then(function () { loadKb(); })
              .catch(function (er) { say($('#kbMsg'), er.message, false); });
          }
        });
      })();

      /* ============================================================
         Журнал действий (фича 39)
         ============================================================ */
      function loadActivity() {
        if (!A.user() || !A.user().isAdmin) return;
        var box = $('#activityList');
        if (!box) return;
        var action = $('#activityAction') ? $('#activityAction').value : '';
        var q = $('#activitySearch') ? $('#activitySearch').value.trim() : '';
        var qs = '?limit=150' + (action ? '&action=' + encodeURIComponent(action) : '') + (q ? '&q=' + encodeURIComponent(q) : '');
        api('GET', '/api/admin/activity' + qs).then(function (d) {
          var box2 = $('#activityList');
          if (!box2) return;
          /* Сервер отдаёт d.actions как объект-счётчик {действие: количество}
             (lib/activity-log.js → actions()), но поддержим и массив. */
          var sel = $('#activityAction');
          var acts = Array.isArray(d.actions) ? d.actions : Object.keys(d.actions || {});
          if (sel && acts.length && sel.options.length <= 1) {
            acts.forEach(function (a) { var o = document.createElement('option'); o.value = a; o.textContent = a; sel.appendChild(o); });
          }
          var items = d.items || [];
          if (!items.length) { box2.innerHTML = '<p class="hint">Записей нет.</p>'; return; }
          box2.innerHTML = items.map(function (x) {
            return '<div class="off-item"><div><b>' + esc(x.actor && x.actor.name ? x.actor.name : 'система') + '</b> <span class="badge">' + esc(x.action || '') + '</span><br>' +
              '<small>' + esc(fmtDate(x.at)) + ' · ' + esc(x.target || '') + '</small>' +
              (x.details ? '<p class="txt">' + esc(x.details) + '</p>' : '') + '</div></div>';
          }).join('');
        }).catch(function (e) { box.innerHTML = '<p class="admin-msg bad">' + esc(e.message) + '</p>'; });
      }
      (function bindActivity() {
        var r = $('#activityRefresh'); if (r) r.addEventListener('click', loadActivity);
        var a = $('#activityAction'); if (a) a.addEventListener('change', loadActivity);
        var s = $('#activitySearch'); if (s) { var tm = 0; s.addEventListener('input', function () { clearTimeout(tm); tm = setTimeout(loadActivity, 300); }); }
      })();

      /* ============================================================
         Жалобы на профили (модерация)
         ============================================================ */
      var prState = { items: [], status: 'all' };
      function loadProfileReports() {
        var box = $('#profileReportsList'); if (!box) return;
        box.innerHTML = '<p class="hint">Загрузка…</p>';
        api('GET', '/api/admin/profile-reports?status=' + encodeURIComponent(prState.status)).then(function (d) {
          prState.items = d.items || [];
          renderProfileReports();
        }).catch(function (e) { box.innerHTML = '<p class="admin-msg bad">' + esc(e.message || 'Ошибка загрузки') + '</p>'; });
      }
      function renderProfileReports() {
        var box = $('#profileReportsList'); if (!box) return;
        var sts = ['all', 'open', 'dismissed'];
        var tabs = '<div class="tab-row pr-tabs">' + sts.map(function (x) {
          return '<button type="button" class="btn lib-btn ' + (prState.status === x ? '' : 'ghost') + '" data-prs-status="' + x + '">' +
            ({ all: 'Все', open: 'Открытые', dismissed: 'Отклонённые' }[x]) + '</button>';
        }).join('') + '</div>';
        if (!prState.items.length) { box.innerHTML = tabs + '<p class="hint">Жалоб нет.</p>'; return; }
        box.innerHTML = tabs + prState.items.map(function (r) {
          return '<div class="admin-item pr-item">' +
            '<div class="pr-head"><b>' + esc(r.targetName) + '</b>' +
            '<span class="badge">' + esc({ open: 'открыта', dismissed: 'отклонена', hidden: 'обработана' }[r.status] || r.status) + '</span>' +
            '<small>' + esc(fmtDate(r.at)) + '</small></div>' +
            '<p class="txt pr-line"><b>От:</b> ' + esc(r.byName) + '</p>' +
            '<p class="txt pr-line"><b>Причина:</b> ' + esc(r.reason || 'не указана') + '</p>' +
            (r.status === 'open' ? '<div class="pr-actions">' +
              '<button type="button" class="btn lib-btn" data-prs-act="dismissed" data-prs-id="' + esc(r.id) + '">Отклонить</button>' +
              '<button type="button" class="btn lib-btn ghost" data-prs-act="hidden" data-prs-id="' + esc(r.id) + '">Пометить обработанной</button></div>' : '') +
            '</div>';
        }).join('');
      }
      (function bindProfileReports() {
        var card = $('#profileReportsCard'); if (!card) return;
        card.addEventListener('click', function (e) {
          var t = e.target;
          if (t.closest('#profileReportsRefresh')) { loadProfileReports(); return; }
          var st = t.closest('[data-prs-status]');
          if (st) { prState.status = st.getAttribute('data-prs-status'); loadProfileReports(); return; }
          var act = t.closest('[data-prs-act]');
          if (act) {
            var id = act.getAttribute('data-prs-id'), status = act.getAttribute('data-prs-act');
            if (!confirm('Обновить статус жалобы?')) return;
            api('POST', '/api/admin/profile-reports/' + encodeURIComponent(id), { status: status })
              .then(function () { loadProfileReports(); })
              .catch(function (er) { say($('#profileReportsMsg'), er.message || 'Ошибка', false); });
          }
        });
      })();

      /* ============================================================
         Рассылка уведомлений (фича 40)
         ============================================================ */
      (function bindNotify() {
        var send = $('#notifySend');
        if (!send) return;
        send.addEventListener('click', function () {
          var title = $('#notifyTitle').value.trim();
          var text = $('#notifyText').value.trim();
          if (!title) { say($('#notifyMsg'), 'Укажите заголовок', false); return; }
          var target = $('#notifyTarget').value;
          var payload = { title: title, text: text, href: $('#notifyHref').value.trim() };
          if (target === 'all') payload.all = true;
          else {
            var to = $('#notifyUserId').value.trim();
            if (!to) { say($('#notifyMsg'), 'Укажите логин или ID пользователя', false); return; }
            payload.userId = to;
          }
          api('POST', '/api/notifications/send', payload).then(function (d) {
            say($('#notifyMsg'), 'Отправлено: ' + (d.sent != null ? d.sent : (d.count != null ? d.count : 'ok')), true);
            $('#notifyTitle').value = ''; $('#notifyText').value = ''; $('#notifyHref').value = '';
          }).catch(function (e) { say($('#notifyMsg'), e.message, false); });
        });
      })();

      /* ============================================================
         Переключатель темы в шапке панели (тот же ключ, что и на сайте)
         ============================================================ */
      (function bindThemeToggle() {
        var btn = $('#adminThemeToggle');
        if (!btn) return;
        function sync() {
          var dark = document.documentElement.getAttribute('data-theme') === 'dark';
          btn.setAttribute('aria-pressed', dark ? 'true' : 'false');
          btn.title = dark ? 'Включить светлую тему' : 'Включить тёмную тему';
        }
        btn.addEventListener('click', function () {
          var dark = document.documentElement.getAttribute('data-theme') === 'dark';
          if (dark) document.documentElement.removeAttribute('data-theme');
          else document.documentElement.setAttribute('data-theme', 'dark');
          try { localStorage.setItem('school73-theme', dark ? 'light' : 'dark'); } catch (e) {}
          sync();
        });
        sync();
      })();
    })();
/* admin.html не подключает прелоадер, поэтому снимаем is-loading сами */
window.addEventListener('load', function () {
  setTimeout(function () { document.documentElement.classList.remove('is-loading'); }, 250);
});
