import { jsonResponse, requireAdmin } from './_auth.mjs';
import { deleteRepoFile, getGithubConfig, readRepoFile, writeRepoText } from './_github.mjs';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildStaticArticleHtml(art, baseUrl) {
  const artUrl = `${baseUrl}/articles/${art.slug}.html`;
  const seoTitle = art.seoTitle || `${art.title} — US Trend Radar`;
  const seoDesc = art.seoDescription || art.description || '';
  const cleanImg = String(art.featuredImage || 'assets/images/articles/developer-desk.jpg').replace(/^\/+/, '');
  const imgFullUrl = /^https?:\/\//i.test(cleanImg) ? cleanImg : `${baseUrl}/${cleanImg}`;

  const kwList = Array.isArray(art.keywords) && art.keywords.length ? art.keywords : [art.category, 'US Trend Radar'];
  const kwMeta = kwList.join(', ');
  const citations = Array.isArray(art.sources) ? art.sources.map((s) => s.url).filter(Boolean) : [];

  const newsSchema = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'NewsArticle',
    headline: art.title,
    description: seoDesc,
    articleSection: art.category,
    inLanguage: 'en-US',
    isAccessibleForFree: true,
    keywords: kwList,
    ...(citations.length ? { citation: citations } : {}),
    speakable: { '@type': 'SpeakableSpecification', cssSelector: ['.article-headline', '.article-dek'] },
    image: [imgFullUrl],
    datePublished: art.publishedAt,
    dateModified: art.updatedAt || art.publishedAt,
    author: { '@type': 'Person', name: art.author },
    publisher: { '@type': 'Organization', name: 'US Trend Radar', url: `${baseUrl}/` },
    mainEntityOfPage: artUrl
  });

  const breadcrumbSchema = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${baseUrl}/` },
      { '@type': 'ListItem', position: 2, name: art.category, item: `${baseUrl}/category/${art.categorySlug}.html` },
      { '@type': 'ListItem', position: 3, name: art.title, item: artUrl }
    ]
  });

  return `<!DOCTYPE html>
<html lang="en-US">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(seoTitle)}</title>
  <meta name="description" content="${escapeHtml(seoDesc)}">
  <meta name="keywords" content="${escapeHtml(kwMeta)}">
  <link rel="canonical" href="${escapeHtml(artUrl)}">
  <link rel="alternate" hreflang="en-US" href="${escapeHtml(artUrl)}">
  <link rel="alternate" hreflang="x-default" href="${escapeHtml(artUrl)}">
  <link rel="icon" href="../assets/images/favicon.svg" type="image/svg+xml">
  <meta property="og:type" content="article">
  <meta property="og:locale" content="en_US">
  <meta property="og:site_name" content="US Trend Radar">
  <meta property="og:title" content="${escapeHtml(seoTitle)}">
  <meta property="og:description" content="${escapeHtml(seoDesc)}">
  <meta property="og:url" content="${escapeHtml(artUrl)}">
  <meta property="og:image" content="${escapeHtml(imgFullUrl)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${escapeHtml(seoTitle)}">
  <meta name="twitter:description" content="${escapeHtml(seoDesc)}">
  <meta name="twitter:image" content="${escapeHtml(imgFullUrl)}">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;600&family=Newsreader:ital,opsz,wght@0,6..72,600;0,6..72,700;1,6..72,400&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="../style.css">
  <script type="application/ld+json">${newsSchema}</script>
  <script type="application/ld+json">${breadcrumbSchema}</script>
</head>
<body data-page="article" data-root=".." data-article-slug="${escapeHtml(art.slug)}">
  <div class="reading-progress" id="reading-progress-bar" aria-hidden="true"></div>
  <a class="skip-link" href="#main-content">Skip to article</a>
  <header id="site-header"></header>
  <main id="main-content">
    <div id="article-page-mount">
      <div class="container" style="padding:2rem 1.25rem;">
        <article>
          <h1>${escapeHtml(art.title)}</h1>
          <p>${escapeHtml(art.description)}</p>
        </article>
      </div>
    </div>
  </main>
  <footer class="site-footer" id="site-footer"></footer>
  <script src="../assets/js/data-bundle.js"></script>
  <script src="../script.js"></script>
