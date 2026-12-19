// ============================================================================
// MAIN.JS — School 73 Samara: Data-driven, Admin UI, Accessibility, Animations
// ============================================================================

// ----- GLOBAL STATE -----
let siteData = {};           // из config/site-data.json
let isAdmin = false;         // true, если IP совпал
let a11yContrast = false;    // высокий контраст
let a11yLargeText = false;   // крупный шрифт

// ----- UTILITIES -----
const $ = (sel, ctx = document) => ctx.querySelector(sel);
const $$ = (sel, ctx = document) => [...ctx.querySelectorAll(sel)];
const fmtDate = (iso) => {
    const d = new Date(iso);
    return d.toLocaleDateString('ru-RU', { day: '2-digit', month: 'short', year: 'numeric' }).replace('.', ' ');
};

// ----- ACCESSIBILITY MODE -----
function applyA11y() {
    const body = document.body;
    if (a11yContrast) body.classList.add('high-contrast'); else body.classList.remove('high-contrast');
    if (a11yLargeText) body.classList.add('large-text'); else body.classList.remove('large-text');
    // Save to localStorage
    localStorage.setItem('a11y-contrast', a11yContrast);
    localStorage.setItem('a11y-large', a11yLargeText);
}
function initA11y() {
    // Restore from localStorage
    a11yContrast = localStorage.getItem('a11y-contrast') === 'true';
    a11yLargeText = localStorage.getItem('a11y-large') === 'true';
    applyA11y();
    // Toggle buttons
    $('#a11y-contrast').addEventListener('click', () => { a11yContrast = !a11yContrast; applyA11y(); });
    $('#a11y-font').addEventListener('click', () => { a11yLargeText = !a11yLargeText; applyA11y(); });
    // Keyboard shortcut: Ctrl+Shift+S
    document.addEventListener('keydown', (e) => {
        if (e.ctrlKey && e.shiftKey && e.key === 'S') {
            e.preventDefault();
            a11yContrast = !a11yContrast; a11yLargeText = !a11yLargeText; applyA11y();
        }
    });
}

// ----- LOAD SITE DATA FROM JSON -----
async function loadSiteData() {
    try {
        const res = await fetch('config/site-data.json');
        siteData = await res.json();
        renderAll();
        // Admin check after data loaded
        checkAdminIP();
    } catch (e) {
        console.error('Failed to load site-data.json:', e);
        // Fallback: use inline data if fetch fails (not expected)
    }
}

// ----- ADMIN IP CHECK (via local Node server endpoint) -----
async function checkAdminIP() {
    try {
        const res = await fetch('/api/check-admin');
        const data = await res.json();
        isAdmin = data.isAdmin;
        const adminIpEl = $('#admin-ip');
        if (adminIpEl) adminIpEl.textContent = data.clientIp || 'unknown';
        // Show/hide admin UI button
        document.body.setAttribute('data-admin-visible', isAdmin ? 'true' : 'false');
        if (isAdmin) initAdminPanel();
    } catch (e) {
        console.warn('Admin check failed (server not running?):', e);
        document.body.setAttribute('data-admin-visible', 'false');
    }
}

// ----- RENDER FUNCTIONS -----
function renderAll() {
    renderHero();
    renderQuickFeatures();
    renderHistory();
    renderFacilities();
    renderNews();
    renderAnnouncements();
    renderUsefulLinks();
    renderGallery();
    // Footer links already static in HTML
}

function renderHero() {
    const m = siteData.meta;
    $('#hero-image').src = m.heroImage || 'https://school73.minobr63.ru/wp-content/uploads/2024/01/izobrazhenie_viber_2022-10-27_13-22-11-831.jpg';
    // Title/subtitle from data (if present)
    if (m.heroTitle) $('.hero-content h1').textContent = m.heroTitle;
    if (m.heroSubtitle) $('.hero-content p').textContent = m.heroSubtitle;
}

function renderQuickFeatures() {
    const grid = $('#qf-grid');
    if (!grid || !siteData.quickFeatures) return;
    grid.innerHTML = siteData.quickFeatures.map(f => `
        <div class="qf-item">
            <div class="qf-icon"><span class="material-symbols-outlined">${f.icon}</span></div>
            <h4>${f.title}</h4>
            <p>${f.subtitle}${f.extra ? '<br>' + f.extra : ''}</p>
        </div>
    `).join('');
}

