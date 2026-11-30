import crypto from 'node:crypto';

export const COOKIE_NAME = 'ustr_admin_session';
const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours

export function jsonResponse(statusCode, data, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status: statusCode,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...extraHeaders
    }
  });
}

export function getAuthEnv() {
  const email = (process.env.ADMIN_EMAIL || '').trim();
  const passwordHash = (process.env.ADMIN_PASSWORD_HASH || '').trim();
  const sessionSecret = (process.env.ADMIN_SESSION_SECRET || '').trim();
  return {
    email,
    passwordHash,
    sessionSecret,
    configured: Boolean(email && passwordHash && sessionSecret)
  };
}

function timingSafeStringEqual(a, b) {
  const bufA = crypto.createHash('sha256').update(String(a)).digest();
  const bufB = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(bufA, bufB);
}

export function verifyAdminCredentials(inputEmail, inputPassword) {
  const env = getAuthEnv();
  if (!env.configured) {
    return { ok: false, reason: 'not_configured' };
  }

  const normalizedInputEmail = String(inputEmail || '').trim().toLowerCase();
  const normalizedEnvEmail = env.email.toLowerCase();
  if (!timingSafeStringEqual(normalizedInputEmail, normalizedEnvEmail)) {
    return { ok: false, reason: 'invalid' };
  }

  const parts = env.passwordHash.split('$');
  if (parts[0] === 'pbkdf2' && parts.length === 4) {
    const iterations = parseInt(parts[1], 10);
    const salt = Buffer.from(parts[2], 'hex');
    const expected = Buffer.from(parts[3], 'hex');
    const actual = crypto.pbkdf2Sync(String(inputPassword || ''), salt, iterations, expected.length, 'sha256');
    if (actual.length === expected.length && crypto.timingSafeEqual(actual, expected)) {
      return { ok: true, email: env.email };
    }
    return { ok: false, reason: 'invalid' };
  }

  if (parts[0] === 'scrypt' && parts.length === 3) {
    const salt = Buffer.from(parts[1], 'hex');
    const expected = Buffer.from(parts[2], 'hex');
    const actual = crypto.scryptSync(String(inputPassword || ''), salt, expected.length);
    if (actual.length === expected.length && crypto.timingSafeEqual(actual, expected)) {
      return { ok: true, email: env.email };
    }
    return { ok: false, reason: 'invalid' };
  }

  return { ok: false, reason: 'invalid_hash_format' };
}

function toBase64Url(input) {
  return Buffer.from(input).toString('base64url');
}

export function createSessionCookieHeader(email, secret, isHttps) {
  const payload = {
    email,
    iat: Date.now(),
    exp: Date.now() + SESSION_TTL_MS
  };
  const payloadB64 = toBase64Url(JSON.stringify(payload));
  const sigB64 = crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');
  const token = `${payloadB64}.${sigB64}`;
  const secureFlag = isHttps ? '; Secure' : '';
  return `${COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Strict; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}${secureFlag}`;
}

export function clearSessionCookieHeader(isHttps) {
  const secureFlag = isHttps ? '; Secure' : '';
  return `${COOKIE_NAME}=; HttpOnly; Path=/; SameSite=Strict; Max-Age=0${secureFlag}`;
}

export function parseCookies(cookieHeader) {
  const map = {};
  if (!cookieHeader) return map;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) map[k] = decodeURIComponent(v);
  }
  return map;
}

export function requireAdmin(request) {
  const env = getAuthEnv();
  if (!env.configured) {
    return { ok: false, response: jsonResponse(503, { error: 'Admin authentication is not configured on the server.' }) };
  }

  const cookies = parseCookies(request.headers.get('cookie') || '');
  const token = cookies[COOKIE_NAME];
  if (!token) {
    return { ok: false, response: jsonResponse(401, { error: 'Authentication required.' }) };
  }

  const parts = token.split('.');
  if (parts.length !== 2) {
    return { ok: false, response: jsonResponse(401, { error: 'Invalid session token.' }) };
  }

  const [payloadB64, sigB64] = parts;
  const expectedSig = crypto.createHmac('sha256', env.sessionSecret).update(payloadB64).digest();
  let actualSig;
  try {
    actualSig = Buffer.from(sigB64, 'base64url');
  } catch {
    return { ok: false, response: jsonResponse(401, { error: 'Malformed session token.' }) };
  }

  if (actualSig.length !== expectedSig.length || !crypto.timingSafeEqual(actualSig, expectedSig)) {
    return { ok: false, response: jsonResponse(401, { error: 'Invalid session signature.' }) };
  }

  try {
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (!payload || typeof payload.exp !== 'number' || Date.now() > payload.exp) {
      return { ok: false, response: jsonResponse(401, { error: 'Session expired. Please log in again.' }) };
    }
    if (!timingSafeStringEqual(String(payload.email || '').trim().toLowerCase(), env.email.toLowerCase())) {
      return { ok: false, response: jsonResponse(403, { error: 'Forbidden.' }) };
    }
    return { ok: true, email: env.email };
  } catch {
    return { ok: false, response: jsonResponse(401, { error: 'Invalid session payload.' }) };
  }
}

export function isHttpsRequest(request) {
  const proto = request.headers.get('x-forwarded-proto') || '';
  if (proto) return proto.includes('https');
  return request.url.startsWith('https://');
}
