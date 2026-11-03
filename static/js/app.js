document.addEventListener('DOMContentLoaded', () => {
    const app = {
        state: {
            user: null,
            role: null,
            books: [],
            forum: [],
            chat: [],
            tickets: [],
            tab: 'home'
        },

        init: async function() {
            this.bindEvents();
            this.startClock();
            await this.fetchUser();
            await this.loadData();
            document.getElementById('app').classList.remove('hidden');
        },

        bindEvents: function() {
            document.querySelectorAll('.nav-item').forEach(btn => {
                btn.addEventListener('click', () => this.setTab(btn.dataset.tab));
            });

            document.getElementById('loginBtn').addEventListener('click', () => {
                document.getElementById('authModal').classList.remove('hidden');
            });

            document.getElementById('authClose').addEventListener('click', () => {
                document.getElementById('authModal').classList.add('hidden');
            });

            document.getElementById('doLogin').addEventListener('click', () => this.login());

            document.querySelectorAll('.theme-pill').forEach(p => {
                p.addEventListener('click', () => {
                    const t = p.dataset.themePick;
                    document.documentElement.setAttribute('data-theme', t);
                    document.querySelectorAll('.theme-pill').forEach(x => x.classList.remove('active'));
                    p.classList.add('active');
                });
            });

            document.getElementById('uploadBtn').addEventListener('click', () => this.uploadBook());
            document.getElementById('forumCreateBtn').addEventListener('click', () => this.createThread());
            document.getElementById('chatSend').addEventListener('click', () => this.sendMessage());
        },

        setTab: function(tab) {
            this.state.tab = tab;
            document.querySelectorAll('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
            document.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('active', p.id === 'tab-' + tab));
            
            const titles = { home: 'Главная', books: 'Произведения', forum: 'Форум', faq: 'FAQ', chat: 'Чат админов', users: 'Пользователи', tickets: 'Заявки', add: 'Добавить', settings: 'Настройки' };
            document.getElementById('crumbCurrent').textContent = titles[tab] || tab;
        },

        startClock: function() {
            setInterval(() => {
                const now = new Date();
                const tEl = document.getElementById('clockTime');
                if (tEl) tEl.textContent = now.toLocaleTimeString('ru-RU');
            }, 1000);
        },

        fetchUser: async function() {
            try {
                const res = await fetch('/api/me');
                const data = await res.json();
                this.state.user = data.user;
                this.state.role = data.role;
                
                const slot = document.getElementById('userSlot');
                if (this.state.user) {
                    slot.innerHTML = `<div class="user-chip" style="padding:8px;border:1px solid var(--border);border-radius:10px;text-align:center;">
                        <b>${this.state.user}</b><br><span style="font-size:10px;color:var(--muted)">${this.state.role}</span>
                    </div>`;
                    document.getElementById('loginBtn').classList.add('hidden');
                    if (this.state.role === 'admin') {
                        document.getElementById('adminNavGroup').classList.remove('hidden');
                    }
                }
            } catch (e) {
                console.error('Auth error', e);
            }
        },

        login: async function() {
            const login = document.getElementById('authLogin').value;
            const pass = document.getElementById('authPassword').value;
            const err = document.getElementById('authError');
            
            const res = await fetch('/api/auth', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ login, password: pass })
            });
            
            if (res.ok) {
                location.reload();
            } else {
                err.textContent = 'Неверный логин или пароль';
            }
        },

        loadData: async function() {
            const [books, forum, chat, tickets] = await Promise.all([
                fetch('/api/books').then(r => r.json()),
                fetch('/api/forum').then(r => r.json()),
                fetch('/api/chat').then(r => r.json()).catch(() => []),
                fetch('/api/tickets').then(r => r.json())
            ]);

            this.state.books = books;
            this.state.forum = forum;
            this.state.chat = chat;
            this.state.tickets = tickets;

            this.renderBooks();
            this.renderForum();
            this.renderChat();
            this.renderTickets();
            
            document.getElementById('statBooks').textContent = books.length;
        },

        renderBooks: function() {
            const list = document.getElementById('booksList');
            list.innerHTML = this.state.books.map(b => `
                <div class="book-card">
                    <div class="book-title">${b.title}</div>
                    <div class="book-meta">${b.author} · ${b.year || '—'}</div>
                </div>
            `).join('');
            document.getElementById('booksCount').textContent = this.state.books.length;
        },

        renderForum: function() {
            const list = document.getElementById('forumList');
            list.innerHTML = this.state.forum.map(t => `
                <div class="book-card">
                    <div class="book-title">${t.title}</div>
                    <div class="book-meta">от ${t.author} · ${t.posts.length} ответов</div>
                </div>
            `).join('');
        },

        renderChat: function() {
            const list = document.getElementById('chatMessages');
            if (!list) return;
            list.innerHTML = this.state.chat.map(m => `
                <div class="book-card" style="padding:10px;">
                    <div class="book-meta">${m.author}</div>
                    <div>${m.text || (m.meta ? m.meta.title : '')}</div>
                </div>
            `).join('');
        },

        renderTickets: function() {
            const list = document.getElementById('ticketsList');
            if (!list) return;
            list.innerHTML = this.state.tickets.map(t => `
                <div class="book-card">
                    <div class="book-title">${t.title}</div>
                    <div class="book-meta">от ${t.author}</div>
                </div>
            `).join('');
            document.getElementById('ticketsBadge').textContent = this.state.tickets.filter(t => !t.resolved).length;
        },

        uploadBook: async function() {
            const title = document.getElementById('upTitle').value;
            const author = document.getElementById('upAuthor').value;
            const text = document.getElementById('upText').value;
            
            if (!title || !author) return alert('Заполните поля');
            
            await fetch('/api/books', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ title, author, text, year: '—', tags: [] })
            });
            
            document.getElementById('upTitle').value = '';
            document.getElementById('upAuthor').value = '';
            document.getElementById('upText').value = '';
            this.loadData();
        },

        createThread: async function() {
            const title = prompt('Заголовок темы:');
            const text = prompt('Текст сообщения:');
            if (!title || !text) return;

            await fetch('/api/forum', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'create', title, body: text })
            });
            this.loadData();
        },

        sendMessage: async function() {
            const input = document.getElementById('chatInput');
            const text = input.value.trim();
            if (!text) return;

            await fetch('/api/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ text })
            });
            input.value = '';
            this.loadData();
        }
    };

    app.init();
});