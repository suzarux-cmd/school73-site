import os
import re
import secrets
import time
from pathlib import Path

from flask import (Flask, jsonify, request, session, render_template,
                   send_from_directory, abort)

import config
import storage
import security
import books as book_io


def _secret_key():
    env = os.environ.get('FLASK_SECRET')
    if env and len(env) >= 32:
        return env.encode()
    if config.SECRET_FILE.exists():
        raw = config.SECRET_FILE.read_bytes()
        if len(raw) >= 32:
            return raw
    key = secrets.token_bytes(48)
    config.SECRET_FILE.write_bytes(key)
    try:
        os.chmod(config.SECRET_FILE, 0o600)
    except OSError:
        pass
    return key


app = Flask(__name__, static_folder='static', template_folder='templates')
app.secret_key = _secret_key()
app.config.update(
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE='Lax',
    SESSION_COOKIE_SECURE=os.environ.get('FLASK_ENV') == 'production',
    SESSION_COOKIE_NAME='lib73',
    MAX_CONTENT_LENGTH=config.MAX_CONTENT_LENGTH,
    JSON_AS_ASCII=False,
)


@app.after_request
def _headers(resp):
    resp.headers['X-Content-Type-Options'] = 'nosniff'
    resp.headers['X-Frame-Options'] = 'SAMEORIGIN'
    resp.headers['Referrer-Policy'] = 'same-origin'
    resp.headers['Content-Security-Policy'] = (
        "default-src 'self'; "
        "font-src 'self' https://fonts.gstatic.com; "
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
        "img-src 'self' data: blob:; "
        "script-src 'self'; "
        "connect-src 'self'"
    )
    if request.path.startswith('/api/'):
        resp.headers['Cache-Control'] = 'no-store'
    return resp


@app.before_request
def _csrf():
    if request.method not in ('POST', 'PUT', 'DELETE'):
        return None
    if request.path in ('/api/csrf', '/api/auth/vk', '/api/auth/logout'):
        return None
    token = request.headers.get('X-CSRF-Token', '')
    if not secrets.compare_digest(token, session.get('csrf', '')):
        return jsonify(error='csrf'), 403
    return None


def _user():
    return session.get('user')


def _is_admin():
    return _user() == config.ADMIN_LOGIN


def _login_required():
    if not _user():
        abort(401)


def _admin_required():
    if not _user():
        abort(401)
    if not _is_admin():
        abort(403)


@app.errorhandler(401)
def _401(_):
    return jsonify(error='unauthorized'), 401


@app.errorhandler(403)
def _403(_):
    return jsonify(error='forbidden'), 403


@app.errorhandler(413)
def _413(_):
    return jsonify(error='too_large'), 413


# ---------- pages ----------

@app.route('/')
def index():
    return render_template('index.html',
                           app_name=config.APP_NAME,
                           version=config.APP_VERSION)


@app.route('/console')
def console():
    if not _is_admin():
        abort(403)
    return render_template('console.html',
                           app_name=config.APP_NAME,
                           version=config.APP_VERSION)


# ---------- auth ----------

@app.route('/api/csrf')
def api_csrf():
    if 'csrf' not in session:
        session['csrf'] = secrets.token_hex(16)
    return jsonify(token=session['csrf'])


@app.route('/api/me')
def api_me():
    user = _user()
    if not user:
        return jsonify(user=None)
    users = storage.load_users()
    role = users.get(user, {}).get('role', 'user')
    if user == config.ADMIN_LOGIN:
        role = 'admin'
    return jsonify(user=user, role=role,
                   name=users.get(user, {}).get('name', user),
                   admin=_is_admin())


@app.route('/api/auth/vk', methods=['POST'])
def api_auth_vk():
    ip = request.remote_addr or '0.0.0.0'
    if not security.rate_ok(f'vk:{ip}', limit=8, window=300):
        return jsonify(error='rate'), 429
    body = request.get_json(silent=True) or {}
    login = (body.get('login') or '').strip()
    name = (body.get('name') or login).strip()[:80]
    if not re.match(config.LOGIN_RE, login):
        return jsonify(error='bad_login'), 400
    users = storage.load_users()
    rec = users.get(login)
    if not rec:
        rec = {
            'password': None,
            'name': name,
            'provider': 'vk',
            'role': 'admin' if login == config.ADMIN_LOGIN else 'user',
            'created': time.time(),
        }
        users[login] = rec
        storage.save_users(users)
        storage.save_userdata(login, storage.default_userdata())
    session['user'] = login
    session['csrf'] = secrets.token_hex(16)
    security.rate_reset(f'vk:{ip}')
    return jsonify(user=login, name=rec.get('name', login),
                   role=rec.get('role', 'user'),
                   admin=login == config.ADMIN_LOGIN,
                   csrf=session['csrf'])


