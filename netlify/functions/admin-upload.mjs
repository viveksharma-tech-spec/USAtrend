import { jsonResponse, requireAdmin } from './_auth.mjs';
import { getGithubConfig, writeRepoFileBase64 } from './_github.mjs';

const ALLOWED_EXT = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp'
};

export default async (request) => {
  const auth = requireAdmin(request);
  if (!auth.ok) return auth.response;

  if (request.method !== 'POST') {
    return jsonResponse(405, { error: 'Method not allowed' });
  }

  const gh = getGithubConfig();
  if (!gh.configured) {
    return jsonResponse(503, { error: 'Image upload persistence requires GITHUB_TOKEN and GITHUB_REPO in Netlify Environment Variables.' });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse(400, { error: 'Invalid JSON request.' });
  }

  const contentType = String(body?.contentType || '').toLowerCase();
  const ext = ALLOWED_EXT[contentType];
  if (!ext) {
    return jsonResponse(400, { error: 'Only JPEG, PNG, and WebP images are permitted.' });
  }

  const rawBase64 = String(body?.base64Data || '').replace(/^data:[^;]+;base64,/, '');
  const buffer = Buffer.from(rawBase64, 'base64');
  if (!buffer.length || buffer.length > 3 * 1024 * 1024) {
    return jsonResponse(400, { error: 'Image must be non-empty and under 3 MB.' });
  }

  const rawName = String(body?.filename || 'featured-image')
    .replace(/\.[^.]+$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-|-$/g, '') || 'featured-image';

  const safeFilename = `${rawName}-${Date.now()}${ext}`;
  const repoPath = `assets/images/articles/${safeFilename}`;

  try {
    await writeRepoFileBase64(repoPath, buffer.toString('base64'), `Upload featured image: ${safeFilename}`);
    return jsonResponse(200, { ok: true, path: repoPath });
  } catch (err) {
    return jsonResponse(500, { error: err.message || 'Upload failed.' });
  }
};
