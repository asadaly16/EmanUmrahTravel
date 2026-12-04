// The Express app. Used by local.js (your computer) and api/index.js (Vercel).
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const cookieSession = require('cookie-session');
const compression = require('compression');
const bcrypt = require('bcryptjs');

const db = require('./db');
const helpers = require('./helpers');

const ROOT = path.join(__dirname, '..');
const app = express();

app.set('view engine', 'ejs');
app.set('views', path.join(ROOT, 'views'));
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(compression());
app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'SAMEORIGIN', 'Referrer-Policy': 'strict-origin-when-cross-origin' });
  next();
});
app.use(express.static(path.join(ROOT, 'public'), { maxAge: '7d' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));

// Health check: shows which storage is in use (no secrets). Open /healthz after deploying.
app.get('/healthz', async (req, res) => {
  const storage = require('./storage');
  const out = { ok: true, ...db.status(), images: storage.useBlob ? 'vercel-blob' : storage.canUpload ? 'disk' : 'none', adminPasswordSet: !!process.env.ADMIN_PASSWORD, sessionSecretSet: !!process.env.SESSION_SECRET };
  try { await db.ready(); out.packages = db.all('packages').length; out.adminUsers = db.all('users').length; }
  catch (e) { out.ok = false; out.error = e.message; }
  res.set('Cache-Control', 'no-store').json(out);
});

// Load content, make sure an admin exists, then wait for any writes before responding.
let firstRunNote = null;
app.use(async (req, res, next) => {
  try {
    await db.ready();
    if (!db.all('users').length) {
      const pass = process.env.ADMIN_PASSWORD || (process.env.VERCEL ? null : crypto.randomBytes(6).toString('base64url'));
      if (pass) {
        db.insert('users', { username: process.env.ADMIN_USERNAME || 'admin', hash: bcrypt.hashSync(pass, 10) });
        if (!process.env.ADMIN_PASSWORD) {
          firstRunNote = `Admin login → username: admin   password: ${pass}\n(Change it in Admin → Account.)\n`;
          try { fs.writeFileSync(path.join(ROOT, 'data', 'FIRST-LOGIN.txt'), firstRunNote); } catch {}
          console.log('\n' + firstRunNote);
        }
      }
    }
    if (!db.getMeta('sessionSecret')) db.setMeta('sessionSecret', crypto.randomBytes(32).toString('hex'));
    await db.flush();
    // every response waits until content writes are stored
    const wrap = (fn) => function (...args) { db.flush().then(() => fn.apply(this, args), (e) => next(e)); };
    res.redirect = wrap(res.redirect);
    res.render = wrap(res.render);
    next();
  } catch (e) { next(e); }
});

let sessionMw = null;
app.use((req, res, next) => {
  if (!sessionMw) {
    sessionMw = cookieSession({
      name: 'eut.sid', keys: [process.env.SESSION_SECRET || db.getMeta('sessionSecret')],
      httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' || !!process.env.VERCEL, maxAge: 1000 * 60 * 60 * 8,
    });
  }
  sessionMw(req, res, next);
});

// Shared template data
app.use((req, res, next) => {
  const s = db.settings();
  res.locals.s = s;
  res.locals.h = helpers;
  res.locals.path = req.path;
  res.locals.menu = helpers.menuTree(db.all('menu'));
  res.locals.footerPages = db.all('pages').filter((p) => p.status === 'published' && p.showInFooter);
  res.locals.cities = helpers.sortBy(db.all('cities').filter((c) => c.status === 'published'), 'sort');
  res.locals.seo = { title: s.homeSeoTitle, description: s.homeSeoDescription, canonical: (s.siteUrl || '') + req.path, image: s.ogImage, jsonld: [] };
  next();
});

app.use('/admin', require('./admin'));
app.use('/', require('./site'));

app.use((req, res) => res.status(404).render('404', { seo: { ...res.locals.seo, title: 'Page not found | ' + res.locals.s.siteName, noindex: true } }));
app.use((err, req, res, next) => {
  if (err.status === 400) return res.status(400).send(err.message);
  if (err.code === 'LIMIT_FILE_SIZE') return res.status(413).send('That image is too large. Please compress it (under 4 MB) and try again.');
  console.error(err);
  res.status(500).send('Something went wrong. Please try again.');
});

module.exports = app;
