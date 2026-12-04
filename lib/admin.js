const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const db = require('./db');
const h = require('./helpers');
const storage = require('./storage');
const { collections, settingsFields } = require('./schema');

const router = express.Router();
const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: storage.MAX_BYTES, files: 20 },
  fileFilter: (req, file, cb) => cb(null, /^image\/(jpeg|png|webp|gif|svg\+xml|avif)$/.test(file.mimetype)),
});

router.use((req, res, next) => {
  res.set('X-Robots-Tag', 'noindex, nofollow');
  res.set('Cache-Control', 'no-store');
  if (!req.session.csrf) req.session.csrf = crypto.randomBytes(16).toString('hex');
  res.locals.csrf = req.session.csrf;
  res.locals.user = req.session.user;
  res.locals.collections = collections;
  res.locals.refData = (c) => db.all(c);
  res.locals.storageWarning = db.mode === 'memory'
    ? 'Database not connected: changes you make here will be LOST. In Vercel → Storage, connect "Upstash for Redis" to this project, then redeploy.'
    : (db.status().lastError ? 'Last save failed: ' + db.status().lastError : null);
  res.locals.path = req.path;
  res.locals.flash = req.session.flash; delete req.session.flash;
  res.locals.newInquiries = db.all('inquiries').filter((i) => i.status === 'new').length;
  next();
});
const flash = (req, msg) => { req.session.flash = msg; };
const checkCsrf = (req, res, next) => (req.body && req.body._csrf === req.session.csrf ? next() : res.status(403).send('Session expired — go back, refresh and try again.'));
const auth = (req, res, next) => (req.session.user ? next() : res.redirect('/admin/login'));

// ---------- auth ----------
const attempts = new Map();
router.get('/login', (req, res) => res.render('admin/login', { error: null }));
router.post('/login', checkCsrf, (req, res) => {
  const key = req.ip; const a = attempts.get(key) || { n: 0, t: Date.now() };
  if (Date.now() - a.t > 15 * 60e3) { a.n = 0; a.t = Date.now(); }
  if (a.n >= 8) return res.render('admin/login', { error: 'Too many attempts. Try again in 15 minutes.' });
  const u = db.findBy('users', 'username', String(req.body.username || '').trim());
  if (u && bcrypt.compareSync(String(req.body.password || ''), u.hash)) {
    attempts.delete(key);
    req.session.user = { id: u.id, username: u.username };
    req.session.csrf = crypto.randomBytes(16).toString('hex');
    return res.redirect('/admin');
  }
  a.n++; attempts.set(key, a);
  res.render('admin/login', { error: 'Wrong username or password.' });
});
router.post('/logout', checkCsrf, (req, res) => { req.session = null; res.redirect('/admin/login'); });

router.use(auth);

// ---------- dashboard ----------
router.get('/', (req, res) => {
  const p = db.all('packages');
  res.render('admin/dashboard', {
    stats: {
      packages: p.length, published: p.filter((x) => x.status === 'published').length, drafts: p.filter((x) => x.status === 'draft'),
      inquiries: db.all('inquiries').length, posts: db.all('posts').length, testimonials: db.all('testimonials').length,
    },
    latest: h.sortBy(db.all('inquiries'), '-createdAt').slice(0, 8),
  });
});

// ---------- settings ----------
router.get('/settings', (req, res) => res.render('admin/form', { title: 'Site settings', fields: settingsFields, rec: db.settings(), action: '/admin/settings', back: '/admin' }));
router.post('/settings', upload.any(), checkCsrf, ah(async (req, res) => {
  db.setSettings(await readForm(settingsFields, req, db.settings()));
  flash(req, 'Settings saved.');
  res.redirect('/admin/settings');
}));

// ---------- account ----------
router.get('/account', (req, res) => res.render('admin/account', { error: null }));
router.post('/account', checkCsrf, (req, res) => {
  const u = db.get('users', req.session.user.id);
  const { current, password, password2, username } = req.body;
  if (!bcrypt.compareSync(String(current || ''), u.hash)) return res.render('admin/account', { error: 'Current password is wrong.' });
  const upd = {};
  if (username && username.trim()) upd.username = username.trim();
  if (password) {
    if (password.length < 8 || password !== password2) return res.render('admin/account', { error: 'New passwords must match and be at least 8 characters.' });
    upd.hash = bcrypt.hashSync(password, 10);
  }
  db.update('users', u.id, upd);
  req.session.user.username = upd.username || u.username;
  const first = path.join(__dirname, '..', 'data', 'FIRST-LOGIN.txt');
  try { if (upd.hash && fs.existsSync(first)) fs.unlinkSync(first); } catch {}
  flash(req, 'Account updated.');
  res.redirect('/admin/account');
});

// ---------- backup ----------
router.get('/backup', (req, res) => {
  res.attachment(`emanumrahtravel-backup-${new Date().toISOString().slice(0, 10)}.json`);
  res.type('application/json').send(db.snapshot());
});

