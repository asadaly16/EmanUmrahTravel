const express = require('express');
const db = require('./db');
const h = require('./helpers');
const { MONTHS } = require('./schema');

const router = express.Router();
const pub = (col) => db.all(col).filter((x) => x.status === 'published');

// ---------- SEO helpers ----------
function orgLD(s) {
  return {
    '@context': 'https://schema.org', '@type': 'TravelAgency', '@id': s.siteUrl + '/#org',
    name: s.siteName, url: s.siteUrl, logo: s.siteUrl + s.logo, image: s.siteUrl + (s.ogImage || s.logo),
    telephone: '+' + String(s.whatsapp || '').replace(/\D/g, ''), email: s.email || undefined,
    address: { '@type': 'PostalAddress', addressLocality: 'Toronto', addressRegion: 'ON', addressCountry: 'CA', streetAddress: s.address || undefined },
    areaServed: { '@type': 'Country', name: 'Canada' }, priceRange: '$$',
    sameAs: [s.instagram, s.facebook, s.trustpilot, s.google].filter(Boolean),
  };
}
const crumbsLD = (s, list) => ({
  '@context': 'https://schema.org', '@type': 'BreadcrumbList',
  itemListElement: list.map(([name, url], i) => ({ '@type': 'ListItem', position: i + 1, name, item: s.siteUrl + url })),
});
const faqLD = (faqs) => faqs.length && ({
  '@context': 'https://schema.org', '@type': 'FAQPage',
  mainEntity: faqs.map((f) => ({ '@type': 'Question', name: f.question, acceptedAnswer: { '@type': 'Answer', text: h.strip(f.answer) } })),
});
function productLD(s, p) {
  return {
    '@context': 'https://schema.org', '@type': ['Product', 'TouristTrip'], name: p.title,
    description: h.strip(p.summary || p.description), image: s.siteUrl + (p.image || s.ogImage || s.logo),
    sku: p.slug, brand: { '@type': 'Brand', name: s.siteName },
    touristType: 'Pilgrims', provider: { '@id': s.siteUrl + '/#org' },
    offers: { '@type': 'Offer', price: p.price, priceCurrency: 'CAD', availability: 'https://schema.org/InStock', url: s.siteUrl + h.pkgUrl(p), seller: { '@id': s.siteUrl + '/#org' } },
  };
}
const itemListLD = (s, list) => ({
  '@context': 'https://schema.org', '@type': 'ItemList',
  itemListElement: list.slice(0, 30).map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: s.siteUrl + h.pkgUrl(p), name: p.title })),
});

function seo(res, o) {
  const s = res.locals.s;
  res.locals.seo = { ...res.locals.seo, ...o, jsonld: [orgLD(s), ...(o.jsonld || [])].filter(Boolean) };
}

// ---------- package filtering ----------
function filterPackages(q) {
  let list = pub('packages');
  if (q.category) list = list.filter((p) => p.category === q.category);
  if (q.stars) list = list.filter((p) => String(p.stars) === String(q.stars));
  if (q.city) list = list.filter((p) => p.city === q.city || (!p.city && q.includeAll));
  if (q.month) list = list.filter((p) => p.month === q.month);
  if (q.nights) list = list.filter((p) => String(p.nights) === String(q.nights));
  if (q.max) list = list.filter((p) => Number(p.price) <= Number(q.max));
  if (q.q) {
    const t = String(q.q).toLowerCase();
    list = list.filter((p) => [p.title, p.makkahHotel, p.madinahHotel, p.city, p.month].join(' ').toLowerCase().includes(t));
  }
  const sort = { 'price-desc': '-price', nights: 'nights', newest: '-createdAt' }[q.sort] || 'price';
  return h.sortBy(list, sort);
}
function facets() {
  const list = pub('packages');
  const uniq = (k) => [...new Set(list.map((p) => p[k]).filter((x) => x !== '' && x != null))];
  return {
    stars: uniq('stars').sort(),
    nights: uniq('nights').map(Number).sort((a, b) => a - b),
    months: MONTHS.filter((m) => uniq('month').includes(m)),
    categories: uniq('category'),
  };
}
const faqsFor = (group) => h.sortBy(db.all('faqs').filter((f) => f.group === group), 'sort');

