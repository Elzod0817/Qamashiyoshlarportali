/**
 * server.js — Qamashi Youth Portal Backend
 * Express + sql.js (pure-JS SQLite) + bcryptjs + session auth
 */

'use strict';

const express      = require('express');
const bcrypt       = require('bcryptjs');
const path         = require('path');
const fs           = require('fs');
const { v4: uuid } = require('uuid');
const multer       = require('multer');
const initSqlJs    = require('sql.js');

const app  = express();
const PORT = process.env.PORT || 3000;
const DB_PATH = path.join(__dirname, 'portal.db.json');

// ─── MULTER (image uploads) ────────────────────────────────────────────────
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, path.join(__dirname, 'public/uploads')),
  filename:    (req, file, cb) => cb(null, `${Date.now()}-${file.originalname.replace(/\s+/g, '_')}`)
});
const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (/^image\/(jpeg|png|webp|gif)$/.test(file.mimetype)) cb(null, true);
    else cb(new Error('Only image files allowed'));
  }
});

// ─── MIDDLEWARE ────────────────────────────────────────────────────────────
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use('/uploads', express.static(path.join(__dirname, 'public/uploads')));
app.use(express.static(path.join(__dirname, 'public')));

// ─── DB HELPERS ───────────────────────────────────────────────────────────
let SQL, db;

function loadDB() {
  if (!fs.existsSync(DB_PATH)) {
    console.error('❌ Database not found. Run: node init_db.js');
    process.exit(1);
  }
  const raw = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
  db = new SQL.Database(Buffer.from(raw.data));
}

function saveDB() {
  const data = db.export();
  fs.writeFileSync(DB_PATH, JSON.stringify({ data: Array.from(data) }));
}

/** Run a SELECT and return array of plain objects */
function query(sql, params = []) {
  const res = db.exec(sql, params);
  if (!res.length) return [];
  const { columns, values } = res[0];
  return values.map(row => {
    const obj = {};
    columns.forEach((col, i) => obj[col] = row[i]);
    return obj;
  });
}

/** Run INSERT/UPDATE/DELETE */
function run(sql, params = []) {
  db.run(sql, params);
  saveDB();
}

// ─── AUTH HELPERS ─────────────────────────────────────────────────────────
const SESSION_TTL_MS = 4 * 60 * 60 * 1000; // 4 hours

function createSession(adminId) {
  const token = uuid();
  const expires = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  run(`INSERT INTO sessions (token, admin_id, expires_at) VALUES (?,?,?)`,
      [token, adminId, expires]);
  return token;
}

function validateToken(req, res, next) {
  const token = req.headers['x-auth-token'];
  if (!token) return res.status(401).json({ error: 'Unauthorized' });

  const sessions = query(
    `SELECT s.admin_id, s.expires_at FROM sessions s WHERE s.token = ?`, [token]
  );
  if (!sessions.length) return res.status(401).json({ error: 'Invalid session' });

  const session = sessions[0];
  if (new Date(session.expires_at) < new Date()) {
    run(`DELETE FROM sessions WHERE token = ?`, [token]);
    return res.status(401).json({ error: 'Session expired' });
  }
  req.adminId = session.admin_id;
  next();
}

// ─── ROUTES ───────────────────────────────────────────────────────────────

// ── Auth ──────────────────────────────────────────────────────────────────
app.post('/api/login', (req, res) => {
  const { username, password } = req.body;
  if (!username || !password)
    return res.status(400).json({ error: 'Username and password required' });

  const admins = query(`SELECT * FROM admins WHERE username = ?`, [username]);
  if (!admins.length)
    return res.status(401).json({ error: 'Invalid credentials' });

  const admin = admins[0];
  const valid = bcrypt.compareSync(password, admin.password_hash);
  if (!valid)
    return res.status(401).json({ error: 'Invalid credentials' });

  const token = createSession(admin.id);
  res.json({ success: true, token });
});

app.post('/api/logout', validateToken, (req, res) => {
  const token = req.headers['x-auth-token'];
  run(`DELETE FROM sessions WHERE token = ?`, [token]);
  res.json({ success: true });
});

app.get('/api/auth/check', validateToken, (req, res) => {
  res.json({ authenticated: true });
});

// ── Organizations ─────────────────────────────────────────────────────────
app.get('/api/organizations', (req, res) => {
  const orgs = query(`SELECT * FROM organizations ORDER BY id`);
  res.json(orgs);
});

app.get('/api/organizations/:id', (req, res) => {
  const orgs = query(`SELECT * FROM organizations WHERE id = ?`, [req.params.id]);
  if (!orgs.length) return res.status(404).json({ error: 'Not found' });
  res.json(orgs[0]);
});

