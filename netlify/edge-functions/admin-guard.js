// Netlify Edge Function: Server-side gate protecting /admin/* and /data/drafts.json
// Unauthenticated visitors are redirected (302) to /admin/login.html BEFORE HTML/JS is served.

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

function base64UrlToUint8(b64url) {
  const padded = b64url.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64url.length % 4)) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function constantTimeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

async function verifySessionToken(token, secret, expectedEmail) {
  if (!token || !secret || !expectedEmail) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payloadB64, sigB64] = parts;

  try {
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey(
      'raw',
      enc.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
    const expectedSig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(payloadB64)));
    const actualSig = base64UrlToUint8(sigB64);
    if (!constantTimeEqual(expectedSig, actualSig)) return false;

    const payloadBytes = base64UrlToUint8(payloadB64);
    const payload = JSON.parse(new TextDecoder().decode(payloadBytes));
    if (!payload || typeof payload.exp !== 'number' || Date.now() > payload.exp) return false;
    if (String(payload.email || '').trim().toLowerCase() !== expectedEmail.trim().toLowerCase()) return false;
    return true;
  } catch {
    return false;
  }
}

export default async (request, context) => {
  const url = new URL(request.url);
  const path = url.pathname;

  const secret = Deno.env.get('ADMIN_SESSION_SECRET') || '';
  const adminEmail = Deno.env.get('ADMIN_EMAIL') || '';
  const cookies = parseCookies(request.headers.get('cookie') || '');
  const token = cookies.ustr_admin_session || '';
  const isAuthed = await verifySessionToken(token, secret, adminEmail);

  // Protect unpublished drafts JSON from any unauthenticated fetch
  if (path === '/data/drafts.json') {
    if (!isAuthed) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }
      });
    }
    return context.next();
  }

  // Allow login page publicly; redirect signed-in admin straight to /admin/
  if (path === '/admin/login.html' || path === '/admin/login') {
    if (isAuthed) {
      return Response.redirect(new URL('/admin/index.html', url), 302);
    }
    return context.next();
  }

  // Allow login styling/script assets? Keep admin.css public only if login needs it, or keep login self-contained;
  // protect /admin, /admin/, /admin/index.html, and /admin/admin.js strictly on the server.
  if (path === '/admin/admin.css') {
    return context.next();
  }

  if (!isAuthed) {
    return Response.redirect(new URL('/admin/login.html', url), 302);
  }

  const response = await context.next();
  const headers = new Headers(response.headers);
  headers.set('Cache-Control', 'no-store, no-cache, must-revalidate');
  headers.set('X-Robots-Tag', 'noindex, nofollow');
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
};

export const config = {
  path: ['/admin', '/admin/*', '/data/drafts.json']
};