function renderHistory() {
    const ul = $('#history-timeline');
    if (!ul || !siteData.history) return;
    ul.innerHTML = siteData.history.map((h, i) => `
        <li class="ant-timeline-item">
            <div class="ant-timeline-item-tail"></div>
            <div class="ant-timeline-item-head"${i === siteData.history.length - 1 ? ' style="background-color: var(--color-gold); box-shadow: 0 0 0 2px var(--color-gold);"' : ''}></div>
            <div class="ant-timeline-item-content">
                <span class="timeline-date"${i === siteData.history.length - 1 ? ' style="color: var(--color-gold);"' : ''}>${h.date}</span>
                <p class="timeline-text">${h.text}</p>
            </div>
        </li>
    `).join('');
}

function renderFacilities() {
    const grid = $('#facilities-grid');
    if (!grid || !siteData.facilities) return;
    grid.innerHTML = siteData.facilities.map(f => `
        <div class="facility-card gsap-fade-up">
            <div class="facility-img"><img src="${f.image}" alt="${f.title}"></div>
            <div class="facility-content">
                <h4>${f.title}</h4>
                <p>${f.description}</p>
                <div class="facility-tags">${f.tags.map(t => `<span class="facility-tag">${t}</span>`).join('')}</div>
                <a href="#" class="facility-link">Подробнее <span class="material-symbols-outlined" style="font-size: 16px;">arrow_forward</span></a>
            </div>
        </div>
    `).join('');
}

function renderNews() {
    const grid = $('#news-grid');
    if (!grid || !siteData.news) return;
    grid.innerHTML = siteData.news.slice(0, 6).map(n => `
        <article class="news-card">
            <div class="news-img">
                <img src="${n.image}" alt="${n.title}">
                <div class="news-date">${fmtDate(n.date)}</div>
            </div>
            <div class="news-content">
                <span class="news-category">${n.category}</span>
                <h4 class="news-title">${n.title}</h4>
                <p class="news-excerpt">${n.excerpt}</p>
                <a href="${n.link}" class="news-link" target="_blank">Читать далее <span class="material-symbols-outlined" style="font-size: 16px;">arrow_forward</span></a>
            </div>
        </article>
    `).join('');
}

function renderAnnouncements() {
    const grid = $('#announcements-grid');
    if (!grid || !siteData.announcements) return;
    grid.innerHTML = siteData.announcements.map(a => `
        <article class="news-card">
            <div class="news-img">
                <img src="${a.image}" alt="${a.title}">
            </div>
            <div class="news-content">
                <span class="news-category">Объявление</span>
                <h4 class="news-title">${a.title}</h4>
                <p class="news-excerpt">${a.description}</p>
                <a href="${a.link}" class="news-link" target="_blank">Подробнее <span class="material-symbols-outlined" style="font-size: 16px;">arrow_forward</span></a>
            </div>
        </article>
    `).join('');
}

function renderUsefulLinks() {
    const grid = $('#useful-links-grid');
    if (!grid || !siteData.usefulLinks) return;
    grid.innerHTML = siteData.usefulLinks.map(l => `
        <a href="${l.url}" class="link-item" target="_blank" rel="noopener">
            <img src="${l.src}" alt="${l.alt}">
        </a>
    `).join('');
}

function renderGallery() {
    const grid = $('#gallery-grid');
    if (!grid || !siteData.gallery) return;
    grid.innerHTML = siteData.gallery.map(g => `
        <div class="gallery-item">
            <img src="${g.src}" alt="${g.alt}">
            <div class="gallery-overlay"><span class="material-symbols-outlined">add</span></div>
        </div>
    `).join('');
}

