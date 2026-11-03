'use strict';

const Community = {
  init() {
    document.getElementById('newsSubmit').addEventListener('click', () => this.submitNews());
    document.getElementById('threadSubmit').addEventListener('click', () => this.submitThread());
    document.querySelectorAll('[data-close]').forEach(el => {
      el.addEventListener('click', () => {
        const id = el.dataset.close;
        document.getElementById(id).classList.remove('open');
      });
    });
  },

  renderNews() {
    const root = document.getElementById('tab-news');
    const canEdit = state.isAdmin;
    root.innerHTML = `
      <div class="section-header">
        <div class="section-index"><span class="num">03</span><span class="sep">//</span><span>${t('nav.group.community')}</span></div>
        <h2 class="section-title">${t('nav.news')}</h2>
      </div>
      <div class="search-row">
        <span class="meta-mono" style="flex:1">${state.news.length}</span>
        ${state.user ? `<button class="btn btn-primary btn-sm" id="newsBtn">${icon('plus', 13)} ${canEdit ? t('news.write') : t('news.propose')}</button>` : ''}
      </div>
      <div id="newsList">${this.renderNewsList()}</div>
    `;
    const btn = document.getElementById('newsBtn');
    if (btn) btn.addEventListener('click', () => this.openNewsModal());
    document.querySelectorAll('[data-news-del]').forEach(b => b.addEventListener('click', () => this.deleteNews(b.dataset.newsDel)));
    document.querySelectorAll('[data-news-pin]').forEach(b => b.addEventListener('click', () => this.pinNews(b.dataset.newsPin)));
  },

  renderNewsList() {
    if (!state.news.length) return '<div class="empty-card">—</div>';
    return state.news.map(n => `
      <article class="news-item ${n.pinned ? 'pinned' : ''}">
        ${n.pinned ? `<div class="news-pin">${icon('pin', 11)} ${t('news.pin')}</div>` : ''}
        <h3 class="news-title">${esc(n.title)}</h3>
        <div class="news-meta"><span>@${esc(n.author)}</span><span>·</span><span>${new Date(n.created).toLocaleDateString('ru-RU')}</span></div>
        <div class="news-body">${esc(n.body)}</div>
        ${state.isAdmin ? `
          <div class="news-actions">
            <button class="btn btn-ghost btn-sm" data-news-pin="${esc(n.id)}">${icon('pin', 12)}</button>
            <button class="btn btn-ghost btn-sm" data-news-del="${esc(n.id)}" style="color:var(--err)">×</button>
          </div>` : ''}
      </article>
    `).join('');
  },

  openNewsModal() {
    const isAdm = state.isAdmin;
    document.getElementById('newsModalTitle').textContent = isAdm ? t('news.write') : t('news.propose');
    document.getElementById('newsTitle').value = '';
    document.getElementById('newsBody').value = '';
    document.getElementById('newsPinField').style.display = isAdm ? '' : 'none';
    document.getElementById('newsPin').checked = false;
    document.getElementById('newsModal').classList.add('open');
  },

  async submitNews() {
    const title = document.getElementById('newsTitle').value.trim();
    const body = document.getElementById('newsBody').value.trim();
    if (!title || !body) { toast('Заполните поля', 'err'); return; }
    try {
      await api('/api/news', { method: 'POST', body: { title, body, pinned: document.getElementById('newsPin').checked } });
      document.getElementById('newsModal').classList.remove('open');
      await this.loadNews();
      this.renderNews();
      toast('OK', 'ok');
    } catch (e) { toast('Ошибка', 'err'); }
  },

  async deleteNews(id) {
    if (state.data.settings.confirm && !confirm(t('common.delete') + '?')) return;
    try {
      await api('/api/news/' + id, { method: 'DELETE' });
      await this.loadNews();
      this.renderNews();
    } catch (e) { toast('Ошибка', 'err'); }
  },

  async pinNews(id) {
    try {
      await api('/api/news/' + id + '/pin', { method: 'POST' });
      await this.loadNews();
      this.renderNews();
    } catch (e) { toast('Ошибка', 'err'); }
  },

  async loadNews() {
    try {
      const r = await api('/api/news');
      state.news = r.news || [];
    } catch (e) { state.news = []; }
  },

  renderForum() {
    const root = document.getElementById('tab-forum');
    root.innerHTML = `
      <div class="section-header">
        <div class="section-index"><span class="num">04</span><span class="sep">//</span><span>${t('nav.group.community')}</span></div>
        <h2 class="section-title">${t('forum.title')}</h2>
      </div>
      <div class="forum-cats" id="forumCats"></div>
      <div class="forum-main" id="forumMain"></div>
    `;
    this.renderForumCats();
    this.renderForumMain();
  },

  renderForumCats() {
    const wrap = document.getElementById('forumCats');
    const cats = state.forum.categories || [];
    const counts = {};
    (state.forum.threads || []).forEach(t => counts[t.categoryId] = (counts[t.categoryId] || 0) + 1);
    wrap.innerHTML = `
      <button class="chip ${state.forumCategory === null ? 'active' : ''}" data-cat="">
        ${t('filter.all')}
      </button>
      ${cats.map(c => `
        <button class="chip ${state.forumCategory === c.id ? 'active' : ''}" data-cat="${esc(c.id)}">
          ${esc(c.name)}${counts[c.id] ? ` · ${counts[c.id]}` : ''}
        </button>`).join('')}
    `;
    wrap.querySelectorAll('[data-cat]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.forumCategory = btn.dataset.cat || null;
        state.forumThread = null;
        this.renderForum();
      });
    });
  },

  renderForumMain() {
    const main = document.getElementById('forumMain');
    if (state.forumThread) {
      this.renderThread(main);
      return;
    }
    let threads = (state.forum.threads || []).slice();
    if (state.forumCategory) threads = threads.filter(t => t.categoryId === state.forumCategory);
    threads.sort((a, b) => {
      const la = a.replies && a.replies.length ? Math.max(...a.replies.map(r => r.created)) : a.created;
      const lb = b.replies && b.replies.length ? Math.max(...b.replies.map(r => r.created)) : b.created;
      return lb - la;
    });

    const showAv = state.data.settings.showAvatars;
    const cat = state.forumCategory ? state.forum.categories.find(c => c.id === state.forumCategory) : null;

    main.innerHTML = `
      <div class="forum-head">
        <h2>${cat ? esc(cat.name) : t('filter.all')}</h2>
        ${state.user ? `<button class="btn btn-primary btn-sm" id="newThreadBtn">${icon('plus', 13)} ${t('forum.new')}</button>` : ''}
      </div>
      <div>
        ${threads.length ? threads.map(th => {
          const tc = state.forum.categories.find(c => c.id === th.categoryId);
          return `
            <button class="thread" data-thread="${esc(th.id)}">
              ${showAv ? `<div class="thread-av">${esc((th.author || '?').charAt(0).toUpperCase())}</div>` : '<div></div>'}
              <div>
                ${tc ? `<div class="thread-cat">${esc(tc.name)}</div>` : ''}
                <div class="thread-title">${esc(th.title)}</div>
                <div class="thread-meta"><span>@${esc(th.author)}</span><span>·</span><span>${new Date(th.created).toLocaleDateString('ru-RU')}</span></div>
              </div>
              <div class="thread-stats"><b>${pad2(th.replies ? th.replies.length : 0)}</b></div>
            </button>`;
        }).join('') : '<div class="empty-card">—</div>'}
      </div>
    `;

    const newBtn = document.getElementById('newThreadBtn');
    if (newBtn) newBtn.addEventListener('click', () => this.openThreadModal());
    main.querySelectorAll('[data-thread]').forEach(el => {
      el.addEventListener('click', () => {
        state.forumThread = el.dataset.thread;
        this.renderForumMain();
      });
    });
  },

  renderThread(main) {
    const th = (state.forum.threads || []).find(x => x.id === state.forumThread);
    if (!th) { state.forumThread = null; this.renderForumMain(); return; }
    const showAv = state.data.settings.showAvatars;
    const cat = state.forum.categories.find(c => c.id === th.categoryId);
    main.innerHTML = `
      <button class="thread-back" id="threadBack">${icon('arrowL', 14)} ←</button>
      <div style="padding: 24px; border-bottom: 1px solid var(--border);">
        <h2 class="thread-title" style="font-size: 24px; margin-bottom: 8px;">${esc(th.title)}</h2>
        <div class="thread-meta">
          ${cat ? `<span>${esc(cat.name)}</span><span>·</span>` : ''}
          <span>@${esc(th.author)}</span><span>·</span>
          <span>${new Date(th.created).toLocaleDateString('ru-RU')}</span>
        </div>
      </div>
      <div>
        ${(th.replies || []).map(r => `
          <div class="reply">
            ${showAv ? `<div class="reply-av">${esc(r.author.charAt(0).toUpperCase())}</div>` : '<div></div>'}
            <div>
              <div><span class="reply-author">${esc(r.author)}</span><span class="reply-date">${new Date(r.created).toLocaleString('ru-RU')}</span></div>
              <div class="reply-text">${esc(r.text)}</div>
            </div>
          </div>
        `).join('')}
      </div>
      ${state.user ? `
        <div class="reply-form">
          <textarea class="field-input" id="replyInput" placeholder="${t('forum.new.msg')}" maxlength="5000"></textarea>
          <div class="form-actions"><button class="btn btn-primary" id="replyBtn">${t('forum.new.create')}</button></div>
        </div>` : ''}
    `;

    document.getElementById('threadBack').addEventListener('click', () => {
      state.forumThread = null;
      this.renderForumMain();
    });
    const rb = document.getElementById('replyBtn');
    if (rb) {
      rb.addEventListener('click', async () => {
        const text = document.getElementById('replyInput').value.trim();
        if (!text) return;
        try {
          await api(`/api/forum/threads/${th.id}/reply`, { method: 'POST', body: { text } });
          await this.loadForum();
          this.renderForumMain();
        } catch (e) { toast('Ошибка', 'err'); }
      });
    }
  },

  openThreadModal() {
    const sel = document.getElementById('threadCat');
    sel.innerHTML = (state.forum.categories || []).map(c =>
      `<option value="${esc(c.id)}"${state.forumCategory === c.id ? ' selected' : ''}>${esc(c.name)}</option>`
    ).join('');
    document.getElementById('threadTitle').value = '';
    document.getElementById('threadText').value = '';
    document.getElementById('threadModal').classList.add('open');
  },

  async submitThread() {
    const title = document.getElementById('threadTitle').value.trim();
    const text = document.getElementById('threadText').value.trim();
    const category = document.getElementById('threadCat').value;
    if (!title || !text) { toast('Заполните поля', 'err'); return; }
    try {
      await api('/api/forum/threads', { method: 'POST', body: { title, text, category } });
      document.getElementById('threadModal').classList.remove('open');
      await this.loadForum();
      this.renderForum();
    } catch (e) { toast('Ошибка', 'err'); }
  },

  async loadForum() {
    try {
      const r = await api('/api/forum');
      state.forum = r.forum || { categories: [], threads: [] };
    } catch (e) { /* noop */ }
  }
};