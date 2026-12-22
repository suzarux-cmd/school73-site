/* ============================================================
   Школа №73 — ДОПОЛНИТЕЛЬНЫЕ МОДУЛИ:
     • прелоадер (#preloader);
     • сворачивающаяся «бровь» (.page-brow);
     • «подтягивание» карточек и кнопок за курсором;
     • всплывающие окна с данными официального сайта (#infoModal);
     • калькулятор баллов ЕГЭ/ОГЭ (#examCalc);
     • лента опубликованных новостей ([data-news-feed]).
   ============================================================ */
(function () {
  'use strict';
  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };

  /* ---------------- 1. Прелоадер ---------------- */
  function initPreloader() {
    var el = $('#preloader');
    if (!el) { document.documentElement.classList.remove('is-loading'); return; }
    var start = Date.now();
    var MIN_SHOW = 1100;
    var done = false;
    function finish() {
      if (done) return;
      done = true;
      var wait = Math.max(0, MIN_SHOW - (Date.now() - start));
      setTimeout(function () {
        el.classList.add('preloader-done');
        document.documentElement.classList.remove('is-loading');
        setTimeout(function () { el.hidden = true; }, 650);
      }, wait);
    }
    if (document.readyState === 'complete') finish();
    else window.addEventListener('load', finish);
    setTimeout(finish, 5000);
  }

  /* ---------------- 1b. Меню «Библиотека и форум» ---------------- */
  function initToolsMenu() {
    var btn = document.getElementById('toolsToggle');
    var menu = document.getElementById('toolsMenu');
    if (!btn || !menu) return;
    function close() {
      menu.classList.remove('is-open');
      btn.setAttribute('aria-expanded', 'false');
      setTimeout(function () { if (!menu.classList.contains('is-open')) menu.hidden = true; }, 180);
    }
    function open() {
      menu.hidden = false;
      requestAnimationFrame(function () { menu.classList.add('is-open'); });
      btn.setAttribute('aria-expanded', 'true');
    }
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (menu.classList.contains('is-open')) close(); else open();
    });
    document.addEventListener('click', function (e) {
      if (menu.classList.contains('is-open') && !menu.contains(e.target) && e.target !== btn && !btn.contains(e.target)) close();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && menu.classList.contains('is-open')) { close(); btn.focus(); }
    });
    window.addEventListener('hashchange', close);
    $$('.tool-link', menu).forEach(function (a) { a.addEventListener('click', close); });
  }

  /* ---------------- 2. Сворачивающаяся «бровь» ---------------- */
  function initBrow() {
    $$('.page-brow').forEach(function (brow) {
      var pill = $('.brow-pill', brow);
      if (!pill) return;
      $$('.brow-list .pill', brow).forEach(function (p, i) { p.style.setProperty('--i', i); });
      var closeTimer = null;
      function open() {
        clearTimeout(closeTimer);
        brow.classList.add('is-open');
        pill.setAttribute('aria-expanded', 'true');
      }
      function close() {
        clearTimeout(closeTimer);
        closeTimer = setTimeout(function () {
          brow.classList.remove('is-open');
          pill.setAttribute('aria-expanded', 'false');
        }, 120);
      }
      brow.addEventListener('mouseenter', open);
      brow.addEventListener('mouseleave', close);
      brow.addEventListener('focusin', open);
      brow.addEventListener('focusout', close);
      pill.addEventListener('click', function (e) {
        var target = pill.getAttribute('data-scroll');
        if (target) {
          e.preventDefault();
          var t = document.getElementById(target);
          if (t) {
            var y = t.getBoundingClientRect().top + window.pageYOffset - 110;
            window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
          }
          return;
        }
        e.preventDefault();
        if (brow.classList.contains('is-open')) {
          brow.classList.remove('is-open');
          pill.setAttribute('aria-expanded', 'false');
        } else open();
      });
      pill.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pill.click(); }
        if (e.key === 'Escape') { brow.classList.remove('is-open'); pill.setAttribute('aria-expanded', 'false'); }
      });
    });
    document.addEventListener('click', function (e) {
      $$('.page-brow.is-open').forEach(function (brow) {
        if (!brow.contains(e.target)) {
          brow.classList.remove('is-open');
          var p = $('.brow-pill', brow);
          if (p) p.setAttribute('aria-expanded', 'false');
        }
      });
    });
  }

  /* ---------------- 3. «Подтягивание» за курсором ---------------- */
  function initAttract() {
    /* «Подробнее» (Brow-плашки) исключены из подтягивания за курсором */
    var SEL = '.card, .tile, .info-cell, .person, .btn, .news-item, .accordion-item, .doc-chip, .doc-link, .tag, .quick-link, .calc-result, .calc-tab, .nav-links a, .theme-toggle, .mobile-toggle, .pill';
    var MAX = 8;
    var items = $$(SEL);
    if (!items.length) return;
    var active = null;
    var raf = 0;
    function move(el, x, y) {
      el.style.setProperty('--mx', x.toFixed(1) + 'px');
      el.style.setProperty('--my', y.toFixed(1) + 'px');
    }
    function onMove(e) {
      if (e.pointerType === 'touch') return;
      var el = e.target && e.target.closest ? e.target.closest(SEL) : null;
      if (el !== active) {
        if (active) { move(active, 0, 0); active.classList.remove('is-attracted'); }
        active = el;
        if (active) active.classList.add('is-attracted');
      }
      if (!active) return;
      var r = active.getBoundingClientRect();
      var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      var dx = (e.clientX - cx) / (r.width / 2 || 1);
      var dy = (e.clientY - cy) / (r.height / 2 || 1);
      var mx = Math.max(-1, Math.min(1, dx)) * MAX;
      var my = Math.max(-1, Math.min(1, dy)) * MAX;
      if (raf) cancelAnimationFrame(raf);
      raf = requestAnimationFrame(function () { move(active, mx, my); raf = 0; });
    }
    document.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerleave', function () {
      if (active) { move(active, 0, 0); active.classList.remove('is-attracted'); active = null; }
    });
    window.addEventListener('blur', function () {
      if (active) { move(active, 0, 0); active.classList.remove('is-attracted'); active = null; }
    });
  }

  /* ---------------- 4. Всплывающие окна с данными официального сайта ---------------- */
  var MODAL = {
    'main-info': { title: 'Основные сведения', url: '/sveden/common/',
      html: '<p><b>Полное наименование:</b> Муниципальное бюджетное общеобразовательное учреждение «Школа №73» городского округа Самара. Сокращённое: МБОУ «Школа №73» г.о. Самара.</p>' +
            '<p><b>Дата основания:</b> 25 ноября 1960 года. <b>Юридическое лицо:</b> с 14.02.2002, на налоговом учёте с 17.03.1997.</p>' +
            '<p><b>Учредитель:</b> городской округ Самара в лице Администрации г.о. Самара (443010, г. Самара, ул. Куйбышева, 137). Отраслевой орган — Департамент образования Администрации г.о. Самара.</p>' +
            '<p><b>Адрес:</b> 443105, г.о. Самара, ул. Майская, д. 47. <b>Режим работы:</b> 1 смена 7.30–13.00, 2 смена 13.30–19.00, суббота 7.30–16.00, воскресенье — выходной.</p>' +
            '<p><b>Лицензия:</b> № Л035-01213-63-00199702. <b>Аккредитация:</b> № А007-01213-63-01153857.</p>' },
    'struct': { title: 'Структура и органы управления', url: '/sveden/struct/',
      html: '<p>Управление школой строится на принципах единоначалия и коллегиальности. Единоличный исполнительный орган — директор школы Дрожджа Наталья Борисовна.</p>' +
            '<p><b>Коллегиальные органы:</b> общее собрание работников, педагогический совет, Совет школы, попечительский (управляющий, наблюдательный) совет.</p>' +
            '<p>Филиалов и структурных подразделений без статуса юридического лица нет.</p>' },
    'documents': { title: 'Документы', url: '/document/',
      html: '<p>На официальном сайте опубликованы устав, лицензия, свидетельство об аккредитации, локальные акты, отчёты и предписания органов надзора.</p>' +
            '<p><a href="#/documents">Открыть раздел «Документы» на сайте</a></p>' },
    'education': { title: 'Образование', url: '/sveden/education/',
      html: '<p><b>Форма обучения:</b> очная (также возможно обучение по форме экстерната, самообразования, семейного образования).</p>' +
            '<p><b>Уровни:</b> начальное общее образование — 4 года, основное общее — 5 лет, среднее общее — 2 года. Язык обучения — русский.</p>' +
            '<p>Договоров с иностранными организациями нет. Информация о численности обучающихся — в таблицах на официальной странице.</p>' },
    'standards': { title: 'Образовательные стандарты', url: '/sveden/edustandarts/',
      html: '<p>Школа реализует образовательные программы в соответствии с федеральными государственными образовательными стандартами (ФГОС) начального общего, основного общего и среднего общего образования.</p>' +
            '<p>ФГОС устанавливают три группы требований: к структуре программ, к условиям реализации и к результатам освоения.</p>' },
    'mto': { title: 'Материально-техническое обеспечение', url: '/sveden/object/',
      html: '<p>Школа располагается в одном здании по адресу: 443105, г.о. Самара, ул. Майская, д. 47.</p>' +
            '<p>Питьевой режим — бутилированная вода. Охрана здоровья осуществляется персоналом школы. Специальные условия для инвалидов (кроме колясочников) не созданы.</p>' },
    'grants': { title: 'Стипендии и меры поддержки', url: '/sveden/grants/',
      html: '<p>Стипендии не предоставляются. Общежитие и интернат отсутствуют.</p><p>Трудоустройство выпускников школой не осуществляется.</p>' },
    'paid': { title: 'Платные образовательные услуги', url: '/sveden/paid_edu/',
      html: '<p>Опубликованы Положение о платных дополнительных образовательных услугах, Правила оказания платных образовательных услуг, договор и приказ о стоимости обучения на 2026–2027 учебный год.</p>' +
            '<p>Плата за присмотр и уход за детьми не взимается.</p>' },
    'budget': { title: 'Финансово-хозяйственная деятельность', url: '/sveden/budget/',
      html: '<p>Объём образовательной деятельности, финансовое обеспечение которой осуществляется за счёт бюджетных ассигнований и по договорам об образовании за счёт средств физических и (или) юридических лиц, — на официальной странице раздела.</p>' },
    'vacant': { title: 'Вакантные места', url: '/sveden/vacant/',
      html: '<p>Вакантные места для приёма (перевода) обучающихся за счёт бюджетных ассигнований федерального бюджета, бюджета субъекта РФ, местного бюджета, а также по договорамс физическими и юридическими лицами отсутствуют.</p>' },
    'leadership': { title: 'Руководство', url: '/sveden/employees/',
      html: '<p><b>Директор школы:</b> Дрожджа Наталья Борисовна, приём по личным вопросам — четверг с 13:00 до 16:00.</p>' +
            '<p><b>Заместители директора:</b> Митина Алёна Петровна (УВР), Семёнова Мария Александровна (ВР), Николаева Юлия Рафиковна (ВР), Глущенко Татьяна Анатольевна (УВР), Колузанова Наталья Ивановна, Усачева Анна Александровна, Курапова Снежана Вячеславовна.</p>' },
    'food': { title: 'Организация питания', url: '/sveden/food/',
      html: '<p>Ответственный за организацию питания — Курапова Снежана Вячеславовна. Организатор питания — ООО «Кировский комбинат школьного питания».</p>' +
            '<p>Детальное ежедневное меню размещено на официальном сайте школы.</p>' },
    'inter': { title: 'Международное сотрудничество', url: '/sveden/inter/',
      html: '<p>Международные договоры и соглашения об образовании и науке отсутствуют. Международная академическая мобильность не осуществляется.</p>' },
    'teachers': { title: 'Педагогический состав', url: '/sveden/employees/',
      html: '<p>В школе работают администрация, учителя начальных классов, учителя-предметники и специалисты: педагог-психолог, учитель-логопед, советник директора по воспитанию.</p>' +
            '<p>Полный список с должностями — на странице «История и люди» → «Педагогический состав».</p>' },
    'history': { title: 'История школы', url: '/history-school/',
      html: '<p>Школа основана в 1960 году как школа-интернат №3 (32 класса-комплекта, 936 учащихся). Первый директор — Отроха М. Н.</p>' +
            '<p>С 2009 года школу возглавляет Дрожджа Наталья Борисовна. Школа имеет статус «Инновационно-активная школа».</p>' },
    'admission': { title: 'Приём в 1-й класс', url: '/priem-1-class/',
      html: '<p>Приём граждан в первый класс проводится в соответствии с Порядком приёма на обучение по образовательным программам начального общего образования.</p>' +
            '<p>Документы: заявление, свидетельство о рождении, документ о регистрации по месту жительства, документы, подтверждающие льготы. Подать заявление можно лично, через МФЦ или Госуслуги.</p>' },
    'profminimum': { title: 'Профминимум', url: '/profminimum/',
      html: '<p>Профориентационный минимум включает курс «Россия — мои горизонты» и Всероссийский проект «Билет в будущее» для учеников 6–11 классов.</p>' },
    'profile-shift': { title: 'Профильная смена', url: '/Профильная-смена/',
      html: '<p>Летняя профильная смена организует для старшеклассников предпрофильную и профильную подготовку, занятия с педагогами и экскурсии.</p>' },
    'functional': { title: 'Развитие функциональной грамотности', url: '/functional-grammatic/',
      html: '<p>Школа развивает читательскую, математическую и естественно-научную грамотность на уроках, классных часах и внеурочных занятиях.</p>' },
    'vpr': { title: 'Всероссийские проверочные работы (ВПР)', url: '/vserossijskie-proverochnye-raboty-vpr/',
      html: '<p>ВПР проводятся по графику Рособрнадзора. Официальные демоверсии и материалы публикует ФИОКО (fioco.ru).</p>' },
    'mentoring': { title: 'Наставничество', url: '/nastavnichestvo/',
      html: '<p>В школе реализуются формы наставничества: «учитель — учитель», «учитель — ученик», «студент — ученик», «работодатель — ученик».</p>' },
    'olympiad': { title: 'Всероссийская олимпиада школьников', url: '/vserossijskaja-olimpiada-shkolnikov/',
      html: '<p>Олимпиада проводится по 24 общеобразовательным предметам в сентябре — октябре в школьном этапе. Победители и призёры представлены на странице «Ученикам».</p>' },
    'vocational': { title: 'Профориентация', url: '/stranichka-proforientacii/',
      html: '<p>Профориентационная работа ведётся с учениками 1–11 классов: классные часы, экскурсии, встречи с представителями профессий, «Билет в будущее».</p>' },
    'attestation': { title: 'Аттестация. 9-е и 11-е классы', url: '/attestacija-9-e-klassy-11-klassy/',
      html: '<p><b>ГИА-9:</b> 4 обязательных предмета (русский язык, математика и два предмета по выбору). <b>ГИА-11:</b> русский язык и математика.<br>' +
            '<b>Итоговое собеседование по русскому языку</b> — 10 февраля 2027 года. <b>Итоговое сочинение (изложение)</b> — в декабре.</p>' },
    'life-vocational': { title: 'Профориентация в школьной жизни', url: '/stranichka-proforientacii/',
      html: '<p>Профессиональное самоопределение учащихся: профминимум, «Россия — мои горизонты», «Билет в будущее», профильные смены и встречи со специалистами.</p>' },
    'extra-attestation': { title: 'Аттестация и ГИА', url: '/attestacija-9-e-klassy-11-klassy/',
      html: '<p>ГИА-9 и ГИА-11, ВПР, итоговое собеседование и итоговое сочинение. Расписание и требования публикуются на официальном сайте и на портале Рособрнадзора.</p>' },
    'extra-olympiad': { title: 'Всероссийская олимпиада школьников', url: '/vserossijskaja-olimpiada-shkolnikov/',
      html: '<p>Школьный этап ВсОШ проходит в сентябре — октябре по 24 предметам. Результаты и списки победителей — в разделе «Ученикам».</p>' },
    'library': { title: 'Цифровая электронная библиотека', url: '/cifrovaja-jelektronnaja-biblioteka/',
      html: '<p>Электронные образовательные ресурсы: Российская электронная школа (resh.edu.ru), Московская электронная школа (e.moscow.ru), Национальная электронная библиотека (rusneb.ru).</p>' },
    'students-vocational': { title: 'Профориентация для учеников', url: '/stranichka-proforientacii/',
      html: '<p>Всероссийские профориентационные проекты «Россия — мои горизонты» и «Билет в будущее», диагностики склонностей и профессиональные пробы.</p>' },
    'students-olympiad': { title: 'Всероссийская олимпиада для учеников', url: '/vserossijskaja-olimpiada-shkolnikov/',
      html: '<p>Победители и призёры школьного и муниципального этапов: Чаркин Андрей (11 кл., английский язык), Григоренко Диана (8 кл.), Ефремова Анна, Ярцева Юлия, Кабанова Анастасия (10 кл.), Чеботарёва Дарья (9 кл.), Мухаметгалина Айгуль (8 кл.), Керимов Асхаб (7 кл.), Хритина Виктория (6 кл.), Сторожев Вадим (5 кл.), Шихобанов Максим (5 кл.), Бурлаков Антон (7 кл.).</p>' },
    'preprofile': { title: 'Предпрофильная подготовка', url: '/organizacija-predprofilnoj-podgotovki/',
      html: '<p>Организация предпрофильной подготовки: элективные курсы, информационная работа, профориентационные консультации для 9-х классов.</p>' },
    'safety': { title: 'Берегите свою жизнь и здоровье!', url: '/beregite-svoju-zhizn-i-zdorove/',
      html: '<p>Правила безопасного поведения дома и на улице, памятки по пожарной и личной безопасности, телефоны экстренных служб 112, 101, 102, 103.</p>' },
    'electro': { title: 'Профилактика электротравматизма', url: '/profilaktika-jelektrotravmatizma/',
      html: '<p>Памятки о правилах обращения с электричеством и поведении вблизи энергообъектов (филиал ПАО «Россети Волга» — «Самарские распределительные сети»).</p>' },
    'flu': { title: 'Грипп. Памятка школьнику', url: '/gripp-pamjatka-shkolniku/',
      html: '<p>Профилактика гриппа и ОРВИ: вакцинация, гигиена рук, проветривание помещений, соблюдение режима дня.</p>' },
    'bdd': { title: 'Безопасность дорожного движения', url: '/bezopasnost-dorozhnogo-dvizhenija/',
      html: '<p>Памятки пешеходам и велосипедистам, правила перевозки детей, информация о световозвращающих элементах.</p>' },
    'students-attestation': { title: 'Аттестация учеников', url: '/attestacija-9-e-klassy-11-klassy/',
      html: '<p>Подготовка к ГИА-9 и ГИА-11, ВПР, итоговое собеседование и итоговое сочинение. Расписание и правила — на официальном сайте.</p>' },
    'asu-rso': { title: 'АСУ РСО', url: '/asu-rso/',
      html: '<p>Автоматизированная система управления региональным образованием — электронный дневник и журнал. Адрес: asu.samregion.ru. Логин и пароль выдаются в школе.</p>' },
    'corruption': { title: 'Противодействие коррупции', url: '/protivodejstvie-korrupcii/',
      html: '<p>Нормативные акты: Федеральный закон № 273-ФЗ «Об образовании», план мероприятий по противодействию коррупции, локальные акты школы.</p>' +
            '<p>Телефон доверия: +7 (846) 933-21-58, e-mail: school73-samara@mail.ru.</p>' },
    'club': { title: 'Школьный спортивный клуб', url: '/shkolnyj-sportivnyj-klub/',
      html: '<p>В секциях клуба проводятся занятия по волейболу, баскетболу, футболу, шахматам, лёгкой атлетике. Участие во Всероссийских спортивных соревнованиях «Президентские состязания» и сдаче норм ГТО.</p>' },
    'conciliation': { title: 'Школьная служба примирения', url: '/shkolnaja-sluzhba-primerinija/',
      html: '<p>Служба примирения действует на основании положения, проводит медиативные встречи и круги сообщества, помогает разрешать конфликты между участниками образовательных отношений.</p>' },
    'camp': { title: 'Организация отдыха детей', url: '/lager-s-dnevnym-prebyvaniem/',
      html: '<p>В каникулярное время организуется лагерь с дневным пребыванием детей. Дополнительная информация — на официальном сайте школы.</p>' },
    'family': { title: 'Семейное образование', url: '/semejnoe-obrazovanie/',
      html: '<p>Для семей, выбравших семейное образование, школа организует промежуточную и государственную итоговую аттестацию.</p>' },
    'infosec': { title: 'Информационная безопасность', url: '/informacionnaja-bezopasnost-2/',
      html: '<p>Материалы для детей и родителей: как защитить персональные данные, безопасное поведение в сети, ресурс «Дети онлайн», рекомендации Роскомнадзора.</p>' },
    'covid': { title: 'Профилактика COVID-19 и ОРВИ', url: '/profilaktika-covid-19/',
      html: '<p>Памятки по профилактике новой коронавирусной инфекции, гриппа и ОРВИ. Горячая линия Роспотребнадзора: 8-800-555-49-43.</p>' },
    'metodist': { title: 'Страница методиста', url: '/stranica-metodista/',
      html: '<p>Материалы методического сопровождения педагогов, планы работы и методические рекомендации.</p>' },
    'methodical': { title: 'Методическое пространство', url: '/metodicheskoe-prostranstvo/',
      html: '<p>Банк методических разработок, конкурсы педагогического мастерства, открытые уроки и взаимопосещения.</p>' },
    'cos': { title: 'ЦОС', url: '/cos/',
      html: '<p>Цифровая образовательная среда: ФГИС «Моя школа», Российская электронная школа, АСУ РСО и другие цифровые сервисы.</p>' },
    'azbuka': { title: 'Азбука права', url: '/azbuka-prava/',
      html: '<p>Права и обязанности учащихся, уполномоченный по правам ребёнка в Самарской области, правовые памятки.</p>' },
    'monitoring': { title: 'Мониторинг', url: '/monitoring/',
      html: '<p>Внутренняя система оценки качества образования (ВСОКО): показатели, сроки и результаты мониторингов.</p>' },
    'map': { title: 'Контакты', url: '/contacts/',
      html: '<p>443105, г.о. Самара, ул. Майская, д. 47. Приёмная: +7 (846) 933-21-58. E-mail: school_73@samara.edu.ru.</p>' }
  };

  function initModal() {
    var modal = $('#infoModal');
    if (!modal) return;
    var titleEl = $('.info-modal-title', modal);
    var bodyEl = $('.info-modal-body', modal);
    var linkEl = $('.info-modal-link', modal);
    var BASE = 'https://school73.minobr63.ru';
    var lastFocus = null;

    function openModal(key, trigger) {
      var data = MODAL[key];
      if (!data) return false;
      lastFocus = trigger || document.activeElement;
      titleEl.textContent = data.title;
      bodyEl.innerHTML = data.html;
      linkEl.href = BASE + data.url;
      modal.classList.add('is-open');
      modal.setAttribute('aria-hidden', 'false');
      document.body.classList.add('modal-open');
      var closeBtn = $('.info-modal-close', modal);
      if (closeBtn) closeBtn.focus();
      return true;
    }
    function closeModal() {
      modal.classList.remove('is-open');
      modal.setAttribute('aria-hidden', 'true');
      document.body.classList.remove('modal-open');
      if (lastFocus && lastFocus.focus) lastFocus.focus();
    }
    modal.addEventListener('click', function (e) {
      if (e.target.closest('[data-modal-close]') || e.target === modal) closeModal();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && modal.classList.contains('is-open')) closeModal();
    });
    document.addEventListener('click', function (e) {
      var card = e.target.closest('.lg-card[href^="#"], .doc-chip[href^="#"]');
      if (!card) return;
      var href = card.getAttribute('href') || '';
      if (href.indexOf('#/') === 0) return;
      var key = href.slice(1);
      if (!key || key.indexOf('-') === -1 && !MODAL[key]) {
        // ключ может содержать дефис или не содержать — проверяем словарь
        if (!MODAL[key]) return;
      }
      if (!MODAL[key]) return;
      e.preventDefault();
      openModal(key, card);
    });
    window.__siteOpenModal = openModal;
  }

  /* ---------------- 5. Калькулятор баллов ЕГЭ/ОГЭ ---------------- */
  var CALC = {
    ege: {
      label: 'ЕГЭ',
      items: [
        { name: 'Русский язык', max: 100, min: 36, mark: true },
        { name: 'Математика (профиль)', max: 100, min: 27, mark: true },
        { name: 'Физика', max: 100, min: 36, mark: true },
        { name: 'Информатика', max: 100, min: 40, mark: true },
        { name: 'Химия', max: 100, min: 36, mark: true },
        { name: 'Биология', max: 100, min: 36, mark: true },
        { name: 'История', max: 100, min: 32, mark: true },
        { name: 'География', max: 100, min: 37, mark: true },
        { name: 'Английский язык', max: 100, min: 22, mark: true },
        { name: 'Литература', max: 100, min: 32, mark: true },
        { name: 'Обществознание', max: 100, min: 42, mark: true }
      ],
      verdict: function (sum, avg, okCount, total) {
        return 'Средний балл: ' + (total ? (sum / total).toFixed(1) : '0') + '. Порог пройден по ' + okCount + ' из ' + total + ' предметов.';
      }
    },
    oge: {
      label: 'ОГЭ',
      items: [
        { name: 'Русский язык', max: 37, min: 15 },
        { name: 'Математика', max: 31, min: 8 },
        { name: 'Физика', max: 45, min: 11 },
        { name: 'Информатика', max: 19, min: 5 },
        { name: 'Химия', max: 40, min: 10 },
        { name: 'Биология', max: 48, min: 13 },
        { name: 'История', max: 37, min: 11 },
        { name: 'География', max: 31, min: 12 },
        { name: 'Английский язык', max: 68, min: 29 },
        { name: 'Литература', max: 35, min: 16 },
        { name: 'Обществознание', max: 37, min: 14 }
      ],
      verdict: function (sum, avg, okCount, total) {
        return 'Средний балл: ' + (total ? (sum / total).toFixed(1) : '0') + '. Порог пройден по ' + okCount + ' из ' + total + ' предметов.';
      }
    }
  };

  function ogeMark(v, max, min) {
    if (v < min) return '2';
    if (v >= max * 0.8) return '5';
    if (v >= max * 0.55) return '4';
    return '3';
  }

  function initCalc() {
    var root = $('#examCalc');
    if (!root) return;
    var listEl = $('.calc-list', root);
    var sumEl = $('.calc-sum b', root);
    var avgEl = $('.calc-avg b', root);
    var verdictEl = $('.calc-verdict', root);
    var marksEl = $('.calc-marks', root);
    var mode = 'ege';

    function render() {
      var conf = CALC[mode];
      listEl.innerHTML = conf.items.map(function (it, i) {
        var input = '<input class="calc-input" type="number" min="0" max="' + it.max + '" step="1" value="" data-i="' + i + '" inputmode="numeric" aria-label="' + it.name + '">';
        return '<label class="calc-row"><span class="calc-name">' + it.name + '</span><span class="calc-max">из ' + it.max + ' · порог ' + it.min + '</span>' + input + '</label>';
      }).join('');
      calc();
    }
    function calc() {
      var conf = CALC[mode];
      var sum = 0, total = 0, ok = 0;
      var marks = [];
      $$('.calc-input', listEl).forEach(function (inp) {
        var i = Number(inp.getAttribute('data-i'));
        var it = conf.items[i];
        var raw = inp.value;
        if (raw === '') { inp.classList.remove('is-bad', 'is-ok'); return; }
        var v = Number(raw);
        if (isNaN(v)) v = 0;
        v = Math.max(0, Math.min(it.max, Math.round(v)));
        if (String(v) !== raw) inp.value = String(v);
        sum += v; total += 1;
        var passed = v >= it.min;
        inp.classList.toggle('is-ok', passed);
        inp.classList.toggle('is-bad', !passed);
        if (passed) ok += 1;
        if (mode === 'oge') marks.push(it.name + ': ' + ogeMark(v, it.max, it.min));
        else if (it.mark && passed) marks.push(it.name + ': ' + v + ' б.');
      });
      sumEl.textContent = String(sum);
      avgEl.textContent = total ? (sum / total).toFixed(1) : '0';
      verdictEl.textContent = total ? conf.verdict(sum, sum / total, ok, total) : 'Заполните баллы по предметам';
      verdictEl.classList.toggle('is-ok', total > 0 && ok === total);
      verdictEl.classList.toggle('is-bad', total > 0 && ok < total);
      marksEl.textContent = marks.join(' · ');
    }

    root.addEventListener('input', function (e) {
      if (e.target.classList.contains('calc-input')) calc();
    });
    $$('.calc-tab', root).forEach(function (tab) {
      tab.addEventListener('click', function () {
        mode = tab.getAttribute('data-mode') || 'ege';
        $$('.calc-tab', root).forEach(function (t) { t.classList.toggle('is-active', t === tab); });
        render();
      });
    });
    var reset = $('.calc-reset', root);
    if (reset) reset.addEventListener('click', render);
    render();
  }

  /* ---------------- 6. Лента опубликованных новостей ---------------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmtDate(d) {
    var m = String(d || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? m[3] + '.' + m[2] + '.' + m[1] : String(d || '');
  }
  function initFeed() {
    var holders = $$('[data-news-feed]');
    if (!holders.length) return;
    if (location.protocol === 'file:') return;
    fetch('/api/news?limit=6', { headers: { Accept: 'application/json' } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) {
        if (!data || !data.items || !data.items.length) return;
        holders.forEach(function (box) {
          box.innerHTML = data.items.map(function (n) {
            var title = esc(n.title);
            if (n.url) title = '<a href="' + esc(n.url) + '" target="_blank" rel="noopener">' + title + '</a>';
            var img = n.image || (n.images && n.images[0]) || '';
            if (img && /^https?:/i.test(img)) {
              img = '/api/vknews/img?u=' + encodeURIComponent(img);
            }
            var media = '';
            if (img) {
              var link = n.url ? '<a class="news-media" href="' + esc(n.url) + '" target="_blank" rel="noopener"><img src="' + esc(img) + '" alt="' + esc(n.title || 'Фото новости') + '" loading="lazy"></a>' : '<span class="news-media"><img src="' + esc(img) + '" alt="' + esc(n.title || 'Фото новости') + '" loading="lazy"></span>';
              media = '<div class="news-image">' + link + '</div>';
            }
            return '<div class="news-item lg-card"><div class="news-row"><span class="news-date">' +
              fmtDate(n.date) + '</span><span class="news-title">' + title + '</span></div>' + media +
              '<p class="news-text">' + esc(n.excerpt || '') + '</p></div>';
          }).join('');
        });
      })
      .catch(function () {});
  }

  /* ---------------- 7. Историческая сводка о директорах ---------------- */
  function initDirectors() {
    var modal = $('#directorModal');
    if (!modal) return;
    var titleEl = $('#directorModalTitle', modal);
    var yearsEl = $('#directorModalYears', modal);
    var roleEl = $('#directorModalRole', modal);
    var bodyEl = $('#directorModalBody', modal);
    var lastFocus = null;

    function openDirector(card) {
      var raw = card.getAttribute('data-director');
      if (!raw) return;
      var data;
      try { data = JSON.parse(raw.replace(/&quot;/g, '"')); } catch (e) { return; }
      lastFocus = card;
      titleEl.textContent = data.title || '';
      yearsEl.textContent = data.years || '';
      yearsEl.style.display = data.years ? '' : 'none';
      roleEl.textContent = data.role || '';
      roleEl.style.display = data.role ? '' : 'none';
      bodyEl.innerHTML = '';
      (data.text || []).forEach(function (p) {
        var el = document.createElement('p');
        el.textContent = p;
        bodyEl.appendChild(el);
      });
      modal.classList.add('is-open');
      modal.setAttribute('aria-hidden', 'false');
      document.body.classList.add('modal-open');
      var closeBtn = $('.info-modal-close', modal);
      if (closeBtn) closeBtn.focus();
    }
    function closeDirector() {
      if (!modal.classList.contains('is-open')) return;
      modal.classList.remove('is-open');
      modal.setAttribute('aria-hidden', 'true');
      document.body.classList.remove('modal-open');
      if (lastFocus && lastFocus.focus) lastFocus.focus();
    }
    document.addEventListener('click', function (e) {
      var card = e.target.closest('.director-card');
      if (card) { openDirector(card); return; }
      if (e.target.closest('[data-director-close]') || e.target === modal) closeDirector();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') {
        var card = document.activeElement && document.activeElement.closest && document.activeElement.closest('.director-card');
        if (card) { e.preventDefault(); openDirector(card); }
      }
      if (e.key === 'Escape') closeDirector();
    });
  }

  /* ---------------- Запуск ---------------- */
  function initAll() {
    initPreloader();
    initToolsMenu();
    initBrow();
    initAttract();
    initModal();
    initCalc();
    initFeed();
    initDirectors();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initAll);
  else initAll();
})();
