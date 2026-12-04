const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const strip = (html) => String(html || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const trunc = (s, n) => (s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s);
const money = (n) => (n || n === 0 ? 'CA$' + Number(n).toLocaleString('en-CA', { maximumFractionDigits: 0 }) : '');
const lines = (v) => (Array.isArray(v) ? v : String(v || '').split(/\r?\n/)).map((x) => String(x).trim()).filter(Boolean);
const slugify = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

function sortBy(list, key) {
  const desc = key && key.startsWith('-');
  const k = desc ? key.slice(1) : key;
  return [...list].sort((a, b) => {
    const x = a[k], y = b[k];
    const nx = Number(x), ny = Number(y);
    const r = !isNaN(nx) && !isNaN(ny) && x !== '' && y !== '' ? nx - ny : String(x ?? '').localeCompare(String(y ?? ''));
    return desc ? -r : r;
  });
}

function menuTree(items) {
  const sorted = sortBy(items, 'sort');
  const top = sorted.filter((i) => !i.parent).map((i) => ({ ...i, children: [] }));
  for (const i of sorted.filter((x) => x.parent)) {
    const p = top.find((t) => t.label === i.parent);
    if (p) p.children.push(i);
  }
  return top;
}

const wa = (s, text) => `https://wa.me/${String(s.whatsapp || '').replace(/\D/g, '')}${text ? '?text=' + encodeURIComponent(text) : ''}`;
const tel = (s) => 'tel:+' + String(s.whatsapp || s.phone || '').replace(/\D/g, '');

function pkgUrl(p) { return '/packages/' + p.slug; }
function pkgDuration(p) { return p.nights ? `${p.nights} ${p.durationUnit || 'Nights'}` : ''; }
const CAT = { umrah: 'Umrah', group: 'Group Tour', ramadan: 'Ramadan Umrah', hajj: 'Hajj', holiday: 'Umrah + Holiday' };
const catLabel = (c) => CAT[c] || 'Umrah';

module.exports = { esc, strip, trunc, money, lines, slugify, sortBy, menuTree, wa, tel, pkgUrl, pkgDuration, catLabel, year: () => new Date().getFullYear() };
