// Builds data/db.json from Eman-Umrah-Travel-Packages.csv plus default content.
// Usage: npm run seed              (rebuild data/seed.json)
//        npm run seed -- --reset   (also overwrite local data/db.json — all your edits!)
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const DB_FILE = path.join(ROOT, 'data', 'db.json');
const CSV_FILE = path.join(ROOT, 'Eman-Umrah-Travel-Packages.csv');

function parseCSV(text) {
  text = text.replace(/^﻿/, '');
  const rows = []; let row = []; let f = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { f += '"'; i++; }
      else if (c === '"') q = false;
      else f += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(f); f = ''; if (row.some((x) => x !== '')) rows.push(row); row = [];
    } else f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  const head = rows.shift();
  return rows.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] || '').trim()])));
}

const slugify = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const uid = () => crypto.randomBytes(6).toString('hex');

const CITIES = [
  ['Toronto', 'Toronto Pearson (YYZ)'], ['Mississauga', 'Toronto Pearson (YYZ)'], ['Montreal', 'Montréal–Trudeau (YUL)'],
  ['Calgary', 'Calgary International (YYC)'], ['Edmonton', 'Edmonton International (YEG)'],
  ['Ottawa', 'Ottawa Macdonald–Cartier (YOW)'], ['Vancouver', 'Vancouver International (YVR)'],
];

const MAKKAH = ['Emaar Andalusiya', 'Emaar Afaq Al Sud', 'Emaar Deewan Al Sud', 'Voco Makkah', 'DoubleTree by Hilton Makkah', 'Tilal Jabal al Kaaba', 'Makarem Ajyad Makkah'];
const MADINAH = ['Emaar Taiba', 'Grand Zowar', 'Shaza Regency Plaza', 'Taibah Madinah', 'Pullman Zamzam Madinah', 'Crowne Plaza Madinah'];
const ALIAS = { 'double tree by hilton makkah': 'DoubleTree by Hilton Makkah', 'pullman zam zam madinah': 'Pullman Zamzam Madinah' };

function findHotel(text, list) {
  const t = text.toLowerCase();
  for (const [k, v] of Object.entries(ALIAS)) if (list.includes(v) && t.includes(k)) return v;
  return list.find((h) => t.includes(h.toLowerCase())) || '';
}
const split = (n) => ({ 5: [3, 2], 7: [4, 3], 10: [5, 5], 12: [6, 6], 14: [7, 7] }[n] || [Math.ceil(n / 2), Math.floor(n / 2)]);
const TIER = { 3: 'Economy', 4: 'Deluxe', 5: 'Luxury' };

