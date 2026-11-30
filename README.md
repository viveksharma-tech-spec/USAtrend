# US Trend Radar

> **Discover What's Trending in America.** — An independent, editorial-first U.S. news, artificial intelligence, technology, startups, science, and verified free AI tools publication built for fast static hosting on Netlify (`₹0/month`).

- **Live Website:** https://ustrend.netlify.app/
- **Private Admin Panel:** https://ustrend.netlify.app/admin
- **GitHub Repository:** https://github.com/viveksharma-tech-spec/USAtrend
- **Sister Regional Edition:** [TrendKhoj India](https://share.google/eRp1E9530IU6VaWJQ)
- **Locale:** American English (`en-US`) • Currency: `USD ($)` • Timezone: `America/New_York` (ET)

---

## Editorial & Technical Highlights

- **Authentic Newspaper Design:** Content-first white newsprint aesthetic, `Newsreader` + `Inter` + `JetBrains Mono` typography, dark navy and restrained red/blue accents, hairline rules, dark/light mode, and 16:9 realistic editorial photography — zero AI-template clutter or glassmorphism.
- **Complete Publication Sections:**
  - Homepage with Masthead, Eastern Time Edition Bar, Dispatch Wire ticker, Lead Story, Editor's Picks, Latest News, Most Read, Trending in America Radar, Category Spotlights, Free AI Tools Spotlight, Newsletter interface, and Footer.
  - **9 Dedicated Category Pages** (`/category/*.html`): *AI & Artificial Intelligence*, *Technology*, *USA Trending*, *Business & Startups*, *Gaming*, *Science*, *Entertainment*, *Free AI Tools*, and *How-To Guides*.
  - **Interactive Reader Features:** Smart full-text search with category & date filters (`/search.html`), `localStorage` Saved Articles & Reading History (`/saved.html`), reading progress bar, `A-`/`A`/`A+` text scaling, Table of Contents tracking, X/Facebook/WhatsApp/native sharing, and opt-in browser alerts.
- **Verified Free AI Tools Directory (`/tools.html`):** Searchable directory of 14 tools with verified free tiers or open-source local usage, official website links, pricing-verification links, and best use cases.
- **Honest Trending Radar (`/trending.html`):** Separates official external U.S. sources (Google Trends US, Google News US, NIST, FTC, NASA, CHIPS.gov) with verification timestamps from editorial recommendations — never inventing search volume or popularity scores.
- **Private Server-Authenticated Admin Panel (`/admin`):**
  - Protected server-side by a Netlify Edge Function (`netlify/edge-functions/admin-guard.js`) issuing `302` redirects to `/admin/login.html` for unauthenticated visitors.
  - Backed by Netlify Functions (`netlify/functions/*`) using `PBKDF2-SHA256` password verification, `HMAC-SHA256` `HttpOnly; SameSite=Strict` session cookies, and GitHub Contents API persistence.
  - Supports creating, editing, publishing, unpublishing, and deleting articles, uploading featured images, and managing Trending Topics & AI Tools — with zero CMS controls exposed on the public site.
- **Tier 1 SEO & AI Discoverability (GEO):**
  - Canonical URLs, `hreflang="en-US"`, Open Graph, Twitter/X cards, `NewsArticle` + `SpeakableSpecification` + `CollectionPage` + `ItemList` + `BreadcrumbList` JSON-LD, `sitemap.xml`, `robots.txt` (with `OAI-SearchBot`, `PerplexityBot`, `ClaudeBot`, `Google-Extended`), `feed.xml` (RSS 2.0), `opensearch.xml`, `llms.txt`, and `llms-full.txt`.
  - Pre-rendered static HTML inside `articles/*.html` and `category/*.html` so non-JavaScript crawlers and AI retrieval bots read full article bodies and citations.
- **Monetization & Trust Compliance:** Clearly labeled AdSense/sponsorship slots, FTC-aligned affiliate disclosure (`disclaimer.html`), `about.html`, `contact.html`, `privacy.html`, `terms.html`, and custom `404.html`.

---

## Project Structure

```text
USAtrend/
├── index.html                  # Homepage (U.S. Edition)
├── style.css                   # Editorial stylesheet (Light & Dark themes)
├── script.js                   # Client-side UI, search, bookmarks, reader controls
├── admin/                      # Private server-protected Admin Panel
│   ├── index.html
│   ├── login.html
│   ├── admin.js
│   └── admin.css
├── netlify/
│   ├── edge-functions/
│   │   └── admin-guard.js      # Edge 302 auth gate for /admin/* & /data/drafts.json
│   └── functions/              # Serverless auth, CRUD & image upload APIs
├── articles/                   # Pre-rendered SEO article pages (*.html)
├── category/                   # Pre-rendered category pages (*.html)
├── data/
│   ├── articles.json           # Published articles store
│   ├── drafts.json             # Private unpublished drafts (server-guarded)
│   ├── tools.json              # Free AI Tools Directory data
│   ├── trends.json             # Official U.S. trend sources & watchlist
│   ├── site-config.json        # Site metadata, categories & Tier 1 keywords
│   └── seo-keywords.json       # Tier 1 (US/UK/CA/AU) keyword strategy matrix
├── assets/
│   ├── images/                 # Favicon & 16:9 editorial photography
│   └── js/data-bundle.js       # Offline file:// bundle for direct Edge preview
├── scripts/
│   └── create-admin-hash.ps1   # PBKDF2-SHA256 password hash & secret generator
├── build.ps1                   # Static SEO, RSS, sitemap & llms.txt generator
├── server.ps1                  # Local Windows HTTP server with auth & CRUD
├── netlify.toml                # Netlify build, Edge, Function & header rules
├── _redirects                  # API rewrites & 404 fallback
├── sitemap.xml                 # XML sitemap
├── feed.xml                    # RSS 2.0 feed
├── llms.txt / llms-full.txt    # AI assistant & search discovery files
├── opensearch.xml              # Browser OpenSearch descriptor
└── robots.txt                  # Search & AI crawler policy
```

---

## Deploying to Netlify (`https://ustrend.netlify.app/`)

1. **Connect Repository:** In Netlify, click **Add new site -> Import an existing project -> GitHub** and select `viveksharma-tech-spec/USAtrend`.
   - **Build command:** *(leave blank)*
   - **Publish directory:** `.`
2. **Generate Admin Credentials:** Run locally in Windows PowerShell:
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\scripts\create-admin-hash.ps1
   ```
3. **Add Environment Variables** in **Netlify -> Site configuration -> Environment variables**:
   - `ADMIN_EMAIL` — your owner login email
   - `ADMIN_PASSWORD_HASH` — generated `pbkdf2$100000$...` string
   - `ADMIN_SESSION_SECRET` — generated 64-char hex secret
   - `GITHUB_TOKEN` — GitHub Fine-Grained Personal Access Token with **Contents: Read and Write** on `viveksharma-tech-spec/USAtrend`
   - `GITHUB_REPO` — `viveksharma-tech-spec/USAtrend`
   - `GITHUB_BRANCH` — `main`
4. **Trigger a Redeploy:** Netlify deploys the public site, Edge Functions, and Serverless Functions automatically.

---

## Running Locally on Windows

- **Direct Browser Preview (Read-Only):** Double-click `index.html` to open directly in Microsoft Edge (`file://`).
- **Full Local Server (with `/admin` auth & editing):**
  ```powershell
  powershell -ExecutionPolicy Bypass -File .\server.ps1 -Port 8080
  ```
  Open `http://localhost:8080/` (or `http://localhost:8080/admin` after configuring temporary env vars or an untracked `.env` file).

---

## Search & AI Discovery Post-Deploy Checklist

1. Replace the `Sample Demo` starter articles via `/admin` with original reporting.
2. Submit `https://ustrend.netlify.app/sitemap.xml` and `https://ustrend.netlify.app/feed.xml` to **Google Search Console** and **Bing Webmaster Tools**.