// ----- ADMIN PANEL -----
function initAdminPanel() {
    const toggle = $('#adminToggle');
    const panel = $('#admin-panel');
    const close = $('#adminClose');
    const refresh = $('#admin-refresh');
    
    if (!toggle || !panel) return;
    
    toggle.addEventListener('click', () => {
        panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
        if (panel.style.display === 'block') populateAdminForms();
    });
    close.addEventListener('click', () => { panel.style.display = 'none'; });
    refresh.addEventListener('click', async () => {
        await loadSiteData();
        populateAdminForms();
    });
    
    // Load existing data into admin forms
    function populateAdminForms() {
        // Hero
        $('#hero-title').value = siteData.meta.heroTitle || 'Знания, которые строят будущее';
        $('#hero-subtitle').value = siteData.meta.heroSubtitle || 'Добро пожаловать на официальный сайт Муниципального бюджетного общеобразовательного учреждения «Школа №73» городского округа Самара.';
        $('#hero-image-input').value = siteData.meta.heroImage || '';
        
        // Quick Features
        const qfList = $('#qf-admin-list');
        qfList.innerHTML = (siteData.quickFeatures || []).map((f, i) => `
            <div class="qf-admin-item">
                <input type="text" data-idx="${i}" data-field="icon" value="${f.icon}" placeholder="icon (material-symbols)">
                <input type="text" data-idx="${i}" data-field="title" value="${f.title}" placeholder="Заголовок">
                <input type="text" data-idx="${i}" data-field="subtitle" value="${f.subtitle}" placeholder="Подзаголовок">
                <input type="text" data-idx="${i}" data-field="extra" value="${f.extra || ''}" placeholder="Доп. текст">
            </div>
        `).join('');
        
        // History
        const histList = $('#history-admin-list');
        histList.innerHTML = (siteData.history || []).map((h, i) => `
            <div class="history-admin-item">
                <input type="text" data-idx="${i}" data-field="date" value="${h.date}" placeholder="Дата/заголовок периода">
                <textarea data-idx="${i}" data-field="text" placeholder="Текст">${h.text}</textarea>
            </div>
        `).join('');
        
        // Facilities
        const facList = $('#facilities-admin-list');
        facList.innerHTML = (siteData.facilities || []).map((f, i) => `
            <div class="facility-admin-item">
                <input type="text" data-idx="${i}" data-field="title" value="${f.title}" placeholder="Заголовок">
                <textarea data-idx="${i}" data-field="description" placeholder="Описание">${f.description}</textarea>
                <input type="text" data-idx="${i}" data-field="tags" value="${f.tags.join(', ')}" placeholder="Теги через запятую">
                <input type="text" data-idx="${i}" data-field="image" value="${f.image}" placeholder="URL изображения">
            </div>
        `).join('');
        
        // News
        const newsList = $('#news-admin-list');
        newsList.innerHTML = (siteData.news || []).map((n, i) => `
            <div class="news-admin-item" data-id="${n.id}">
                <input type="text" data-idx="${i}" data-field="title" value="${n.title}" placeholder="Заголовок">
                <input type="text" data-idx="${i}" data-field="category" value="${n.category}" placeholder="Категория">
                <input type="date" data-idx="${i}" data-field="date" value="${n.date}">
                <textarea data-idx="${i}" data-field="excerpt" placeholder="Краткое описание">${n.excerpt}</textarea>
                <input type="text" data-idx="${i}" data-field="image" value="${n.image}" placeholder="URL изображения">
                <input type="text" data-idx="${i}" data-field="link" value="${n.link}" placeholder="Ссылка">
                <button class="btn-save" onclick="deleteNews(${i})" style="background:#c00; color:#fff; margin-top:8px;">Удалить</button>
            </div>
        `).join('');
        
        // Gallery
        const galList = $('#gallery-admin-list');
        galList.innerHTML = (siteData.gallery || []).map((g, i) => `
            <div class="gallery-admin-item">
                <input type="text" data-idx="${i}" data-field="src" value="${g.src}" placeholder="URL изображения">
                <input type="text" data-idx="${i}" data-field="alt" value="${g.alt}" placeholder="Alt-текст">
                <button class="btn-save" onclick="deleteGallery(${i})" style="background:#c00; color:#fff; margin-top:8px;">Удалить</button>
            </div>
        `).join('');
        
        // Announcements
        const annList = $('#announcements-admin-list');
        annList.innerHTML = (siteData.announcements || []).map((a, i) => `
            <div class="announcement-admin-item">
                <input type="text" data-idx="${i}" data-field="title" value="${a.title}" placeholder="Заголовок">
                <textarea data-idx="${i}" data-field="description" placeholder="Описание">${a.description}</textarea>
                <input type="text" data-idx="${i}" data-field="image" value="${a.image}" placeholder="URL изображения">
                <input type="text" data-idx="${i}" data-field="link" value="${a.link}" placeholder="Ссылка">
                <button class="btn-save" onclick="deleteAnnouncement(${i})" style="background:#c00; color:#fff; margin-top:8px;">Удалить</button>
            </div>
        `).join('');
        
        // Useful Links
        const ulList = $('#useful-links-admin-list');
        ulList.innerHTML = (siteData.usefulLinks || []).map((l, i) => `
            <div class="useful-link-admin-item">
                <input type="text" data-idx="${i}" data-field="src" value="${l.src}" placeholder="URL иконки">
                <input type="text" data-idx="${i}" data-field="alt" value="${l.alt}" placeholder="Alt">
                <input type="text" data-idx="${i}" data-field="url" value="${l.url}" placeholder="Ссылка">
            </div>
        `).join('');
    }
    
    // Make functions global for inline onclick
    window.saveHero = () => {
        siteData.meta.heroTitle = $('#hero-title').value;
        siteData.meta.heroSubtitle = $('#hero-subtitle').value;
        siteData.meta.heroImage = $('#hero-image-input').value;
        saveData();
        renderHero();
        alert('Герой сохранён!');
    };
    window.saveQuickFeatures = () => {
        const items = $$('#qf-admin-list .qf-admin-item');
        siteData.quickFeatures = items.map(item => ({
            icon: item.querySelector('[data-field="icon"]').value,
            title: item.querySelector('[data-field="title"]').value,
            subtitle: item.querySelector('[data-field="subtitle"]').value,
            extra: item.querySelector('[data-field="extra"]').value
        }));
        saveData();
        renderQuickFeatures();
        alert('Фичи сохранены!');
    };
    window.saveHistory = () => {
        const items = $$('#history-admin-list .history-admin-item');
        siteData.history = items.map(item => ({
            date: item.querySelector('[data-field="date"]').value,
            text: item.querySelector('[data-field="text"]').value
        }));
        saveData();
        renderHistory();
        alert('История сохранена!');
    };
    window.saveFacilities = () => {
        const items = $$('#facilities-admin-list .facility-admin-item');
        siteData.facilities = items.map(item => ({
            title: item.querySelector('[data-field="title"]').value,
            description: item.querySelector('[data-field="description"]').value,
            tags: item.querySelector('[data-field="tags"]').value.split(',').map(s => s.trim()).filter(Boolean),
            image: item.querySelector('[data-field="image"]').value
        }));
        saveData();
        renderFacilities();
        alert('Инфраструктура сохранена!');
    };
    window.addNews = () => {
        const newId = (siteData.news || []).reduce((max, n) => Math.max(max, n.id), 0) + 1;
        const news = {
            id: newId,
            date: $('#new-news-date').value,
            category: $('#new-news-category').value,
            title: $('#new-news-title').value,
            excerpt: $('#new-news-excerpt').value,
            image: $('#new-news-image').value,
            link: $('#new-news-link').value || '#'
        };
        siteData.news = siteData.news || [];
        siteData.news.unshift(news); // newest first
        saveData();
        renderNews();
        populateAdminForms();
        // Clear form
        $('#new-news-title').value = '';
        $('#new-news-category').value = '';
        $('#new-news-date').value = '';
        $('#new-news-excerpt').value = '';
        $('#new-news-image').value = '';
        $('#new-news-link').value = '';
        alert('Новость добавлена!');
    };
    window.deleteNews = (idx) => {
        if (confirm('Удалить эту новость?')) {
            siteData.news.splice(idx, 1);
            saveData();
            renderNews();
            populateAdminForms();
        }
    };
    window.addGallery = () => {
        const img = {
            src: $('#new-gallery-image').value,
            alt: $('#new-gallery-alt').value
        };
        siteData.gallery = siteData.gallery || [];
        siteData.gallery.unshift(img);
        saveData();
        renderGallery();
        populateAdminForms();
        $('#new-gallery-image').value = '';
        $('#new-gallery-alt').value = '';
        alert('Фото добавлено!');
    };
    window.deleteGallery = (idx) => {
        if (confirm('Удалить это фото?')) {
            siteData.gallery.splice(idx, 1);
            saveData();
            renderGallery();
            populateAdminForms();
        }
    };
    window.addAnnouncement = () => {
        const ann = {
            title: $('#new-ann-title').value,
            description: $('#new-ann-desc').value,
            image: $('#new-ann-image').value,
            link: $('#new-ann-link').value || '#'
        };
        siteData.announcements = siteData.announcements || [];
        siteData.announcements.unshift(ann);
        saveData();
        renderAnnouncements();
        populateAdminForms();
        $('#new-ann-title').value = '';
        $('#new-ann-desc').value = '';
        $('#new-ann-image').value = '';
        $('#new-ann-link').value = '';
        alert('Объявление добавлено!');
    };
    window.deleteAnnouncement = (idx) => {
        if (confirm('Удалить это объявление?')) {
            siteData.announcements.splice(idx, 1);
            saveData();
            renderAnnouncements();
            populateAdminForms();
        }
    };
    window.saveUsefulLinks = () => {
        const items = $$('#useful-links-admin-list .useful-link-admin-item');
        siteData.usefulLinks = items.map(item => ({
            src: item.querySelector('[data-field="src"]').value,
            alt: item.querySelector('[data-field="alt"]').value,
            url: item.querySelector('[data-field="url"]').value
        }));
        saveData();
        renderUsefulLinks();
        alert('Полезные ссылки сохранены!');
    };
    
    // Save to JSON via API
    async function saveData() {
        try {
            await fetch('/api/save-data', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(siteData)
            });
        } catch (e) {
            console.error('Save failed:', e);
            alert('Ошибка сохранения. Запущен ли сервер?');
        }
    }
}