function buildPackage(r, i) {
  const name = r.package_name;
  const all = [r.makkah_and_madinah_hotels, r.package_details, r.room_sharing_or_conditions].join(' ');
  const stars = r.hotel_star_rating || '';
  const nights = Number(r.duration) || 0;
  const unit = r.duration_unit || 'Nights';
  const month = r.month || '';
  const citySlug = r.departure_city ? slugify(r.departure_city) : '';
  const price = Math.round(Number(r.price_cad) || 0);
  const isTour = /tour package/i.test(name);
  const isRamadan = /ramadan/i.test(name) || /ramadan/i.test(all);
  const isHoliday = /türkiye|turkey|egypt|dubai/i.test(name);
  const category = isHoliday ? 'holiday' : isRamadan ? 'ramadan' : isTour ? 'group' : 'umrah';
  const cityName = r.departure_city || '';

  let title = name;
  if (!isTour && !/ashra/i.test(name)) {
    title = [nights ? `${nights} ${unit}` : '', stars ? `${stars}-Star` : '', isRamadan ? 'Ramadan' : '', month, 'Umrah Package', cityName ? `from ${cityName}` : ''].filter(Boolean).join(' ');
  }

  const makkahHotel = findHotel(all, MAKKAH);
  const madinahHotel = findHotel(all, MADINAH);
  const [mk, md] = nights && unit === 'Nights' ? split(nights) : ['', ''];

  const inclusions = ['Return flights from Canada', 'Umrah e-visa processing', `${stars ? stars + '-star ' : ''}hotels in Makkah & Madinah`];
  if (isTour) inclusions.push('Group airport & intercity transport', 'Haramain High-Speed Train (where applicable)', 'Qualified Imam / scholar guidance', 'Complimentary Ihram & Zamzam');
  else if (/private car|private transfer/i.test(all)) inclusions.push('Private airport & intercity transfers', 'Ziyarat in Makkah by private car');
  else inclusions.push('Ground transportation (Jeddah – Makkah – Madinah)');
  inclusions.push('24/7 WhatsApp support during your journey');

  const where = cityName ? `from ${cityName}` : 'from major Canadian airports';
  const level = stars ? `${stars}-star` : 'carefully selected';
  const desc = [
    `<p>Perform your Umrah with peace of mind on this ${nights ? nights + '-' + unit.toLowerCase().replace(/s$/, '') + ' ' : ''}package departing ${where}${month ? ' in ' + month : ''}. You stay in ${level} hotels${makkahHotel ? ` — <strong>${makkahHotel}</strong> in Makkah` : ''}${madinahHotel ? ` and <strong>${madinahHotel}</strong> in Madinah` : ''}, with flights, visa and transport arranged by our team.</p>`,
    isTour ? '<p>This is a guided group departure: travel with fellow pilgrims from Canada, led by a qualified Imam who helps with every ritual of Umrah and the Ziyarat of Makkah and Madinah.</p>'
      : '<p>Want different dates, more nights in Madinah, a private room or a direct flight? Every package can be customised — message us on WhatsApp for an instant quote.</p>',
  ].join('\n');

  const summary = `${nights ? nights + ' ' + unit.toLowerCase() + ' · ' : ''}${stars ? stars + '★ hotels · ' : ''}flights, visa & transport included${isTour ? ' · guided group' : ''}.`;
  const status = price >= 500 ? 'published' : 'draft';

  return {
    id: uid(), createdAt: new Date().toISOString(), ref: r.package_id,
    title, slug: '', status, featured: false, category, stars, tier: TIER[stars] || (isTour ? 'Group' : ''),
    nights: nights || '', durationUnit: unit, month, city: citySlug, price, oldPrice: '',
    pricingNote: stars ? 'per person · quad sharing' : 'per person',
    makkahHotel, makkahNights: makkahHotel || madinahHotel ? mk : '', madinahHotel, madinahNights: makkahHotel || madinahHotel ? md : '',
    summary, description: desc, inclusions, exclusions: ['Personal expenses & meals unless stated', 'Travel insurance (available on request)', 'Room upgrades (double / triple) — extra cost'],
    itinerary: ['Depart Canada for Jeddah / Madinah', 'Transfer to your Makkah hotel and perform Umrah', 'Prayers at Masjid al-Haram and Ziyarat in Makkah', 'Travel to Madinah', 'Prayers at Masjid an-Nabawi and Ziyarat in Madinah', 'Return flight to Canada'],
    image: '', sort: i, seoTitle: '', seoDescription: '',
    adminNote: status === 'draft' ? `Imported as DRAFT: CSV price CA$${r.price_cad} looks incorrect. Fix the price, then publish. (CSV id ${r.package_id})` : `Imported from CSV id ${r.package_id}`,
  };
}

function uniqueSlugs(list) {
  const seen = new Set();
  for (const p of list) {
    let s = slugify(p.title); let n = 2; const base = s;
    while (seen.has(s)) s = `${base}-${n++}`;
    seen.add(s); p.slug = s;
  }
}