@app.route('/api/auth/logout', methods=['POST'])
def api_auth_logout():
    session.clear()
    return jsonify(ok=True)


# ---------- user data ----------

@app.route('/api/data', methods=['GET'])
def api_data_get():
    _login_required()
    data = storage.load_userdata(_user())
    return jsonify(data=data)


@app.route('/api/data', methods=['POST'])
def api_data_post():
    _login_required()
    body = request.get_json(silent=True) or {}
    if not isinstance(body, dict):
        return jsonify(error='bad'), 400
    login = _user()
    data = storage.load_userdata(login)

    if isinstance(body.get('settings'), dict):
        data['settings'] = body['settings']
    if isinstance(body.get('favorites'), list):
        data['favorites'] = [str(x)[:260] for x in body['favorites'][:1000]]
    if isinstance(body.get('bookmarks'), list):
        data['bookmarks'] = [str(x)[:260] for x in body['bookmarks'][:1000]]
    if isinstance(body.get('progress'), dict):
        clean = {}
        for k, v in list(body['progress'].items())[:1000]:
            try:
                clean[str(k)[:260]] = max(0, min(100, int(v)))
            except (TypeError, ValueError):
                continue
        data['progress'] = clean
    if isinstance(body.get('shelf'), dict):
        clean = {}
        for k, v in list(body['shelf'].items())[:1000]:
            if v in ('want', 'reading', 'done'):
                clean[str(k)[:260]] = v
        data['shelf'] = clean
    storage.save_userdata(login, data)
    return jsonify(ok=True)


# ---------- notes ----------

@app.route('/api/notes/<book_id>', methods=['GET'])
def api_notes_get(book_id):
    _login_required()
    data = storage.load_userdata(_user())
    return jsonify(notes=data.get('notes', {}).get(book_id, []))


@app.route('/api/notes/<book_id>', methods=['POST'])
def api_notes_post(book_id):
    _login_required()
    body = request.get_json(silent=True) or {}
    text = (body.get('text') or '').strip()[:5000]
    if not text:
        return jsonify(error='empty'), 400
    login = _user()
    data = storage.load_userdata(login)
    notes = data.setdefault('notes', {})
    arr = notes.setdefault(book_id, [])
    note = {
        'id': secrets.token_hex(8),
        'text': text,
        'ts': int(time.time() * 1000),
    }
    arr.append(note)
    notes[book_id] = arr[-500:]
    storage.save_userdata(login, data)
    return jsonify(ok=True, note=note)


@app.route('/api/notes/<book_id>/<note_id>', methods=['DELETE'])
def api_notes_delete(book_id, note_id):
    _login_required()
    login = _user()
    data = storage.load_userdata(login)
    notes = data.get('notes', {}).get(book_id, [])
    data.setdefault('notes', {})[book_id] = [n for n in notes if n.get('id') != note_id]
    storage.save_userdata(login, data)
    return jsonify(ok=True)


# ---------- highlights ----------

@app.route('/api/highlights/<book_id>', methods=['GET'])
def api_hl_get(book_id):
    _login_required()
    data = storage.load_userdata(_user())
    return jsonify(highlights=data.get('highlights', {}).get(book_id, []))


@app.route('/api/highlights/<book_id>', methods=['POST'])
def api_hl_post(book_id):
    _login_required()
    body = request.get_json(silent=True) or {}
    try:
        start = int(body.get('start'))
        end = int(body.get('end'))
    except (TypeError, ValueError):
        return jsonify(error='bad'), 400
    if start < 0 or end <= start or end - start > 5000:
        return jsonify(error='bad'), 400
    color = body.get('color', 'yellow')
    if color not in ('yellow', 'green', 'blue', 'pink', 'violet'):
        color = 'yellow'
    login = _user()
    data = storage.load_userdata(login)
    hls = data.setdefault('highlights', {})
    arr = hls.setdefault(book_id, [])
    arr = [h for h in arr if not (h.get('start') == start and h.get('end') == end)]
    arr.append({'start': start, 'end': end, 'color': color})
    arr.sort(key=lambda h: h['start'])
    hls[book_id] = arr[-2000:]
    storage.save_userdata(login, data)
    return jsonify(ok=True, highlights=hls[book_id])


@app.route('/api/highlights/<book_id>', methods=['DELETE'])
def api_hl_delete(book_id):
    _login_required()
    body = request.get_json(silent=True) or {}
    try:
        start = int(body.get('start'))
        end = int(body.get('end'))
    except (TypeError, ValueError):
        return jsonify(error='bad'), 400
    login = _user()
    data = storage.load_userdata(login)
    hls = data.setdefault('highlights', {})
    hls[book_id] = [h for h in hls.get(book_id, [])
                    if not (h.get('start') == start and h.get('end') == end)]
    storage.save_userdata(login, data)
    return jsonify(ok=True)


