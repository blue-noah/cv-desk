import { env, exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';

describe('home page', () => {
  it('says what the service is, without being indexed', async () => {
    const response = await exports.default.fetch('https://cv.example.com/');

    expect(response.status).toBe(200);
    expect(await response.text()).toContain('cv-desk');
    expect(response.headers.get('X-Robots-Tag')).toBe('noindex');
  });

  it('answers 404 to any other path', async () => {
    const response = await exports.default.fetch('https://cv.example.com/nothing-here');

    expect(response.status).toBe(404);
  });
});

describe('database', () => {
  it('has the tables of the first migration', async () => {
    const { results } = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('requests', 'request_events') ORDER BY name"
    ).all<{ name: string }>();

    expect(results.map((row) => row.name)).toEqual(['request_events', 'requests']);
  });

  it('refuses a status the spec does not define', async () => {
    const insert = env.DB.prepare(
      `INSERT INTO requests (id, created_at, last_activity_at, status, name, email, reason, message,
         site, lang, consent_at, privacy_version)
       VALUES ('r1', '2026-12-29T00:00:00Z', '2026-12-29T00:00:00Z', 'lost', 'A', 'a@example.com',
         'other', 'A message long enough.', 'example.com', 'en', '2026-12-29T00:00:00Z', '1')`
    );

    await expect(insert.run()).rejects.toThrow(/CHECK constraint failed/);
  });
});
