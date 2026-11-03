import json
import threading
from pathlib import Path
from config import USERS_FILE, NEWS_FILE, FORUM_FILE, USERDATA_DIR

_locks = {}
_guard = threading.Lock()


def _lock(key):
    with _guard:
        if key not in _locks:
            _locks[key] = threading.RLock()
        return _locks[key]


def _read(path: Path, default):
    if not path.exists():
        return default
    try:
        with open(path, 'r', encoding='utf-8') as f:
            return json.load(f)
    except (OSError, json.JSONDecodeError):
        return default


def _write(path: Path, data):
    tmp = path.with_suffix(path.suffix + '.tmp')
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    tmp.replace(path)


def _userdata_path(login: str) -> Path:
    safe = ''.join(c if c.isalnum() or c in '._-' else '_' for c in login)[:48]
    return USERDATA_DIR / f'{safe}.json'


def default_userdata():
    return {
        'settings': {},
        'favorites': [],
        'bookmarks': [],
        'progress': {},
        'shelf': {},
        'notes': {},
        'highlights': {},
    }


def load_users():
    with _lock('users'):
        return _read(USERS_FILE, {})


def save_users(users):
    with _lock('users'):
        _write(USERS_FILE, users)


def load_userdata(login: str):
    path = _userdata_path(login)
    with _lock(f'ud:{login}'):
        data = _read(path, default_userdata())
        base = default_userdata()
        base.update({k: v for k, v in data.items() if k in base})
        return base


def save_userdata(login: str, data):
    path = _userdata_path(login)
    with _lock(f'ud:{login}'):
        _write(path, data)


def load_news():
    with _lock('news'):
        return _read(NEWS_FILE, [])


def save_news(news):
    with _lock('news'):
        _write(NEWS_FILE, news)


def load_forum():
    with _lock('forum'):
        return _read(FORUM_FILE, {'categories': [], 'threads': []})


def save_forum(forum):
    with _lock('forum'):
        _write(FORUM_FILE, forum)