// ---------- routes ----------
router.get('/', (req, res) => {
  const s = res.locals.s;
  const all = pub('packages');
  const featured = h.sortBy(all.filter((p) => p.featured), 'price');
  const byStars = (n) => h.sortBy(all.filter((p) => p.stars === n), 'price');
  const group = h.sortBy(all.filter((p) => p.category === 'group' || p.category === 'holiday'), 'sort');
  const ramadan = h.sortBy(all.filter((p) => p.category === 'ramadan'), 'price');
  const faqs = faqsFor('home');
  const minPrice = (l) => (l.length ? Math.min(...l.map((p) => Number(p.price) || Infinity)) : null);
  seo(res, { jsonld: [faqLD(faqs), itemListLD(s, featured), { '@context': 'https://schema.org', '@type': 'WebSite', name: s.siteName, url: s.siteUrl, potentialAction: { '@type': 'SearchAction', target: s.siteUrl + '/umrah-packages?q={q}', 'query-input': 'required name=q' } }] });
  res.render('home', {
    featured, group, ramadan, faqs,
    tiers: ['3', '4', '5'].map((n) => ({ n, list: byStars(n), from: minPrice(byStars(n)) })),
    features: h.sortBy(db.all('features'), 'sort'),
    testimonials: h.sortBy(pub('testimonials'), 'sort'),
    posts: h.sortBy(pub('posts'), '-date').slice(0, 3),
    cityStats: res.locals.cities.map((c) => ({ ...c, count: all.filter((p) => p.city === c.slug).length, from: minPrice(all.filter((p) => p.city === c.slug)) })),
    total: all.length, f: facets(),
  });
});

function listing(req, res, opts = {}) {
  const s = res.locals.s;
  const q = { ...req.query, ...opts.q };
  const list = filterPackages(q);
  const parts = [];
  if (q.stars) parts.push(`${q.stars}-Star`);
  if (q.category === 'ramadan') parts.push('Ramadan');
  if (q.category === 'group') parts.push('Group');
  if (q.month) parts.push(q.month);
  const heading = opts.heading || `${parts.join(' ')} Umrah Packages${opts.city ? ' from ' + opts.city.name : ' from Canada'}`.replace(/\s+/g, ' ').trim();
  const crumbs = [['Home', '/'], ['Umrah Packages', '/umrah-packages']];
  if (opts.city) crumbs.push([opts.city.name, '/umrah-packages/' + opts.city.slug]);
  const from = list.length ? Math.min(...list.map((p) => Number(p.price))) : null;
  seo(res, {
    title: opts.city?.seoTitle || `${heading} ${h.year() + 1} – from ${h.money(from)} | ${s.siteName}`,
    description: opts.city?.seoDescription || `Compare ${list.length} ${heading.toLowerCase()} starting at ${h.money(from)} per person. Flights, Umrah visa, Makkah & Madinah hotels and transport included.`,
    canonical: s.siteUrl + req.path + (Object.keys(req.query).length && !opts.city ? '?' + new URLSearchParams(Object.entries(req.query).filter(([k]) => ['stars', 'category', 'month'].includes(k))).toString() : ''),
    noindex: !!(req.query.q || req.query.sort || req.query.max || req.query.nights),
    jsonld: [crumbsLD(s, crumbs), itemListLD(s, list), faqLD(faqsFor('packages'))],
  });
  res.render('packages', { list, q, heading, city: opts.city, crumbs, f: facets(), faqs: faqsFor('packages') });
}

router.get('/umrah-packages', (req, res) => listing(req, res));
router.get('/umrah-packages/:city', (req, res, next) => {
  const city = db.findBy('cities', 'slug', req.params.city);
  if (!city || city.status !== 'published') return next();
  listing(req, res, { city, q: { city: city.slug } });
});

router.get('/packages/:slug', (req, res, next) => {
  const s = res.locals.s;
  const p = db.findBy('packages', 'slug', req.params.slug);
  if (!p || (p.status !== 'published' && !req.session.user)) return next();
  const city = db.findBy('cities', 'slug', p.city);
  const related = h.sortBy(pub('packages').filter((x) => x.id !== p.id && (x.stars === p.stars || x.city === p.city)), 'price').slice(0, 6);
  const faqs = faqsFor('packages').length ? faqsFor('packages') : faqsFor('home').slice(0, 4);
  const crumbs = [['Home', '/'], ['Umrah Packages', '/umrah-packages'], ...(city ? [[city.name, '/umrah-packages/' + city.slug]] : []), [p.title, h.pkgUrl(p)]];
  seo(res, {
    title: p.seoTitle || `${p.title} – ${h.money(p.price)} | ${s.siteName}`,
    description: p.seoDescription || h.trunc(`${p.title} from ${h.money(p.price)} ${p.pricingNote || 'per person'}. ${h.strip(p.description)}`, 158),
    image: p.image || s.ogImage, type: 'product', noindex: p.status !== 'published',
    jsonld: [productLD(s, p), crumbsLD(s, crumbs), faqLD(faqs)],
  });
  res.render('package', { p, city, related, faqs, crumbs });
});

