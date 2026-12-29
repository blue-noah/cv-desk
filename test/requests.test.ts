import { env, exports } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// installation.example.json allows this origin.
const ORIGIN = 'https://portfolio.example.com';
const ENDPOINT = 'https://cv.example.com/api/requests';

const valid = {
  name: 'Ada Lovelace',
  email: 'ada@example.org',
  reason: 'open-position',
  message: 'We are hiring a backend engineer and your profile fits.',
  company: 'Analytical Engines',
  role: 'Hiring manager',
  link: 'https://example.org/jobs/42',
  consent: true,
  lang: 'en',
  turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX'
};

/** The valid request without the given fields. */
function without(...fields: (keyof typeof valid)[]): Partial<typeof valid> {
  return Object.fromEntries(
    Object.entries(valid).filter(([field]) => !fields.includes(field as keyof typeof valid))
  );
}

/**
 * Makes siteverify answer as given, and returns the spy to inspect its calls. The answer is
 * built on each call: Workers refuses a body made in another request's context.
 */
function siteverify(answer: () => Response | Error) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(() => {
    const result = answer();
    return result instanceof Error ? Promise.reject(result) : Promise.resolve(result);
  });
}

function turnstileSays(success: boolean, hostname = 'portfolio.example.com') {
  return siteverify(() => Response.json({ success, hostname }));
}

function post(
  body: unknown,
  { origin = ORIGIN, raw }: { origin?: string | null; raw?: string } = {}
): Promise<Response> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (origin !== null) headers['Origin'] = origin;
  return exports.default.fetch(ENDPOINT, {
    method: 'POST',
    headers,
    body: raw ?? JSON.stringify(body)
  });
}

async function storedRequests() {
  const { results } = await env.DB.prepare('SELECT * FROM requests').all();
  return results;
}

beforeEach(async () => {
  await env.DB.exec('DELETE FROM requests');
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('POST /api/requests, accepted', () => {
  it('stores a valid request with its first event and answers 201', async () => {
    turnstileSays(true);

    const response = await post(valid);

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ ok: true });
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
    const [stored, ...others] = await storedRequests();
    expect(others).toHaveLength(0);
    expect(stored).toMatchObject({
      status: 'new',
      name: 'Ada Lovelace',
      email: 'ada@example.org',
      reason: 'open-position',
      company: 'Analytical Engines',
      role: 'Hiring manager',
      link: 'https://example.org/jobs/42',
      site: 'portfolio.example.com',
      lang: 'en',
      privacy_version: '2026-12-29'
    });
    const events = await env.DB.prepare('SELECT kind FROM request_events WHERE request_id = ?')
      .bind(stored?.['id'])
      .all();
    expect(events.results).toEqual([{ kind: 'created' }]);
  });

  it('stores the optional fields as empty when they are missing or blank', async () => {
    turnstileSays(true);
    const response = await post({ ...without('company', 'role'), link: '  ' });

    expect(response.status).toBe(201);
    expect((await storedRequests())[0]).toMatchObject({ company: null, role: null, link: null });
  });

  it('trims the fields it stores', async () => {
    turnstileSays(true);

    await post({ ...valid, name: '  Ada Lovelace  ', email: ' ada@example.org ' });

    expect((await storedRequests())[0]).toMatchObject({
      name: 'Ada Lovelace',
      email: 'ada@example.org'
    });
  });

  it('sends Turnstile the secret and the token, never stores the address', async () => {
    const spy = turnstileSays(true);

    await exports.default.fetch(ENDPOINT, {
      method: 'POST',
      headers: { Origin: ORIGIN, 'CF-Connecting-IP': '192.0.2.1' },
      body: JSON.stringify(valid)
    });

    const [url, init] = spy.mock.calls[0] ?? [];
    expect(url).toBe('https://challenges.cloudflare.com/turnstile/v0/siteverify');
    const form = init?.body as FormData;
    expect(form.get('secret')).toBe('1x0000000000000000000000000000000AA');
    expect(form.get('response')).toBe('XXXX.DUMMY.TOKEN.XXXX');
    expect(form.get('remoteip')).toBe('192.0.2.1');
    expect(JSON.stringify(await storedRequests())).not.toContain('192.0.2.1');
  });
});

