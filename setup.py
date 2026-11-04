import os

FILES = {
    'requirements.txt': """Flask>=3.0.0
""",

    'config.json': """{
  "secret_key": "local_library_secret_key_9921",
  "port": 5000,
  "host": "0.0.0.0",
  "admin_ip": "127.0.0.1"
}
""",

    'app.py': """import os
import json
import time
from flask import Flask, request, session, jsonify, render_template
from werkzeug.utils import secure_filename

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(BASE_DIR, 'data')
UPLOAD_DIR = os.path.join(BASE_DIR, 'uploads')

for d in [DATA_DIR, UPLOAD_DIR]:
    if not os.path.exists(d):
        os.makedirs(d)

with open(os.path.join(BASE_DIR, 'config.json'), 'r', encoding='utf-8') as f:
    config = json.load(f)

app = Flask(__name__)
app.secret_key = config['secret_key']

def load_db(name):
    path = os.path.join(DATA_DIR, f'{name}.json')
    if not os.path.exists(path):
        return []
    with open(path, 'r', encoding='utf-8') as f:
        return json.load(f)

def save_db(name, data):
    path = os.path.join(DATA_DIR, f'{name}.json')
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)

if not os.path.exists(os.path.join(DATA_DIR, 'users.json')):
    save_db('users', [
        {"login": "suzarux", "password": "hihi228666777", "role": "admin"},
        {"login": "ivanov", "password": "user123", "role": "user"}
    ])
if not os.path.exists(os.path.join(DATA_DIR, 'books.json')): save_db('books', [])
if not os.path.exists(os.path.join(DATA_DIR, 'forum.json')): save_db('forum', [])
if not os.path.exists(os.path.join(DATA_DIR, 'tickets.json')): save_db('tickets', [])
if not os.path.exists(os.path.join(DATA_DIR, 'chat.json')): save_db('chat', [])

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/auth', methods=['POST'])
def login():
    data = request.json
    users = load_db('users')
    user = next((u for u in users if u['login'] == data.get('login') and u['password'] == data.get('password')), None)
    
    if user:
        session['user'] = user['login']
        session['role'] = user['role']
        return jsonify({"ok": True, "user": user})
    return jsonify({"error": "Неверный логин или пароль"}), 401

@app.route('/api/logout', methods=['POST'])
def logout():
    session.clear()
    return jsonify({"ok": True})

@app.route('/api/me')
def me():
    if 'user' in session:
        return jsonify({"user": session['user'], "role": session['role']})
    
    if request.remote_addr in [config['admin_ip'], 'localhost', '::1']:
        session['user'] = 'suzarux'
        session['role'] = 'admin'
        return jsonify({"user": "suzarux", "role": "admin"})
        
    return jsonify({"user": None})

@app.route('/api/books', methods=['GET', 'POST'])
def books():
    if request.method == 'GET':
        return jsonify(load_db('books'))
        
    if request.method == 'POST':
        if session.get('role') != 'admin':
            return jsonify({"error": "Нет прав"}), 403
        data = request.json
        books = load_db('books')
        data['id'] = str(int(time.time()))
        books.append(data)
        save_db('books', books)
        return jsonify({"ok": True})

@app.route('/api/forum', methods=['GET', 'POST'])
def forum():
    if request.method == 'GET':
        return jsonify(load_db('forum'))
        
    if request.method == 'POST':
        if not session.get('user'):
            return jsonify({"error": "Требуется вход"}), 401
        data = request.json
        threads = load_db('forum')
        
        if data.get('action') == 'create':
            threads.insert(0, {
                "id": str(int(time.time())),
                "title": data['title'],
                "author": session['user'],
                "tags": data.get('tags', []),
                "ts": int(time.time() * 1000),
                "views": 0,
                "posts": [{"author": session['user'], "text": data['body'], "ts": int(time.time() * 1000), "likes": []}]
            })
        elif data.get('action') == 'reply':
            for t in threads:
                if t['id'] == data['threadId']:
                    t['posts'].append({"author": session['user'], "text": data['text'], "ts": int(time.time() * 1000), "likes": []})
                    break
        save_db('forum', threads)
        return jsonify({"ok": True})

@app.route('/api/tickets', methods=['GET', 'POST'])
def tickets():
    if request.method == 'GET':
        return jsonify(load_db('tickets'))
        
    if request.method == 'POST':
        if not session.get('user'):
            return jsonify({"error": "Требуется вход"}), 401
        data = request.json
        tickets = load_db('tickets')
        tickets.append({
            "id": str(int(time.time())),
            "author": session['user'],
            "title": data['title'],
            "body": data['body'],
            "ts": int(time.time() * 1000),
            "resolved": False
        })
        save_db('tickets', tickets)
        
        chat = load_db('chat')
        chat.append({
            "id": "sys_" + str(int(time.time())),
            "author": "sys",
            "kind": "ticket",
            "meta": {
                "title": data['title'],
                "body": data['body'],
                "from": session['user']
            },
            "ts": int(time.time() * 1000),
            "resolved": False
        })
        save_db('chat', chat)
        return jsonify({"ok": True})

@app.route('/api/chat', methods=['GET', 'POST'])
def chat():
    if session.get('role') != 'admin':
        return jsonify({"error": "Нет прав"}), 403
        
    if request.method == 'GET':
        return jsonify(load_db('chat'))
        
    if request.method == 'POST':
        data = request.json
        chat = load_db('chat')
        chat.append({
            "id": str(int(time.time())),
            "author": session['user'],
            "kind": "msg",
            "text": data['text'],
            "ts": int(time.time() * 1000)
        })
        save_db('chat', chat)
        return jsonify({"ok": True})

if __name__ == '__main__':
    app.run(host=config['host'], port=config['port'])
""",

    'templates/index.html': """<!DOCTYPE html>
<html lang="ru" data-theme="dark">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Библиотека №73 — Release v1.0</title>
    <link rel="stylesheet" href="/static/css/style.css">
</head>
<body>
    <div class="app hidden" id="app">
        <aside class="sidebar">
            <div class="brand">
                <div class="brand-logo">Б</div>
                <div>
                    <div class="brand-title">Библиотека</div>
                    <div class="brand-sub">Школа №73</div>
                </div>
            </div>

            <nav class="nav">
                <div class="nav-group">
                    <div class="nav-section-title">Библиотека</div>
                    <button class="nav-item active" data-tab="home">Главная</button>
                    <button class="nav-item" data-tab="books">Произведения</button>
                    <button class="nav-item" data-tab="forum">Форум</button>
                </div>

                <div class="nav-group">
                    <div class="nav-section-title">Управление</div>
                    <button class="nav-item" data-tab="tickets">Заявки <span class="nav-badge" id="ticketsBadge">0</span></button>
                    <button class="nav-item" data-tab="add">Добавить книгу</button>
                </div>

                <div class="nav-group hidden" id="adminNavGroup">
                    <div class="nav-section-title" style="color:var(--err)">Админ-панель</div>
                    <button class="nav-item" data-tab="chat">Чат админов</button>
                </div>

                <div class="nav-group">
                    <div class="nav-section-title">Система</div>
                    <button class="nav-item" data-tab="faq">FAQ и контакты</button>
                    <button class="nav-item" data-tab="settings">Настройки</button>
                </div>
            </nav>

            <div class="sidebar-footer">
                <div class="user-slot" id="userSlot">
                    <button class="btn btn-primary btn-full" id="loginBtn">Войти</button>
                </div>
            </div>
        </aside>

        <main class="main">
            <header class="topbar">
                <div class="crumbs">
                    <span class="crumb-root">Библиотека</span> /
                    <span class="crumb-cur" id="crumbCurrent">Главная</span>
                </div>
            </header>

            <div class="content">
                <section class="tab-panel active" id="tab-home">
                    <div class="banner">
                        <h2>Онлайн-библиотека<br>МБОУ «Школа №73 г.о. Самара»</h2>
                        <p>Читайте школьную программу прямо в браузере.</p>
                    </div>
                    <div class="home-grid">
                        <div class="card"><div class="stat-value" id="statBooks">0</div><div class="stat-label">произведений</div></div>
                    </div>
                </section>

                <section class="tab-panel" id="tab-books">
                    <div class="books-head"><h3>Произведения</h3></div>
                    <div class="books-scroll" id="booksList"></div>
                </section>

                <section class="tab-panel" id="tab-forum">
                    <div class="forum-head">
                        <h3>Форум</h3>
                        <button class="btn btn-primary" id="forumCreateBtn">+ Новая тема</button>
                    </div>
                    <div id="forumList"></div>
                </section>

                <section class="tab-panel" id="tab-add">
                    <div class="card">
                        <h3>Добавить произведение</h3>
                        <div class="field"><span>Название</span><input type="text" id="upTitle"></div>
                        <div class="field"><span>Автор</span><input type="text" id="upAuthor"></div>
                        <div class="field"><span>Текст</span><textarea id="upText" style="min-height:120px"></textarea></div>
                        <button class="btn btn-primary" id="uploadBtn">Сохранить</button>
                    </div>
                </section>

                <section class="tab-panel" id="tab-chat">
                    <div class="chat-wrap">
                        <div class="chat-main">
                            <div class="chat-messages" id="chatMessages"></div>
                            <div class="chat-input-row">
                                <textarea id="chatInput" placeholder="Сообщение..."></textarea>
                                <button class="btn btn-primary" id="chatSend">→</button>
                            </div>
                        </div>
                    </div>
                </section>

                <section class="tab-panel" id="tab-tickets">
                    <div class="tickets-list" id="ticketsList"></div>
                </section>

                <section class="tab-panel" id="tab-faq">
                    <div class="faq-grid">
                        <div>
                            <h3>FAQ</h3>
                            <details><summary>Как читать?</summary><div>Выберите книгу в разделе Произведения.</div></details>
                        </div>
                        <div>
                            <h3>Контакты</h3>
                            <a href="https://t.me/suzarux" class="contact-card">Telegram: @suzarux</a>
                        </div>
                    </div>
                </section>

                <section class="tab-panel" id="tab-settings">
                    <div class="settings-grid">
                        <div class="setting-card">
                            <h4>Оформление</h4>
                            <div class="theme-pills">
                                <button class="theme-pill" data-theme-pick="light">Светлая</button>
                                <button class="theme-pill active" data-theme-pick="dark">Тёмная</button>
                            </div>
                        </div>
                    </div>
                </section>
            </div>
        </main>
    </div>

    <div class="modal-overlay hidden" id="authModal">
        <div class="modal">
            <button class="modal-close" id="authClose">×</button>
            <h3>Вход</h3>
            <div class="field"><span>Логин</span><input type="text" id="authLogin"></div>
            <div class="field"><span>Пароль</span><input type="password" id="authPassword"></div>
            <button class="btn btn-primary btn-full" id="doLogin">Войти</button>
        </div>
    </div>

    <script src="/static/js/app.js"></script>
</body>
</html>
""",

    'static/css/style.css': """:root {
    --bg: #0a0a0a; --panel: #141414; --panel-2: #1c1c1c; --border: #2a2a2a;
    --text: #f0f0f0; --muted: #8a8a8a; --accent: #e8e8e8; --accent-text: #0a0a0a;
    --err: #e07070; --radius: 14px;
}
[data-theme="light"] {
    --bg: #f5f5f5; --panel: #ffffff; --panel-2: #fafafa; --border: #e2e2e2;
    --text: #1a1a1a; --muted: #666; --accent: #1a1a1a; --accent-text: #ffffff; --err: #b03030;
}
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: system-ui, sans-serif; background: var(--bg); color: var(--text); overflow: hidden; }
.hidden { display: none !important; }
.app { display: grid; grid-template-columns: 250px 1fr; height: 100vh; }

.sidebar { background: var(--panel); border-right: 1px solid var(--border); display: flex; flex-direction: column; padding: 20px 14px; }
.brand { display: flex; gap: 11px; align-items: center; margin-bottom: 20px; }
.brand-logo { width: 38px; height: 38px; background: var(--accent); color: var(--accent-text); border-radius: 11px; display: flex; align-items: center; justify-content: center; font-weight: 700; }
.brand-title { font-weight: 700; font-size: 14.5px; }
.brand-sub { font-size: 11px; color: var(--muted); }

.nav { flex: 1; overflow-y: auto; }
.nav-group { margin-bottom: 16px; }
.nav-section-title { font-size: 10px; font-weight: 700; color: var(--muted); text-transform: uppercase; padding: 0 12px; margin-bottom: 6px; }
.nav-item { display: flex; align-items: center; gap: 10px; padding: 9px 12px; width: 100%; border: none; background: transparent; color: var(--muted); font-size: 13px; font-weight: 500; border-radius: 10px; cursor: pointer; text-align: left; }
.nav-item:hover { background: var(--panel-2); color: var(--text); }
.nav-item.active { background: var(--panel-2); color: var(--text); font-weight: 600; }
.nav-badge { margin-left: auto; font-size: 10px; padding: 2px 7px; border-radius: 10px; background: var(--border); color: var(--muted); font-weight: 700; }

.main { display: flex; flex-direction: column; overflow: hidden; }
.topbar { padding: 16px 26px; border-bottom: 1px solid var(--border); background: var(--panel); }
.crumbs { font-size: 13.5px; font-weight: 600; }
.crumb-root { color: var(--muted); }

.content { flex: 1; overflow-y: auto; padding: 22px 26px; }
.tab-panel { display: none; }
.tab-panel.active { display: block; }

.banner { background: var(--panel); border: 1px solid var(--border); border-radius: var(--radius); padding: 38px 32px; margin-bottom: 20px; }
.home-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 14px; }
.card { background: var(--panel); border: 1px solid var(--border); border-radius: var(--radius); padding: 20px; }
.stat-value { font-size: 34px; font-weight: 700; }

.btn { border: 1px solid var(--border); background: var(--panel-2); color: var(--text); border-radius: 9px; padding: 10px 16px; font-size: 13.5px; font-weight: 600; cursor: pointer; }
.btn:hover { background: var(--panel); }
.btn-primary { background: var(--accent); color: var(--accent-text); border-color: var(--accent); }
.btn-full { width: 100%; }

.book-card { background: var(--panel); border: 1px solid var(--border); border-radius: 13px; padding: 16px; margin-bottom: 10px; }
.field { display: block; margin-bottom: 11px; }
.field span { display: block; font-size: 11.5px; color: var(--muted); margin-bottom: 5px; font-weight: 600; }
.field input, .field textarea { width: 100%; padding: 11px; background: var(--panel-2); border: 1px solid var(--border); border-radius: 10px; color: var(--text); outline: none; }

.modal-overlay { position: fixed; inset: 0; background: rgba(0,0,0,0.7); display: flex; align-items: center; justify-content: center; z-index: 100; }
.modal { background: var(--panel); border: 1px solid var(--border); padding: 26px; border-radius: 16px; width: 100%; max-width: 400px; position: relative; }
.modal-close { position: absolute; top: 12px; right: 14px; background: none; border: none; color: var(--muted); cursor: pointer; font-size: 20px; }

.faq-grid { display: grid; grid-template-columns: 1fr 340px; gap: 20px; }
.contact-card { display: block; background: var(--panel); border: 1px solid var(--border); border-radius: 14px; padding: 18px; text-decoration: none; color: var(--text); margin-bottom: 10px; }

@media (max-width: 900px) {
    .app { grid-template-columns: 1fr; }
    .sidebar { display: none; }
    .faq-grid { grid-template-columns: 1fr; }
}
""",

    'static/js/app.js': """document.addEventListener('DOMContentLoaded', () => {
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
});
""",

    'README.md': """# Онлайн-библиотека МБОУ «Школа №73 г.о. Самара»

**Версия:** Release v1.0
**Автор:** suzarux

Веб-приложение для чтения школьной литературы.

## Как запустить:
1. Установите зависимости: `pip install -r requirements.txt`
2. Запустите сервер: `python app.py`
3. Откройте `http://127.0.0.1:5000` в браузере.

## Авторизация
Если вы открываете сайт с локального IP (где запущен сервер), система автоматически авторизует вас под аккаунтом администратора `suzarux`.

## Контакты
- Telegram: @suzarux
- Телефон: +7 (927) 708-88-15
"""
}

def build_project():
    print("Создание файлов проекта...")
    for filepath, content in FILES.items():
        directory = os.path.dirname(filepath)
        if directory and not os.path.exists(directory):
            os.makedirs(directory)
            print(f"Создана папка: {directory}")
        
        with open(filepath, 'w', encoding='utf-8') as f:
            f.write(content.strip() + '\\n')
        print(f"Создан файл: {filepath}")
    
    os.makedirs('data', exist_ok=True)
    os.makedirs('uploads', exist_ok=True)
    print("\\nГотово! Проект развернут.")
    print("Запустите сервер командой: python app.py")

if __name__ == '__main__':
    build_project()