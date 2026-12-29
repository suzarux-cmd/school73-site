# История версий сайта МБОУ «Школа №73»

В репозитории собраны и текущая версия сайта, и все старые/первые версии из предыдущих чатов.

- **Ветка [`main`](https://github.com/suzarux-cmd/school73-site)** — актуальный сайт; `git log` показывает все итерации редизайна (27.12 → 29.12.2026).
- **Ветка [`history`](https://github.com/suzarux-cmd/school73-site/tree/history)** — архив из 13 снимков до 27.12.2026 (теги `v0.1` … `v0.13`), каждый тег — отдельный снимок: `git checkout v0.1-library-flask` или **Code → Download ZIP** на странице релиза.
- **GitHub → [Releases](https://github.com/suzarux-cmd/school73-site/releases) / [Tags](https://github.com/suzarux-cmd/school73-site/tags)** — все версии списком.

| Тег | Дата | Что это |
| --- | --- | --- |
| [`v1.0`](https://github.com/suzarux-cmd/school73-site/releases/tag/v1.0) | 2026-12-29 | **Текущая версия сайта** — ветка `main`: редизайн 27–29.12.2026 (строгий редакционный официоз, монохром «Графит», анимации liquid & spring, прелоадер «Титульный лист», подстраницы без общей шапки). |
| [`v0.1-library-flask`](https://github.com/suzarux-cmd/school73-site/releases/tag/v0.1-library-flask) | 2026-10-06 | **school-library — первый Flask-прототип онлайн-библиотеки** — Первый прототип онлайн-библиотеки школы: Flask-сервер, вход по users.txt, чтение txt/docx/md, фоны, userdata. |
| [`v0.2-library-ui`](https://github.com/suzarux-cmd/school73-site/releases/tag/v0.2-library-ui) | 2026-10-06 | **UI-прототип библиотеки (одностраничная тема)** — Отдельный фронтенд-прототип темы «Онлайн-библиотека — МБОУ «Школа №73 г.о. Самара»»: index.html + app.js + style.css. |
| [`v0.3-library-0.1.3`](https://github.com/suzarux-cmd/school73-site/releases/tag/v0.3-library-0.1.3) | 2026-10-06 | **school-library v0.1.3** — Версия 0.1.3 Flask-библиотеки: обновлённые server.py, app.js, шаблон. |
| [`v0.4-library-0.1.4`](https://github.com/suzarux-cmd/school73-site/releases/tag/v0.4-library-0.1.4) | 2026-10-06 | **school-library v0.1.4** — Версия 0.1.4: сборка 191906102026, расширенные фоны и ридер. |
| [`v0.5-library-0.1.5`](https://github.com/suzarux-cmd/school73-site/releases/tag/v0.5-library-0.1.5) | 2026-10-06 | **school-library v0.1.5.0 Cookie** — Версия 0.1.5.0 Cookie: cookie-сессии, admin_console.py, deploy.py (деплой на PythonAnywhere). |
| [`v0.6-library-deploy`](https://github.com/suzarux-cmd/school73-site/releases/tag/v0.6-library-deploy) | 2026-11-03 | **school-library v0.1.4.1 — деплой и админ-консоль** — Версия 0.1.4.1 с admin_console.py, deploy.py и консолью управления; подготовка к публикации. |
| [`v0.7-library-release-1.0`](https://github.com/suzarux-cmd/school73-site/releases/tag/v0.7-library-release-1.0) | 2026-11-03 | **Библиотека №73 — Release v1.0 (ранняя сборка)** — Flask-приложение «Библиотека №73 — Release v1.0»: app.py, data, uploads, единый app.js. |
| [`v0.8-library-73`](https://github.com/suzarux-cmd/school73-site/releases/tag/v0.8-library-73) | 2026-11-03 | **Библиотека №73 (lib73): книги, форум, новости, заметки и выделения** — Версия «Библиотека №73» с форумом, новостями, заметками и выделениями в тексте (модули books.py, storage.py, secutiry.py, community.js, annotations.js). |
| [`v0.9-library-1.0-final`](https://github.com/suzarux-cmd/school73-site/releases/tag/v0.9-library-1.0-final) | 2026-11-04 | **Библиотека №73 — Release v1.0 (финальная сборка)** — Финальная сборка Release v1.0: app.py, setup.py, README.md, uploads и data. |
| [`v0.10-site-prototype`](https://github.com/suzarux-cmd/school73-site/releases/tag/v0.10-site-prototype) | 2026-12-19 | **Прототип официального сайта школы №73** — Первый прототип официального сайта: index.html + style.css + main.js, config/site-data.json, Admin UI по IP, режим для слабовидящих, сервер server.js. |
| [`v0.11-redesign-early`](https://github.com/suzarux-cmd/school73-site/releases/tag/v0.11-redesign-early) | 2026-12-20 | **redesigned-school — ранний редизайн (до ассетов)** — Ранняя версия редизайна школьного сайта: index/admin/library/forum, CSS (style/extras/library/newyear), сервер и библиотека книг. |
| [`v0.12-redesign-v1`](https://github.com/suzarux-cmd/school73-site/releases/tag/v0.12-redesign-v1) | 2026-12-22 | **redesigned-school v1 — оригинал до редизайна 27.12.2026** — Полная версия редизайна с ассетами (фото, видео, шрифты), библиотекой, форумом, админкой и аналитикой (146 файлов). Этот снимок совпадает с резервной копией redesigned-school.backup-20261227. |
| [`v0.13-redesign-minimal`](https://github.com/suzarux-cmd/school73-site/releases/tag/v0.13-redesign-minimal) | 2026-12-22 | **redesigned-school-minimal — минималистичный вариант** — Эксперимент «минимального» оформления: css/core.css + css/ui.css, те же страницы и сервер. |

## Санитизация
Перед публикацией из снимков удалены секретные и служебные файлы: `data/credentials.txt`, `data/sessions.json`, `data/users.json`, `data/activity-log.json`, `data/chat.json`, `data/notifications.json`, `data/profile-reports.json`, `data/backups/`, логи сервера, `prompt.txt` / `Styleprompt.md`; в `users.txt` пароли заменены на `***`; в `config.json` `secret_key` заменён на `change-me`.

## Особенности старых снимков
- У `v0.13-redesign-minimal` отсутствует папка `assets` — в оригинале это была junction-ссылка на исходный проект; при необходимости возьмите `assets` из `v0.12-redesign-v1`.
- У `v0.12` и `v0.13` нет `data/users.json` — при локальном запуске создаётся сид-админ `suzarux` / `SUZARUX_PASSWORD` (см. `server.js`).
