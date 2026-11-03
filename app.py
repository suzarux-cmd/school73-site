import os
import json
import time
from flask import Flask, request, session, jsonify, render_template, send_from_directory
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

# Инициализация базовых данных, если их нет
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
    
    # Автовход для локального IP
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

@app.route('/api/forum/like', methods=['POST'])
def like_post():
    if not session.get('user'):
        return jsonify({"error": "Требуется вход"}), 401
    
    data = request.json
    threads = load_db('forum')
    user = session['user']
    
    for t in threads:
        if t['id'] == data['threadId']:
            post = t['posts'][data['postIdx']]
            likes = post.get('likes', [])
            if user in likes:
                likes.remove(user)
            else:
                likes.append(user)
            post['likes'] = likes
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

@app.route('/api/users')
def get_users():
    if session.get('role') != 'admin':
        return jsonify({"error": "Нет прав"}), 403
    users = load_db('users')
    if session['user'] == 'suzarux':
        return jsonify(users)
    return jsonify([{"login": u["login"], "role": u["role"]} for u in users])

if __name__ == '__main__':
    app.run(host=config['host'], port=config['port'])