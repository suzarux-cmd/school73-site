/* ============================================================
   База знаний для администратора (фича 36)
   Статьи хранятся в data/knowledge.json:
     [{ id, title, category, tags:[], body, order, updatedAt, updatedBy }]
   API:
     GET    /api/admin/kb            — список (поиск: ?q=, категория: ?cat=)
     GET    /api/admin/kb/:id        — статья
     POST   /api/admin/kb            — создать {title, category, tags, body}
     PUT    /api/admin/kb/:id        — изменить
     DELETE /api/admin/kb/:id        — удалить
   По умолчанию при первом обращении создаются стартовые статьи.
   ============================================================ */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const auth = require('./auth.js');
const activity = require('./activity-log.js');

const FILE = path.join(__dirname, '..', 'data', 'knowledge.json');

const SEED = [
  {
    id: 'kb-welcome',
    title: 'Начало работы с панелью администратора',
    category: 'Общее',
    tags: ['старт', 'вход', 'панель'],
    body: '1. Откройте /admin.html и войдите под аккаунтом администратора.\n2. После входа доступны карточки: новости, ВКонтакте, внутренний чат, модерация, аналитика, резервные копии, база знаний, журнал действий.\n3. Рекомендуется сразу сменить пароль в блоке «Смена пароля».\n4. Для выхода нажмите «Выйти» в карточке входа.',
    order: 1
  },
  {
    id: 'kb-news',
    title: 'Как публиковать и редактировать новости',
    category: 'Новости',
    tags: ['новости', 'публикация', 'редактирование'],
    body: '• Карточка «Новая новость»: укажите заголовок, дату (YYYY-MM-DD), текст и при необходимости ссылку и картинку. Нажмите «Опубликовать».\n• Опубликованные новости отображаются в модуле «Школьная жизнь» на главной странице.\n• Удалить или изменить новость можно в карточке «Опубликованные новости».\n• Импорт из ВКонтакте: карточка «Новости из сообщества ВКонтакте» → «Загрузить свежие записи» → «Перенести все новые» или по одной.',
    order: 2
  },
  {
    id: 'kb-users-roles',
    title: 'Пользователи и роли',
    category: 'Пользователи',
    tags: ['роли', 'администратор', 'модератор', 'пользователь'],
    body: '• Роли: owner (главный администратор) > admin > moderator > user.\n• Назначение роли — на форуме: модераторы могут скрывать и удалять сообщения, банить и мутить пользователей.\n• Главного администратора (owner) заблокировать или понизить нельзя.\n• Регистрация новых пользователей — форма «Регистрация» на странице входа; пароль должен быть не короче 8 символов.',
    order: 3
  },
  {
    id: 'kb-moderation',
    title: 'Модерация форума',
    category: 'Модерация',
    tags: ['жалобы', 'бан', 'жалоба', 'скрыть'],
    body: '• Любой пользователь может пожаловаться на сообщение (кнопка «Жалоба» в теме форума).\n• Жалобы отображаются в карточке «Жалобы» панели администратора: «Скрыть сообщение», «Удалить», «Отклонить».\n• Скрытые сообщения не видны обычным пользователям, но остаются для администраторов.\n• Список забаненных и замьюченных — в карточке «Бан-лист». Там же можно снять ограничение.\n• Все действия модерации записываются в журнал действий.',
    order: 4
  },
  {
    id: 'kb-library',
    title: 'Библиотека: загрузка и удаление книг',
    category: 'Библиотека',
    tags: ['библиотека', 'книги', 'upload'],
    body: '• Загружать и удалять книги могут администраторы и модераторы.\n• Поддерживаются PDF, DOCX, DOC, TXT, RTF, EPUB, FB2, HTML, ODT, а также таблицы и презентации; изображения и ZIP.\n• После загрузки книга появляется в каталоге и открывается во встроенной читалке.\n• Удаление книги: кнопка «Удалить» на карточке книги (только для администраторов и модераторов).',
    order: 5
  },
  {
    id: 'kb-backups',
    title: 'Резервное копирование',
    category: 'Обслуживание',
    tags: ['бэкап', 'резервная копия', 'восстановление'],
    body: '• Кнопка «Скачать бэкап» формирует ZIP-архив текущих данных (без полных текстов книг и загруженных файлов).\n• Авто-бэкап: включите и задайте интервал в часах и количество хранимых копий. Копии лежат в data/backups и скачиваются из списка.\n• Восстановление: распакуйте архив в папку проекта (папка data/) и перезапустите сервер.',
    order: 6
  },
  {
    id: 'kb-faq',
    title: 'Частые проблемы и решения',
    category: 'Общее',
    tags: ['ошибки', 'проблемы', 'не работает'],
    body: '• «Сервер не отвечает» — проверьте, запущен ли node server.js (порт 3000).\n• Изменения на сервере не применяются — перезапустите сервер после правки lib/*.js.\n• Загружается старая версия страницы — сделайте жёсткое обновление (Ctrl+F5).\n• Забыли пароль администратора — см. data/credentials.txt; при утечке смените пароль в панели.',
    order: 7
  }
];