# ---------- books ----------

def _books_index():
    return storage._read(config.BOOKS_INDEX, [
        {'id': 'b1', 'title': 'Война и мир', 'author': 'Л.Н. Толстой',
         'year': 1869, 'tag': 'Роман', 'kind': 'demo'},
        {'id': 'b2', 'title': 'Преступление и наказание', 'author': 'Ф.М. Достоевский',
         'year': 1866, 'tag': 'Роман', 'kind': 'demo'},
        {'id': 'b3', 'title': 'Мастер и Маргарита', 'author': 'М.А. Булгаков',
         'year': 1967, 'tag': 'Роман', 'kind': 'demo'},
        {'id': 'b4', 'title': 'Отцы и дети', 'author': 'И.С. Тургенев',
         'year': 1862, 'tag': 'Роман', 'kind': 'demo'},
        {'id': 'b5', 'title': 'Герой нашего времени', 'author': 'М.Ю. Лермонтов',
         'year': 1840, 'tag': 'Роман', 'kind': 'demo'},
        {'id': 'b6', 'title': 'Мёртвые души', 'author': 'Н.В. Гоголь',
         'year': 1842, 'tag': 'Поэма', 'kind': 'demo'},
        {'id': 'b7', 'title': 'Тихий Дон', 'author': 'М.А. Шолохов',
         'year': 1940, 'tag': 'Эпопея', 'kind': 'demo'},
        {'id': 'b8', 'title': 'Доктор Живаго', 'author': 'Б.Л. Пастернак',
         'year': 1957, 'tag': 'Роман', 'kind': 'demo'},
    ])


def _save_books_index(items):
    storage._write(config.BOOKS_INDEX, items)


DEMO_TEXT = (
    'Это демонстрационный текст произведения.\n\n'
    'Здесь мог бы быть полный текст книги. Загрузите свой файл '
    'в разделе «Каталог» → «Добавить книгу»: поддерживаются TXT, MD, '
    'DOCX, PDF, FB2 и EPUB.\n\n'
    'Выделяйте фрагменты цветом — они сохранятся в вашем аккаунте. '
    'Заметки к произведению открываются отдельным плавающим окном, '
    'которое можно перемещать и сворачивать.\n\n'
    'Читалка запоминает позицию: закройте книгу и вернитесь позже — '
    'текст откроется на том же месте.'
)


@app.route('/api/books')
def api_books():
    return jsonify(books=_books_index())


@app.route('/api/book/<book_id>')
def api_book(book_id):
    for b in _books_index():
        if b['id'] == book_id:
            text_file = config.BOOKS_DIR / f'{book_id}.txt'
            if text_file.exists():
                text = text_file.read_text(encoding='utf-8', errors='replace')
            else:
                text = DEMO_TEXT
            return jsonify(book={**b, 'text': text})
    return jsonify(error='not_found'), 404


@app.route('/api/books/upload', methods=['POST'])
def api_books_upload():
    _admin_required()
    if 'file' not in request.files:
        return jsonify(error='no_file'), 400
    f = request.files['file']
    if not f.filename:
        return jsonify(error='bad_name'), 400
    name = security.safe_name(f.filename)
    ext = Path(name).suffix.lower()
    if ext not in config.ALLOWED_BOOK_EXT:
        return jsonify(error='bad_ext'), 400
    f.stream.seek(0, 2)
    size = f.stream.tell()
    f.stream.seek(0)
    if size > config.MAX_BOOK_BYTES:
        return jsonify(error='too_large'), 413

    title = (request.form.get('title') or '').strip()[:120]
    author = (request.form.get('author') or '').strip()[:80]
    year = (request.form.get('year') or '').strip()[:4]
    tag = (request.form.get('tag') or 'Роман').strip()[:40]
    if not title or not author:
        return jsonify(error='missing_fields'), 400

    book_id = 'u' + secrets.token_hex(6)
    tmp = config.BOOKS_DIR / f'.tmp_{book_id}{ext}'
    f.save(str(tmp))

    try:
        text = book_io.extract(tmp)
    except Exception:
        text = ''
    finally:
        try:
            tmp.unlink()
        except OSError:
            pass

    (config.BOOKS_DIR / f'{book_id}.txt').write_text(text, encoding='utf-8')

    cover_path = None
    if 'cover' in request.files:
        cov = request.files['cover']
        if cov and cov.filename:
            cext = Path(cov.filename).suffix.lower()
            if cext in config.ALLOWED_COVER_EXT:
                cov.stream.seek(0, 2)
                csize = cov.stream.tell()
                cov.stream.seek(0)
                if csize <= config.MAX_COVER_BYTES:
                    cname = f'{book_id}{cext}'
                    cov.save(str(config.COVERS_DIR / cname))
                    cover_path = f'/static/covers/{cname}'

    idx = _books_index()
    idx.append({
        'id': book_id,
        'title': title,
        'author': author,
        'year': year or '—',
        'tag': tag,
        'kind': 'uploaded',
        'ext': ext.lstrip('.'),
        'cover': cover_path,
        'added': int(time.time() * 1000),
    })
    _save_books_index(idx)
    return jsonify(ok=True, book=idx[-1])