</body>
</html>`;
}

function buildSitemapXml(config, publishedArticles) {
  const baseUrl = String(config.siteUrl || 'https://ustrendradar.netlify.app').replace(/\/+$/, '');
  const today = new Date().toISOString().slice(0, 10);
  const urls = [
    { loc: `${baseUrl}/`, lastmod: today, changefreq: 'daily', priority: '1.0' },
    { loc: `${baseUrl}/tools.html`, lastmod: today, changefreq: 'weekly', priority: '0.9' },
    { loc: `${baseUrl}/trending.html`, lastmod: today, changefreq: 'daily', priority: '0.9' },
    { loc: `${baseUrl}/search.html`, lastmod: today, changefreq: 'weekly', priority: '0.7' },
    { loc: `${baseUrl}/about.html`, lastmod: today, changefreq: 'monthly', priority: '0.5' },
    { loc: `${baseUrl}/contact.html`, lastmod: today, changefreq: 'monthly', priority: '0.5' },
    { loc: `${baseUrl}/privacy.html`, lastmod: today, changefreq: 'monthly', priority: '0.4' },
    { loc: `${baseUrl}/terms.html`, lastmod: today, changefreq: 'monthly', priority: '0.4' },
    { loc: `${baseUrl}/disclaimer.html`, lastmod: today, changefreq: 'monthly', priority: '0.4' }
  ];

  for (const cat of config.categories || []) {
    urls.push({ loc: `${baseUrl}/category/${cat.slug}.html`, lastmod: today, changefreq: 'daily', priority: '0.8' });
  }
  for (const art of publishedArticles) {
    const day = String(art.publishedAt || today).slice(0, 10);
    urls.push({ loc: `${baseUrl}/articles/${art.slug}.html`, lastmod: day, changefreq: 'monthly', priority: '0.7' });
  }

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map(
      (u) =>
        `  <url>\n    <loc>${escapeHtml(u.loc)}</loc>\n    <lastmod>${escapeHtml(u.lastmod)}</lastmod>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`
    )
    .join('\n')}\n</urlset>\n`;
}

async function syncDerivedBundleAndSitemap(origin, articlesData, trendsData, toolsData, configData) {
  const bundle = `// Auto-generated by admin API from /data/*.json\nwindow.USTR_EMBEDDED_DATA = {\n  config: ${JSON.stringify(configData, null, 2)},\n  articles: ${JSON.stringify(articlesData, null, 2)},\n  tools: ${JSON.stringify(toolsData, null, 2)},\n  trends: ${JSON.stringify(trendsData, null, 2)}\n};\n`;
  await writeRepoText('assets/js/data-bundle.js', bundle, 'Update data-bundle.js via Admin Panel');
  await writeRepoText('sitemap.xml', buildSitemapXml(configData, articlesData.articles || []), 'Update sitemap.xml via Admin Panel');

  const baseUrl = String(configData.siteUrl || 'https://ustrend.netlify.app').replace(/\/+$/, '');
  const published = (articlesData.articles || []).filter((a) => a.status !== 'draft' && a.status !== 'unpublished');
  const rssItems = published
    .map(
      (a) =>
        `    <item>\n      <title>${escapeHtml(a.title)}</title>\n      <link>${escapeHtml(`${baseUrl}/articles/${a.slug}.html`)}</link>\n      <guid isPermaLink="true">${escapeHtml(`${baseUrl}/articles/${a.slug}.html`)}</guid>\n      <pubDate>${new Date(a.publishedAt).toUTCString()}</pubDate>\n      <category>${escapeHtml(a.category)}</category>\n      <description>${escapeHtml(a.description)}</description>\n    </item>`
    )
    .join('\n');
  const rssXml = `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">\n  <channel>\n    <title>US Trend Radar</title>\n    <link>${baseUrl}/</link>\n    <description>Discover What's Trending in America.</description>\n    <language>en-US</language>\n    <atom:link href="${baseUrl}/feed.xml" rel="self" type="application/rss+xml"/>\n${rssItems}\n  </channel>\n</rss>\n`;
  await writeRepoText('feed.xml', rssXml, 'Update RSS feed.xml via Admin Panel');
}

