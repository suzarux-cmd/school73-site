import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent

APP_NAME = 'Библиотека №73'
APP_VERSION = '1.0.0'

DATA_DIR = BASE_DIR / 'data'
USERS_FILE = DATA_DIR / 'users.json'
NEWS_FILE = DATA_DIR / 'news.json'
FORUM_FILE = DATA_DIR / 'forum.json'
USERDATA_DIR = DATA_DIR / 'userdata'
BOOKS_DIR = DATA_DIR / 'books'
BOOKS_INDEX = BOOKS_DIR / 'index.json'
SECRET_FILE = DATA_DIR / '.secret_key'

STATIC_DIR = BASE_DIR / 'static'
COVERS_DIR = STATIC_DIR / 'covers'

for _p in (DATA_DIR, USERDATA_DIR, BOOKS_DIR, COVERS_DIR):
    _p.mkdir(parents=True, exist_ok=True)

ADMIN_LOGIN = os.environ.get('ADMIN_LOGIN', 'suzarux')

MAX_BOOK_MB = int(os.environ.get('MAX_BOOK_MB', '20'))
MAX_COVER_MB = int(os.environ.get('MAX_COVER_MB', '4'))
MAX_BOOK_BYTES = MAX_BOOK_MB * 1024 * 1024
MAX_COVER_BYTES = MAX_COVER_MB * 1024 * 1024
MAX_CONTENT_LENGTH = MAX_BOOK_BYTES + MAX_COVER_BYTES + 1024 * 1024

ALLOWED_BOOK_EXT = {'.txt', '.md', '.docx', '.pdf', '.fb2', '.epub'}
ALLOWED_COVER_EXT = {'.jpg', '.jpeg', '.png', '.webp'}

LOGIN_RE = r'^[A-Za-z0-9_.\-]{3,32}$'

CHAT_LIMIT = 100
NEWS_LIMIT = 200
FORUM_LIMIT = 500