// ---------- generic collections ----------
async function readForm(fields, req, prev = {}) {
  const b = req.body; const out = {};
  const files = Object.fromEntries((req.files || []).map((f) => [f.fieldname, f]));
  for (const f of fields) {
    const v = b[f.name];
    switch (f.type) {
      case 'checkbox': out[f.name] = v === 'on'; break;
      case 'number': out[f.name] = v === '' || v == null ? '' : Number(v); break;
      case 'lines': out[f.name] = h.lines(v); break;
      case 'image':
        if (files[f.name]) out[f.name] = await storage.save(files[f.name]);
        else if (b[f.name + '__remove']) out[f.name] = '';
        else out[f.name] = b[f.name + '__url'] ?? prev[f.name] ?? '';
        break;
      default: out[f.name] = v == null ? '' : String(v).trim();
    }
  }
  return out;
}

router.param('col', (req, res, next, col) => {
  if (!collections[col]) return res.status(404).send('Unknown section');
  req.col = col; req.def = collections[col]; next();
});

router.get('/c/:col', (req, res) => {
  const def = req.def; const q = String(req.query.q || '').toLowerCase();
  let list = db.all(req.col);
  if (q) list = list.filter((r) => JSON.stringify(r).toLowerCase().includes(q));
  if (req.query.status) list = list.filter((r) => r.status === req.query.status);
  list = h.sortBy(list, req.query.sort || def.sortBy);
  res.render('admin/list', { col: req.col, def, list, q: req.query.q || '', status: req.query.status || '' });
});
router.get('/c/:col/new', (req, res, next) => {
  if (req.def.noCreate) return next();
  const rec = req.query.copy ? { ...db.get(req.col, req.query.copy), id: undefined, slug: '', title: (db.get(req.col, req.query.copy) || {}).title + ' (copy)' } : { status: 'published' };
  res.render('admin/form', { title: 'New ' + req.def.singular, fields: req.def.fields, rec, action: `/admin/c/${req.col}/new`, back: `/admin/c/${req.col}` });
});
router.get('/c/:col/:id', (req, res, next) => {
  const rec = db.get(req.col, req.params.id);
  if (!rec) return next();
  if (req.col === 'inquiries' && rec.status === 'new') db.update('inquiries', rec.id, { status: 'contacted' });
  res.render('admin/form', { title: 'Edit ' + req.def.singular, fields: req.def.fields, rec, action: `/admin/c/${req.col}/${rec.id}`, back: `/admin/c/${req.col}`, col: req.col });
});

function uniqueSlug(col, data, id) {
  const f = collections[col].fields.find((x) => x.type === 'slug');
  if (!f) return;
  let base = h.slugify(data.slug || data.title || data.name || 'item') || 'item';
  let s = base; let n = 2;
  while (db.all(col).some((r) => r.slug === s && r.id !== id)) s = `${base}-${n++}`;
  data.slug = s;
}

router.post('/c/:col/new', upload.any(), checkCsrf, ah(async (req, res) => {
  const data = await readForm(req.def.fields, req);
  uniqueSlug(req.col, data);
  const rec = db.insert(req.col, data);
  flash(req, `${req.def.singular} created.`);
  res.redirect(`/admin/c/${req.col}/${rec.id}`);
}));
router.post('/c/:col/bulk', checkCsrf, (req, res) => {
  const ids = [].concat(req.body.ids || []);
  for (const id of ids) {
    if (req.body.action === 'delete') db.remove(req.col, id);
    else if (['published', 'draft'].includes(req.body.action)) db.update(req.col, id, { status: req.body.action });
    else if (req.body.action === 'feature') db.update(req.col, id, { featured: true });
    else if (req.body.action === 'unfeature') db.update(req.col, id, { featured: false });
  }
  flash(req, `${ids.length} item(s) updated.`);
  res.redirect('back');
});
router.post('/c/:col/:id', upload.any(), checkCsrf, ah(async (req, res, next) => {
  const prev = db.get(req.col, req.params.id);
  if (!prev) return next();
  const data = await readForm(req.def.fields, req, prev);
  uniqueSlug(req.col, data, prev.id);
  db.update(req.col, prev.id, data);
  flash(req, 'Saved.');
  res.redirect(`/admin/c/${req.col}/${prev.id}`);
}));
router.post('/c/:col/:id/delete', checkCsrf, (req, res) => {
  db.remove(req.col, req.params.id);
  flash(req, 'Deleted.');
  res.redirect(`/admin/c/${req.col}`);
});

// ---------- media library ----------
router.get('/media', ah(async (req, res) => res.render('admin/media', { files: await storage.list(), maxMb: Math.round(storage.MAX_BYTES / 1048576) })));
router.post('/media', upload.array('files', 20), checkCsrf, ah(async (req, res) => {
  for (const f of req.files || []) await storage.save(f);
  flash(req, `${(req.files || []).length} file(s) uploaded.`);
  res.redirect('/admin/media');
}));
router.post('/media/delete', checkCsrf, ah(async (req, res) => {
  await storage.remove(String(req.body.url || req.body.name || ''));
  flash(req, 'File deleted.');
  res.redirect('/admin/media');
}));

module.exports = router;