export default async (request) => {
  const auth = requireAdmin(request);
  if (!auth.ok) return auth.response;

  const origin = new URL(request.url).origin;
  const gh = getGithubConfig();

  if (request.method === 'GET') {
    const [cfgRes, artRes, drfRes, trdRes, tlsRes] = await Promise.all([
      readRepoFile('data/site-config.json', origin),
      readRepoFile('data/articles.json', origin),
      readRepoFile('data/drafts.json', origin),
      readRepoFile('data/trends.json', origin),
      readRepoFile('data/tools.json', origin)
    ]);

    return jsonResponse(200, {
      persistenceMode: gh.configured ? 'github-api' : 'read-only-unconfigured',
      config: cfgRes.text ? JSON.parse(cfgRes.text) : { categories: [] },
      articlesData: artRes.text ? JSON.parse(artRes.text) : { schemaVersion: '1.0', articles: [] },
      draftsData: drfRes.text ? JSON.parse(drfRes.text) : { schemaVersion: '1.0', drafts: [] },
      trendsData: trdRes.text ? JSON.parse(trdRes.text) : { officialTrendSources: [], editorialWatchlist: [] },
      toolsData: tlsRes.text ? JSON.parse(tlsRes.text) : { tools: [] }
    });
  }

  if (request.method !== 'POST') {
    return jsonResponse(405, { error: 'Method not allowed' });
  }

  if (!gh.configured) {
    return jsonResponse(503, {
      error: 'Persistence is not configured yet. Set GITHUB_TOKEN and GITHUB_REPO in Netlify Environment Variables to save changes.'
    });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse(400, { error: 'Invalid JSON payload.' });
  }

  const [cfgRes, artRes, drfRes, trdRes, tlsRes] = await Promise.all([
    readRepoFile('data/site-config.json', origin),
    readRepoFile('data/articles.json', origin),
    readRepoFile('data/drafts.json', origin),
    readRepoFile('data/trends.json', origin),
    readRepoFile('data/tools.json', origin)
  ]);

  const configData = JSON.parse(cfgRes.text || '{"categories":[]}');
  const articlesData = JSON.parse(artRes.text || '{"schemaVersion":"1.0","articles":[]}');
  const draftsData = JSON.parse(drfRes.text || '{"schemaVersion":"1.0","drafts":[]}');
  const trendsData = JSON.parse(trdRes.text || '{"officialTrendSources":[],"editorialWatchlist":[]}');
  const toolsData = JSON.parse(tlsRes.text || '{"tools":[]}');
  const baseUrl = String(configData.siteUrl || 'https://ustrendradar.netlify.app').replace(/\/+$/, '');

  const action = body.action;

  try {
    if (action === 'save-article') {
      const article = body.article;
      const publishNow = Boolean(body.publishNow);
      if (!article || !article.slug || !article.title) {
        return jsonResponse(400, { error: 'Article title and slug are required.' });
      }
      const slug = String(article.slug).toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
      const cleanArticle = { ...article, slug, status: publishNow ? 'published' : 'unpublished', updatedAt: new Date().toISOString() };

      articlesData.articles = (articlesData.articles || []).filter((a) => a.slug !== slug);
      draftsData.drafts = (draftsData.drafts || []).filter((d) => d.slug !== slug);

      if (publishNow) {
        articlesData.articles.unshift(cleanArticle);
        articlesData.lastUpdated = new Date().toISOString();
        await writeRepoText('data/articles.json', JSON.stringify(articlesData, null, 2), `Publish article: ${slug}`, artRes.sha);
        await writeRepoText('data/drafts.json', JSON.stringify(draftsData, null, 2), `Remove published draft: ${slug}`, drfRes.sha);
        await writeRepoText(`articles/${slug}.html`, buildStaticArticleHtml(cleanArticle, baseUrl), `Generate static page: ${slug}`);
      } else {
        draftsData.drafts.unshift(cleanArticle);
        draftsData.lastUpdated = new Date().toISOString();
        await writeRepoText('data/articles.json', JSON.stringify(articlesData, null, 2), `Unpublish article: ${slug}`, artRes.sha);
        await writeRepoText('data/drafts.json', JSON.stringify(draftsData, null, 2), `Save draft: ${slug}`, drfRes.sha);
        await deleteRepoFile(`articles/${slug}.html`, `Remove unpublished static page: ${slug}`);
      }
      await syncDerivedBundleAndSitemap(origin, articlesData, trendsData, toolsData, configData);
      return jsonResponse(200, { ok: true, slug, status: cleanArticle.status });
    }

    if (action === 'publish-article' || action === 'unpublish-article') {
      const slug = String(body.slug || '');
      const fromPub = (articlesData.articles || []).find((a) => a.slug === slug);
      const fromDraft = (draftsData.drafts || []).find((d) => d.slug === slug);
      const target = fromPub || fromDraft;
      if (!target) return jsonResponse(404, { error: 'Article not found.' });

      articlesData.articles = (articlesData.articles || []).filter((a) => a.slug !== slug);
      draftsData.drafts = (draftsData.drafts || []).filter((d) => d.slug !== slug);

      if (action === 'publish-article') {
        const pubItem = { ...target, status: 'published', updatedAt: new Date().toISOString() };
        articlesData.articles.unshift(pubItem);
        await writeRepoText('data/articles.json', JSON.stringify(articlesData, null, 2), `Publish article: ${slug}`, artRes.sha);
        await writeRepoText('data/drafts.json', JSON.stringify(draftsData, null, 2), `Move draft to published: ${slug}`, drfRes.sha);
        await writeRepoText(`articles/${slug}.html`, buildStaticArticleHtml(pubItem, baseUrl), `Generate static page: ${slug}`);
      } else {
        const draftItem = { ...target, status: 'unpublished', updatedAt: new Date().toISOString() };
        draftsData.drafts.unshift(draftItem);
        await writeRepoText('data/articles.json', JSON.stringify(articlesData, null, 2), `Unpublish article: ${slug}`, artRes.sha);
        await writeRepoText('data/drafts.json', JSON.stringify(draftsData, null, 2), `Move article to drafts: ${slug}`, drfRes.sha);
        await deleteRepoFile(`articles/${slug}.html`, `Remove unpublished page: ${slug}`);
      }
      await syncDerivedBundleAndSitemap(origin, articlesData, trendsData, toolsData, configData);
      return jsonResponse(200, { ok: true, slug });
    }

    if (action === 'delete-article') {
      const slug = String(body.slug || '');
      articlesData.articles = (articlesData.articles || []).filter((a) => a.slug !== slug);
      draftsData.drafts = (draftsData.drafts || []).filter((d) => d.slug !== slug);
      await writeRepoText('data/articles.json', JSON.stringify(articlesData, null, 2), `Delete article: ${slug}`, artRes.sha);
      await writeRepoText('data/drafts.json', JSON.stringify(draftsData, null, 2), `Delete draft: ${slug}`, drfRes.sha);
      await deleteRepoFile(`articles/${slug}.html`, `Delete static article page: ${slug}`);
      await syncDerivedBundleAndSitemap(origin, articlesData, trendsData, toolsData, configData);
      return jsonResponse(200, { ok: true, slug });
    }

    if (action === 'save-trends') {
      const updatedTrends = {
        lastUpdated: new Date().toISOString(),
        disclaimer: body.trends?.disclaimer || trendsData.disclaimer,
        officialTrendSources: Array.isArray(body.trends?.officialTrendSources) ? body.trends.officialTrendSources : trendsData.officialTrendSources,
        editorialWatchlist: Array.isArray(body.trends?.editorialWatchlist) ? body.trends.editorialWatchlist : trendsData.editorialWatchlist
      };
      await writeRepoText('data/trends.json', JSON.stringify(updatedTrends, null, 2), 'Update trending topics via Admin Panel', trdRes.sha);
      await syncDerivedBundleAndSitemap(origin, articlesData, updatedTrends, toolsData, configData);
      return jsonResponse(200, { ok: true });
    }

    if (action === 'save-tools') {
      const updatedTools = {
        lastVerified: new Date().toISOString(),
        verificationNote: body.tools?.verificationNote || toolsData.verificationNote,
        tools: Array.isArray(body.tools?.tools) ? body.tools.tools : toolsData.tools
      };
      await writeRepoText('data/tools.json', JSON.stringify(updatedTools, null, 2), 'Update AI tools directory via Admin Panel', tlsRes.sha);
      await syncDerivedBundleAndSitemap(origin, articlesData, trendsData, updatedTools, configData);
      return jsonResponse(200, { ok: true });
    }

    return jsonResponse(400, { error: 'Unknown admin action.' });
  } catch (err) {
    return jsonResponse(500, { error: err.message || 'Server error while saving content.' });
  }
};
