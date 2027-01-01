// POST /api/requests: a visitor of an allowed site asks for the CV (spec §4).
import { json, readText } from './http.ts';
import { sendNotice } from './notice.ts';
import { PRIVACY_VERSION } from './privacy.ts';
import { verifyTurnstile } from './turnstile.ts';
import { validateRequest } from './validate.ts';

const MAX_BODY_BYTES = 16 * 1024;

function allowedOrigin(request: Request, env: Env): string | null {
  const origin = request.headers.get('Origin');
  if (origin === null) return null;
  const allowed = env.ALLOWED_ORIGINS.split(',').map((entry) => entry.trim());
  return allowed.includes(origin) ? origin : null;
}

function corsHeaders(origin: string): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '7200',
    Vary: 'Origin'
  };
}

export async function handleRequests(
  request: Request,
  env: Env,
  ctx: ExecutionContext
): Promise<Response> {
  if (request.method !== 'POST' && request.method !== 'OPTIONS') {
    return json({ ok: false, error: 'method' }, 405, { Allow: 'POST, OPTIONS' });
  }

  // 1. Only the configured sites, and CORS headers only for them.
  const origin = allowedOrigin(request, env);
  if (origin === null) return json({ ok: false, error: 'origin' }, 403, { Vary: 'Origin' });
  const cors = corsHeaders(origin);
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

  // 2. A small JSON object.
  const declared = Number(request.headers.get('Content-Length') ?? '0');
  if (declared > MAX_BODY_BYTES) return json({ ok: false, error: 'body' }, 400, cors);
  let body: unknown;
  try {
    const raw = await readText(request.body, MAX_BODY_BYTES);
    body = raw === null ? undefined : JSON.parse(raw);
  } catch {
    body = undefined;
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return json({ ok: false, error: 'body' }, 400, cors);
  }
  const fields = body as Record<string, unknown>;

  // 3. Turnstile, for a token issued on the site that sends the request.
  if (env.TURNSTILE_SECRET === '') {
    console.error('TURNSTILE_SECRET is not set: refusing every request');
    return json({ ok: false, error: 'unavailable' }, 503, cors);
  }
  const site = new URL(origin).hostname;
  const turnstile = await verifyTurnstile(
    env.TURNSTILE_SECRET,
    fields['turnstileToken'],
    site,
    request.headers.get('CF-Connecting-IP')
  );
  if (turnstile === 'unavailable') return json({ ok: false, error: 'unavailable' }, 503, cors);
  if (turnstile === 'invalid') return json({ ok: false, error: 'turnstile' }, 403, cors);

  // 4. The field rules.
  const validation = validateRequest(fields);
  if (!validation.ok) return json({ ok: false, invalid: validation.invalid }, 422, cors);
  const cv = validation.value;

  // 5. Store the request and its first event, together.
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO requests (id, created_at, last_activity_at, name, email, reason, message,
         company, role, link, site, lang, consent_at, privacy_version)
       VALUES (?1, ?2, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?2, ?12)`
    ).bind(
      id,
      now,
      cv.name,
      cv.email,
      cv.reason,
      cv.message,
      cv.company,
      cv.role,
      cv.link,
      site,
      cv.lang,
      PRIVACY_VERSION
    ),
    env.DB.prepare(
      "INSERT INTO request_events (request_id, at, kind) VALUES (?1, ?2, 'created')"
    ).bind(id, now)
  ]);

  // 6. The notice email, after the answer: it never delays or fails the request.
  ctx.waitUntil(sendNotice(env, { ...cv, id, site, createdAt: now }, new URL(request.url).origin));

  // 7. Done.
  return json({ ok: true }, 201, cors);
}