app.post('/api/organizations', validateToken, (req, res) => {
  const { name, name_ru, name_en, short_name, description, desc_ru, desc_en,
          icon, phone, address, telegram } = req.body;
  if (!name || !short_name) return res.status(400).json({ error: 'name and short_name required' });

  run(`INSERT INTO organizations
       (name, name_ru, name_en, short_name, description, desc_ru, desc_en, icon, phone, address, telegram)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    [name, name_ru||name, name_en||name, short_name,
     description||'', desc_ru||'', desc_en||'',
     icon||'🏛️', phone||'', address||'', telegram||'']);

  const newOrgs = query(`SELECT * FROM organizations ORDER BY id DESC LIMIT 1`);
  res.status(201).json(newOrgs[0]);
});

app.put('/api/organizations/:id', validateToken, (req, res) => {
  const { name, name_ru, name_en, short_name, description, desc_ru, desc_en,
          icon, phone, address, telegram } = req.body;
  const existing = query(`SELECT id FROM organizations WHERE id = ?`, [req.params.id]);
  if (!existing.length) return res.status(404).json({ error: 'Not found' });

  run(`UPDATE organizations SET
       name=?, name_ru=?, name_en=?, short_name=?, description=?, desc_ru=?, desc_en=?,
       icon=?, phone=?, address=?, telegram=?
       WHERE id=?`,
    [name, name_ru||name, name_en||name, short_name,
     description||'', desc_ru||'', desc_en||'',
     icon||'🏛️', phone||'', address||'', telegram||'', req.params.id]);

  res.json({ success: true });
});

app.delete('/api/organizations/:id', validateToken, (req, res) => {
  const existing = query(`SELECT id FROM organizations WHERE id = ?`, [req.params.id]);
  if (!existing.length) return res.status(404).json({ error: 'Not found' });
  run(`DELETE FROM organizations WHERE id = ?`, [req.params.id]);
  res.json({ success: true });
});

// ── Youth ─────────────────────────────────────────────────────────────────
app.get('/api/youth', (req, res) => {
  const { org_id } = req.query;
  let sql = `SELECT y.*, o.name as org_name, o.name_ru as org_name_ru, o.name_en as org_name_en
             FROM youth y LEFT JOIN organizations o ON y.organization_id = o.id`;
  const params = [];
  if (org_id) { sql += ` WHERE y.organization_id = ?`; params.push(org_id); }
  sql += ` ORDER BY y.id`;
  res.json(query(sql, params));
});

app.get('/api/youth/:id', (req, res) => {
  const rows = query(
    `SELECT y.*, o.name as org_name FROM youth y
     LEFT JOIN organizations o ON y.organization_id = o.id
     WHERE y.id = ?`, [req.params.id]
  );
  if (!rows.length) return res.status(404).json({ error: 'Not found' });
  res.json(rows[0]);
});

app.post('/api/youth', validateToken, (req, res) => {
  const { full_name, birth_year, organization_id,
          startup_name, startup_description, startup_status } = req.body;
  if (!full_name || !birth_year || !organization_id)
    return res.status(400).json({ error: 'full_name, birth_year, organization_id required' });

  const orgExists = query(`SELECT id FROM organizations WHERE id = ?`, [organization_id]);
  if (!orgExists.length) return res.status(400).json({ error: 'Organization not found' });

  run(`INSERT INTO youth (full_name, birth_year, organization_id, startup_name, startup_description, startup_status)
       VALUES (?,?,?,?,?,?)`,
    [full_name, birth_year, organization_id,
     startup_name||'', startup_description||'', startup_status||'Faol']);

  const rows = query(`SELECT * FROM youth ORDER BY id DESC LIMIT 1`);
  res.status(201).json(rows[0]);
});

app.put('/api/youth/:id', validateToken, (req, res) => {
  const { full_name, birth_year, organization_id,
          startup_name, startup_description, startup_status } = req.body;
  const existing = query(`SELECT id FROM youth WHERE id = ?`, [req.params.id]);
  if (!existing.length) return res.status(404).json({ error: 'Not found' });

  run(`UPDATE youth SET full_name=?, birth_year=?, organization_id=?,
       startup_name=?, startup_description=?, startup_status=? WHERE id=?`,
    [full_name, birth_year, organization_id,
     startup_name||'', startup_description||'', startup_status||'Faol', req.params.id]);

  res.json({ success: true });
});

app.delete('/api/youth/:id', validateToken, (req, res) => {
  const existing = query(`SELECT id FROM youth WHERE id = ?`, [req.params.id]);
  if (!existing.length) return res.status(404).json({ error: 'Not found' });
  run(`DELETE FROM youth WHERE id = ?`, [req.params.id]);
  res.json({ success: true });
});

// ── News ──────────────────────────────────────────────────────────────────
app.get('/api/news', (req, res) => {
  const rows = query(`SELECT * FROM news WHERE published = 1 ORDER BY created_at DESC`);
  res.json(rows);
});

app.get('/api/news/all', validateToken, (req, res) => {
  const rows = query(`SELECT * FROM news ORDER BY created_at DESC`);
  res.json(rows);
});

app.get('/api/news/:id', (req, res) => {
  const rows = query(`SELECT * FROM news WHERE id = ?`, [req.params.id]);
  if (!rows.length) return res.status(404).json({ error: 'Not found' });
  res.json(rows[0]);
});

app.post('/api/news', validateToken, upload.single('image'), (req, res) => {
  const { title, title_ru, title_en, summary, summary_ru, summary_en,
          content, content_ru, content_en, category, published } = req.body;
  if (!title || !summary || !content)
    return res.status(400).json({ error: 'title, summary, content required' });

  const image_url = req.file ? `/uploads/${req.file.filename}` : '';

  run(`INSERT INTO news (title, title_ru, title_en, summary, summary_ru, summary_en,
       content, content_ru, content_en, image_url, category, published)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    [title, title_ru||title, title_en||title,
     summary, summary_ru||summary, summary_en||summary,
     content, content_ru||content, content_en||content,
     image_url, category||'Yangilik', published !== undefined ? +published : 1]);

  const rows = query(`SELECT * FROM news ORDER BY id DESC LIMIT 1`);
  res.status(201).json(rows[0]);
});

