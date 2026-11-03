import hashlib
import secrets
import threading
import time
from pathlib import Path
from re import sub as _resub

_pbkdf2_iters = 120_000
_rate_state = {}
_rate_lock = threading.Lock()


def hash_password(password: str, salt: str = None) -> str:
    salt = salt or secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac('sha256', password.encode('utf-8'),
                             salt.encode('utf-8'), _pbkdf2_iters)
    return f'pbkdf2_sha256${salt}${dk.hex()}'


def verify_password(stored: str, password: str) -> bool:
    try:
        algo, salt, digest = stored.split('$')
    except (ValueError, AttributeError):
        return False
    if algo != 'pbkdf2_sha256':
        return False
    dk = hashlib.pbkdf2_hmac('sha256', password.encode('utf-8'),
                             salt.encode('utf-8'), _pbkdf2_iters)
    return secrets.compare_digest(dk.hex(), digest)


def rate_ok(key: str, limit: int, window: int) -> bool:
    now = time.time()
    with _rate_lock:
        bucket = [t for t in _rate_state.get(key, []) if now - t < window]
        _rate_state[key] = bucket
        if len(bucket) >= limit:
            return False
        bucket.append(now)
        return True


def rate_reset(key: str):
    with _rate_lock:
        _rate_state.pop(key, None)


def safe_name(name: str) -> str:
    name = _resub(r'[\\/]', '_', name)
    name = _resub(r'[^\w\s.\-()]', '', name)
    return (name.strip()[:120] or 'file')


def inside(base: Path, target: Path) -> bool:
    try:
        base_r = base.resolve()
        t = target.resolve()
        return t == base_r or base_r in t.parents
    except (OSError, ValueError):
        return False


def new_token() -> str:
    return secrets.token_hex(24)