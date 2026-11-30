import { jsonResponse, requireAdmin } from './_auth.mjs';

export default async (request) => {
  if (request.method !== 'GET') {
    return jsonResponse(405, { error: 'Method not allowed' });
  }

  const auth = requireAdmin(request);
  if (!auth.ok) return auth.response;

  const githubReady = Boolean(process.env.GITHUB_TOKEN && process.env.GITHUB_REPO);
  return jsonResponse(200, {
    authenticated: true,
    email: auth.email,
    persistenceMode: githubReady ? 'github-api' : 'read-only-unconfigured'
  });
};
