import { clearSessionCookieHeader, isHttpsRequest, jsonResponse } from './_auth.mjs';

export default async (request) => {
  if (request.method !== 'POST') {
    return jsonResponse(405, { error: 'Method not allowed' });
  }
  return jsonResponse(
    200,
    { ok: true },
    { 'set-cookie': clearSessionCookieHeader(isHttpsRequest(request)) }
  );
};
