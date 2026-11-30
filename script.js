/* ==========================================================================
   US Trend Radar — Unified Editorial Application Script (script.js)
   Works both via local file:// (Microsoft Edge) and HTTP/Netlify hosting.
   ========================================================================== */

(function (global) {
  'use strict';

  var ROOT = (document.body && document.body.getAttribute('data-root')) || '.';

  function resolvePath(relPath) {
    if (!relPath) return ROOT + '/index.html';
    if (/^(https?:|mailto:|data:|#)/i.test(relPath)) return relPath;
    var clean = String(relPath).replace(/^\/+/, '');
    return ROOT === '.' ? clean : ROOT + '/' + clean;
  }

  var STORAGE_KEYS = {
    THEME: 'ustr_theme',
    SAVED: 'ustr_saved_articles',
    HISTORY: 'ustr_reading_history',
    READ_COUNTS: 'ustr_read_counts',
    CUSTOM_ARTICLES: 'ustr_custom_articles',
    FONT_SCALE: 'ustr_font_scale',
    NOTIFY_PREF: 'ustr_notify_enabled'
  };

  function safeStorageGet(key, fallback) {
    try {
      var val = global.localStorage ? global.localStorage.getItem(key) : null;
      return val !== null ? val : fallback;
    } catch {
      return fallback;
    }
  }

  function safeStorageSet(key, value) {
    try {
      if (global.localStorage) global.localStorage.setItem(key, value);
    } catch {
      // ignore storage restriction
    }
  }

  function safeStorageRemove(key) {
    try {
      if (global.localStorage) global.localStorage.removeItem(key);
    } catch {
      // ignore storage restriction
    }
  }

  function safeJsonParse(raw, fallback) {
    try {
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function escapeHtml(str) {
    return String(str === undefined || str === null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function slugify(text) {
    return String(text || '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9\s-]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');
  }

  function formatEasternDate(isoString, includeTime) {
    if (!isoString) return '';
    var date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return isoString;
    var options = {
      timeZone: 'America/New_York',
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    };
    if (includeTime) {
      options.hour = 'numeric';
      options.minute = '2-digit';
      options.timeZoneName = 'short';
    }
    return new Intl.DateTimeFormat('en-US', options).format(date);
  }

  function getEasternNowLabel() {
    var now = new Date();
    var datePart = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric'
    }).format(now);
    var timePart = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'short'
    }).format(now);
    return { datePart: datePart, timePart: timePart };
  }

  function estimateReadingTime(article) {
    if (!article) return 1;
    var words = String(article.title || '').split(/\s+/).length +
      String(article.description || '').split(/\s+/).length;
    if (Array.isArray(article.sections)) {
      article.sections.forEach(function (sec) {
        words += String(sec.heading || '').split(/\s+/).length;
        if (Array.isArray(sec.paragraphs)) {
          sec.paragraphs.forEach(function (p) {
            words += String(p || '').split(/\s+/).length;
          });
        }
      });
    }
    return Math.max(1, Math.ceil(words / 210));
  }

  function getArticleText(article) {
    if (!article) return '';
    var parts = [article.title, article.description, article.author, article.category];
    if (Array.isArray(article.keywords)) {
      parts.push(article.keywords.join(' '));
    }
    if (Array.isArray(article.sections)) {
      article.sections.forEach(function (sec) {
        parts.push(sec.heading);
        if (Array.isArray(sec.paragraphs)) parts.push(sec.paragraphs.join(' '));
      });
    }
    return parts.filter(Boolean).join(' ');
  }

  function getArticleUrl(article) {
    if (!article) return resolvePath('index.html');
    if (article.isLocalDraft) {
      return resolvePath('article.html?slug=' + encodeURIComponent(article.slug));
    }
    return resolvePath('articles/' + encodeURIComponent(article.slug) + '.html');
  }

  function getCategoryUrl(categorySlug) {
    return resolvePath('category/' + encodeURIComponent(categorySlug) + '.html');
  }

  var cache = { config: null, articles: null, tools: null, trends: null };

  async function loadJsonWithFallback(relPath, bundleKey) {
    var embedded = global.USTR_EMBEDDED_DATA && global.USTR_EMBEDDED_DATA[bundleKey];
    if (global.location && global.location.protocol === 'file:' && embedded) {
      return JSON.parse(JSON.stringify(embedded));
    }
    try {
      var res = await fetch(resolvePath(relPath), { cache: 'no-cache' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    } catch {
      if (embedded) return JSON.parse(JSON.stringify(embedded));
      throw new Error('Could not load ' + relPath);
    }
  }

  async function getConfig() {
    if (!cache.config) cache.config = await loadJsonWithFallback('data/site-config.json', 'config');
    return cache.config;
  }

  async function getArticlesData() {
    if (!cache.articles) {
      var json = await loadJsonWithFallback('data/articles.json', 'articles');
      var baseList = (Array.isArray(json.articles) ? json.articles : []).filter(function (a) {
        return a.status !== 'draft' && a.status !== 'unpublished';
      });
      baseList.sort(function (a, b) {
        return new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime();
      });
      cache.articles = {
        schemaVersion: json.schemaVersion,
        lastUpdated: json.lastUpdated,
        demoNotice: json.demoNotice,
        articles: baseList
      };
    }
    return cache.articles;
  }

  async function getToolsData() {
    if (!cache.tools) cache.tools = await loadJsonWithFallback('data/tools.json', 'tools');
    return cache.tools;
  }

  async function getTrendsData() {
    if (!cache.trends) cache.trends = await loadJsonWithFallback('data/trends.json', 'trends');
    return cache.trends;
  }

  function getSavedSlugs() {
    return safeJsonParse(safeStorageGet(STORAGE_KEYS.SAVED, '[]'), []);
  }

  function isSaved(slug) {
    return getSavedSlugs().indexOf(slug) !== -1;
  }

  function toggleSaved(slug) {
    var current = getSavedSlugs();
    var idx = current.indexOf(slug);
    var savedNow;
    if (idx === -1) {
      current.unshift(slug);
      savedNow = true;
    } else {
      current.splice(idx, 1);
      savedNow = false;
    }
    safeStorageSet(STORAGE_KEYS.SAVED, JSON.stringify(current));
    global.dispatchEvent(new CustomEvent('ustr:saved-updated', { detail: { count: current.length, slug: slug, saved: savedNow } }));
    return savedNow;
  }

  function removeSaved(slug) {
    var next = getSavedSlugs().filter(function (s) { return s !== slug; });
    safeStorageSet(STORAGE_KEYS.SAVED, JSON.stringify(next));
    global.dispatchEvent(new CustomEvent('ustr:saved-updated', { detail: { count: next.length, slug: slug, saved: false } }));
    return next;
  }

  function getReadingHistory() {
    return safeJsonParse(safeStorageGet(STORAGE_KEYS.HISTORY, '[]'), []);
  }

  function getReadCounts() {
    return safeJsonParse(safeStorageGet(STORAGE_KEYS.READ_COUNTS, '{}'), {});
  }

  function recordArticleView(slug) {
    if (!slug) return;
    var history = getReadingHistory().filter(function (item) { return item.slug !== slug; });
    history.unshift({ slug: slug, viewedAt: new Date().toISOString() });
    safeStorageSet(STORAGE_KEYS.HISTORY, JSON.stringify(history.slice(0, 40)));
    var counts = getReadCounts();
    counts[slug] = (counts[slug] || 0) + 1;
    safeStorageSet(STORAGE_KEYS.READ_COUNTS, JSON.stringify(counts));
  }

  function clearReadingHistory() {
    safeStorageRemove(STORAGE_KEYS.HISTORY);
  }

  function getTheme() {
    return safeStorageGet(STORAGE_KEYS.THEME, 'light');
  }

  function setTheme(theme) {
    var normalized = theme === 'dark' ? 'dark' : 'light';
    safeStorageSet(STORAGE_KEYS.THEME, normalized);
    document.documentElement.setAttribute('data-theme', normalized);
    return normalized;
  }

  function getFontScale() {
    var val = parseFloat(safeStorageGet(STORAGE_KEYS.FONT_SCALE, '1'));
    return Number.isFinite(val) ? Math.min(1.3, Math.max(0.85, val)) : 1;
  }

  function setFontScale(scale) {
    var clamped = Math.min(1.3, Math.max(0.85, Number(scale) || 1));
    safeStorageSet(STORAGE_KEYS.FONT_SCALE, String(clamped));
    document.documentElement.style.setProperty('--article-font-scale', String(clamped));
    return clamped;
  }

  setTheme(getTheme());
  setFontScale(getFontScale());

  var NAV_CATEGORIES = [
    { label: 'Home', href: 'index.html', key: 'home' },
    { label: 'AI & AI Tech', href: 'category/ai-and-artificial-intelligence.html', key: 'ai-and-artificial-intelligence' },
    { label: 'Technology', href: 'category/technology.html', key: 'technology' },
    { label: 'USA Trending', href: 'category/usa-trending.html', key: 'usa-trending' },
    { label: 'Business & Startups', href: 'category/business-and-startups.html', key: 'business-and-startups' },
    { label: 'Gaming', href: 'category/gaming.html', key: 'gaming' },
    { label: 'Science', href: 'category/science.html', key: 'science' },
    { label: 'Entertainment', href: 'category/entertainment.html', key: 'entertainment' },
    { label: 'Free AI Tools', href: 'category/free-ai-tools.html', key: 'free-ai-tools', isTools: true },
    { label: 'How-To Guides', href: 'category/how-to-guides.html', key: 'how-to-guides' },
    { label: 'Radar', href: 'trending.html', key: 'trending' }
  ];

  function renderHeader(activeKey) {
    var mount = document.getElementById('site-header');
    if (!mount) return;
    var now = getEasternNowLabel();
    var savedCount = getSavedSlugs().length;
    var isDark = getTheme() === 'dark';

    var navItemsHtml = NAV_CATEGORIES.map(function (item) {
      var currentAttr = item.key === activeKey ? ' aria-current="page"' : '';
      var cls = item.isTools ? ' class="nav-tools-link"' : '';
      return '<li><a href="' + resolvePath(item.href) + '"' + cls + currentAttr + '>' + escapeHtml(item.label) + '</a></li>';
    }).join('');

    mount.innerHTML =
      '<div class="utility-bar">' +
        '<div class="container utility-inner">' +
          '<div class="utility-meta">' +
            '<span class="edition-pill">U.S. Edition</span>' +
            '<span>' + escapeHtml(now.datePart) + '</span>' +
            '<span aria-label="Eastern Time">' + escapeHtml(now.timePart) + '</span>' +
            '<span>USD ($) &bull; America/New_York</span>' +
            '<a class="edition-sister-link" href="https://share.google/eRp1E9530IU6VaWJQ" target="_blank" rel="noopener noreferrer" title="Visit TrendKhoj India — Sister Publication">India Edition: TrendKhoj &nearr;</a>' +
          '</div>' +
          '<div class="utility-actions">' +
            '<a class="utility-btn" href="' + resolvePath('tools.html') + '">AI Directory</a>' +
            '<a class="utility-btn" href="' + resolvePath('saved.html') + '">Saved <span class="saved-badge" id="header-saved-count">' + savedCount + '</span></a>' +
            '<button type="button" class="utility-btn" id="notify-optin-btn">Enable Alerts</button>' +
            '<button type="button" class="utility-btn" id="theme-toggle-btn" aria-pressed="' + String(isDark) + '">' + (isDark ? 'Light Mode' : 'Dark Mode') + '</button>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="masthead">' +
        '<div class="container masthead-main">' +
          '<div class="masthead-left">' +
            '<strong>Independent U.S. Tech &amp; Trend Desk</strong>' +
            '<span>Original reporting, free AI tools &amp; verified trend sources</span>' +
          '</div>' +
          '<div class="brand-lockup">' +
            '<a href="' + resolvePath('index.html') + '" class="brand-name">US Trend Radar</a>' +
            '<p class="brand-tagline">Discover What&#39;s Trending in America.</p>' +
          '</div>' +
          '<div class="masthead-right">' +
            '<form class="header-search-form" action="' + resolvePath('search.html') + '" method="get" role="search">' +
              '<label class="sr-only" for="header-search-input">Search articles</label>' +
              '<input id="header-search-input" type="search" name="q" placeholder="Search stories..." autocomplete="off">' +
              '<button type="submit">Search</button>' +
            '</form>' +
            '<button type="button" class="mobile-menu-btn" id="mobile-menu-toggle" aria-expanded="false" aria-controls="primary-nav">Menu</button>' +
          '</div>' +
        '</div>' +
        '<nav class="primary-nav" id="primary-nav" aria-label="Primary sections">' +
          '<div class="container"><ul class="nav-list">' + navItemsHtml + '</ul></div>' +
        '</nav>' +
      '</div>' +
      '<div class="ticker-bar" aria-label="Latest headlines">' +
        '<div class="container ticker-inner">' +
          '<span class="ticker-label">Dispatch Wire</span>' +
          '<div class="ticker-items" id="breaking-ticker-items"><span>Loading U.S. dispatches...</span></div>' +
        '</div>' +
      '</div>' +
      '<div class="demo-banner">' +
        '<div class="container demo-banner-inner">' +
          '<span><span class="demo-tag">Sample Demo Edition</span> Sample articles are clearly marked as original demonstration reporting. External trend links point to official U.S. portals.</span>' +
          '<a href="' + resolvePath('about.html') + '" style="text-decoration:underline;">Editorial Standards</a>' +
        '</div>' +
      '</div>';

    bindHeaderControls();
  }

  function updateNotifyButtonState(btn) {
    if (!('Notification' in global)) {
      btn.textContent = 'Alerts N/A';
      btn.disabled = true;
      return;
    }
    if (Notification.permission === 'granted' && safeStorageGet(STORAGE_KEYS.NOTIFY_PREF, 'false') === 'true') {
      btn.textContent = 'Alerts On';
    } else if (Notification.permission === 'denied') {
      btn.textContent = 'Alerts Blocked';
    } else {
      btn.textContent = 'Enable Alerts';
    }
  }

  async function handleNotificationOptIn(ev) {
    var btn = ev.currentTarget;
    if (!('Notification' in global)) {
      alert('Browser notifications are not supported in this browser.');
      return;
    }
    if (Notification.permission === 'denied') {
      alert('Notifications are currently blocked in your browser site settings.');
      return;
    }
    if (Notification.permission === 'granted') {
      var current = safeStorageGet(STORAGE_KEYS.NOTIFY_PREF, 'false') === 'true';
      safeStorageSet(STORAGE_KEYS.NOTIFY_PREF, String(!current));
      updateNotifyButtonState(btn);
      return;
    }
    var result = await Notification.requestPermission();
    if (result === 'granted') {
      safeStorageSet(STORAGE_KEYS.NOTIFY_PREF, 'true');
      updateNotifyButtonState(btn);
      new Notification('US Trend Radar', {
        body: 'Browser alerts enabled. Push delivery requires connecting a web-push service on your host.',
        icon: resolvePath('assets/images/favicon.svg')
      });
    } else {
      updateNotifyButtonState(btn);
    }
  }

  function bindHeaderControls() {
    var themeBtn = document.getElementById('theme-toggle-btn');
    if (themeBtn) {
      themeBtn.addEventListener('click', function () {
        var next = getTheme() === 'dark' ? 'light' : 'dark';
        setTheme(next);
        themeBtn.textContent = next === 'dark' ? 'Light Mode' : 'Dark Mode';
        themeBtn.setAttribute('aria-pressed', String(next === 'dark'));
      });
    }

    var menuBtn = document.getElementById('mobile-menu-toggle');
    var nav = document.getElementById('primary-nav');
    if (menuBtn && nav) {
      menuBtn.addEventListener('click', function () {
        var open = nav.classList.toggle('open');
        menuBtn.setAttribute('aria-expanded', String(open));
      });
    }

    var notifyBtn = document.getElementById('notify-optin-btn');
    if (notifyBtn) {
      updateNotifyButtonState(notifyBtn);
      notifyBtn.addEventListener('click', handleNotificationOptIn);
    }

    global.addEventListener('ustr:saved-updated', function (ev) {
      var badge = document.getElementById('header-saved-count');
      if (badge && ev.detail) badge.textContent = String(ev.detail.count);
    });
  }

  async function populateTicker() {
    var container = document.getElementById('breaking-ticker-items');
    if (!container) return;
    try {
      var data = await getArticlesData();
      var items = data.articles.filter(function (a) { return a.breakingTicker; });
      var list = items.length ? items : data.articles.slice(0, 4);
      container.innerHTML = list.map(function (art, idx) {
        var sep = idx > 0 ? '<span class="ticker-sep" aria-hidden="true">|</span>' : '';
        return sep + '<a href="' + getArticleUrl(art) + '">[' + escapeHtml(art.category) + '] ' + escapeHtml(art.title) + '</a>';
      }).join('');
    } catch {
      container.textContent = 'U.S. Technology, AI & Business Coverage';
    }
  }

  function renderNewsletter(mountId) {
    var mount = document.getElementById(mountId || 'newsletter-mount');
    if (!mount) return;
    mount.innerHTML =
      '<div class="newsletter-box">' +
        '<div>' +
          '<span class="kicker">Morning Briefing</span>' +
          '<h2 class="newsletter-title">The US Trend Radar Daily Brief</h2>' +
          '<p class="newsletter-copy">A concise weekday summary of American AI, technology, business, and verified policy updates. No spam or hype.</p>' +
          '<p class="field-hint" style="margin-top:0.45rem;"><strong>Static-site notice:</strong> No email backend is connected yet. Submitting tests validation only; see <a href="' + resolvePath('README.md') + '" style="text-decoration:underline;">README.md</a> or toggle setup instructions below to wire Netlify Forms, Buttondown, or Mailchimp.</p>' +
        '</div>' +
        '<div>' +
          '<form class="newsletter-form" id="newsletter-form" novalidate>' +
            '<label class="sr-only" for="newsletter-email">Email address</label>' +
            '<input id="newsletter-email" type="email" required placeholder="you@example.com" autocomplete="email">' +
            '<button type="submit" class="btn-primary">Preview Signup</button>' +
            '<button type="button" class="btn-secondary" id="newsletter-setup-toggle">Integration Guide</button>' +
            '<p class="form-status" id="newsletter-status" role="status" aria-live="polite"></p>' +
          '</form>' +
          '<div id="newsletter-guide" hidden style="margin-top:0.75rem;padding:0.75rem;border:1px solid var(--border-hairline);background:var(--bg-page);font-size:0.82rem;">' +
            '<strong>Connect a real newsletter backend (₹0 options):</strong>' +
            '<ol style="margin:0.4rem 0 0;padding-left:1.2rem;">' +
              '<li><strong>Netlify Forms:</strong> Add <code>data-netlify="true" name="newsletter"</code> to the form tag before deploying on Netlify (100 free submissions/month).</li>' +
              '<li><strong>Buttondown / Mailchimp / ConvertKit:</strong> Set the form <code>action</code> URL to your provider&#39;s public subscribe endpoint and <code>method="post"</code>.</li>' +
            '</ol>' +
          '</div>' +
        '</div>' +
      '</div>';

    var form = document.getElementById('newsletter-form');
    var status = document.getElementById('newsletter-status');
    var emailInput = document.getElementById('newsletter-email');
    var toggleBtn = document.getElementById('newsletter-setup-toggle');
    var guide = document.getElementById('newsletter-guide');

    if (toggleBtn && guide) {
      toggleBtn.addEventListener('click', function () { guide.hidden = !guide.hidden; });
    }
    if (form && status && emailInput) {
      form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var email = emailInput.value.trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          status.textContent = 'Please enter a valid email address.';
          return;
        }
        status.textContent = 'Validation passed for ' + email + '. Note: No backend is connected yet, so no email was transmitted or stored on a server.';
      });
    }
  }

  function renderFooter() {
    var mount = document.getElementById('site-footer');
    if (!mount) return;
    var year = new Date().getFullYear();
    mount.innerHTML =
      '<div class="container">' +
        '<div class="footer-grid">' +
          '<div>' +
            '<p class="footer-brand">US Trend Radar</p>' +
            '<p style="font-size:0.88rem;color:#d1d5db;margin:0 0 0.65rem;">Discover What&#39;s Trending in America. Independent U.S. technology, artificial intelligence, startups, science, and practical consumer guides.</p>' +
            '<p style="font-size:0.78rem;color:#9ca3af;margin:0;">Audience: United States &bull; Currency: USD ($) &bull; Timezone: America/New_York (ET)</p>' +
          '</div>' +
          '<div class="footer-col">' +
            '<h3>Sections</h3>' +
            '<ul class="footer-links">' +
              '<li><a href="' + resolvePath('category/ai-and-artificial-intelligence.html') + '">AI &amp; Artificial Intelligence</a></li>' +
              '<li><a href="' + resolvePath('category/technology.html') + '">Technology</a></li>' +
              '<li><a href="' + resolvePath('category/usa-trending.html') + '">USA Trending</a></li>' +
              '<li><a href="' + resolvePath('category/business-and-startups.html') + '">Business &amp; Startups</a></li>' +
              '<li><a href="' + resolvePath('category/gaming.html') + '">Gaming</a></li>' +
              '<li><a href="' + resolvePath('category/science.html') + '">Science</a></li>' +
              '<li><a href="' + resolvePath('category/entertainment.html') + '">Entertainment</a></li>' +
            '</ul>' +
          '</div>' +
          '<div class="footer-col">' +
            '<h3>Reader Tools</h3>' +
            '<ul class="footer-links">' +
              '<li><a href="' + resolvePath('tools.html') + '">Free AI Tools Directory</a></li>' +
              '<li><a href="' + resolvePath('category/how-to-guides.html') + '">How-To Guides</a></li>' +
              '<li><a href="' + resolvePath('trending.html') + '">Trending Radar (USA)</a></li>' +
              '<li><a href="' + resolvePath('search.html') + '">Smart Article Search</a></li>' +
              '<li><a href="' + resolvePath('saved.html') + '">Saved Articles &amp; History</a></li>' +
            '</ul>' +
          '</div>' +
          '<div class="footer-col">' +
            '<h3>Publication &amp; Legal</h3>' +
            '<ul class="footer-links">' +
              '<li><a href="' + resolvePath('about.html') + '">About Us</a></li>' +
              '<li><a href="' + resolvePath('contact.html') + '">Contact Us</a></li>' +
              '<li><a href="' + resolvePath('privacy.html') + '">Privacy Policy</a></li>' +
              '<li><a href="' + resolvePath('terms.html') + '">Terms &amp; Conditions</a></li>' +
              '<li><a href="' + resolvePath('disclaimer.html') + '">Disclaimer &amp; Disclosures</a></li>' +
              '<li><a href="' + resolvePath('sitemap.xml') + '">XML Sitemap</a></li>' +
              '<li><a class="footer-sister-link" href="https://share.google/eRp1E9530IU6VaWJQ" target="_blank" rel="noopener noreferrer">Sister Edition: TrendKhoj India &nearr;</a></li>' +
            '</ul>' +
          '</div>' +
        '</div>' +
        '<div class="footer-bottom">' +
          '<span>&copy; ' + year + ' US Trend Radar. Sample Demo Digital Publication.</span>' +
          '<span>Advertising spaces are clearly labeled. Affiliate relationships are disclosed under FTC guidelines.</span>' +
        '</div>' +
      '</div>';
  }

  function renderArticleCard(article, options) {
    var opts = options || {};
    var readMins = estimateReadingTime(article);
    var saved = isSaved(article.slug);
    var url = getArticleUrl(article);
    var demoBadge = article.isDemo ? '<span class="demo-tag">Demo</span>' : '';

    return (
      '<article class="editorial-card">' +
        (opts.hideImage ? '' :
          '<a class="card-thumb" href="' + url + '">' +
            '<img src="' + escapeHtml(resolvePath(article.featuredImage)) + '" alt="' + escapeHtml(article.featuredImageAlt || article.title) + '" loading="lazy" width="640" height="360">' +
          '</a>') +
        '<div class="kicker-row">' +
          '<a class="kicker" href="' + getCategoryUrl(article.categorySlug) + '">' + escapeHtml(article.category) + '</a>' +
          demoBadge +
        '</div>' +
        '<h3 class="card-title"><a href="' + url + '">' + escapeHtml(article.title) + '</a></h3>' +
        '<p class="card-desc">' + escapeHtml(article.description) + '</p>' +
        '<div class="story-meta">' +
          '<div class="story-meta-left">' +
            '<span>By ' + escapeHtml(article.author) + '</span>' +
            '<span>&bull;</span>' +
            '<time datetime="' + escapeHtml(article.publishedAt) + '">' + escapeHtml(formatEasternDate(article.publishedAt)) + '</time>' +
            '<span>&bull;</span>' +
            '<span>' + readMins + ' min read</span>' +
          '</div>' +
          '<button type="button" class="bookmark-btn" data-bookmark-slug="' + escapeHtml(article.slug) + '" aria-pressed="' + String(saved) + '">' +
            (saved ? 'Saved' : 'Save') +
          '</button>' +
        '</div>' +
      '</article>'
    );
  }

  function bindBookmarkButtons(root) {
    var scope = root || document;
    scope.querySelectorAll('[data-bookmark-slug]').forEach(function (btn) {
      if (btn.dataset.bound === '1') return;
      btn.dataset.bound = '1';
      btn.addEventListener('click', function () {
        var slug = btn.getAttribute('data-bookmark-slug');
        var nowSaved = toggleSaved(slug);
        document.querySelectorAll('[data-bookmark-slug]').forEach(function (match) {
          if (match.getAttribute('data-bookmark-slug') === slug) {
            match.setAttribute('aria-pressed', String(nowSaved));
            match.textContent = nowSaved ? 'Saved' : 'Save';
          }
        });
      });
    });
  }

  function initShell(activeKey) {
    renderHeader(activeKey);
    renderFooter();
    populateTicker();
  }

  /* ---- Page Initializers ---- */
  async function initHome() {
    initShell('home');
    renderNewsletter('newsletter-mount');

    try {
      var results = await Promise.all([getArticlesData(), getTrendsData(), getToolsData(), getConfig()]);
      var articles = results[0].articles;
      var trends = results[1];
      var tools = results[2];
      var config = results[3];

      // Lead & Picks
      var leadMount = document.getElementById('lead-story-mount');
      var picksMount = document.getElementById('editors-picks-mount');
      if (leadMount && picksMount && articles.length) {
        var lead = articles.find(function (a) { return a.featured; }) || articles[0];
        var leadUrl = getArticleUrl(lead);
        var leadSaved = isSaved(lead.slug);
        leadMount.innerHTML =
          '<figure class="lead-media">' +
            '<a href="' + leadUrl + '"><img src="' + escapeHtml(resolvePath(lead.featuredImage)) + '" alt="' + escapeHtml(lead.featuredImageAlt || lead.title) + '" width="960" height="540"></a>' +
            '<figcaption class="media-caption">' + escapeHtml(lead.featuredImageCaption || lead.featuredImageAlt) + '</figcaption>' +
          '</figure>' +
          '<div class="kicker-row">' +
            '<a class="kicker" href="' + getCategoryUrl(lead.categorySlug) + '">' + escapeHtml(lead.category) + '</a>' +
            (lead.isDemo ? '<span class="demo-tag">Sample Demo Story</span>' : '') +
          '</div>' +
          '<h1 class="lead-headline"><a href="' + leadUrl + '">' + escapeHtml(lead.title) + '</a></h1>' +
          '<p class="lead-dek">' + escapeHtml(lead.description) + '</p>' +
          '<div class="story-meta">' +
            '<div class="story-meta-left">' +
              '<span><strong>By ' + escapeHtml(lead.author) + '</strong> (' + escapeHtml(lead.authorRole || 'Staff Reporter') + ')</span>' +
              '<span>&bull;</span>' +
              '<time datetime="' + escapeHtml(lead.publishedAt) + '">' + escapeHtml(formatEasternDate(lead.publishedAt, true)) + '</time>' +
              '<span>&bull;</span>' +
              '<span>' + estimateReadingTime(lead) + ' min read</span>' +
            '</div>' +
            '<button type="button" class="bookmark-btn" data-bookmark-slug="' + escapeHtml(lead.slug) + '" aria-pressed="' + String(leadSaved) + '">' + (leadSaved ? 'Saved' : 'Save Story') + '</button>' +
          '</div>';

        var picks = articles.filter(function (a) { return a.slug !== lead.slug && a.editorsPick; }).slice(0, 4);
        picksMount.innerHTML = picks.map(function (art) {
          var saved = isSaved(art.slug);
          return (
            '<article class="pick-item">' +
              '<div class="kicker-row"><a class="kicker" href="' + getCategoryUrl(art.categorySlug) + '">' + escapeHtml(art.category) + '</a>' + (art.isDemo ? '<span class="demo-tag">Demo</span>' : '') + '</div>' +
              '<h3 class="pick-title"><a href="' + getArticleUrl(art) + '">' + escapeHtml(art.title) + '</a></h3>' +
              '<p class="pick-desc">' + escapeHtml(art.description) + '</p>' +
              '<div class="story-meta">' +
                '<div class="story-meta-left"><span>' + escapeHtml(art.author) + '</span><span>&bull;</span><span>' + estimateReadingTime(art) + ' min read</span></div>' +
                '<button type="button" class="bookmark-btn" data-bookmark-slug="' + escapeHtml(art.slug) + '" aria-pressed="' + String(saved) + '">' + (saved ? 'Saved' : 'Save') + '</button>' +
              '</div>' +
            '</article>'
          );
        }).join('');
      }

      // Latest & Most Read
      var latestMount = document.getElementById('latest-news-mount');
      var mostReadMount = document.getElementById('most-read-mount');
      if (latestMount && mostReadMount) {
        latestMount.innerHTML = articles.slice(0, 6).map(function (art) { return renderArticleCard(art); }).join('');
        var counts = getReadCounts();
        var hasLocalReads = Object.keys(counts).length > 0;
        var ranked = articles.slice().sort(function (a, b) {
          var diff = (counts[b.slug] || 0) - (counts[a.slug] || 0);
          return diff !== 0 ? diff : new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime();
        }).slice(0, 5);
        mostReadMount.innerHTML =
          '<ol class="most-read-list">' +
            ranked.map(function (art) {
              var views = counts[art.slug] || 0;
              var viewLabel = hasLocalReads && views > 0 ? ' &bull; ' + views + ' local view' + (views === 1 ? '' : 's') : '';
              return '<li><div><a href="' + getCategoryUrl(art.categorySlug) + '" class="kicker" style="font-size:0.68rem;">' + escapeHtml(art.category) + '</a><div style="font-family:var(--font-serif);font-weight:700;font-size:1rem;line-height:1.25;margin-top:0.15rem;"><a href="' + getArticleUrl(art) + '">' + escapeHtml(art.title) + '</a></div><div style="font-size:0.75rem;color:var(--text-muted);margin-top:0.2rem;">' + escapeHtml(formatEasternDate(art.publishedAt)) + viewLabel + '</div></div></li>';
            }).join('') +
          '</ol>' +
          '<p class="most-read-note">' + (config && config.analyticsConnected ? 'Ranked by verified site analytics.' : '<strong>Analytics notice:</strong> Sitewide analytics are not connected yet. This list reflects ' + (hasLocalReads ? 'your local browser reading activity' : 'editorial recency baseline') + ' — never fabricated view counts.') + '</p>';
      }

      // Trending Radar
      var sourcesMount = document.getElementById('trending-sources-mount');
      var editorialMount = document.getElementById('trending-editorial-mount');
      var tsEl = document.getElementById('radar-last-updated');
      if (sourcesMount && editorialMount && trends) {
        if (tsEl) tsEl.textContent = 'Sources checked: ' + formatEasternDate(trends.lastUpdated, true);
        sourcesMount.innerHTML = trends.officialTrendSources.slice(0, 4).map(function (item) {
          return '<li class="radar-item"><span class="radar-source-badge">' + escapeHtml(item.kind) + '</span><span class="field-hint">' + escapeHtml(item.sourceName) + ' &bull; Checked ' + escapeHtml(formatEasternDate(item.checkedAt, true)) + '</span><p class="radar-item-title"><a href="' + escapeHtml(item.sourceUrl) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(item.topic) + ' &nearr;</a></p><p class="radar-item-note">' + escapeHtml(item.note) + '</p></li>';
        }).join('');
        editorialMount.innerHTML = trends.editorialWatchlist.map(function (item) {
          return '<li class="radar-item"><span class="radar-source-badge editorial">' + escapeHtml(item.kind) + '</span><span class="field-hint">' + escapeHtml(item.category) + '</span><p class="radar-item-title"><a href="' + resolvePath('articles/' + encodeURIComponent(item.articleSlug) + '.html') + '">' + escapeHtml(item.title) + '</a></p><p class="radar-item-note">' + escapeHtml(item.summary) + '</p></li>';
        }).join('');
      }

      function renderBand(mountId, slugs, limit) {
        var el = document.getElementById(mountId);
        if (!el) return;
        el.innerHTML = articles.filter(function (a) { return slugs.indexOf(a.categorySlug) !== -1; }).slice(0, limit).map(function (a) { return renderArticleCard(a); }).join('');
      }
      renderBand('ai-tech-mount', ['ai-and-artificial-intelligence', 'technology'], 3);
      renderBand('business-startups-mount', ['business-and-startups', 'usa-trending'], 3);
      renderBand('gaming-entertainment-mount', ['gaming', 'entertainment'], 2);
      renderBand('science-guides-mount', ['science', 'how-to-guides'], 3);

      var toolsSpotlight = document.getElementById('free-tools-spotlight');
      if (toolsSpotlight && tools && Array.isArray(tools.tools)) {
        toolsSpotlight.innerHTML = tools.tools.slice(0, 4).map(function (t) {
          return '<article class="tool-card"><div class="tool-head"><div class="tool-monogram" style="background:' + escapeHtml(t.accent || '#0d1b2a') + ';" aria-hidden="true">' + escapeHtml(t.monogram) + '</div><div><h3 class="tool-name">' + escapeHtml(t.name) + '</h3><div class="tool-dev">' + escapeHtml(t.developer) + ' &bull; ' + escapeHtml(t.category) + '</div></div></div><span class="tool-free-badge">' + escapeHtml(t.freePlan) + '</span><p class="tool-desc">' + escapeHtml(t.description) + '</p><p class="tool-usecase"><strong>Best for:</strong> ' + escapeHtml(t.bestUseCase) + '</p><div class="tool-links"><a href="' + escapeHtml(t.officialUrl) + '" target="_blank" rel="noopener noreferrer">Official Site &nearr;</a><a href="' + escapeHtml(t.pricingUrl) + '" target="_blank" rel="noopener noreferrer">Verify Plan Terms</a></div></article>';
        }).join('');
      }

      bindBookmarkButtons(document);
    } catch (err) {
      console.error(err);
    }
  }

  async function initCategory() {
    var params = new URLSearchParams(global.location.search);
    var catSlug = document.body.getAttribute('data-category-slug') || params.get('cat') || 'technology';
    initShell(catSlug);
    renderNewsletter('newsletter-mount');

    try {
      var res = await Promise.all([getConfig(), getArticlesData(), getToolsData()]);
      var config = res[0];
      var articles = res[1].articles;
      var tools = res[2].tools;
      var catMeta = (config.categories || []).find(function (c) { return c.slug === catSlug; }) || { name: catSlug, slug: catSlug, description: '' };

      var titleEl = document.getElementById('category-title');
      var descEl = document.getElementById('category-description');
      var crumbEl = document.getElementById('category-crumb');
      var listEl = document.getElementById('category-articles-mount');
      var toolsWrap = document.getElementById('category-tools-preview');

      if (titleEl) titleEl.textContent = catMeta.name;
      if (descEl) descEl.textContent = catMeta.description;
      if (crumbEl) crumbEl.textContent = catMeta.name;

      var matching = articles.filter(function (a) { return a.categorySlug === catSlug; });
      if (listEl) {
        listEl.innerHTML = matching.length
          ? matching.map(function (a) { return renderArticleCard(a); }).join('')
          : '<div class="empty-state">No articles in this category yet.</div>';
        bindBookmarkButtons(listEl);
      }

      if (toolsWrap && catSlug === 'free-ai-tools') {
        toolsWrap.hidden = false;
        var grid = document.getElementById('category-tools-grid');
        if (grid) {
          grid.innerHTML = tools.slice(0, 6).map(function (t) {
            return '<article class="tool-card"><div class="tool-head"><div class="tool-monogram" style="background:' + escapeHtml(t.accent || '#0d1b2a') + ';">' + escapeHtml(t.monogram) + '</div><div><h3 class="tool-name">' + escapeHtml(t.name) + '</h3><div class="tool-dev">' + escapeHtml(t.developer) + '</div></div></div><span class="tool-free-badge">' + escapeHtml(t.freePlan) + '</span><p class="tool-desc">' + escapeHtml(t.description) + '</p><div class="tool-links"><a href="' + escapeHtml(t.officialUrl) + '" target="_blank" rel="noopener noreferrer">Official Site &nearr;</a><a href="' + resolvePath('tools.html') + '">View All ' + tools.length + ' Tools</a></div></article>';
          }).join('');
        }
      }
    } catch (err) {
      console.error(err);
    }
  }

  async function initArticle() {
    var params = new URLSearchParams(global.location.search);
    var slug = params.get('slug') || document.body.getAttribute('data-article-slug') || '';
    if (!slug) {
      var m = global.location.pathname.replace(/\/+$/, '').match(/\/articles\/([^/]+?)(?:\.html)?$/);
      if (m) slug = decodeURIComponent(m[1]);
    }

    try {
      var data = await getArticlesData();
      var article = data.articles.find(function (a) { return a.slug === slug; });
      if (!article) {
        initShell('home');
        var emptyMount = document.getElementById('article-page-mount');
        if (emptyMount) {
          emptyMount.innerHTML = '<div class="container" style="padding:3rem 1.25rem;"><div class="empty-state"><h1>Article Not Found</h1><p>No article matched slug <code>' + escapeHtml(slug) + '</code>.</p><p><a href="' + resolvePath('index.html') + '" class="btn-primary" style="display:inline-block;">Return to Front Page</a></p></div></div>';
        }
        return;
      }

      initShell(article.categorySlug);
      var mount = document.getElementById('article-page-mount');
      if (!mount) return;
      document.title = (article.seoTitle || article.title) + ' — US Trend Radar';

      var readMins = estimateReadingTime(article);
      var saved = isSaved(article.slug);
      var sections = Array.isArray(article.sections) ? article.sections : [];
      var tocHtml = sections.map(function (sec, i) {
        var id = 'sec-' + (i + 1) + '-' + slugify(sec.heading);
        return '<li><a href="#' + id + '" data-toc-target="' + id + '">' + escapeHtml(sec.heading) + '</a></li>';
      }).join('');

      var bodyHtml = sections.map(function (sec, i) {
        var id = 'sec-' + (i + 1) + '-' + slugify(sec.heading);
        var paras = (sec.paragraphs || []).map(function (p) { return '<p>' + escapeHtml(p) + '</p>'; }).join('');
        var midAd = i === 1 ? '<aside class="ad-slot" aria-label="Advertisement"><span class="ad-label">Advertisement &bull; In-Article Placement</span><p class="ad-placeholder-text">Legitimate Google AdSense or direct sponsorship unit ready for integration (no fake ad displayed).</p></aside>' : '';
        return '<section id="' + id + '"><h2>' + escapeHtml(sec.heading) + '</h2>' + paras + '</section>' + midAd;
      }).join('');

      var sourcesHtml = (article.sources && article.sources.length)
        ? '<div class="sources-box"><h2>Primary Sources &amp; External References</h2><ul>' +
          article.sources.map(function (src) {
            return '<li><a href="' + escapeHtml(src.url) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(src.label || src.url) + ' &nearr;</a></li>';
          }).join('') + '</ul></div>'
        : '';

      var topicsHtml = (Array.isArray(article.keywords) && article.keywords.length)
        ? '<div class="topics-bar" aria-label="Topics covered"><span class="topics-label">Topics:</span> ' +
          article.keywords.map(function (kw) {
            return '<a class="topic-chip" href="' + resolvePath('search.html?q=' + encodeURIComponent(kw)) + '">' + escapeHtml(kw) + '</a>';
          }).join('') + '</div>'
        : '';

      var idx = data.articles.findIndex(function (a) { return a.slug === article.slug; });
      var prevArt = idx > 0 ? data.articles[idx - 1] : null;
      var nextArt = idx >= 0 && idx < data.articles.length - 1 ? data.articles[idx + 1] : null;
      var related = data.articles.filter(function (a) { return a.slug !== article.slug && a.categorySlug === article.categorySlug; })
        .concat(data.articles.filter(function (a) { return a.slug !== article.slug && a.categorySlug !== article.categorySlug; }))
        .slice(0, 3);

      mount.innerHTML =
        '<div class="container">' +
          '<nav class="breadcrumb" aria-label="Breadcrumb"><a href="' + resolvePath('index.html') + '">Home</a> <span>/</span> <a href="' + getCategoryUrl(article.categorySlug) + '">' + escapeHtml(article.category) + '</a> <span>/</span> <span aria-current="page">' + escapeHtml(article.title) + '</span></nav>' +
          '<div class="article-layout">' +
            '<article>' +
              '<header class="article-header">' +
                '<div class="kicker-row"><a class="kicker" href="' + getCategoryUrl(article.categorySlug) + '">' + escapeHtml(article.category) + '</a>' + (article.isDemo ? '<span class="demo-tag">Sample Demo Article</span>' : '') + '</div>' +
                '<h1 class="article-headline">' + escapeHtml(article.title) + '</h1>' +
                '<p class="article-dek">' + escapeHtml(article.description) + '</p>' +
                '<div class="article-byline-bar">' +
                  '<div><strong>By ' + escapeHtml(article.author) + '</strong>' + (article.authorRole ? ' &mdash; ' + escapeHtml(article.authorRole) : '') + '<br><span>Published: <time datetime="' + escapeHtml(article.publishedAt) + '">' + escapeHtml(formatEasternDate(article.publishedAt, true)) + '</time></span>' + (article.updatedAt ? ' &bull; <span>Updated: <time datetime="' + escapeHtml(article.updatedAt) + '">' + escapeHtml(formatEasternDate(article.updatedAt, true)) + '</time></span>' : '') + ' &bull; <span>' + readMins + ' min read</span></div>' +
                  '<div class="article-controls">' +
                    '<button type="button" class="control-btn" id="font-dec-btn" aria-label="Decrease text size">A-</button>' +
                    '<button type="button" class="control-btn" id="font-reset-btn" aria-label="Reset text size">A</button>' +
                    '<button type="button" class="control-btn" id="font-inc-btn" aria-label="Increase text size">A+</button>' +
                    '<button type="button" class="bookmark-btn" data-bookmark-slug="' + escapeHtml(article.slug) + '" aria-pressed="' + String(saved) + '">' + (saved ? 'Saved' : 'Save Article') + '</button>' +
                  '</div>' +
                '</div>' +
              '</header>' +
              '<figure class="article-figure"><img src="' + escapeHtml(resolvePath(article.featuredImage)) + '" alt="' + escapeHtml(article.featuredImageAlt || article.title) + '" width="960" height="540"><figcaption class="media-caption">' + escapeHtml(article.featuredImageCaption || article.featuredImageAlt || '') + '</figcaption></figure>' +
              '<div class="article-body" id="article-body-content">' + bodyHtml + '</div>' +
              topicsHtml +
              sourcesHtml +
              '<div class="share-bar" aria-label="Share this article"><strong style="font-size:0.84rem;margin-right:0.25rem;">Share:</strong><a class="control-btn" id="share-x" target="_blank" rel="noopener noreferrer">Post on X</a><a class="control-btn" id="share-fb" target="_blank" rel="noopener noreferrer">Facebook</a><a class="control-btn" id="share-wa" target="_blank" rel="noopener noreferrer">WhatsApp</a><button type="button" class="control-btn" id="share-native">Share Device</button><button type="button" class="control-btn" id="share-copy">Copy Link</button><span class="field-hint" id="share-feedback" role="status" aria-live="polite"></span></div>' +
              '<nav class="article-prev-next" aria-label="Adjacent articles">' +
                (prevArt ? '<a class="prev-next-card" href="' + getArticleUrl(prevArt) + '"><span class="prev-next-label">&larr; Newer Article</span><strong>' + escapeHtml(prevArt.title) + '</strong></a>' : '<div class="prev-next-card"><span class="prev-next-label">Latest Edition</span><span>You are reading the newest story.</span></div>') +
                (nextArt ? '<a class="prev-next-card" href="' + getArticleUrl(nextArt) + '"><span class="prev-next-label">Previous Article &rarr;</span><strong>' + escapeHtml(nextArt.title) + '</strong></a>' : '<div class="prev-next-card"><span class="prev-next-label">Archive End</span><span>Browse full archive via Search.</span></div>') +
              '</nav>' +
            '</article>' +
            '<aside aria-label="Article navigation and related reading">' +
              '<div class="toc-box"><h2>Table of Contents</h2><ol class="toc-list" id="toc-list">' + tocHtml + '</ol></div>' +
              '<div class="ad-slot" aria-label="Advertisement"><span class="ad-label">Advertisement &bull; 300x250 Sidebar</span><p class="ad-placeholder-text">Reserved Google AdSense or direct sponsor placement.</p></div>' +
              '<div class="toc-box"><h2>Related Coverage</h2><div style="display:flex;flex-direction:column;gap:0.85rem;">' + related.map(function (rel) { return '<div><a class="kicker" href="' + getCategoryUrl(rel.categorySlug) + '" style="font-size:0.68rem;">' + escapeHtml(rel.category) + '</a><div style="font-family:var(--font-serif);font-weight:700;font-size:0.98rem;line-height:1.25;margin-top:0.15rem;"><a href="' + getArticleUrl(rel) + '">' + escapeHtml(rel.title) + '</a></div></div>'; }).join('') + '</div></div>' +
            '</aside>' +
          '</div>' +
          '<section class="section-block" style="border-bottom:0;" id="newsletter-mount"></section>' +
        '</div>';

      recordArticleView(article.slug);
      bindBookmarkButtons(document);
      renderNewsletter('newsletter-mount');

      var dec = document.getElementById('font-dec-btn');
      var rst = document.getElementById('font-reset-btn');
      var inc = document.getElementById('font-inc-btn');
      if (dec) dec.addEventListener('click', function () { setFontScale(getFontScale() - 0.08); });
      if (rst) rst.addEventListener('click', function () { setFontScale(1); });
      if (inc) inc.addEventListener('click', function () { setFontScale(getFontScale() + 0.08); });

      var progressEl = document.getElementById('reading-progress-bar');
      var bodyEl = document.getElementById('article-body-content');
      function updateProgress() {
        if (!progressEl || !bodyEl) return;
        var rect = bodyEl.getBoundingClientRect();
        var total = Math.max(1, bodyEl.offsetHeight - global.innerHeight * 0.4);
        var passed = Math.max(0, -rect.top + 80);
        progressEl.style.width = Math.min(100, Math.round((passed / total) * 100)) + '%';
      }
      global.addEventListener('scroll', updateProgress, { passive: true });
      updateProgress();

      var tocLinks = document.querySelectorAll('[data-toc-target]');
      if ('IntersectionObserver' in global && tocLinks.length) {
        var obs = new IntersectionObserver(function (entries) {
          entries.forEach(function (entry) {
            if (entry.isIntersecting) {
              tocLinks.forEach(function (l) { l.classList.toggle('active', l.getAttribute('data-toc-target') === entry.target.id); });
            }
          });
        }, { rootMargin: '-15% 0px -70% 0px' });
        tocLinks.forEach(function (link) {
          var target = document.getElementById(link.getAttribute('data-toc-target'));
          if (target) obs.observe(target);
        });
      }

      var shareUrl = global.location.href;
      var encUrl = encodeURIComponent(shareUrl);
      var encTitle = encodeURIComponent(article.title + ' — US Trend Radar');
      var xBtn = document.getElementById('share-x');
      var fbBtn = document.getElementById('share-fb');
      var waBtn = document.getElementById('share-wa');
      var nativeBtn = document.getElementById('share-native');
      var copyBtn = document.getElementById('share-copy');
      var feedback = document.getElementById('share-feedback');
      if (xBtn) xBtn.href = 'https://twitter.com/intent/tweet?url=' + encUrl + '&text=' + encTitle;
      if (fbBtn) fbBtn.href = 'https://www.facebook.com/sharer/sharer.php?u=' + encUrl;
      if (waBtn) waBtn.href = 'https://api.whatsapp.com/send?text=' + encTitle + '%20' + encUrl;
      if (nativeBtn) {
        if (!navigator.share) nativeBtn.hidden = true;
        else nativeBtn.addEventListener('click', async function () {
          try { await navigator.share({ title: article.title, text: article.description, url: shareUrl }); } catch {}
        });
      }
      if (copyBtn) {
        copyBtn.addEventListener('click', async function () {
          try {
            await navigator.clipboard.writeText(shareUrl);
            if (feedback) feedback.textContent = 'Link copied to clipboard.';
          } catch {
            if (feedback) feedback.textContent = 'Copy link from address bar: ' + shareUrl;
          }
        });
      }
    } catch (err) {
      console.error(err);
    }
  }

  async function initSearch() {
    initShell('search');
    var params = new URLSearchParams(global.location.search);
    var qInput = document.getElementById('search-q');
    var catSelect = document.getElementById('search-category');
    var dateSelect = document.getElementById('search-date-range');
    var exactDateInput = document.getElementById('search-exact-date');
    var resultsEl = document.getElementById('search-results-mount');
    var countEl = document.getElementById('search-count');
    var resetBtn = document.getElementById('search-reset-btn');
    if (qInput && params.get('q')) qInput.value = params.get('q');

    try {
      var res = await Promise.all([getConfig(), getArticlesData()]);
      var config = res[0];
      var articles = res[1].articles;
      if (catSelect) {
        (config.categories || []).forEach(function (cat) {
          var opt = document.createElement('option');
          opt.value = cat.slug;
          opt.textContent = cat.name;
          catSelect.appendChild(opt);
        });
        if (params.get('category')) catSelect.value = params.get('category');
      }

      function matchesDate(publishedAt, dateFilter, exactDate) {
        var pubDate = new Date(publishedAt);
        if (Number.isNaN(pubDate.getTime())) return true;
        if (exactDate) {
          return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(pubDate) === exactDate;
        }
        if (dateFilter === 'all') return true;
        var days = parseInt(dateFilter, 10);
        return !days || pubDate.getTime() >= Date.now() - days * 86400000;
      }

      function runSearch() {
        var query = (qInput ? qInput.value : '').trim().toLowerCase();
        var cat = catSelect ? catSelect.value : 'all';
        var dateFilter = dateSelect ? dateSelect.value : 'all';
        var exactDate = exactDateInput ? exactDateInput.value : '';
        var filtered = articles.filter(function (art) {
          if (cat !== 'all' && art.categorySlug !== cat) return false;
          if (!matchesDate(art.publishedAt, dateFilter, exactDate)) return false;
          return !query || getArticleText(art).toLowerCase().indexOf(query) !== -1;
        });
        if (countEl) countEl.textContent = filtered.length + ' article' + (filtered.length === 1 ? '' : 's') + ' matched' + (query ? ' for "' + query + '"' : '') + '.';
        if (resultsEl) {
          resultsEl.innerHTML = filtered.length
            ? filtered.map(function (a) { return renderArticleCard(a); }).join('')
            : '<div class="empty-state" style="grid-column:1/-1;">No matching articles found.</div>';
          bindBookmarkButtons(resultsEl);
        }
      }

      [qInput, catSelect, dateSelect, exactDateInput].forEach(function (el) { if (el) el.addEventListener('input', runSearch); });
      if (catSelect) catSelect.addEventListener('change', runSearch);
      if (dateSelect) dateSelect.addEventListener('change', runSearch);
      if (resetBtn) {
        resetBtn.addEventListener('click', function () {
          if (qInput) qInput.value = '';
          if (catSelect) catSelect.value = 'all';
          if (dateSelect) dateSelect.value = 'all';
          if (exactDateInput) exactDateInput.value = '';
          runSearch();
        });
      }
      runSearch();
    } catch (err) {
      console.error(err);
    }
  }

  async function initTools() {
    initShell('free-ai-tools');
    renderNewsletter('newsletter-mount');
    var qInput = document.getElementById('tools-q');
    var catSelect = document.getElementById('tools-category');
    var gridEl = document.getElementById('tools-directory-grid');
    var countEl = document.getElementById('tools-count');
    var verifiedEl = document.getElementById('tools-verified-date');

    try {
      var data = await getToolsData();
      var tools = data.tools || [];
      if (verifiedEl && data.lastVerified) {
        verifiedEl.textContent = 'Plan details checked: ' + formatEasternDate(data.lastVerified, true) + ' — ' + data.verificationNote;
      }
      Array.from(new Set(tools.map(function (t) { return t.category; }))).sort().forEach(function (c) {
        if (!catSelect) return;
        var opt = document.createElement('option');
        opt.value = c;
        opt.textContent = c;
        catSelect.appendChild(opt);
      });

      function render() {
        var query = (qInput ? qInput.value : '').trim().toLowerCase();
        var cat = catSelect ? catSelect.value : 'all';
        var filtered = tools.filter(function (t) {
          if (cat !== 'all' && t.category !== cat) return false;
          if (!query) return true;
          return [t.name, t.developer, t.category, t.description, t.bestUseCase, t.freePlanDetails].join(' ').toLowerCase().indexOf(query) !== -1;
        });
        if (countEl) countEl.textContent = 'Showing ' + filtered.length + ' of ' + tools.length + ' tools with verified free tiers or open-source releases.';
        if (gridEl) {
          gridEl.innerHTML = filtered.length
            ? filtered.map(function (t) {
                return '<article class="tool-card"><div class="tool-head"><div class="tool-monogram" style="background:' + escapeHtml(t.accent || '#0d1b2a') + ';" aria-hidden="true">' + escapeHtml(t.monogram) + '</div><div><h2 class="tool-name">' + escapeHtml(t.name) + '</h2><div class="tool-dev">' + escapeHtml(t.developer) + ' &bull; ' + escapeHtml(t.category) + '</div></div></div><span class="tool-free-badge">' + escapeHtml(t.freePlan) + '</span><p class="tool-desc">' + escapeHtml(t.description) + '</p><p class="tool-usecase"><strong>Free plan scope:</strong> ' + escapeHtml(t.freePlanDetails) + '</p><p class="tool-usecase"><strong>Best use case:</strong> ' + escapeHtml(t.bestUseCase) + '</p><div class="tool-links"><a href="' + escapeHtml(t.officialUrl) + '" target="_blank" rel="noopener noreferrer">Official Website &nearr;</a><a href="' + escapeHtml(t.pricingUrl) + '" target="_blank" rel="noopener noreferrer">Pricing / Terms</a></div></article>';
              }).join('')
            : '<div class="empty-state" style="grid-column:1/-1;">No tools matched your search filter.</div>';
        }
      }
      if (qInput) qInput.addEventListener('input', render);
      if (catSelect) catSelect.addEventListener('change', render);
      render();
    } catch (err) {
      console.error(err);
    }
  }

  async function initTrending() {
    initShell('trending');
    renderNewsletter('newsletter-mount');
    var officialMount = document.getElementById('radar-official-list');
    var editorialMount = document.getElementById('radar-editorial-list');
    var updatedMount = document.getElementById('radar-page-updated');
    var disclaimerMount = document.getElementById('radar-disclaimer');

    try {
      var data = await getTrendsData();
      if (updatedMount) updatedMount.textContent = 'Last verified: ' + formatEasternDate(data.lastUpdated, true);
      if (disclaimerMount) disclaimerMount.textContent = data.disclaimer;
      if (officialMount) {
        officialMount.innerHTML = data.officialTrendSources.map(function (item) {
          return '<article class="tool-card"><div><span class="radar-source-badge">' + escapeHtml(item.kind) + '</span> <span class="field-hint">' + escapeHtml(item.category) + '</span></div><h3 class="card-title" style="margin:0.2rem 0;"><a href="' + escapeHtml(item.sourceUrl) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(item.topic) + ' &nearr;</a></h3><p class="tool-desc">' + escapeHtml(item.note) + '</p><div class="tool-links"><span>Source: ' + escapeHtml(item.sourceName) + '</span><span class="field-hint">Checked ' + escapeHtml(formatEasternDate(item.checkedAt, true)) + '</span></div></article>';
        }).join('');
      }
      if (editorialMount) {
        editorialMount.innerHTML = data.editorialWatchlist.map(function (item) {
          return '<article class="tool-card"><div><span class="radar-source-badge editorial">' + escapeHtml(item.kind) + '</span> <span class="field-hint">' + escapeHtml(item.category) + '</span></div><h3 class="card-title" style="margin:0.2rem 0;"><a href="' + resolvePath('articles/' + encodeURIComponent(item.articleSlug) + '.html') + '">' + escapeHtml(item.title) + '</a></h3><p class="tool-desc">' + escapeHtml(item.summary) + '</p><div class="tool-links"><a href="' + resolvePath('articles/' + encodeURIComponent(item.articleSlug) + '.html') + '">Read Demo Analysis &rarr;</a></div></article>';
        }).join('');
      }
    } catch (err) {
      console.error(err);
    }
  }

  async function initSaved() {
    initShell('saved');
    var savedMount = document.getElementById('saved-articles-mount');
    var historyMount = document.getElementById('reading-history-mount');
    var clearSavedBtn = document.getElementById('clear-saved-btn');
    var clearHistoryBtn = document.getElementById('clear-history-btn');

    try {
      var data = await getArticlesData();
      var bySlug = new Map(data.articles.map(function (a) { return [a.slug, a]; }));

      function renderLists() {
        var savedArticles = getSavedSlugs().map(function (s) { return bySlug.get(s); }).filter(Boolean);
        if (savedMount) {
          savedMount.innerHTML = savedArticles.length
            ? savedArticles.map(function (a) { return renderArticleCard(a); }).join('')
            : '<div class="empty-state" style="grid-column:1/-1;">You have no saved articles yet. Click <strong>Save</strong> on any story to bookmark it.</div>';
          bindBookmarkButtons(savedMount);
        }
        var history = getReadingHistory();
        if (historyMount) {
          historyMount.innerHTML = history.length
            ? '<ul class="radar-list">' + history.map(function (entry) {
                var art = bySlug.get(entry.slug);
                return art ? '<li class="radar-item"><span class="kicker">' + escapeHtml(art.category) + '</span> <span class="field-hint">Viewed ' + escapeHtml(formatEasternDate(entry.viewedAt, true)) + '</span><p class="radar-item-title"><a href="' + getArticleUrl(art) + '">' + escapeHtml(art.title) + '</a></p></li>' : '';
              }).join('') + '</ul>'
            : '<div class="empty-state">No reading history recorded in this browser yet.</div>';
        }
      }

      if (clearSavedBtn) clearSavedBtn.addEventListener('click', function () { getSavedSlugs().forEach(removeSaved); renderLists(); });
      if (clearHistoryBtn) clearHistoryBtn.addEventListener('click', function () { clearReadingHistory(); renderLists(); });
      global.addEventListener('ustr:saved-updated', renderLists);
      renderLists();
    } catch (err) {
      console.error(err);
    }
  }

  function initContact() {
    initShell('contact');
    var form = document.getElementById('contact-form');
    var status = document.getElementById('contact-status');
    if (form && status) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var name = document.getElementById('contact-name').value.trim();
        var email = document.getElementById('contact-email').value.trim();
        var topic = document.getElementById('contact-topic').value;
        var msg = document.getElementById('contact-message').value.trim();
        if (!name || !email || !msg) {
          status.textContent = 'Please complete your name, email address, and message.';
          return;
        }
        var mailto = 'mailto:editorial@ustrendradar.example?subject=' + encodeURIComponent('[US Trend Radar] ' + topic + ' from ' + name) + '&body=' + encodeURIComponent('Reply-To: ' + email + '\n\n' + msg);
        status.innerHTML = 'Validation passed (no server backend connected yet). <a href="' + mailto + '" style="text-decoration:underline;font-weight:600;">Open in your email client &rarr;</a>';
      });
    }
  }

  global.USTrendStore = {
    getArticlesData: getArticlesData,
    getToolsData: getToolsData,
    getTrendsData: getTrendsData,
    getConfig: getConfig,
    getSavedSlugs: getSavedSlugs,
    toggleSaved: toggleSaved,
    setTheme: setTheme,
    getTheme: getTheme
  };

  global.USTrendShell = {
    initShell: initShell
  };

  document.addEventListener('DOMContentLoaded', function () {
    var page = (document.body && document.body.getAttribute('data-page')) || 'home';
    if (page === 'home') initHome();
    else if (page === 'category') initCategory();
    else if (page === 'article') initArticle();
    else if (page === 'search') initSearch();
    else if (page === 'tools') initTools();
    else if (page === 'trending') initTrending();
    else if (page === 'saved') initSaved();
    else if (page === 'contact') initContact();
    else initShell(page);
  });
})(window);