// ----- SEARCH -----
function initSearch() {
    const btn = $('#searchBtn');
    const wrapper = $('#searchWrapper');
    const input = wrapper.querySelector('input');
    
    btn.addEventListener('click', (e) => {
        e.stopPropagation();
        wrapper.classList.toggle('active');
        if (wrapper.classList.contains('active')) input.focus();
    });
    document.addEventListener('click', (e) => {
        if (!wrapper.contains(e.target) && e.target !== btn) wrapper.classList.remove('active');
    });
    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            const q = input.value.trim().toLowerCase();
            if (q) {
                // Simple search: find in page text
                const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
                let found = false;
                while (walker.nextNode()) {
                    if (walker.currentNode.textContent.toLowerCase().includes(q)) {
                        walker.currentNode.parentElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
                        walker.currentNode.parentElement.style.background = 'rgba(197,160,89,0.3)';
                        setTimeout(() => walker.currentNode.parentElement.style.background = '', 2000);
                        found = true;
                        break;
                    }
                }
                if (!found) alert('Ничего не найдено');
            }
            wrapper.classList.remove('active');
        }
    });
}

// ----- GSAP / LENIS / ANIMATIONS -----
function initAnimations() {
    gsap.registerPlugin(ScrollTrigger);
    
    // Lenis smooth scroll
    const lenis = new Lenis({
        duration: 1.2,
        easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
        smooth: true,
        smoothTouch: false,
    });
    function raf(time) { lenis.raf(time); requestAnimationFrame(raf); }
    requestAnimationFrame(raf);
    
    // Hero
    gsap.from(".hero-content .gsap-fade-up", { y: 30, opacity: 0, duration: 1, stagger: 0.15, ease: "power3.out" });
    gsap.from(".hero-image", { y: 30, opacity: 0, duration: 1, delay: 0.2, ease: "power3.out" });
    
    // Timeline items
    gsap.utils.toArray('.ant-timeline-item').forEach((item) => {
        gsap.from(item, {
            x: 20, opacity: 0, duration: 0.6, ease: "power2.out",
            scrollTrigger: { trigger: item, start: "top 90%", toggleActions: "play none none none" }
        });
    });
    
    // Other sections
    const sections = document.querySelectorAll('.gsap-fade-up:not(.hero-content .gsap-fade-up)');
    sections.forEach((section) => {
        gsap.from(section, {
            y: 40, opacity: 0, duration: 0.8, ease: "power3.out",
            scrollTrigger: { trigger: section, start: "top 85%", toggleActions: "play none none none" }
        });
    });
}

// ----- PRELOADER & INIT -----
document.addEventListener("DOMContentLoaded", async () => {
    const preloaderTl = gsap.timeline();
    preloaderTl.to(".preloader-logo", { opacity: 1, duration: 0.8, ease: "power2.out" })
    .to("#preloader-line", { width: "100%", duration: 1.2, ease: "power2.inOut" })
    .to("#preloader", {
        y: "-100%", duration: 0.8, ease: "power3.inOut", delay: 0.2,
        onComplete: () => {
            document.getElementById('preloader').style.display = 'none';
            // Initialize everything
            initA11y();
            initSearch();
            await loadSiteData();
            initAnimations();
        }
    });
});

console.log('School 73 Samara — loaded. by suzarux_dev');