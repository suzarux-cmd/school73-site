document.addEventListener('DOMContentLoaded', () => {
    const app = {
        state: { user: null, role: null, books: [], forum: [], chat: [], tickets: [], tab: 'home' },

        init: async function() {
            this.bindEvents();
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
            document.getElementById('crumbCurrent').textContent = tab.charAt(0).toUpperCase() + tab.slice(1);
        },

        fetchUser: async function() {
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
        },

        login: async function() {
            const login = document.getElementById('authLogin').value;
            const pass = document.getElementById('authPassword').value;
            
            const res = await fetch('/api/auth', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ login, password: pass })
            });
            
            if (res.ok) location.reload();
            else alert('Неверный логин или пароль');
        },

        loadData: async function() {
            this.state.books = await fetch('/api/books').then(r => r.json());
            this.state.forum = await fetch('/api/forum').then(r => r.json());
            this.state.tickets = await fetch('/api/tickets').then(r => r.json());
            
            if (this.state.role === 'admin') {
                this.state.chat = await fetch('/api/chat').then(r => r.json());
            }

            this.renderBooks();
            this.renderForum();
            this.renderChat();
            this.renderTickets();
            document.getElementById('statBooks').textContent = this.state.books.length;
        },

        renderBooks: function() {
            const list = document.getElementById('booksList');
            list.innerHTML = this.state.books.map(b => `
                <div class="book-card"><b>${b.title}</b><br><small>${b.author}</small></div>
            `).join('');
        },

        renderForum: function() {
            const list = document.getElementById('forumList');
            list.innerHTML = this.state.forum.map(t => `
                <div class="book-card"><b>${t.title}</b><br><small>от ${t.author}</small></div>
            `).join('');
        },

        renderChat: function() {
            const list = document.getElementById('chatMessages');
            if (!list) return;
            list.innerHTML = this.state.chat.map(m => `
                <div class="book-card"><small>${m.author}</small><br>${m.text || 'Заявка'}</div>
            `).join('');
        },

        renderTickets: function() {
            const list = document.getElementById('ticketsList');
            if (!list) return;
            list.innerHTML = this.state.tickets.map(t => `
                <div class="book-card"><b>${t.title}</b><br><small>от ${t.author}</small></div>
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
});\n