describe('POST /api/requests, origin and CORS', () => {
  it('answers a preflight from an allowed site', async () => {
    const response = await exports.default.fetch(ENDPOINT, {
      method: 'OPTIONS',
      headers: { Origin: ORIGIN, 'Access-Control-Request-Method': 'POST' }
    });

    expect(response.status).toBe(204);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
    expect(response.headers.get('Access-Control-Allow-Methods')).toBe('POST');
  });

  it.each([
    ['another site', 'https://elsewhere.example.net'],
    ['a look-alike', 'https://portfolio.example.com.evil.example'],
    ['plain http', 'http://portfolio.example.com'],
    ['no origin', null]
  ])('refuses %s with 403 and no CORS headers', async (_, origin) => {
    const spy = turnstileSays(true);

    const response = await post(valid, { origin });

    expect(response.status).toBe(403);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBeNull();
    expect(spy).not.toHaveBeenCalled();
    expect(await storedRequests()).toHaveLength(0);
  });

  it('refuses a preflight from another site', async () => {
    const response = await exports.default.fetch(ENDPOINT, {
      method: 'OPTIONS',
      headers: { Origin: 'https://elsewhere.example.net' }
    });

    expect(response.status).toBe(403);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  it('answers 405 to any other method', async () => {
    const response = await exports.default.fetch(ENDPOINT, { headers: { Origin: ORIGIN } });

    expect(response.status).toBe(405);
    expect(response.headers.get('Allow')).toBe('POST, OPTIONS');
  });
});

describe('POST /api/requests, body', () => {
  it.each([
    ['not JSON', '{name:'],
    ['a JSON array', '[]'],
    ['a JSON string', '"hello"'],
    ['empty', ''],
    ['larger than 16 KiB', JSON.stringify({ ...valid, message: 'x'.repeat(17 * 1024) })]
  ])('refuses a body that is %s with 400', async (_, raw) => {
    const spy = turnstileSays(true);

    const response = await post(undefined, { raw });

    expect(response.status).toBe(400);
    expect(spy).not.toHaveBeenCalled();
  });
  it.each([
    ['streamed past 16 KiB without a length', new Uint8Array(17 * 1024).fill(0x20)],
    ['not UTF-8', new Uint8Array([0x7b, 0xff, 0xfe, 0x7d])]
  ])('refuses a body %s with 400', async (_, bytes) => {
    const spy = turnstileSays(true);
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes);
        controller.close();
      }
    });

    const response = await exports.default.fetch(ENDPOINT, {
      method: 'POST',
      headers: { Origin: ORIGIN },
      body
    });

    expect(response.status).toBe(400);
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('POST /api/requests, Turnstile', () => {
  it('refuses a token Turnstile rejects with 403', async () => {
    turnstileSays(false);

    const response = await post(valid);

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ ok: false, error: 'turnstile' });
    expect(await storedRequests()).toHaveLength(0);
  });

  it('refuses a token issued on another host with 403', async () => {
    turnstileSays(true, 'elsewhere.example.net');

    expect((await post(valid)).status).toBe(403);
  });

  it('refuses a missing token without asking Turnstile', async () => {
    const spy = turnstileSays(true);
    expect((await post(without('turnstileToken'))).status).toBe(403);
    expect(spy).not.toHaveBeenCalled();
  });

  it.each([
    ['unreachable', () => new Error('network down')],
    ['failing', () => new Response('busy', { status: 500 })],
    ['answering nonsense', () => new Response('not json')]
  ])('answers 503 when Turnstile is %s', async (_, answer) => {
    siteverify(answer);

    const response = await post(valid);

    expect(response.status).toBe(503);
    expect(await storedRequests()).toHaveLength(0);
  });

  it('checks the token before the fields', async () => {
    turnstileSays(false);

    expect((await post({ turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' })).status).toBe(403);
  });
});

describe('POST /api/requests, field rules', () => {
  it.each([
    ['name', 'A'],
    ['name', 'x'.repeat(101)],
    ['name', 'Ada\nLovelace'],
    ['name', 42],
    ['email', 'ada.example.org'],
    ['email', 'ada@@example.org'],
    ['email', 'ada@localhost'],
    ['email', 'ada@example.'],
    ['email', '@example.org'],
    ['email', 'ada lovelace@example.org'],
    ['email', `${'a'.repeat(250)}@example.org`],
    ['reason', 'curiosity'],
    ['message', 'Too short.'],
    ['message', 'x'.repeat(2001)],
    ['message', 'A message long enough\u0000 with a NUL.'],
    ['company', 'x'.repeat(101)],
    ['role', 'x'.repeat(101)],
    ['link', 'http://example.org/jobs/42'],
    ['link', 'javascript:alert(1)'],
    ['link', 'not a url'],
    ['link', `https://example.org/${'x'.repeat(500)}`],
    ['consent', false],
    ['consent', 'true'],
    ['lang', 'fr']
  ])('refuses %s = %j with 422, naming the field only', async (field, value) => {
    turnstileSays(true);

    const response = await post({ ...valid, [field]: value });

    expect(response.status).toBe(422);
    const body = await response.text();
    expect(JSON.parse(body)).toEqual({ ok: false, invalid: [field] });
    expect(await storedRequests()).toHaveLength(0);
  });

  it('names every invalid field at once', async () => {
    turnstileSays(true);

    const response = await post({ turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' });

    expect(await response.json()).toEqual({
      ok: false,
      invalid: ['name', 'email', 'reason', 'message', 'consent', 'lang']
    });
  });

  it('accepts a message with line breaks and counts characters, not code units', async () => {
    turnstileSays(true);

    const response = await post({
      ...valid,
      name: '🦉'.repeat(100),
      message: 'First line of the message,\nand the second one.'
    });

    expect(response.status).toBe(201);
  });
});
