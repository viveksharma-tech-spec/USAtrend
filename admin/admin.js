/* ==========================================================================
   US Trend Radar — Private Admin Dashboard Controller
   All reads/writes authenticate via server-side HttpOnly session cookies.
   No credentials, hashes, or API tokens exist in this script.
   ========================================================================== */

(function () {
  'use strict';

  if (window.location.protocol === 'file:') {
    window.location.replace('login.html');
    return;
  }

  var state = {
    email: '',
    persistenceMode: '',
    config: { categories: [] },
    articles: [],
    drafts: [],
    trends: { officialTrendSources: [], editorialWatchlist: [] },
    tools: { tools: [] },
    editingToolId: null
  };

  function slugify(text) {
    return String(text || '').toLowerCase().trim().replace(/[^a-z0-9\s-]/g, '').replace(/\s+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  }

  function escapeHtml(str) {
    return String(str === undefined || str === null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function showAlert(msg, kind) {
    var el = document.getElementById('admin-global-alert');
    if (!el) return;
    el.textContent = msg;
    el.className = 'alert ' + (kind || 'success');
    el.hidden = false;
  }

  async function apiFetch(url, options) {
    var opts = Object.assign({ credentials: 'same-origin' }, options || {});
    var res = await fetch(url, opts);
    if (res.status === 401 || res.status === 403) {
      window.location.replace('/admin/login.html');
      throw new Error('Unauthorized');
    }
    var data = await res.json().catch(function () { return {}; });
    if (!res.ok) throw new Error(data.error || ('Request failed (' + res.status + ')'));
    return data;
  }

  function switchTab(tabName) {
    document.querySelectorAll('.tab-btn').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-tab') === tabName);
    });
    ['articles', 'editor', 'trends', 'tools', 'status'].forEach(function (name) {
      var panel = document.getElementById('tab-' + name);
      if (panel) panel.hidden = name !== tabName;
    });
  }

  function renderArticlesTable() {
    var tbody = document.getElementById('admin-articles-tbody');
    var query = (document.getElementById('admin-article-search').value || '').trim().toLowerCase();
    var combined = state.articles.map(function (a) { return Object.assign({}, a, { _isDraft: false }); })
      .concat(state.drafts.map(function (d) { return Object.assign({}, d, { _isDraft: true }); }));

    var filtered = combined.filter(function (item) {
      if (!query) return true;
      return (item.title + ' ' + item.category + ' ' + item.author + ' ' + item.slug).toLowerCase().indexOf(query) !== -1;
    });

    tbody.innerHTML = filtered.map(function (art) {
      var statusLabel = art._isDraft ? 'Unpublished' : 'Published';
      var statusCls = art._isDraft ? 'unpublished' : 'published';
      var toggleAction = art._isDraft ? 'publish-article' : 'unpublish-article';
      var toggleText = art._isDraft ? 'Publish' : 'Unpublish';
      return (
        '<tr>' +
          '<td><span class="status-pill ' + statusCls + '">' + statusLabel + '</span></td>' +
          '<td><strong>' + escapeHtml(art.title) + '</strong><br><span class="muted">/' + escapeHtml(art.slug) + '</span></td>' +
          '<td>' + escapeHtml(art.category) + '</td>' +
          '<td>' + escapeHtml(art.author) + '</td>' +
          '<td>' + escapeHtml(String(art.publishedAt || '').slice(0, 10)) + '</td>' +
          '<td style="white-space:nowrap;">' +
            '<button type="button" class="btn btn-secondary btn-sm" data-edit-slug="' + escapeHtml(art.slug) + '">Edit</button> ' +
            '<button type="button" class="btn btn-primary btn-sm" data-toggle-action="' + toggleAction + '" data-slug="' + escapeHtml(art.slug) + '">' + toggleText + '</button> ' +
            '<button type="button" class="btn btn-danger btn-sm" data-delete-slug="' + escapeHtml(art.slug) + '">Delete</button>' +
            (art._isDraft ? '' : ' <a class="btn btn-secondary btn-sm" href="../articles/' + encodeURIComponent(art.slug) + '.html" target="_blank">View</a>') +
          '</td>' +
        '</tr>'
      );
    }).join('') || '<tr><td colspan="6" class="muted">No matching articles.</td></tr>';

    tbody.querySelectorAll('[data-edit-slug]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var slug = btn.getAttribute('data-edit-slug');
        var found = combined.find(function (x) { return x.slug === slug; });
        if (found) populateEditor(found);
      });
    });

    tbody.querySelectorAll('[data-toggle-action]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        var action = btn.getAttribute('data-toggle-action');
        var slug = btn.getAttribute('data-slug');
        try {
          await apiFetch('/api/admin/content', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: action, slug: slug })
          });
          showAlert('Updated publication status for "' + slug + '".', 'success');
          await reloadContent();
        } catch (err) {
          showAlert(err.message, 'error');
        }
      });
    });

    tbody.querySelectorAll('[data-delete-slug]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        var slug = btn.getAttribute('data-delete-slug');
        if (!confirm('Delete "' + slug + '" permanently?')) return;
        try {
          await apiFetch('/api/admin/content', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'delete-article', slug: slug })
          });
          showAlert('Deleted "' + slug + '".', 'success');
          await reloadContent();
        } catch (err) {
          showAlert(err.message, 'error');
        }
      });
    });
  }

  function resetEditor() {
    document.getElementById('editor-heading').textContent = 'Create New Article';
    document.getElementById('art-title').value = '';
    document.getElementById('art-slug').value = '';
    document.getElementById('art-author').value = '';
    document.getElementById('art-role').value = '';
    document.getElementById('art-date').value = new Date().toISOString().slice(0, 10);
    document.getElementById('art-desc').value = '';
    document.getElementById('art-image').value = 'assets/images/articles/developer-desk.jpg';
    document.getElementById('art-image-alt').value = '';
    document.getElementById('art-image-caption').value = '';
    document.getElementById('art-body').value = '';
    document.getElementById('art-sources').value = '';
    document.getElementById('art-seo-title').value = '';
    document.getElementById('art-seo-desc').value = '';
    document.getElementById('art-keywords').value = '';
    document.getElementById('art-featured').checked = false;
    document.getElementById('art-pick').checked = false;
    document.getElementById('art-ticker').checked = false;
    document.getElementById('art-demo').checked = false;
    document.getElementById('upload-status').textContent = '';
  }

  function populateEditor(art) {
    document.getElementById('editor-heading').textContent = 'Edit Article: ' + art.title;
    document.getElementById('art-title').value = art.title || '';
    document.getElementById('art-slug').value = art.slug || '';
    document.getElementById('art-category').value = art.categorySlug || 'technology';
    document.getElementById('art-author').value = art.author || '';
    document.getElementById('art-role').value = art.authorRole || '';
    document.getElementById('art-date').value = String(art.publishedAt || '').slice(0, 10) || new Date().toISOString().slice(0, 10);
    document.getElementById('art-desc').value = art.description || '';
    document.getElementById('art-image').value = art.featuredImage || 'assets/images/articles/developer-desk.jpg';
    document.getElementById('art-image-alt').value = art.featuredImageAlt || '';
    document.getElementById('art-image-caption').value = art.featuredImageCaption || '';
    document.getElementById('art-body').value = (art.sections || []).map(function (s) {
      return '## ' + s.heading + '\n' + (s.paragraphs || []).join('\n\n');
    }).join('\n\n');
    document.getElementById('art-sources').value = (art.sources || []).map(function (src) {
      return (src.label ? src.label + ' | ' : '') + src.url;
    }).join('\n');
    document.getElementById('art-seo-title').value = art.seoTitle || '';
    document.getElementById('art-seo-desc').value = art.seoDescription || '';
    document.getElementById('art-keywords').value = Array.isArray(art.keywords) ? art.keywords.join(', ') : '';
    document.getElementById('art-featured').checked = Boolean(art.featured);
    document.getElementById('art-pick').checked = Boolean(art.editorsPick);
    document.getElementById('art-ticker').checked = Boolean(art.breakingTicker);
    document.getElementById('art-demo').checked = Boolean(art.isDemo);
    switchTab('editor');
  }

  function parseSections(rawText) {
    var lines = String(rawText || '').replace(/\r\n/g, '\n').split('\n');
    var sections = [];
    var current = { heading: 'Overview', paragraphs: [] };
    lines.forEach(function (line) {
      var trimmed = line.trim();
      if (!trimmed) return;
      if (trimmed.indexOf('## ') === 0) {
        if (current.paragraphs.length || sections.length) sections.push(current);
        current = { heading: trimmed.slice(3).trim() || 'Section', paragraphs: [] };
      } else {
        current.paragraphs.push(trimmed);
      }
    });
    if (current.paragraphs.length || !sections.length) sections.push(current);
    return sections.filter(function (s) { return s.paragraphs.length > 0; });
  }

  async function saveArticleFromEditor(publishNow) {
    var title = document.getElementById('art-title').value.trim();
    var slug = slugify(document.getElementById('art-slug').value || title);
    var catSelect = document.getElementById('art-category');
    var catSlug = catSelect.value;
    var catName = catSelect.options[catSelect.selectedIndex] ? catSelect.options[catSelect.selectedIndex].textContent : catSlug;
    var description = document.getElementById('art-desc').value.trim();
    var sections = parseSections(document.getElementById('art-body').value);
    var author = document.getElementById('art-author').value.trim();
    if (!title || !slug || !description || !sections.length || !author) {
      showAlert('Title, slug, author, short description, and body content are required.', 'error');
      return;
    }

    var dateVal = document.getElementById('art-date').value || new Date().toISOString().slice(0, 10);
    var sources = document.getElementById('art-sources').value.split('\n').map(function (l) { return l.trim(); }).filter(Boolean).map(function (l) {
      var parts = l.split('|');
      return parts.length >= 2 ? { label: parts[0].trim(), url: parts.slice(1).join('|').trim() } : { label: l, url: l };
    });

    var article = {
      id: 'art-' + Date.now(),
      title: title,
      slug: slug,
      category: catName,
      categorySlug: catSlug,
      description: description,
      featuredImage: document.getElementById('art-image').value.trim().replace(/^\/+/, '') || 'assets/images/articles/developer-desk.jpg',
      featuredImageAlt: document.getElementById('art-image-alt').value.trim() || title,
      featuredImageCaption: document.getElementById('art-image-caption').value.trim() || title,
      author: author,
      authorRole: document.getElementById('art-role').value.trim() || 'Staff Reporter',
      publishedAt: dateVal + 'T09:00:00-05:00',
      updatedAt: new Date().toISOString(),
      featured: document.getElementById('art-featured').checked,
      editorsPick: document.getElementById('art-pick').checked,
      breakingTicker: document.getElementById('art-ticker').checked,
      isDemo: document.getElementById('art-demo').checked,
      seoTitle: document.getElementById('art-seo-title').value.trim() || title + ' | US Trend Radar',
      seoDescription: document.getElementById('art-seo-desc').value.trim() || description,
      keywords: document.getElementById('art-keywords').value.split(',').map(function (k) { return k.trim(); }).filter(Boolean),
      sources: sources,
      sections: sections
    };

    try {
      await apiFetch('/api/admin/content', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'save-article', article: article, publishNow: publishNow })
      });
      showAlert((publishNow ? 'Published' : 'Saved unpublished draft') + ': "' + title + '".', 'success');
      await reloadContent();
      switchTab('articles');
    } catch (err) {
      showAlert(err.message, 'error');
    }
  }

  function renderTrends() {
    var srcBody = document.getElementById('trend-sources-tbody');
    var watchBody = document.getElementById('trend-watch-tbody');
    var sources = state.trends.officialTrendSources || [];
    var watch = state.trends.editorialWatchlist || [];

    srcBody.innerHTML = sources.map(function (s, idx) {
      return '<tr><td>' + escapeHtml(s.sourceName) + '</td><td><a href="' + escapeHtml(s.sourceUrl) + '" target="_blank">' + escapeHtml(s.topic) + '</a></td><td>' + escapeHtml(s.category) + '</td><td><button type="button" class="btn btn-danger btn-sm" data-del-src="' + idx + '">Remove</button></td></tr>';
    }).join('');

    watchBody.innerHTML = watch.map(function (w, idx) {
      return '<tr><td>' + escapeHtml(w.title) + '</td><td>' + escapeHtml(w.category) + '</td><td>' + escapeHtml(w.articleSlug) + '</td><td><button type="button" class="btn btn-danger btn-sm" data-del-watch="' + idx + '">Remove</button></td></tr>';
    }).join('');

    srcBody.querySelectorAll('[data-del-src]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        sources.splice(parseInt(btn.getAttribute('data-del-src'), 10), 1);
        await saveTrendsState();
      });
    });
    watchBody.querySelectorAll('[data-del-watch]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        watch.splice(parseInt(btn.getAttribute('data-del-watch'), 10), 1);
        await saveTrendsState();
      });
    });
  }

  async function saveTrendsState() {
    try {
      await apiFetch('/api/admin/content', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'save-trends', trends: state.trends })
      });
      showAlert('Trending Radar updated.', 'success');
      await reloadContent();
    } catch (err) {
      showAlert(err.message, 'error');
    }
  }

  function renderTools() {
    var tbody = document.getElementById('admin-tools-tbody');
    var list = state.tools.tools || [];
    tbody.innerHTML = list.map(function (t) {
      return '<tr><td><strong>' + escapeHtml(t.name) + '</strong><br><span class="muted">' + escapeHtml(t.developer) + '</span></td><td>' + escapeHtml(t.category) + '</td><td>' + escapeHtml(t.freePlan) + '</td><td><button type="button" class="btn btn-secondary btn-sm" data-edit-tool="' + escapeHtml(t.id) + '">Edit</button> <button type="button" class="btn btn-danger btn-sm" data-del-tool="' + escapeHtml(t.id) + '">Delete</button></td></tr>';
    }).join('');

    tbody.querySelectorAll('[data-edit-tool]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var t = list.find(function (x) { return x.id === btn.getAttribute('data-edit-tool'); });
        if (!t) return;
        state.editingToolId = t.id;
        document.getElementById('tool-name').value = t.name || '';
        document.getElementById('tool-dev').value = t.developer || '';
        document.getElementById('tool-cat').value = t.category || '';
        document.getElementById('tool-mono').value = t.monogram || '';
        document.getElementById('tool-url').value = t.officialUrl || '';
        document.getElementById('tool-pricing').value = t.pricingUrl || '';
        document.getElementById('tool-free').value = t.freePlan || '';
        document.getElementById('tool-usecase').value = t.bestUseCase || '';
        document.getElementById('tool-free-details').value = t.freePlanDetails || '';
        document.getElementById('tool-desc').value = t.description || '';
      });
    });

    tbody.querySelectorAll('[data-del-tool]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        var id = btn.getAttribute('data-del-tool');
        state.tools.tools = list.filter(function (x) { return x.id !== id; });
        await saveToolsState();
      });
    });
  }

  async function saveToolsState() {
    try {
      await apiFetch('/api/admin/content', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'save-tools', tools: state.tools })
      });
      showAlert('AI Tools Directory updated.', 'success');
      await reloadContent();
    } catch (err) {
      showAlert(err.message, 'error');
    }
  }

  async function reloadContent() {
    var payload = await apiFetch('/api/admin/content');
    state.persistenceMode = payload.persistenceMode;
    state.config = payload.config || { categories: [] };
    state.articles = (payload.articlesData && payload.articlesData.articles) || [];
    state.drafts = (payload.draftsData && payload.draftsData.drafts) || [];
    state.trends = payload.trendsData || { officialTrendSources: [], editorialWatchlist: [] };
    state.tools = payload.toolsData || { tools: [] };

    var catSel = document.getElementById('art-category');
    if (catSel && catSel.options.length === 0) {
      (state.config.categories || []).forEach(function (c) {
        var opt = document.createElement('option');
        opt.value = c.slug;
        opt.textContent = c.name;
        catSel.appendChild(opt);
      });
    }

    var statusText = document.getElementById('persistence-status-text');
    if (statusText) {
      statusText.innerHTML = 'Signed in as <strong>' + escapeHtml(state.email) + '</strong>. Persistence mode: <code>' + escapeHtml(state.persistenceMode) + '</code>.';
    }

    renderArticlesTable();
    renderTrends();
    renderTools();
  }

  async function initAdmin() {
    try {
      var session = await apiFetch('/api/auth/session');
      if (!session.authenticated) {
        window.location.replace('/admin/login.html');
        return;
      }
      state.email = session.email;
      document.getElementById('admin-email-label').textContent = session.email;
      document.body.hidden = false;

      await reloadContent();
      resetEditor();
    } catch {
      return;
    }

    document.querySelectorAll('.tab-btn').forEach(function (btn) {
      btn.addEventListener('click', function () { switchTab(btn.getAttribute('data-tab')); });
    });

    document.getElementById('admin-article-search').addEventListener('input', renderArticlesTable);
    document.getElementById('new-article-btn').addEventListener('click', function () { resetEditor(); switchTab('editor'); });
    document.getElementById('reset-editor-btn').addEventListener('click', resetEditor);

    document.getElementById('art-title').addEventListener('input', function (e) {
      var slugEl = document.getElementById('art-slug');
      if (!slugEl.dataset.manual) slugEl.value = slugify(e.target.value);
    });
    document.getElementById('art-slug').addEventListener('input', function (e) {
      e.target.dataset.manual = e.target.value.trim() ? '1' : '';
    });

    document.getElementById('save-publish-btn').addEventListener('click', function () { saveArticleFromEditor(true); });
    document.getElementById('save-draft-btn').addEventListener('click', function () { saveArticleFromEditor(false); });

    document.getElementById('upload-image-btn').addEventListener('click', async function () {
      var fileInput = document.getElementById('art-image-file');
      var uploadStatus = document.getElementById('upload-status');
      var file = fileInput.files && fileInput.files[0];
      if (!file) { uploadStatus.textContent = 'Select a JPEG, PNG, or WebP image file first.'; return; }
      uploadStatus.textContent = 'Uploading...';
      var reader = new FileReader();
      reader.onload = async function () {
        try {
          var res = await apiFetch('/api/admin/upload', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ filename: file.name, contentType: file.type, base64Data: reader.result })
          });
          document.getElementById('art-image').value = res.path;
          uploadStatus.textContent = 'Uploaded to ' + res.path;
        } catch (err) {
          uploadStatus.textContent = 'Upload failed: ' + err.message;
        }
      };
      reader.readAsDataURL(file);
    });

    document.getElementById('add-trend-source-btn').addEventListener('click', async function () {
      var topic = document.getElementById('ts-topic').value.trim();
      var sourceName = document.getElementById('ts-source-name').value.trim();
      var sourceUrl = document.getElementById('ts-url').value.trim();
      if (!topic || !sourceName || !sourceUrl) { showAlert('Topic, source name, and URL are required.', 'error'); return; }
      state.trends.officialTrendSources.unshift({
        id: 'src-' + Date.now(),
        topic: topic,
        category: document.getElementById('ts-cat').value.trim() || 'USA Trending',
        sourceName: sourceName,
        sourceUrl: sourceUrl,
        kind: document.getElementById('ts-kind').value,
        note: document.getElementById('ts-note').value.trim(),
        checkedAt: new Date().toISOString()
      });
      await saveTrendsState();
    });

    document.getElementById('add-trend-watch-btn').addEventListener('click', async function () {
      var title = document.getElementById('tw-title').value.trim();
      var slug = document.getElementById('tw-slug').value.trim();
      var summary = document.getElementById('tw-summary').value.trim();
      if (!title || !slug || !summary) { showAlert('Watchlist title, linked slug, and summary are required.', 'error'); return; }
      state.trends.editorialWatchlist.unshift({
        id: 'watch-' + Date.now(),
        title: title,
        category: document.getElementById('tw-cat').value.trim() || 'Technology',
        kind: 'Editorial Watchlist',
        summary: summary,
        articleSlug: slug
      });
      await saveTrendsState();
    });

    document.getElementById('save-tool-btn').addEventListener('click', async function () {
      var name = document.getElementById('tool-name').value.trim();
      var dev = document.getElementById('tool-dev').value.trim();
      var url = document.getElementById('tool-url').value.trim();
      if (!name || !dev || !url) { showAlert('Tool name, developer, and official URL are required.', 'error'); return; }
      var toolObj = {
        id: state.editingToolId || slugify(name),
        name: name,
        developer: dev,
        monogram: (document.getElementById('tool-mono').value.trim() || name.slice(0, 2)).toUpperCase(),
        accent: '#0d1b2a',
        category: document.getElementById('tool-cat').value.trim() || 'Productivity',
        officialUrl: url,
        pricingUrl: document.getElementById('tool-pricing').value.trim() || url,
        freePlan: document.getElementById('tool-free').value.trim() || 'Verified Free Tier',
        freePlanDetails: document.getElementById('tool-free-details').value.trim(),
        bestUseCase: document.getElementById('tool-usecase').value.trim(),
        description: document.getElementById('tool-desc').value.trim()
      };
      state.tools.tools = (state.tools.tools || []).filter(function (t) { return t.id !== toolObj.id; });
      state.tools.tools.unshift(toolObj);
      state.editingToolId = null;
      await saveToolsState();
    });

    document.getElementById('reset-tool-btn').addEventListener('click', function () {
      state.editingToolId = null;
      document.getElementById('tool-form').reset();
    });

    document.getElementById('admin-logout-btn').addEventListener('click', async function () {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
      window.location.replace('/admin/login.html');
    });
  }

  document.addEventListener('DOMContentLoaded', initAdmin);
})();
