import {
  createSessionCookieHeader,
  getAuthEnv,
  isHttpsRequest,
  jsonResponse,
  verifyAdminCredentials
} from './_auth.mjs';

export default async (request) => {
  if (request.method !== 'POST') {
    return jsonResponse(405, { error: 'Method not allowed' });
  }

  const env = getAuthEnv();
  if (!env.configured) {
    return jsonResponse(503, {
      error: 'Server authentication environment variables (ADMIN_EMAIL, ADMIN_PASSWORD_HASH, ADMIN_SESSION_SECRET) are not configured.'
    });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse(400, { error: 'Invalid JSON request body.' });
  }

  const email = String(body?.email || '').trim();
  const password = String(body?.password || '');

  if (!email || !password) {
    return jsonResponse(400, { error: 'Email and password are required.' });
  }

  const check = verifyAdminCredentials(email, password);
  if (!check.ok) {
    return jsonResponse(401, { error: 'Invalid email or password.' });
  }

  const cookie = createSessionCookieHeader(check.email, env.sessionSecret, isHttpsRequest(request));
  return jsonResponse(
    200,
    { ok: true, email: check.email },
    { 'set-cookie': cookie }
  );
};
