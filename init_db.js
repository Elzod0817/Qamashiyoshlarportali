/**
 * init_db.js — Qamashi Youth Portal
 * Database schema + seed data using sql.js (pure JS SQLite)
 */

const initSqlJs = require('sql.js');
const bcrypt    = require('bcryptjs');
const fs        = require('fs');
const path      = require('path');

const DB_PATH = path.join(__dirname, 'portal.db.json');

async function initDB() {
  const SQL = await initSqlJs();

  let db;
  // Load existing DB if it exists
  if (fs.existsSync(DB_PATH)) {
    const raw = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
    const buf = Buffer.from(raw.data);
    db = new SQL.Database(buf);
    console.log('📂 Existing database loaded.');
  } else {
    db = new SQL.Database();
    console.log('🆕 Creating new database...');
  }

  // ─── SCHEMA ───────────────────────────────────────────────────────────────
  db.run(`PRAGMA foreign_keys = ON;`);

  db.run(`
    CREATE TABLE IF NOT EXISTS admins (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      username      TEXT    NOT NULL UNIQUE,
      password_hash TEXT    NOT NULL,
      created_at    TEXT    DEFAULT (datetime('now'))
    );
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS sessions (
      token      TEXT PRIMARY KEY,
      admin_id   INTEGER NOT NULL,
      expires_at TEXT    NOT NULL,
      FOREIGN KEY (admin_id) REFERENCES admins(id) ON DELETE CASCADE
    );
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS organizations (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      name        TEXT NOT NULL,
      name_ru     TEXT NOT NULL,
      name_en     TEXT NOT NULL,
      short_name  TEXT NOT NULL,
      description TEXT,
      desc_ru     TEXT,
      desc_en     TEXT,
      icon        TEXT DEFAULT '🏛️',
      phone       TEXT,
      address     TEXT,
      telegram    TEXT,
      created_at  TEXT DEFAULT (datetime('now'))
    );
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS youth (
      id                   INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name            TEXT    NOT NULL,
      birth_year           INTEGER NOT NULL,
      organization_id      INTEGER NOT NULL,
      startup_name         TEXT,
      startup_description  TEXT,
      startup_status       TEXT DEFAULT 'Faol',
      created_at           TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE
    );
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS news (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      title      TEXT NOT NULL,
      title_ru   TEXT,
      title_en   TEXT,
      summary    TEXT NOT NULL,
      summary_ru TEXT,
      summary_en TEXT,
      content    TEXT NOT NULL,
      content_ru TEXT,
      content_en TEXT,
      image_url  TEXT,
      category   TEXT DEFAULT 'Yangilik',
      published  INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now'))
    );
  `);

  // ─── SEED: ADMIN ──────────────────────────────────────────────────────────
  const adminRow = db.exec(`SELECT id FROM admins WHERE username = 'admin'`);
  if (!adminRow.length || !adminRow[0].values.length) {
    const hash = bcrypt.hashSync('2026', 12);
    db.run(`INSERT INTO admins (username, password_hash) VALUES (?, ?)`, ['admin', hash]);
    console.log('✅ Admin created  →  username: admin  |  password: 2026');
  }

  // ─── SEED: ORGANIZATIONS ─────────────────────────────────────────────────
  const orgCount = db.exec(`SELECT COUNT(*) as c FROM organizations`);
  if (!orgCount[0].values[0][0]) {
    const orgs = [
      {
        name:       'Milliy Gvardiya',
        name_ru:    'Национальная гвардия',
        name_en:    'National Guard',
        short_name: 'MG',
        icon:       '🛡️',
        description: 'O\'zbekiston Respublikasi Milliy gvardiyasi — mamlakatimizning muhim mudofaa tuzilmasi bo\'lib, yoshlarni vatanparvarlik ruhida tarbiyalash va ularning kasbiy rivojlanishiga katta e\'tibor qaratadi.',
        desc_ru:     'Национальная гвардия Республики Узбекистан — важная оборонная структура страны, уделяющая большое внимание воспитанию молодёжи в патриотическом духе.',
        desc_en:     'The National Guard of the Republic of Uzbekistan is an important defense structure that focuses greatly on educating youth in a patriotic spirit.',
        phone:       '+998 75 225 00 01',
        address:     'Qamashi tumani, Markaziy ko\'cha 1',
        telegram:    'https://t.me/milliy_gvardiya_uz'
      },
      {
        name:       'Ichki Ishlar Bo\'limi (IIB)',
        name_ru:    'Отдел внутренних дел (ОВД)',
        name_en:    'Internal Affairs Department (IAD)',
        short_name: 'IIB',
        icon:       '⚖️',
        description: 'Qamashi tumani Ichki Ishlar Bo\'limi — jamoat tartibini ta\'minlash va fuqarolar xavfsizligini qo\'riqlash bilan birga, yoshlarning huquqiy madaniyatini oshirish bo\'yicha tizimli ish olib boradi.',
        desc_ru:     'Отдел внутренних дел Камашинского района обеспечивает общественный порядок и безопасность граждан, а также ведёт системную работу по повышению правовой культуры молодёжи.',
        desc_en:     'The Internal Affairs Department of Qamashi district ensures public order and citizen security while conducting systematic work to raise the legal culture of youth.',
        phone:       '+998 75 225 10 02',
        address:     'Qamashi tumani, Mustaqillik ko\'chasi 15',
        telegram:    'https://t.me/qamashi_iib'
      },
      {
        name:       'Mudofaa Vazirligi',
        name_ru:    'Министерство обороны',
        name_en:    'Ministry of Defense',
        short_name: 'MV',
        icon:       '⭐',
        description: 'O\'zbekiston Respublikasi Mudofaa vazirligi tizimida Qamashi tumani bo\'linmasi — harbiy xizmatga tayyorlash, vatanparvarlik tarbiyasi va yoshlarni otaliqqa olish dasturlari orqali kelajak avlodni shakllantirishda faol ishtirok etadi.',
        desc_ru:     'Подразделение Министерства обороны в Камашинском районе активно участвует в формировании будущего поколения через программы военной подготовки и патриотического воспитания.',
        desc_en:     'The Ministry of Defense unit in Qamashi district actively participates in shaping the future generation through military preparation and patriotic education programs.',
        phone:       '+998 75 225 20 03',
        address:     'Qamashi tumani, Shon-Sharaf ko\'chasi 7',
        telegram:    'https://t.me/mudofaa_qamashi'
      }
    ];

    const stmt = `INSERT INTO organizations
      (name, name_ru, name_en, short_name, icon, description, desc_ru, desc_en, phone, address, telegram)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`;

    orgs.forEach(o => {
      db.run(stmt, [o.name, o.name_ru, o.name_en, o.short_name, o.icon,
                    o.description, o.desc_ru, o.desc_en, o.phone, o.address, o.telegram]);
    });
    console.log('✅ 3 organizations seeded.');
  }

  // ─── SEED: YOUTH ─────────────────────────────────────────────────────────
  const youthCount = db.exec(`SELECT COUNT(*) as c FROM youth`);
  if (!youthCount[0].values[0][0]) {
    const youth = [
      // Org 1 — Milliy Gvardiya
      { name: 'Abdullayev Jasur Komilovich',  year: 2004, org: 1, startup: 'AgroTech UZ',      desc: 'Fermer xo\'jaliklari uchun aqlli sug\'orish tizimi',          status: 'Faol'     },
      { name: 'Toshmatov Sherzod Baxtiyorovich', year: 2005, org: 1, startup: 'EcoPlast',      desc: 'Qayta ishlangan plastikdan qurilish materiallari ishlab chiqarish', status: 'Faol'  },
      { name: 'Yusupova Nilufar Hamidovna',    year: 2003, org: 1, startup: 'MedAssist',       desc: 'Qishloq tibbiy punktlari uchun raqamli tibbiy yordam ilovasi', status: 'Faol'     },
      { name: 'Holmatov Bekzod Rustamovich',   year: 2006, org: 1, startup: 'SolarHome',       desc: 'Arzon narxli quyosh panellari o\'rnatish xizmati',            status: 'Rejalashtirilgan' },
      // Org 2 — IIB
      { name: 'Mirzayev Otabek Sanjarovich',   year: 2004, org: 2, startup: 'LegalBot',        desc: 'Fuqarolarga huquqiy maslahat beruvchi AI chatbot',            status: 'Faol'     },
      { name: 'Qodirov Asilbek Norqo\'ziyevich', year: 2005, org: 2, startup: 'SafeStreet',   desc: 'Jamoat tartibini kuzatuvchi aqlli kamera tizimi',             status: 'Faol'     },
      { name: 'Raximova Mohira Dilshodovna',   year: 2003, org: 2, startup: 'EduLaw',          desc: 'Maktab o\'quvchilari uchun huquqiy bilimlar platformasi',     status: 'Boshlangan' },
      { name: 'Umarov Ibrohim Bahodirovich',   year: 2006, org: 2, startup: 'CrimeAlert',      desc: 'Jinoyat oldini olish uchun jamoa ogohlantiruv tizimi',        status: 'Rejalashtirilgan' },
      // Org 3 — Mudofaa Vazirligi
      { name: 'Nazarov Alisher Bekmurodovich', year: 2004, org: 3, startup: 'DroneAgro',       desc: 'Qishloq xo\'jaligini monitoring qiluvchi dronlar',            status: 'Faol'     },
      { name: 'Sultonov Sanjar Muxtorovich',   year: 2005, org: 3, startup: 'FitArmy',         desc: 'Harbiy jismoniy tayyorgarlik uchun mobil ilova',              status: 'Faol'     },
      { name: 'Tursunova Zulfiya Anvarovna',   year: 2003, org: 3, startup: 'PatriotHub',      desc: 'Vatanparvarlik tadbirlarini tashkil etuvchi raqamli platforma', status: 'Boshlangan' },
      { name: 'Hasanov Eldor Jamshidovich',    year: 2006, org: 3, startup: 'TechDefense',     desc: 'Milliy xavfsizlik uchun kiberhimoya vositalari',              status: 'Rejalashtirilgan' },
    ];

    const stmt2 = `INSERT INTO youth (full_name, birth_year, organization_id, startup_name, startup_description, startup_status)
                   VALUES (?,?,?,?,?,?)`;
    youth.forEach(y => {
      db.run(stmt2, [y.name, y.year, y.org, y.startup, y.desc, y.status]);
    });
    console.log('✅ 12 youth records seeded.');
  }

  // ─── SEED: NEWS ───────────────────────────────────────────────────────────
  const newsCount = db.exec(`SELECT COUNT(*) as c FROM news`);
  if (!newsCount[0].values[0][0]) {
    const newsItems = [
      {
        title:      'Qamashi yoshlari uchun "Startup Maktabi" dasturi ishga tushirildi',
        title_ru:   'Запущена программа «Школа стартапов» для молодёжи Камаши',
        title_en:   '"Startup School" program launched for Qamashi youth',
        summary:    'Tuman hokimligi hamkorligida 50 nafar yosh tadbirkor zamonaviy biznes ko\'nikmalarini egallash imkoniyatini qo\'lga kiritdi.',
        summary_ru: 'При содействии районной администрации 50 молодых предпринимателей получили возможность освоить современные бизнес-навыки.',
        summary_en: 'With the support of district administration, 50 young entrepreneurs got the opportunity to acquire modern business skills.',
        content:    'Qamashi tumanida "Otaliqqa olingan yoshlar" dasturi doirasida "Startup Maktabi" loyihasi rasmiy ravishda o\'z faoliyatini boshladi. Uch oylik intensiv dastur davomida yoshlar biznes-rejalashtirish, marketing, raqamli texnologiyalar va moliyaviy savodxonlik bo\'yicha bilim oladilar. Dastur Milliy Gvardiya, IIB va Mudofaa vazirligi hamkorligida amalga oshirilmoqda.',
        content_ru: 'В рамках программы «Otaliqqa olingan yoshlar» в Камашинском районе официально начал работу проект «Школа стартапов». В ходе трёхмесячной интенсивной программы молодые люди будут получать знания в области бизнес-планирования, маркетинга, цифровых технологий и финансовой грамотности.',
        content_en: 'Within the "Youth under Tutelage" program in Qamashi district, the "Startup School" project has officially started. During the three-month intensive program, youth will gain knowledge in business planning, marketing, digital technologies, and financial literacy.',
        category:   'Yangilik',
        image_url:  ''
      },
      {
        title:      'Milliy Gvardiya yoshlari AgroTech loyihasida g\'olib bo\'ldi',
        title_ru:   'Молодёжь Национальной гвардии победила в проекте AgroTech',
        title_en:   'National Guard youth wins in AgroTech project',
        summary:    'Tuman miqyosidagi innovatsion g\'oyalar musobaqasida Milliy Gvardiya otaliqqa olgan yoshlari birinchi o\'rinni egalladi.',
        summary_ru: 'На районном конкурсе инновационных идей молодёжь, опекаемая Национальной гвардией, заняла первое место.',
        summary_en: 'In the district-level innovative ideas competition, youth under National Guard tutelage took first place.',
        content:    'O\'tkazilgan "InnoQamashi-2024" musobaqasida Milliy Gvardiya otaliqqa olgan yosh Abdullayev Jasurning "AgroTech UZ" loyihasi birinchi o\'rinni egalladi. Loyiha fermer xo\'jaliklari uchun aqlli sug\'orish tizimini taklif etib, suv tejash bo\'yicha 40% samaradorlikka erishishi ko\'rsatildi. G\'olib 10 million so\'mlik grant bilan taqdirlandi.',
        content_ru: 'На конкурсе «InnoQamashi-2024» проект «AgroTech UZ» молодого Жасура Абдуллаева, опекаемого Национальной гвардией, занял первое место. Проект предлагает систему умного орошения для фермерских хозяйств с эффективностью экономии воды 40%. Победитель был награждён грантом в размере 10 миллионов сум.',
        content_en: 'At the "InnoQamashi-2024" competition, "AgroTech UZ" project by Jasur Abdullayev, under National Guard tutelage, took first place. The project proposes a smart irrigation system for farms with 40% water-saving efficiency. The winner was awarded a grant of 10 million soums.',
        category:   'Yutuq',
        image_url:  ''
      },
      {
        title:      'Yoshlar bilan "Huquqiy Savodxonlik" seminari o\'tkazildi',
        title_ru:   'Проведён семинар «Правовая грамотность» для молодёжи',
        title_en:   '"Legal Literacy" seminar held for youth',
        summary:    'IIB tashkilotchiligi bilan o\'tkazilgan seminar 80 nafardan ortiq yoshni qamrab oldi va huquqiy bilimlarni oshirishda muhim qadam bo\'ldi.',
        summary_ru: 'Семинар, организованный ОВД, охватил более 80 молодых людей и стал важным шагом в повышении правовых знаний.',
        summary_en: 'The seminar organized by IAD covered more than 80 youth and was an important step in increasing legal knowledge.',
        content:    'Qamashi tumani Ichki Ishlar Bo\'limi tomonidan tashkil etilgan "Huquqiy Savodxonlik 2024" seminari muvaffaqiyatli yakunlandi. Tadbirda 80 nafardan ortiq otaliqqa olingan yosh ishtirok etdi. Seminar davomida jinoyat, fuqarolik va ma\'muriy huquq asoslari, yoshlarning huquq va majburiyatlari, kiber xavfsizlik mavzularida ma\'ruzalar o\'qildi.',
        content_ru: 'Семинар «Правовая грамотность 2024», организованный Отделом внутренних дел Камашинского района, успешно завершился. В мероприятии приняли участие более 80 опекаемых молодых людей. В ходе семинара были прочитаны лекции по основам уголовного, гражданского и административного права.',
        content_en: 'The "Legal Literacy 2024" seminar organized by the Internal Affairs Department of Qamashi district successfully concluded. More than 80 youth under tutelage participated in the event. During the seminar, lectures on criminal, civil, and administrative law basics were delivered.',
        category:   'Tadbir',
        image_url:  ''
      }
    ];

    const stmt3 = `INSERT INTO news
      (title, title_ru, title_en, summary, summary_ru, summary_en, content, content_ru, content_en, category, image_url)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`;
    newsItems.forEach(n => {
      db.run(stmt3, [n.title, n.title_ru, n.title_en,
                     n.summary, n.summary_ru, n.summary_en,
                     n.content, n.content_ru, n.content_en,
                     n.category, n.image_url]);
    });
    console.log('✅ 3 news items seeded.');
  }

  // ─── PERSIST TO FILE ──────────────────────────────────────────────────────
  const data = db.export();
  fs.writeFileSync(DB_PATH, JSON.stringify({ data: Array.from(data) }));
  db.close();
  console.log(`\n💾 Database saved → ${DB_PATH}`);
  console.log('🚀 Ready! Run: node server.js\n');
}

initDB().catch(err => {
  console.error('❌ Init failed:', err);
  process.exit(1);
});
