// Image storage: Vercel Blob when BLOB_READ_WRITE_TOKEN is set, otherwise public/uploads on disk.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const UPLOADS = path.join(__dirname, '..', 'public', 'uploads');
const blobKey = Object.keys(process.env).find((k) => /(^|_)BLOB_READ_WRITE_TOKEN$/.test(k) && process.env[k]);
const token = blobKey ? process.env[blobKey] : null;
const useBlob = !!token;
const blob = useBlob ? require('@vercel/blob') : null;

const safeName = (orig) => Date.now() + '-' + crypto.randomBytes(3).toString('hex') + path.extname(orig || '').toLowerCase().replace(/[^.a-z0-9]/g, '');

async function save(file) {
  if (!canUpload) throw Object.assign(new Error('Image uploads need Vercel Blob. Connect a Blob store in Vercel → Storage, then redeploy.'), { status: 400 });
  const name = safeName(file.originalname);
  if (useBlob) {
    const r = await blob.put('uploads/' + name, file.buffer, { access: 'public', contentType: file.mimetype, addRandomSuffix: false, token });
    return r.url;
  }
  fs.mkdirSync(UPLOADS, { recursive: true });
  fs.writeFileSync(path.join(UPLOADS, name), file.buffer);
  return '/uploads/' + name;
}

async function list() {
  if (!canUpload) return [];
  if (useBlob) {
    const out = []; let cursor;
    do {
      const r = await blob.list({ prefix: 'uploads/', cursor, limit: 1000, token });
      out.push(...r.blobs.map((b) => ({ name: b.pathname, url: b.url, size: b.size, at: b.uploadedAt })));
      cursor = r.hasMore ? r.cursor : null;
    } while (cursor);
    return out.sort((a, b) => new Date(b.at) - new Date(a.at));
  }
  if (!fs.existsSync(UPLOADS)) return [];
  return fs.readdirSync(UPLOADS).filter((f) => !f.startsWith('.'))
    .map((f) => ({ name: f, url: '/uploads/' + f, size: fs.statSync(path.join(UPLOADS, f)).size })).reverse();
}

async function remove(item) {
  if (useBlob) {
    if (/^https:\/\/[a-z0-9.-]+\.blob\.vercel-storage\.com\//i.test(item)) await blob.del(item, { token });
    return;
  }
  const p = path.join(UPLOADS, path.basename(String(item)));
  if (fs.existsSync(p)) fs.unlinkSync(p);
}

// Vercel functions accept request bodies up to ~4.5 MB
const MAX_BYTES = process.env.VERCEL ? 4 * 1024 * 1024 : 8 * 1024 * 1024;

// On Vercel without Blob there is nowhere to keep uploads
const canUpload = useBlob || !process.env.VERCEL;

module.exports = { save, list, remove, useBlob, canUpload, MAX_BYTES };
