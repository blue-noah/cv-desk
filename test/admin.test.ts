import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import worker from '../src/index.ts';

const SERVICE = 'https://cv.example.com';
// installation.example.json lets this identity in.
const OWNER = 'owner@example.com';

const IncomingRequest = Request<unknown, IncomingRequestCfProperties>;

/** An execution context as the Worker gets it: Access signed in `email`, or nobody (null). */
function context(email: string | null): ExecutionContext {
  const access =
    email === null ? undefined : { aud: 'test-aud', getIdentity: () => Promise.resolve({ email }) };
  return {
    waitUntil: () => undefined,
    passThroughOnException: () => undefined,
    access
  } as unknown as ExecutionContext;
}

function get(path: string, email: string | null = OWNER, testEnv: Env = env) {
  return worker.fetch(new IncomingRequest(`${SERVICE}${path}`), testEnv, context(email));
}

function post(
  path: string,
  fields: Record<string, string>,
  { email = OWNER, origin = SERVICE }: { email?: string | null; origin?: string | null } = {}
) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/x-www-form-urlencoded'
  };
  if (origin !== null) headers['Origin'] = origin;
  return worker.fetch(
    new IncomingRequest(`${SERVICE}${path}`, {
      method: 'POST',
      headers,
      body: new URLSearchParams(fields).toString()
    }),
    env,
    context(email)
  );
}

const ID_1 = '00000000-0000-4000-8000-000000000001';
const ID_2 = '00000000-0000-4000-8000-000000000002';