function build() {
  const rows = parseCSV(fs.readFileSync(CSV_FILE, 'utf8'));
  const packages = rows.map(buildPackage);
  uniqueSlugs(packages);
  // feature a balanced selection on the homepage
  for (const s of ['3', '4', '5']) packages.filter((p) => p.stars === s && p.status === 'published').slice(0, 3).forEach((p) => (p.featured = true));
  packages.filter((p) => p.category === 'group').forEach((p) => (p.featured = true));

  const now = new Date().toISOString();
  const mk = (o) => ({ id: uid(), createdAt: now, ...o });

  const cities = CITIES.map(([name, airport], i) => mk({
    name, slug: slugify(name), airport, status: 'published', sort: i, image: '',
    intro: `<p>Umrah packages from ${name} with return flights from ${airport}, Umrah visa, hotels in Makkah and Madinah, and transport — all arranged by Eman Umrah Travel. Choose 3, 4 or 5-star stays from 5 to 14 nights, or ask us to tailor a trip for your family.</p>`,
    seoTitle: `Umrah Packages from ${name} ${new Date().getFullYear() + 1} | Eman Umrah Travel`,
    seoDescription: `Affordable 3, 4 & 5-star Umrah packages from ${name}. Flights from ${airport}, visa, Makkah & Madinah hotels and transport included. Get a quote on WhatsApp.`,
  }));

  const faqs = [
    ['What is included in an Umrah package?', 'Our packages normally include return flights from Canada, Umrah e-visa processing, hotels in Makkah and Madinah, and ground transport between Jeddah, Makkah and Madinah. Group departures also include Imam guidance and Ziyarat. Each package page lists exactly what is included.'],
    ['Can I customise my package?', 'Yes. You can change dates, number of nights in each city, hotel category, room type (quad, triple, double) and flights. Send us your requirements on WhatsApp and we reply with a tailored quote.'],
    ['Are prices per person?', 'Yes. Prices are per person in Canadian dollars and are usually based on quad (4 people) room sharing. Triple, double and private rooms are available at an extra cost.'],
    ['Do Canadian citizens need a visa for Umrah?', 'Canadian passport holders can apply for a Saudi tourist / Umrah e-visa online. We handle the application for you as part of the package. Residents with other passports should contact us so we can check eligibility.'],
    ['Which cities do you fly from?', 'We arrange departures from Toronto, Montreal, Calgary, Edmonton, Ottawa, Vancouver and other Canadian airports on request.'],
    ['How do I book?', 'Choose a package and press “Get a Quote” or “WhatsApp”. Our consultant confirms availability and the final price, then guides you through payment and documents.'],
  ].map(([question, answer], i) => mk({ question, answer: `<p>${answer}</p>`, group: 'home', sort: i }));

  const features = [
    ['🕋', 'Haram-close hotels', 'Hand-picked hotels at walking distance from Masjid al-Haram and Masjid an-Nabawi.'],
    ['✈️', 'Flights from Canada', 'Return flights from Toronto, Montreal, Calgary, Edmonton, Ottawa and Vancouver.'],
    ['🛂', 'Visa handled for you', 'We prepare and submit your Umrah e-visa application, so you can focus on your worship.'],
    ['🤝', 'Personal consultant', 'One dedicated advisor on WhatsApp from your first question until you are back home.'],
    ['👨‍👩‍👧', 'Families & groups', 'Flexible rooms for families, couples, seniors and community groups.'],
    ['💳', 'Transparent pricing', 'Clear per-person prices in CAD, with everything included listed up front.'],
  ].map(([icon, title, text], i) => mk({ icon, title, text, sort: i }));

  const pages = [
    { title: 'About Us', slug: 'about-us', subtitle: 'Your companion on the journey of a lifetime', showInFooter: true, body: '<h2>Who we are</h2><p>Eman Umrah Travel is a Canada-based Umrah travel service helping pilgrims from across the country plan a calm, organised and spiritually focused journey to Makkah and Madinah.</p><h2>What we do</h2><p>We arrange flights, Umrah visas, hotels close to the Haramain, transport and guided group departures — and we stay with you on WhatsApp throughout your trip.</p><p><em>Edit this page in Admin → Pages.</em></p>' },
    { title: 'Umrah Visa', slug: 'umrah-visa', subtitle: 'Fast, guided Saudi e-visa processing', showInFooter: true, body: '<p>We take care of your Saudi Umrah / tourist e-visa as part of every package, and can also process a visa on its own. Send us a clear passport copy and a photo on WhatsApp to get started.</p><p><em>Edit this page in Admin → Pages.</em></p>' },
    { title: 'Terms & Conditions', slug: 'terms-and-conditions', subtitle: '', showInFooter: true, body: '<p>Add your booking terms, payment schedule and cancellation policy here (Admin → Pages).</p>' },
    { title: 'Privacy Policy', slug: 'privacy-policy', subtitle: '', showInFooter: true, body: '<p>We collect only the information needed to quote and book your travel (name, phone, email and travel details). We never sell your data. Edit this page in Admin → Pages.</p>' },
  ].map((p, i) => mk({ status: 'published', sort: i, seoTitle: '', seoDescription: '', ...p }));

  const posts = [
    mk({ title: 'Step-by-Step Guide to Performing Umrah', slug: 'how-to-perform-umrah', status: 'published', date: now.slice(0, 10), image: '', seoTitle: '', seoDescription: 'A simple step-by-step guide to performing Umrah: Ihram, Tawaf, Sa’i and Halq, for first-time pilgrims from Canada.',
      excerpt: 'A simple walkthrough of the four rites of Umrah for first-time pilgrims.',
      body: '<h2>1. Ihram</h2><p>Enter the state of Ihram before crossing the Miqat: make your intention (niyyah), wear the Ihram garments and recite the Talbiyah.</p><h2>2. Tawaf</h2><p>Circle the Kaaba seven times anti-clockwise, starting from the Black Stone corner, then pray two rak‘ahs behind Maqam Ibrahim if possible.</p><h2>3. Sa’i</h2><p>Walk seven times between the hills of Safa and Marwah.</p><h2>4. Halq or Taqsir</h2><p>Men shave or trim their hair; women trim a small length. Your Umrah is complete.</p>' }),
    mk({ title: 'Umrah Packing Checklist for Canadians', slug: 'umrah-packing-checklist', status: 'published', date: now.slice(0, 10), image: '', seoTitle: '', seoDescription: 'Everything to pack for Umrah from Canada: documents, Ihram, clothes, medicines and travel essentials.',
      excerpt: 'Documents, clothing and essentials to pack before you fly to Saudi Arabia.',
      body: '<ul><li>Passport (valid 6+ months), visa copy, flight tickets</li><li>Ihram (2 sets for men), comfortable abayas / modest clothing</li><li>Comfortable walking sandals</li><li>Unscented toiletries for Ihram</li><li>Personal medicines and a small first-aid kit</li><li>Power bank, adapter (Type G), small prayer mat</li></ul>' }),
  ];

  const menu = [
    ['Umrah Packages', '/umrah-packages', ''], ['3 Star Umrah', '/umrah-packages?stars=3', 'Umrah Packages'],
    ['4 Star Umrah', '/umrah-packages?stars=4', 'Umrah Packages'], ['5 Star Umrah', '/umrah-packages?stars=5', 'Umrah Packages'],
    ['December Umrah', '/umrah-packages?month=December', 'Umrah Packages'], ['Group Tours', '/umrah-packages?category=group', ''],
    ['Ramadan', '/umrah-packages?category=ramadan', ''], ['By City', '/umrah-packages', ''],
    ...CITIES.filter(([n]) => n !== 'Mississauga').map(([n]) => [n, `/umrah-packages/${slugify(n)}`, 'By City']),
    ['Umrah Visa', '/umrah-visa', ''], ['Guides', '/blog', ''], ['Contact', '/contact', ''],
  ].map(([label, url, parent], i) => mk({ label, url, parent, sort: i }));

  const settings = {
    siteName: 'Eman Umrah Travel', tagline: 'Umrah Packages from Canada',
    siteUrl: 'https://emanumrahtravel.ca', logo: '/img/logo.jpeg', announcement: 'Book your December & Ramadan Umrah early — limited seats available. WhatsApp us for today’s best price.',
    phone: '+1 (437) 887-4468', whatsapp: '14378874468', email: '', address: 'Toronto, Ontario, Canada', hours: 'Open 7 days · 9am – 10pm ET',
    instagram: 'https://www.instagram.com/emanumrahtravel', facebook: 'https://www.facebook.com/emanumrahtravel',
    trustpilot: 'https://www.trustpilot.com/review/emanumrahtravel.ca', google: 'https://share.google/E6fmgWQ1XqryNR20t',
    heroArabic: 'لَبَّيْكَ اللَّهُمَّ لَبَّيْكَ', heroTitle: 'Umrah Packages from Canada, Planned with Care',
    heroSubtitle: 'Flights, visa, Haram-close hotels and transport — arranged by a dedicated consultant so you can focus on your ibadah. Departures from Toronto, Montreal, Calgary, Edmonton, Ottawa and Vancouver.',
    heroImage: '',
    stats: [`${packages.filter((p) => p.status === 'published').length}+|Umrah packages`, '7|Canadian departure cities', '3★–5★|Hotel choices', '24/7|WhatsApp support'],
    trustBadges: ['🛡️|Secure booking|Your details are protected', '💬|Real people|Talk to a consultant, not a bot', '🧾|Clear pricing|All-in prices per person in CAD', '🕌|Complete guidance|From visa to Ziyarat'],
    ctaTitle: 'Ready to answer the call?', ctaText: 'Tell us your dates and city — we will send you the best available Umrah options within minutes.',
    footerAbout: 'Eman Umrah Travel helps pilgrims across Canada perform Umrah with comfort and confidence — flights, visa, hotels and guidance in one place.',
    legalNote: 'Prices are per person in CAD, subject to availability and change until booking is confirmed.',
    homeSeoTitle: 'Umrah Packages from Canada 2026–2027 | Eman Umrah Travel',
    homeSeoDescription: 'Affordable 3, 4 & 5-star Umrah packages from Toronto, Montreal, Calgary, Edmonton, Ottawa & Vancouver. Flights, visa, hotels & transport included. WhatsApp +1 437 887 4468.',
    seoKeywords: 'umrah packages canada, umrah packages toronto, cheap umrah packages, december umrah, ramadan umrah, 5 star umrah, umrah from montreal, umrah calgary, umrah edmonton, umrah ottawa, umrah vancouver',
    ogImage: '/img/logo.jpeg', googleVerification: '', gaId: '', headCode: '',
  };

  return { settings, packages, cities, faqs, features, pages, posts, menu, testimonials: [], inquiries: [], users: [], meta: {} };
}

module.exports = { build, slugify };

// CLI: rebuild data/seed.json from the CSV (the starting content shipped with the site).
// Add --reset to also replace your local data/db.json (keeps your admin login).
if (require.main === module) {
  const data = build();
  fs.writeFileSync(path.join(ROOT, 'data', 'seed.json'), JSON.stringify(data, null, 2));
  console.log(`data/seed.json: ${data.packages.length} packages (${data.packages.filter((p) => p.status === 'draft').length} drafts need a price check).`);
  if (process.argv.includes('--reset')) {
    const old = fs.existsSync(DB_FILE) ? JSON.parse(fs.readFileSync(DB_FILE, 'utf8')) : {};
    fs.writeFileSync(DB_FILE, JSON.stringify({ ...data, users: old.users || [], meta: old.meta || {} }, null, 2));
    console.log('data/db.json replaced (admin login kept).');
  }
}