router.get('/blog', (req, res) => {
  const s = res.locals.s;
  seo(res, { title: `Umrah Guides & Tips | ${s.siteName}`, description: 'Practical Umrah guides for pilgrims from Canada: rituals, packing lists, visas and travel tips.', jsonld: [crumbsLD(s, [['Home', '/'], ['Guides', '/blog']])] });
  res.render('blog', { posts: h.sortBy(pub('posts'), '-date') });
});
router.get('/blog/:slug', (req, res, next) => {
  const s = res.locals.s;
  const post = db.findBy('posts', 'slug', req.params.slug);
  if (!post || post.status !== 'published') return next();
  seo(res, {
    title: post.seoTitle || `${post.title} | ${s.siteName}`, description: post.seoDescription || h.trunc(h.strip(post.excerpt || post.body), 158), image: post.image || s.ogImage, type: 'article',
    jsonld: [{ '@context': 'https://schema.org', '@type': 'Article', headline: post.title, datePublished: post.date, dateModified: post.updatedAt || post.date, image: s.siteUrl + (post.image || s.ogImage), author: { '@id': s.siteUrl + '/#org' }, publisher: { '@id': s.siteUrl + '/#org' } }, crumbsLD(s, [['Home', '/'], ['Guides', '/blog'], [post.title, '/blog/' + post.slug]])],
  });
  res.render('post', { post, packages: h.sortBy(pub('packages').filter((p) => p.featured), 'price').slice(0, 3) });
});

router.get('/contact', (req, res) => {
  const s = res.locals.s;
  seo(res, { title: `Contact & Free Umrah Quote | ${s.siteName}`, description: `Get a free Umrah quote from ${s.siteName}. WhatsApp ${s.phone}, or send us your dates and city.`, jsonld: [crumbsLD(s, [['Home', '/'], ['Contact', '/contact']])] });
  res.render('contact', { pkg: req.query.package ? db.findBy('packages', 'slug', req.query.package) : null, sent: req.query.sent, faqs: faqsFor('general') });
});

const hits = new Map();
router.post('/inquiry', (req, res) => {
  const b = req.body;
  if (b.website) return res.redirect('/contact?sent=1'); // honeypot
  const ip = req.ip; const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < 3600e3);
  if (recent.length >= 10) return res.status(429).send('Too many requests. Please WhatsApp us instead.');
  hits.set(ip, [...recent, now]);
  const clip = (v, n = 300) => String(v || '').slice(0, n).trim();
  if (!clip(b.name) || !(clip(b.phone) || clip(b.email))) return res.redirect('back');
  const pkg = b.package ? db.findBy('packages', 'slug', String(b.package)) : null;
  db.insert('inquiries', {
    status: 'new', name: clip(b.name, 100), phone: clip(b.phone, 40), email: clip(b.email, 120), city: clip(b.city, 60),
    travelDate: clip(b.travelDate, 40), travelers: Number(b.travelers) || 1, packageTitle: pkg ? pkg.title : clip(b.packageTitle, 200),
    message: clip(b.message, 2000), notes: '',
  });
  res.redirect('/contact?sent=1');
});

router.get('/robots.txt', (req, res) => {
  const s = res.locals.s;
  res.type('text/plain').send(`User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /inquiry\n\nSitemap: ${s.siteUrl}/sitemap.xml\n`);
});
router.get('/sitemap.xml', (req, res) => {
  const s = res.locals.s;
  const u = (loc, lastmod, pr = '0.7') => `<url><loc>${h.esc(s.siteUrl + loc)}</loc>${lastmod ? `<lastmod>${String(lastmod).slice(0, 10)}</lastmod>` : ''}<priority>${pr}</priority></url>`;
  const urls = [u('/', null, '1.0'), u('/umrah-packages', null, '0.9'), u('/contact', null, '0.6'), u('/blog', null, '0.6'),
    ...['3', '4', '5'].map((n) => u('/umrah-packages?stars=' + n, null, '0.8')),
    ...res.locals.cities.map((c) => u('/umrah-packages/' + c.slug, c.updatedAt, '0.9')),
    ...pub('packages').map((p) => u(h.pkgUrl(p), p.updatedAt || p.createdAt, '0.8')),
    ...pub('posts').map((p) => u('/blog/' + p.slug, p.updatedAt || p.date, '0.6')),
    ...pub('pages').map((p) => u('/' + p.slug, p.updatedAt, '0.5'))];
  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join('')}</urlset>`);
});

// CMS pages at /:slug (must stay last)
router.get('/:slug', (req, res, next) => {
  const s = res.locals.s;
  const page = db.findBy('pages', 'slug', req.params.slug);
  if (!page || page.status !== 'published') return next();
  const faqs = page.slug.includes('visa') ? faqsFor('visa') : [];
  seo(res, { title: page.seoTitle || `${page.title} | ${s.siteName}`, description: page.seoDescription || h.trunc(h.strip(page.body), 158), jsonld: [crumbsLD(s, [['Home', '/'], [page.title, '/' + page.slug]]), faqLD(faqs)] });
  res.render('page', { page, faqs });
});

module.exports = router;