# ---------- news ----------

@app.route('/api/news', methods=['GET'])
def api_news_get():
    news = storage.load_news()
    news.sort(key=lambda n: (not n.get('pinned'), -n.get('created', 0)))
    return jsonify(news=news)


@app.route('/api/news', methods=['POST'])
def api_news_post():
    _login_required()
    body = request.get_json(silent=True) or {}
    title = (body.get('title') or '').strip()[:160]
    text = (body.get('body') or '').strip()[:5000]
    pinned = bool(body.get('pinned'))
    if not title or not text:
        return jsonify(error='empty'), 400
    news = storage.load_news()
    if _is_admin():
        item = {
            'id': secrets.token_hex(6),
            'title': title,
            'body': text,
            'author': _user(),
            'created': int(time.time() * 1000),
            'pinned': pinned,
        }
        news.append(item)
        storage.save_news(news[:config.NEWS_LIMIT])
        return jsonify(ok=True, item=item)
    return jsonify(error='forbidden'), 403


@app.route('/api/news/<news_id>', methods=['DELETE'])
def api_news_delete(news_id):
    _admin_required()
    news = [n for n in storage.load_news() if n.get('id') != news_id]
    storage.save_news(news)
    return jsonify(ok=True)


@app.route('/api/news/<news_id>/pin', methods=['POST'])
def api_news_pin(news_id):
    _admin_required()
    news = storage.load_news()
    for n in news:
        if n.get('id') == news_id:
            n['pinned'] = not n.get('pinned', False)
            break
    storage.save_news(news)
    return jsonify(ok=True)


# ---------- forum ----------

DEFAULT_CATEGORIES = [
    {'id': 'news', 'name': 'Объявления'},
    {'id': 'books', 'name': 'Обсуждение книг'},
    {'id': 'questions', 'name': 'Вопросы и ответы'},
    {'id': 'offtopic', 'name': 'Флудилка'},
]


@app.route('/api/forum', methods=['GET'])
def api_forum():
    forum = storage.load_forum()
    if not forum['categories']:
        forum['categories'] = DEFAULT_CATEGORIES
        storage.save_forum(forum)
    return jsonify(forum)


@app.route('/api/forum/threads', methods=['POST'])
def api_forum_thread():
    _login_required()
    body = request.get_json(silent=True) or {}
    title = (body.get('title') or '').strip()[:160]
    text = (body.get('text') or '').strip()[:5000]
    cat = (body.get('category') or 'offtopic').strip()[:40]
    if not title or not text:
        return jsonify(error='empty'), 400
    forum = storage.load_forum()
    if not forum['categories']:
        forum['categories'] = DEFAULT_CATEGORIES
    thread = {
        'id': secrets.token_hex(6),
        'categoryId': cat,
        'title': title,
        'author': _user(),
        'created': int(time.time() * 1000),
        'replies': [{
            'id': secrets.token_hex(6),
            'author': _user(),
            'text': text,
            'created': int(time.time() * 1000),
        }],
    }
    forum['threads'].append(thread)
    forum['threads'] = forum['threads'][-config.FORUM_LIMIT:]
    storage.save_forum(forum)
    return jsonify(ok=True, thread=thread)


@app.route('/api/forum/threads/<thread_id>/reply', methods=['POST'])
def api_forum_reply(thread_id):
    _login_required()
    body = request.get_json(silent=True) or {}
    text = (body.get('text') or '').strip()[:5000]
    if not text:
        return jsonify(error='empty'), 400
    forum = storage.load_forum()
    for t in forum['threads']:
        if t['id'] == thread_id:
            t['replies'].append({
                'id': secrets.token_hex(6),
                'author': _user(),
                'text': text,
                'created': int(time.time() * 1000),
            })
            break
    storage.save_forum(forum)
    return jsonify(ok=True)


if __name__ == '__main__':
    port = int(os.environ.get('PORT', 5000))
    print(f'{config.APP_NAME} v{config.APP_VERSION}')
    print(f'http://127.0.0.1:{port}')
    app.run(host='0.0.0.0', port=port, debug=False, threaded=True)