function ensure() {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  if (!fs.existsSync(FILE)) {
    const now = new Date().toISOString();
    const seed = SEED.map((s) => Object.assign({ tags: [], updatedAt: now, updatedBy: 'system' }, s));
    fs.writeFileSync(FILE, JSON.stringify(seed, null, 2), 'utf8');
  }
}

function load() {
  ensure();
  try {
    const d = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    return Array.isArray(d) ? d : [];
  } catch (e) { return []; }
}

function save(list) {
  ensure();
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(list, null, 2), 'utf8');
  fs.renameSync(tmp, FILE);
}

function json(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(new Error('Слишком большой запрос')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      const txt = Buffer.concat(chunks).toString('utf8');
      if (!txt) return resolve({});
      try { resolve(JSON.parse(txt)); } catch (e) { reject(new Error('Некорректный JSON')); }
    });
    req.on('error', reject);
  });
}

function sanitize(body) {
  const tags = Array.isArray(body.tags) ? body.tags : String(body.tags || '').split(',');
  return {
    title: String(body.title || '').trim().slice(0, 200),
    category: String(body.category || 'Общее').trim().slice(0, 60),
    tags: tags.map((t) => String(t).trim().slice(0, 30)).filter(Boolean).slice(0, 10),
    body: String(body.body || '').trim().slice(0, 20000),
    order: Number(body.order) || 0
  };
}

async function handleKbApi(req, res, pathname, query) {
  const user = auth.getSessionUser(req);
  if (!user) return json(res, 401, { error: 'Войдите в аккаунт' });
  if (!auth.hasRole(user, 'admin')) return json(res, 403, { error: 'Только администратор может работать с базой знаний' });

  if (pathname === '/api/admin/kb' && req.method === 'GET') {
    let items = load();
    const q = (query.get('q') || '').toLowerCase().trim();
    const cat = query.get('cat') || '';
    if (cat) items = items.filter((a) => a.category === cat);
    if (q) items = items.filter((a) => (a.title + ' ' + a.body + ' ' + (a.tags || []).join(' ')).toLowerCase().includes(q));
    items = items.slice().sort((a, b) => (a.order || 100) - (b.order || 100) || String(a.title).localeCompare(String(b.title)));
    const categories = Array.from(new Set(load().map((a) => a.category).filter(Boolean)));
    return json(res, 200, { items, categories, total: items.length });
  }
  if (pathname === '/api/admin/kb' && req.method === 'POST') {
    let body;
    try { body = await readBody(req, 120000); } catch (e) { return json(res, 400, { error: e.message }); }
    const data = sanitize(body);
    if (!data.title) return json(res, 400, { error: 'Укажите заголовок статьи' });
    if (!data.body) return json(res, 400, { error: 'Добавьте текст статьи' });
    const list = load();
    const item = Object.assign({ id: 'kb-' + crypto.randomBytes(5).toString('hex') }, data, {
      updatedAt: new Date().toISOString(), updatedBy: user.login || user.name || ''
    });
    list.push(item);
    save(list);
    activity.log(user, 'kb_create', item.title, item.category);
    return json(res, 201, { ok: true, item });
  }
  const m = pathname.match(/^\/api\/admin\/kb\/([a-z0-9_-]+)$/i);
  if (m) {
    const list = load();
    const idx = list.findIndex((a) => a.id === m[1]);
    if (idx < 0) return json(res, 404, { error: 'Статья не найдена' });
    if (req.method === 'GET') return json(res, 200, { item: list[idx] });
    if (req.method === 'PUT') {
      let body;
      try { body = await readBody(req, 120000); } catch (e) { return json(res, 400, { error: e.message }); }
      const data = sanitize(Object.assign({}, list[idx], body));
      if (!data.title) return json(res, 400, { error: 'Укажите заголовок статьи' });
      list[idx] = Object.assign({}, list[idx], data, {
        updatedAt: new Date().toISOString(), updatedBy: user.login || user.name || ''
      });
      save(list);
      activity.log(user, 'kb_update', list[idx].title, '');
      return json(res, 200, { ok: true, item: list[idx] });
    }
    if (req.method === 'DELETE') {
      const title = list[idx].title;
      list.splice(idx, 1);
      save(list);
      activity.log(user, 'kb_delete', title, '');
      return json(res, 200, { ok: true });
    }
  }
  return json(res, 404, { error: 'Неизвестный метод API' });
}

module.exports = { handleKbApi, load, save };
