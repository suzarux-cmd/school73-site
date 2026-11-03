import re
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path

from config import ALLOWED_BOOK_EXT

W_NS = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
FB2_NS = '{http://www.gribuser.ru/xml/fictionbook/2.0}'


def read_text_file(path: Path) -> str:
    raw = path.read_bytes()
    for enc in ('utf-8-sig', 'utf-8', 'cp1251'):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            continue
    return raw.decode('utf-8', errors='replace')


def read_docx(path: Path) -> str:
    try:
        with zipfile.ZipFile(path) as z:
            xml = z.read('word/document.xml')
    except (zipfile.BadZipFile, KeyError, OSError):
        return ''
    try:
        root = ET.fromstring(xml)
    except ET.ParseError:
        return ''
    lines = []
    for p in root.iter(W_NS + 'p'):
        text = ''.join(t.text or '' for t in p.iter(W_NS + 't'))
        if text.strip():
            lines.append(text)
    return '\n'.join(lines)


def read_pdf(path: Path) -> str:
    try:
        from pypdf import PdfReader
    except ImportError:
        return ''
    try:
        reader = PdfReader(str(path))
    except Exception:
        return ''
    out = []
    for page in reader.pages[:500]:
        try:
            out.append(page.extract_text() or '')
        except Exception:
            out.append('')
    return '\n\n'.join(out)


def read_fb2(path: Path) -> str:
    try:
        tree = ET.parse(path)
    except ET.ParseError:
        return ''
    root = tree.getroot()
    parts = []
    for body in root.iter(FB2_NS + 'body'):
        for p in body.iter(FB2_NS + 'p'):
            if p.text:
                parts.append(p.text)
    return '\n'.join(parts)


def read_epub(path: Path) -> str:
    try:
        with zipfile.ZipFile(path) as z:
            texts = []
            for name in z.namelist():
                if not (name.endswith('.xhtml') or name.endswith('.html')):
                    continue
                try:
                    raw = z.read(name).decode('utf-8', errors='replace')
                except (KeyError, OSError):
                    continue
                text = re.sub(r'<[^>]+>', ' ', raw)
                text = re.sub(r'\s+', ' ', text).strip()
                if text:
                    texts.append(text)
            return '\n\n'.join(texts)
    except (zipfile.BadZipFile, OSError):
        return ''


def extract(path: Path) -> str:
    ext = path.suffix.lower()
    if ext in ('.txt', '.md'):
        return read_text_file(path)
    if ext == '.docx':
        return read_docx(path)
    if ext == '.pdf':
        return read_pdf(path)
    if ext == '.fb2':
        return read_fb2(path)
    if ext == '.epub':
        return read_epub(path)
    return ''


def is_allowed(filename: str) -> bool:
    return Path(filename).suffix.lower() in ALLOWED_BOOK_EXT