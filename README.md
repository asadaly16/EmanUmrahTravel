# Eman Umrah Travel — website + admin panel

## Deploy on Vercel (via GitHub)

1. **Push to GitHub.** Create a new repository and upload everything in this zip. `node_modules` is not included and is not needed.
2. **Import on Vercel.** Go to vercel.com → Add New → Project, then pick the repo. Keep the default settings: Framework Preset "Other", with no build command or output directory to set.
3. **Add storage.** Open the project, go to the **Storage** tab, and connect two stores to the project:
   - **Upstash for Redis** (from the Marketplace, free plan). This holds all site content, settings and inquiries. Vercel adds `KV_REST_API_URL` and `KV_REST_API_TOKEN` automatically.
   - **Blob**. This holds uploaded photos. Vercel adds `BLOB_READ_WRITE_TOKEN` automatically.
4. **Set environment variables.** Go to Settings → Environment Variables and add:
   | Name | Value |
   |---|---|
   | `ADMIN_PASSWORD` | the password for your first admin login (8+ characters) |
   | `SESSION_SECRET` | any long random text, e.g. 40 random letters and numbers |
   | `NODE_ENV` | `production` |
5. **Redeploy.** Go to Deployments → ⋯ → Redeploy, so the new variables take effect.
6. **Log in.** Open `https://your-project.vercel.app/admin` and log in with username `admin` and your `ADMIN_PASSWORD`. Change the password in Admin → Account.
7. **Add your domain.** Go to Settings → Domains and add `emanumrahtravel.ca`. Then in the admin, set **Settings → Site URL** to `https://emanumrahtravel.ca`.

On first start the site loads its starting content (the 129 packages from your CSV) from `data/seed.json` into Redis.
After that, everything you change in the admin is saved in Redis.

> **Note:** On Vercel, uploaded images must be **under 4 MB** each. Compress photos first; that also helps SEO.

## Run on your computer
```
npm install
npm start            # → http://localhost:3000   admin → http://localhost:3000/admin
```
Locally, content is saved to `data/db.json`. On first run the admin password is written to `data/FIRST-LOGIN.txt`.
Local data and Vercel data are separate. Use Admin → **Download backup** to keep a copy.

## What you manage in the admin
Everything on the site is managed in the admin panel:
- **Packages**: price, hotels, nights, month, city, inclusions, itinerary, photos and SEO. Supports bulk publish, feature and delete, plus duplicate.
- **Departure cities**: each one gets its own landing page at `/umrah-packages/<city>`.
- **Testimonials, FAQs, Why-choose-us, Blog/Guides, Pages** (About, Visa, Terms, Privacy, or any new page at `/<slug>`).
- **Navigation menu**, including dropdowns.
- **Inquiries**: every quote form submission, with a status (new, contacted, booked, closed) and your notes.
- **Site settings**: logo, phone, WhatsApp, socials, Trustpilot, Google profile, hero text, stats, badges, footer, SEO, Google Analytics and Search Console code.
- **Media library**: upload images and copy their URLs.

## SEO built in
Every page gets its own title, meta description and canonical URL, plus Open Graph and Twitter tags.
Structured data (JSON-LD) is included: TravelAgency (with your social profiles), Product/Offer per package, BreadcrumbList, FAQPage, Article and ItemList.
There is a dynamic `/sitemap.xml` and `/robots.txt`. Filtered and search URLs are set to noindex. The admin is noindex.
After going live, add the site to Google Search Console and submit `https://emanumrahtravel.ca/sitemap.xml`.

## Rebuild the starting content from the CSV
`npm run seed` regenerates `data/seed.json`. It only affects a brand-new, empty Redis store, or local runs with `-- --reset`.
