'use strict';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad2 = n => String(n).padStart(2, '0');

const ICONS = {
  home:     '<path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6.5h-5V21H4a1 1 0 0 1-1-1z"/>',
  books:    '<rect x="4" y="4" width="4" height="16" rx="0.5"/><rect x="10" y="4" width="4" height="16" rx="0.5"/><rect x="16" y="4" width="4" height="16" rx="0.5"/>',
  forum:    '<path d="M4 5h12v10H8l-4 3z"/><path d="M9 9h12v8h-4l-3 3v-3H9"/>',
  history:  '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  users:    '<circle cx="9" cy="8" r="3.5"/><path d="M2 20c0-3.5 3-6 7-6s7 2.5 7 6"/><path d="M17 5a3 3 0 1 1 0 6"/><path d="M17 14c2.5 0 5 1.5 5 4"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
  news:     '<path d="M4 4h12a2 2 0 0 1 2 2v14H6a2 2 0 0 1-2-2z"/><path d="M18 8h2v10a2 2 0 0 1-2 2"/><path d="M7 8h6M7 12h6M7 16h4"/>',
  search:   '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
  star:     '<path d="M12 3l2.6 6.1 6.6.6-5 4.4 1.5 6.5-5.7-3.5-5.7 3.5 1.5-6.5-5-4.4 6.6-.6z"/>',
  file:     '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
  arrowL:   '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  plus:     '<path d="M12 5v14M5 12h14"/>',
  menu:     '<path d="M4 7h16M4 12h16M4 17h16"/>',
  pin:      '<path d="M12 2l3 7 7 3-7 3-3 7-3-7-7-3 7-3z"/>',
  vk:       '<path d="M13.16 18.16c-6.07 0-9.53-4.16-9.67-11.08h3.04c.1 5.08 2.34 7.23 4.11 7.67V7.08h2.86v4.4c1.76-.19 3.6-2.18 4.22-4.4h2.86c-.47 2.74-2.47 4.73-3.89 5.56 1.42.68 3.7 2.41 4.57 5.52h-3.14c-.68-2.12-2.34-3.76-4.62-3.99v4h-.34z"/>',
  close:    '<path d="M6 6l12 12M18 6L6 18"/>'
};

function icon(name, size = 20) {
  const p = ICONS[name];
  if (!p) return '';
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
}

function hydrateIcons(root = document) {
  root.querySelectorAll('[data-icon]').forEach(el => {
    if (el.querySelector('svg')) return;
    el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon, +(el.dataset.iconSize || 18)));
  });
}