async function insert(id: string, values: Record<string, string | null> = {}) {
  const row = {
    created_at: '2026-12-20T10:00:00.000Z',
    status: 'new',
    name: 'Ada Lovelace',
    email: 'ada@example.org',
    reason: 'open-position',
    message: 'We are hiring a backend engineer and your profile fits.',
    company: 'Analytical Engines',
    role: null,
    link: 'https://example.org/jobs/42',
    lang: 'en',
    ...values
  };
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO requests (id, created_at, last_activity_at, status, name, email, reason,
         message, company, role, link, site, lang, consent_at, privacy_version)
       VALUES (?1, ?2, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, 'portfolio.example.com', ?11, ?2,
         '2026-12-29')`
    ).bind(
      id,
      row.created_at,
      row.status,
      row.name,
      row.email,
      row.reason,
      row.message,
      row.company,
      row.role,
      row.link,
      row.lang
    ),
    env.DB.prepare(
      "INSERT INTO request_events (request_id, at, kind) VALUES (?, ?, 'created')"
    ).bind(id, row.created_at)
  ]);
}

async function stored(id: string) {
  return env.DB.prepare('SELECT * FROM requests WHERE id = ?').bind(id).first();
}

async function events(id: string) {
  const { results } = await env.DB.prepare(
    'SELECT kind, detail FROM request_events WHERE request_id = ? ORDER BY id'
  )
    .bind(id)
    .all();
  return results;
}

beforeEach(async () => {
  await env.DB.exec('DELETE FROM requests');
  await insert(ID_1);
});

describe('admin, fail closed', () => {
  it.each([
    '/admin',
    '/admin/requests',
    `/admin/requests/${ID_1}`,
    `/admin/requests/${ID_1}/export`
  ])('refuses %s when Access did not authenticate the request', async (path) => {
    const response = await get(path, null);

    expect(response.status).toBe(403);
    expect(await response.text()).not.toContain('Ada');
  });

  it('refuses anyone Access signed in but the owner', async () => {
    const response = await get('/admin/requests', 'someone@example.net');

    expect(response.status).toBe(403);
  });

  it('refuses everyone when no admin is configured', async () => {
    const response = await get('/admin/requests', OWNER, { ...env, ADMIN_EMAIL: '' });

    expect(response.status).toBe(403);
  });

  it('lets the owner in whatever the case of the address', async () => {
    const response = await get('/admin/requests', 'Owner@Example.com');

    expect(response.status).toBe(200);
  });

  it('refuses an action when Access did not authenticate it, and changes nothing', async () => {
    const response = await post(
      `/admin/requests/${ID_1}/delete`,
      { confirm: 'yes' },
      {
        email: null
      }
    );

    expect(response.status).toBe(403);
    expect(await stored(ID_1)).not.toBeNull();
  });
});

describe('admin, list', () => {
  it('sends the owner from /admin to the list', async () => {
    const response = await get('/admin');

    expect(response.status).toBe(303);
    expect(response.headers.get('Location')).toBe('/admin/requests');
  });

  it('shows the requests newest first, never cached', async () => {
    await insert(ID_2, { name: 'Grace Hopper', created_at: '2026-12-28T10:00:00.000Z' });

    const response = await get('/admin/requests');

    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(response.headers.get('Content-Security-Policy')).toContain("form-action 'self'");
    const page = await response.text();
    expect(page.indexOf('Grace Hopper')).toBeLessThan(page.indexOf('Ada Lovelace'));
    expect(page).toContain('2 requests');
  });

  it('filters by status', async () => {
    await insert(ID_2, { name: 'Grace Hopper', status: 'cv-sent' });

    const page = await (await get('/admin/requests?status=cv-sent')).text();

    expect(page).toContain('Grace Hopper');
    expect(page).not.toContain('Ada Lovelace');
    expect(page).toContain('aria-current="page">cv-sent');
  });

  it('escapes what the sender wrote', async () => {
    await insert(ID_2, { name: '<img src=x onerror=alert(1)>', company: '"><script>' });

    const page = await (await get('/admin/requests')).text();

    expect(page).not.toContain('<img src=x');
    expect(page).not.toContain('<script>');
    expect(page).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });
});

describe('admin, detail', () => {
  it('shows every field, the history and the actions', async () => {
    const page = await (await get(`/admin/requests/${ID_1}`)).text();

    for (const expected of [
      'Ada Lovelace',
      'ada@example.org',
      'Analytical Engines',
      'open-position',
      'portfolio.example.com',
      'We are hiring a backend engineer',
      'privacy note 2026-12-29',
      'Received',
      `action="/admin/requests/${ID_1}/status"`,
      `action="/admin/requests/${ID_1}/notes"`,
      `action="/admin/requests/${ID_1}/delete"`,
      `href="/admin/requests/${ID_1}/export"`
    ]) {
      expect(page).toContain(expected);
    }
  });

  it.each([
    ['en', 'Your%20CV%20request'],
    ['it', 'La%20tua%20richiesta%20di%20CV']
  ])('offers a reply in the language of the request (%s)', async (lang, subject) => {
    await insert(ID_2, { lang });

    const page = await (await get(`/admin/requests/${ID_2}`)).text();

    expect(page).toContain(`href="mailto:ada@example.org?subject=${subject}"`);
  });

  it('escapes the message and the link', async () => {
    await insert(ID_2, {
      message: '</div><script>alert(1)</script> and enough text to pass.',
      link: 'https://example.org/"><script>'
    });

    const page = await (await get(`/admin/requests/${ID_2}`)).text();

    expect(page).not.toContain('<script>');
    expect(page).toContain('&lt;/div&gt;&lt;script&gt;');
  });

  it.each([`/admin/requests/${ID_2}`, '/admin/requests/not-an-id', '/admin/elsewhere'])(
    'answers 404 to %s',
    async (path) => {
      expect((await get(path)).status).toBe(404);
    }
  );

  it('exports the request and its history as a JSON download', async () => {
    const response = await get(`/admin/requests/${ID_1}/export`);

    expect(response.headers.get('Content-Disposition')).toBe(
      `attachment; filename="cv-request-${ID_1}.json"`
    );
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    const body: { request: Record<string, unknown>; events: unknown[] } = await response.json();
    expect(body.request).toMatchObject({
      id: ID_1,
      name: 'Ada Lovelace',
      email: 'ada@example.org'
    });
    expect(body.events).toEqual([
      { at: '2026-12-20T10:00:00.000Z', kind: 'created', detail: null }
    ]);
  });
});

describe('admin, actions', () => {
  it('changes the status, records it and counts it as activity', async () => {
    const response = await post(`/admin/requests/${ID_1}/status`, { status: 'cv-sent' });

    expect(response.status).toBe(303);
    expect(response.headers.get('Location')).toBe(`/admin/requests/${ID_1}`);
    const row = await stored(ID_1);
    expect(row?.['status']).toBe('cv-sent');
    expect(row?.['last_activity_at']).not.toBe('2026-12-20T10:00:00.000Z');
    expect(await events(ID_1)).toEqual([
      { kind: 'created', detail: null },
      { kind: 'status', detail: 'cv-sent' }
    ]);
  });

  it('records nothing when the status does not change', async () => {
    await post(`/admin/requests/${ID_1}/status`, { status: 'new' });

    expect(await events(ID_1)).toHaveLength(1);
    expect((await stored(ID_1))?.['last_activity_at']).toBe('2026-12-20T10:00:00.000Z');
  });

  it('refuses a status the spec does not define', async () => {
    const response = await post(`/admin/requests/${ID_1}/status`, { status: 'lost' });

    expect(response.status).toBe(422);
    expect((await stored(ID_1))?.['status']).toBe('new');
  });

  it('adds a private note and counts it as activity', async () => {
    const response = await post(`/admin/requests/${ID_1}/notes`, { note: '  Sent on Monday.  ' });

    expect(response.status).toBe(303);
    expect(await events(ID_1)).toContainEqual({ kind: 'note', detail: 'Sent on Monday.' });
    expect((await stored(ID_1))?.['last_activity_at']).not.toBe('2026-12-20T10:00:00.000Z');
  });

  it.each([
    ['empty', ''],
    ['too long', 'x'.repeat(2001)]
  ])('refuses a note that is %s', async (_, note) => {
    const response = await post(`/admin/requests/${ID_1}/notes`, { note });

    expect(response.status).toBe(422);
    expect(await events(ID_1)).toHaveLength(1);
  });

  it('deletes a request and its history, once confirmed', async () => {
    const response = await post(`/admin/requests/${ID_1}/delete`, { confirm: 'yes' });

    expect(response.status).toBe(303);
    expect(response.headers.get('Location')).toBe('/admin/requests');
    expect(await stored(ID_1)).toBeNull();
    expect(await events(ID_1)).toHaveLength(0);
  });

  it('does not delete without the confirmation', async () => {
    const response = await post(`/admin/requests/${ID_1}/delete`, {});

    expect(response.status).toBe(422);
    expect(await stored(ID_1)).not.toBeNull();
  });

  it.each([
    ['another origin', 'https://elsewhere.example.net'],
    ['no origin', null]
  ])('refuses an action from %s', async (_, origin) => {
    const response = await post(`/admin/requests/${ID_1}/delete`, { confirm: 'yes' }, { origin });

    expect(response.status).toBe(403);
    expect(await stored(ID_1)).not.toBeNull();
  });

  it('answers 404 to an action on a request that does not exist', async () => {
    const response = await post(`/admin/requests/${ID_2}/status`, { status: 'closed' });

    expect(response.status).toBe(404);
  });

  it('refuses a body that is not a form', async () => {
    const response = await worker.fetch(
      new IncomingRequest(`${SERVICE}/admin/requests/${ID_1}/notes`, {
        method: 'POST',
        headers: { Origin: SERVICE, 'Content-Type': 'application/json' },
        body: JSON.stringify({ note: 'hello' })
      }),
      env,
      context(OWNER)
    );

    expect(response.status).toBe(400);
  });
});
