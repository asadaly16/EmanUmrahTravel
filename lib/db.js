// Content store. One JSON document holds all site content.
//  - Locally: data/db.json on disk.
//  - On Vercel (or anywhere the Redis env vars are set): Upstash Redis via its REST API,
//    gzipped under one key, so admin edits survive serverless restarts.
// Reads are synchronous from the in-memory copy; call `await db.ready()` at the start of
// each request (server middleware does this) and `await db.flush()` before responding
// after a write (also done automatically by the server middleware).
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const FILE = path.join(ROOT, 'data', 'db.json');
const SEED_FILE = path.join(ROOT, 'data', 'seed.json');

// Find storage credentials whatever prefix the Vercel integration used
// (e.g. KV_REST_API_URL, UPSTASH_REDIS_REST_URL, STORAGE_KV_REST_API_URL, REDIS_URL, KV_URL).
const env = process.env;
function findPair(urlRe, tokenFor) {
  for (const k of Object.keys(env)) {
    const m = k.match(urlRe);
    if (m && env[k] && /^https:/.test(env[k])) {
      const t = tokenFor(k);
      if (t && env[t]) return { url: env[k], token: env[t] };
    }
  }
  return null;
}
const rest = findPair(/^(.*)(KV_REST_API_URL|UPSTASH_REDIS_REST_URL)$/, (k) => k.replace(/URL$/, 'TOKEN'));
const tcpKey = Object.keys(env).find((k) => /(^|_)(REDIS_URL|KV_URL)$/.test(k) && /^rediss?:\/\//.test(env[k] || ''));
const KEY = env.REDIS_KEY || 'emanumrahtravel:db';
const mode = rest ? 'redis-rest' : tcpKey ? 'redis-tcp' : env.VERCEL ? 'memory' : 'file';
const useRedis = mode === 'redis-rest' || mode === 'redis-tcp';

let cache = null;
let version = null;
let pending = Promise.resolve();
let lastError = null;

let tcpClient = null;
async function redis(cmd) {
  if (mode === 'redis-rest') {
    const r = await fetch(rest.url, { method: 'POST', headers: { Authorization: `Bearer ${rest.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(cmd) });
    const j = await r.json();
    if (j.error) throw new Error('Redis: ' + j.error);
    return j.result;
  }
  if (!tcpClient) {
    const { createClient } = require('redis');
    tcpClient = createClient({ url: env[tcpKey] });
    tcpClient.on('error', (e) => { lastError = e.message; });
    await tcpClient.connect();
  }
  return tcpClient.sendCommand(cmd.map(String));
}

function initialContent() {
  if (fs.existsSync(SEED_FILE)) return JSON.parse(fs.readFileSync(SEED_FILE, 'utf8'));
  return require('../scripts/seed').build();
}

async function ready() {
  if (mode === 'memory') {
    // Vercel without a database: site works, but admin changes are not kept.
    if (!cache) cache = initialContent();
    return;
  }
  if (!useRedis) {
    if (!cache) {
      if (!fs.existsSync(FILE)) {
        fs.mkdirSync(path.dirname(FILE), { recursive: true });
        fs.writeFileSync(FILE, JSON.stringify(initialContent(), null, 2));
      }
      cache = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    }
    return;
  }
  await pending;
  // cheap version check so warm instances only re-download when content changed
  const v = await redis(['GET', KEY + ':v']);
  if (cache && v === version) return;
  const blob = await redis(['GET', KEY]);
  if (blob) {
    cache = JSON.parse(zlib.gunzipSync(Buffer.from(blob, 'base64')).toString('utf8'));
    version = v;
  } else {
    cache = initialContent();
    await persist();
  }
}

async function persist() {
  if (mode === 'memory') return;
  if (!useRedis) {
    const tmp = FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(cache, null, 2));
    fs.renameSync(tmp, FILE);
    return;
  }
  const v = Date.now().toString(36) + crypto.randomBytes(3).toString('hex');
  await redis(['SET', KEY, zlib.gzipSync(JSON.stringify(cache)).toString('base64')]);
  await redis(['SET', KEY + ':v', v]);
  version = v;
}

function load() {
  if (!cache) throw new Error('db.ready() was not awaited');
  return cache;
}
function save() {
  pending = pending.then(persist).catch((e) => { lastError = e.message; console.error('Save failed:', e); });
}
const flush = () => pending;
const uid = () => crypto.randomBytes(6).toString('hex');

function all(col) {
  const db = load();
  if (!db[col]) db[col] = [];
  return db[col];
}
const get = (col, id) => all(col).find((r) => r.id === id);
const findBy = (col, key, val) => all(col).find((r) => r[key] === val);

function insert(col, obj) {
  const rec = { id: uid(), createdAt: new Date().toISOString(), ...obj };
  all(col).push(rec);
  save();
  return rec;
}
function update(col, id, obj) {
  const rec = get(col, id);
  if (!rec) return null;
  Object.assign(rec, obj, { updatedAt: new Date().toISOString() });
  save();
  return rec;
}
function remove(col, id) {
  const list = all(col);
  const i = list.findIndex((r) => r.id === id);
  if (i >= 0) { list.splice(i, 1); save(); }
}
const settings = () => load().settings || {};
function setSettings(obj) {
  load().settings = { ...settings(), ...obj };
  save();
}
const getMeta = (k) => (load().meta || {})[k];
function setMeta(k, v) {
  const db = load();
  db.meta = db.meta || {};
  db.meta[k] = v;
  save();
}
const snapshot = () => JSON.stringify(load(), null, 2);

const status = () => ({ storage: mode, lastError });

module.exports = { FILE, useRedis, mode, status, ready, flush, all, get, findBy, insert, update, remove, settings, setSettings, getMeta, setMeta, snapshot, uid };