const I18N = {
  ru: {
    'nav.group.menu': 'Меню', 'nav.group.community': 'Сообщество',
    'nav.home': 'Главная', 'nav.books': 'Каталог', 'nav.forum': 'Форум',
    'nav.history': 'История', 'nav.news': 'Новости', 'nav.users': 'Пользователи',
    'nav.settings': 'Настройки',
    'auth.vk': 'Войти через VK', 'auth.logout': 'Выйти',
    'auth.guest': 'Продолжить без входа →',
    'auth.hint': 'Никнейм подтянется из VK', 'auth.hint2': 'Админ-доступ',
    'home.eyebrow': 'Онлайн-библиотека · Самара',
    'home.display.1': 'Читай', 'home.display.2': 'учись', 'home.display.3': 'расти',
    'home.sub': 'Школьная программа, форум и личные настройки — в одном месте.',
    'home.cta.books': 'Каталог →', 'home.cta.news': 'Новости',
    'home.stat.books': 'Произведений', 'home.stat.news': 'Новостей',
    'home.stat.read': 'Прочитано', 'home.stat.fav': 'В избранном',
    'books.title': 'Все произведения', 'books.add': 'Добавить книгу',
    'books.search': 'Название или автор…', 'books.cover': 'Обложка',
    'books.new.title': 'Название', 'books.new.author': 'Автор',
    'books.new.year': 'Год', 'books.new.tag': 'Тег', 'books.new.file': 'Файл книги',
    'books.new.submit': 'Добавить',
    'filter.all': 'Все', 'filter.uploaded': 'Загруженные', 'filter.pdf': 'PDF',
    'filter.fav': 'Избранное', 'filter.want': 'Хочу', 'filter.reading': 'Читаю', 'filter.done': 'Прочитано',
    'news.write': 'Написать новость', 'news.propose': 'Предложить новость',
    'news.field.title': 'Заголовок', 'news.field.body': 'Текст',
    'news.pin': 'Закрепить', 'news.publish': 'Опубликовать', 'news.send': 'Отправить',
    'forum.title': 'Форум', 'forum.new': 'Новая тема', 'forum.new.cat': 'Категория',
    'forum.new.title': 'Заголовок', 'forum.new.msg': 'Сообщение', 'forum.new.create': 'Создать',
    'history.title': 'История школы',
    'history.placeholder': 'В демо раздел свёрнут. В полной версии — таймлайн с 1960 года.',
    'users.title': 'Пользователи',
    'settings.title': 'Настройки',
    'settings.appearance': 'Внешний вид', 'settings.theme': 'Тема',
    'settings.theme.light': 'Светлая', 'settings.theme.dark': 'Тёмная',
    'settings.accent': 'Акцент', 'settings.density': 'Плотность',
    'settings.zoom': 'Размер интерфейса', 'settings.fontSize': 'Размер шрифта',
    'settings.radius': 'Скругление',
    'settings.layout': 'Расположение', 'settings.hotbar': 'Хотбар',
    'settings.hotbar.top': 'Сверху', 'settings.hotbar.bottom': 'Снизу',
    'settings.sidebar': 'Сайдбар', 'settings.sidebar.left': 'Слева', 'settings.sidebar.right': 'Справа',
    'settings.lang': 'Язык', 'settings.lang.d': 'Только UI',
    'settings.reader': 'Читалка', 'settings.reader.font': 'Шрифт',
    'settings.reader.size': 'Размер текста',
    'settings.behavior': 'Поведение',
    'settings.avatars': 'Аватары', 'settings.animations': 'Анимации',
    'settings.toasts': 'Уведомления', 'settings.confirm': 'Подтверждения',
    'settings.account': 'Аккаунт', 'settings.reset': 'Сбросить настройки',
    'settings.reset.btn': 'Сбросить',
    'settings.about': 'О проекте',
    'reader.notes': 'Заметки', 'reader.addNote': 'Добавить',
    'reader.empty': 'Заметок пока нет',
    'common.cancel': 'Отмена', 'common.save': 'Сохранить', 'common.delete': 'Удалить'
  },
  en: {
    'nav.group.menu': 'Menu', 'nav.group.community': 'Community',
    'nav.home': 'Home', 'nav.books': 'Catalog', 'nav.forum': 'Forum',
    'nav.history': 'History', 'nav.news': 'News', 'nav.users': 'Users',
    'nav.settings': 'Settings',
    'auth.vk': 'Sign in with VK', 'auth.logout': 'Sign out',
    'auth.guest': 'Continue as guest →',
    'auth.hint': 'Nickname from VK', 'auth.hint2': 'Admin access',
    'home.eyebrow': 'Online library · Samara',
    'home.display.1': 'Read', 'home.display.2': 'learn', 'home.display.3': 'grow',
    'home.sub': 'School curriculum, forum, and personal settings — all in one place.',
    'home.cta.books': 'Catalog →', 'home.cta.news': 'News',
    'home.stat.books': 'Books', 'home.stat.news': 'News',
    'home.stat.read': 'Read', 'home.stat.fav': 'Favorites',
    'books.title': 'All works', 'books.add': 'Add book',
    'books.search': 'Title or author…', 'books.cover': 'Cover',
    'books.new.title': 'Title', 'books.new.author': 'Author',
    'books.new.year': 'Year', 'books.new.tag': 'Tag', 'books.new.file': 'Book file',
    'books.new.submit': 'Add',
    'filter.all': 'All', 'filter.uploaded': 'Uploaded', 'filter.pdf': 'PDF',
    'filter.fav': 'Favorites', 'filter.want': 'Want', 'filter.reading': 'Reading', 'filter.done': 'Read',
    'news.write': 'Write news', 'news.propose': 'Propose news',
    'news.field.title': 'Title', 'news.field.body': 'Body',
    'news.pin': 'Pin', 'news.publish': 'Publish', 'news.send': 'Send',
    'forum.title': 'Forum', 'forum.new': 'New thread', 'forum.new.cat': 'Category',
    'forum.new.title': 'Title', 'forum.new.msg': 'Message', 'forum.new.create': 'Create',
    'history.title': 'School history',
    'history.placeholder': 'Collapsed in demo. Full version — timeline from 1960.',
    'users.title': 'Users',
    'settings.title': 'Settings',
    'settings.appearance': 'Appearance', 'settings.theme': 'Theme',
    'settings.theme.light': 'Light', 'settings.theme.dark': 'Dark',
    'settings.accent': 'Accent', 'settings.density': 'Density',
    'settings.zoom': 'Interface scale', 'settings.fontSize': 'Font size',
    'settings.radius': 'Corner radius',
    'settings.layout': 'Layout', 'settings.hotbar': 'Hotbar',
    'settings.hotbar.top': 'Top', 'settings.hotbar.bottom': 'Bottom',
    'settings.sidebar': 'Sidebar', 'settings.sidebar.left': 'Left', 'settings.sidebar.right': 'Right',
    'settings.lang': 'Language', 'settings.lang.d': 'UI only',
    'settings.reader': 'Reader', 'settings.reader.font': 'Font',
    'settings.reader.size': 'Text size',
    'settings.behavior': 'Behavior',
    'settings.avatars': 'Avatars', 'settings.animations': 'Animations',
    'settings.toasts': 'Notifications', 'settings.confirm': 'Confirmations',
    'settings.account': 'Account', 'settings.reset': 'Reset settings',
    'settings.reset.btn': 'Reset',
    'settings.about': 'About',
    'reader.notes': 'Notes', 'reader.addNote': 'Add',
    'reader.empty': 'No notes yet',
    'common.cancel': 'Cancel', 'common.save': 'Save', 'common.delete': 'Delete'
  },
  zh: {
    'nav.group.menu': '菜单', 'nav.group.community': '社区',
    'nav.home': '首页', 'nav.books': '目录', 'nav.forum': '论坛',
    'nav.history': '历史', 'nav.news': '新闻', 'nav.users': '用户',
    'nav.settings': '设置',
    'auth.vk': '通过 VK 登录', 'auth.logout': '退出',
    'auth.guest': '以访客身份继续 →',
    'auth.hint': '昵称从 VK 获取', 'auth.hint2': '管理员',
    'home.eyebrow': '在线图书馆 · 萨马拉',
    'home.display.1': '阅读', 'home.display.2': '学习', 'home.display.3': '成长',
    'home.sub': '学校课程、论坛和个人设置——尽在一处。',
    'home.cta.books': '目录 →', 'home.cta.news': '新闻',
    'home.stat.books': '作品', 'home.stat.news': '新闻',
    'home.stat.read': '已读', 'home.stat.fav': '收藏',
    'books.title': '所有作品', 'books.add': '添加书籍',
    'books.search': '标题或作者…', 'books.cover': '封面',
    'books.new.title': '标题', 'books.new.author': '作者',
    'books.new.year': '年份', 'books.new.tag': '标签', 'books.new.file': '书籍文件',
    'books.new.submit': '添加',
    'filter.all': '全部', 'filter.uploaded': '已上传', 'filter.pdf': 'PDF',
    'filter.fav': '收藏', 'filter.want': '想读', 'filter.reading': '在读', 'filter.done': '已读',
    'news.write': '写新闻', 'news.propose': '推荐新闻',
    'news.field.title': '标题', 'news.field.body': '正文',
    'news.pin': '置顶', 'news.publish': '发布', 'news.send': '发送',
    'forum.title': '论坛', 'forum.new': '新主题', 'forum.new.cat': '分类',
    'forum.new.title': '标题', 'forum.new.msg': '消息', 'forum.new.create': '创建',
    'history.title': '学校历史',
    'history.placeholder': '演示中已折叠。完整版包含 1960 年以来时间线。',
    'users.title': '用户',
    'settings.title': '设置',
    'settings.appearance': '外观', 'settings.theme': '主题',
    'settings.theme.light': '浅色', 'settings.theme.dark': '深色',
    'settings.accent': '强调色', 'settings.density': '密度',
    'settings.zoom': '界面缩放', 'settings.fontSize': '字体大小',
    'settings.radius': '圆角',
    'settings.layout': '布局', 'settings.hotbar': '顶栏',
    'settings.hotbar.top': '顶部', 'settings.hotbar.bottom': '底部',
    'settings.sidebar': '侧栏', 'settings.sidebar.left': '左', 'settings.sidebar.right': '右',
    'settings.lang': '语言', 'settings.lang.d': '仅界面',
    'settings.reader': '阅读器', 'settings.reader.font': '字体',
    'settings.reader.size': '文字大小',
    'settings.behavior': '行为',
    'settings.avatars': '头像', 'settings.animations': '动画',
    'settings.toasts': '通知', 'settings.confirm': '确认',
    'settings.account': '账户', 'settings.reset': '重置设置',
    'settings.reset.btn': '重置',
    'settings.about': '关于',
    'reader.notes': '笔记', 'reader.addNote': '添加',
    'reader.empty': '暂无笔记',
    'common.cancel': '取消', 'common.save': '保存', 'common.delete': '删除'
  },
  tt: {
    'nav.group.menu': 'Меню', 'nav.group.community': 'Җәмгыять',
    'nav.home': 'Баш бит', 'nav.books': 'Каталог', 'nav.forum': 'Форум',
    'nav.history': 'Тарих', 'nav.news': 'Яңалыклар', 'nav.users': 'Кулланучылар',
    'nav.settings': 'Көйләүләр',
    'auth.vk': 'VK аша керү', 'auth.logout': 'Чыгу',
    'auth.guest': 'Кунак буларак дәвам итү →',
    'auth.hint': 'Никнейм VK\'дан', 'auth.hint2': 'Админ хокукы',
    'home.eyebrow': 'Онлайн-китапханә · Самар',
    'home.display.1': 'Укы', 'home.display.2': 'өйрән', 'home.display.3': 'үс',
    'home.sub': 'Мәктәп программасы, форум һәм шәхси көйләүләр — бер урында.',
    'home.cta.books': 'Каталог →', 'home.cta.news': 'Яңалыклар',
    'home.stat.books': 'Әсәрләр', 'home.stat.news': 'Яңалыклар',
    'home.stat.read': 'Укылган', 'home.stat.fav': 'Сайланмалар',
    'books.title': 'Барлык әсәрләр', 'books.add': 'Китап өстәү',
    'books.search': 'Исем яки автор…', 'books.cover': 'Тышлык',
    'books.new.title': 'Исем', 'books.new.author': 'Автор',
    'books.new.year': 'Ел', 'books.new.tag': 'Тег', 'books.new.file': 'Китап файлы',
    'books.new.submit': 'Өстәү',
    'filter.all': 'Барысы', 'filter.uploaded': 'Йөкләнгән', 'filter.pdf': 'PDF',
    'filter.fav': 'Сайланма', 'filter.want': 'Телим', 'filter.reading': 'Укыйм', 'filter.done': 'Укылган',
    'news.write': 'Яңалык язу', 'news.propose': 'Яңалык тәкъдим итү',
    'news.field.title': 'Исем', 'news.field.body': 'Текст',
    'news.pin': 'Өскә беркетү', 'news.publish': 'Бастыру', 'news.send': 'Җибәрү',
    'forum.title': 'Форум', 'forum.new': 'Яңа тема', 'forum.new.cat': 'Төркем',
    'forum.new.title': 'Исем', 'forum.new.msg': 'Хәбәр', 'forum.new.create': 'Булдыру',
    'history.title': 'Мәктәп тарихы',
    'history.placeholder': 'Демода бөкләнгән. Тулы версиядә — 1960 елдан таймлайн.',
    'users.title': 'Кулланучылар',
    'settings.title': 'Көйләүләр',
    'settings.appearance': 'Тышкы күренеш', 'settings.theme': 'Тема',
    'settings.theme.light': 'Якты', 'settings.theme.dark': 'Караңгы',
    'settings.accent': 'Акцент', 'settings.density': 'Тыгызлык',
    'settings.zoom': 'Интерфейс зурлыгы', 'settings.fontSize': 'Шрифт зурлыгы',
    'settings.radius': 'Почмаклар',
    'settings.layout': 'Урнашу', 'settings.hotbar': 'Хотбар',
    'settings.hotbar.top': 'Өстә', 'settings.hotbar.bottom': 'Аста',
    'settings.sidebar': 'Сайдбар', 'settings.sidebar.left': 'Сулда', 'settings.sidebar.right': 'Уңда',
    'settings.lang': 'Тел', 'settings.lang.d': 'Бары тик UI',
    'settings.reader': 'Укучы', 'settings.reader.font': 'Шрифт',
    'settings.reader.size': 'Текст зурлыгы',
    'settings.behavior': 'Тәртип',
    'settings.avatars': 'Аватарлар', 'settings.animations': 'Анимацияләр',
    'settings.toasts': 'Белдермәләр', 'settings.confirm': 'Раслаулар',
    'settings.account': 'Аккаунт', 'settings.reset': 'Көйләүләрне сброслау',
    'settings.reset.btn': 'Сброс',
    'settings.about': 'Проект турында',
    'reader.notes': 'Искәрмәләр', 'reader.addNote': 'Кушу',
    'reader.empty': 'Искәрмә юк',
    'common.cancel': 'Баш тарту', 'common.save': 'Саклау', 'common.delete': 'Бетерү'
  }
};