app.put('/api/news/:id', validateToken, upload.single('image'), (req, res) => {
  const existing = query(`SELECT * FROM news WHERE id = ?`, [req.params.id]);
  if (!existing.length) return res.status(404).json({ error: 'Not found' });

  const { title, title_ru, title_en, summary, summary_ru, summary_en,
          content, content_ru, content_en, category, published } = req.body;
  const image_url = req.file ? `/uploads/${req.file.filename}` : existing[0].image_url;

  run(`UPDATE news SET title=?, title_ru=?, title_en=?, summary=?, summary_ru=?, summary_en=?,
       content=?, content_ru=?, content_en=?, image_url=?, category=?, published=? WHERE id=?`,
    [title, title_ru||title, title_en||title,
     summary, summary_ru||summary, summary_en||summary,
     content, content_ru||content, content_en||content,
     image_url, category||'Yangilik',
     published !== undefined ? +published : existing[0].published,
     req.params.id]);

  res.json({ success: true });
});

app.delete('/api/news/:id', validateToken, (req, res) => {
  const existing = query(`SELECT id FROM news WHERE id = ?`, [req.params.id]);
  if (!existing.length) return res.status(404).json({ error: 'Not found' });
  run(`DELETE FROM news WHERE id = ?`, [req.params.id]);
  res.json({ success: true });
});

// ── Image Upload (standalone) ─────────────────────────────────────────────
app.post('/api/upload', validateToken, upload.single('image'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
  res.json({ url: `/uploads/${req.file.filename}` });
});

// ── Stats (admin dashboard) ───────────────────────────────────────────────
app.get('/api/stats', validateToken, (req, res) => {
  const orgs    = query(`SELECT COUNT(*) as c FROM organizations`)[0].c;
  const youth   = query(`SELECT COUNT(*) as c FROM youth`)[0].c;
  const news    = query(`SELECT COUNT(*) as c FROM news`)[0].c;
  const startups = query(`SELECT COUNT(*) as c FROM youth WHERE startup_name != ''`)[0].c;
  res.json({ organizations: orgs, youth, news, startups });
});

// ── Serve frontend ────────────────────────────────────────────────────────
app.get('/{*splat}', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ─── BOOT ─────────────────────────────────────────────────────────────────
initSqlJs().then(SqlLib => {
  SQL = SqlLib;
  loadDB();
  // Clean expired sessions on boot
  run(`DELETE FROM sessions WHERE expires_at < datetime('now')`);

  app.listen(PORT, () => {
    console.log(`\n🚀 Qamashi Youth Portal running at http://localhost:${PORT}`);
    console.log(`🔐 Admin: Alt+A (desktop) or tap logo ×5 (mobile)\n`);
  });
}).catch(err => {
  console.error('❌ Failed to init sql.js:', err);
  process.exit(1);
});