const DEFAULTS = {
  theme: 'dark', accent: 'violet', density: 'normal',
  zoom: 1, fontSize: 14, radius: 1,
  hotbar: 'top', sidebar: 'left', language: 'ru',
  readerFont: 'serif', readerFontSize: 18,
  showAvatars: true, animations: true, toasts: true, confirm: true
};

const state = {
  user: null, role: 'guest', name: null, isAdmin: false,
  csrf: '',
  data: { settings: { ...DEFAULTS }, favorites: [], bookmarks: [], progress: {}, shelf: {}, notes: {}, highlights: {} },
  books: [],
  news: [],
  forum: { categories: [], threads: [] },
  users: [],
  currentBook: null,
  currentView: 'home',
  forumCategory: null,
  forumThread: null,
  filter: 'all',
  search: ''
};

function t(key) {
  const lang = (state.data.settings.language) || 'ru';
  return (I18N[lang] && I18N[lang][key]) || I18N.ru[key] || key;
}

function toast(msg, kind = '') {
  if (!state.data.settings.toasts && kind !== 'err') return;
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.textContent = msg;
  document.getElementById('toastWrap').appendChild(el);
  setTimeout(() => el.remove(), 2400);
}

async function api(path, opts = {}) {
  const cfg = {
    method: opts.method || 'GET',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' }
  };
  if (state.csrf && (opts.method === 'POST' || opts.method === 'DELETE' || opts.method === 'PUT')) {
    cfg.headers['X-CSRF-Token'] = state.csrf;
  }
  if (opts.body !== undefined) cfg.body = JSON.stringify(opts.body);
  if (opts.multipart) {
    delete cfg.headers['Content-Type'];
    cfg.body = opts.multipart;
  }
  const res = await fetch(path, cfg);
  let payload = {};
  try { payload = await res.json(); } catch (e) { /* not json */ }
  if (!res.ok) throw new Error(payload.error || ('HTTP ' + res.status));
  return payload;
}

function saveState() {
  if (!state.user) return;
  api('/api/data', { method: 'POST', body: state.data }).catch(() => {});
}

function saveDebounced(fn, ms = 500) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
}

const doSave = saveDebounced(saveState, 400);