// The nightly purge (spec §9): requests whose last activity is older than RETENTION_MONTHS go,
// with their history; everything else stays.
import { createScheduledController } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from '../src/index.ts';
import { cutoff, retentionMonths } from '../src/retention.ts';

// installation.example.json keeps requests for 12 months: at this run the limit is
// 2026-01-02T03:00:00.000Z.
const RUN = '2027-01-02T03:00:00.000Z';

const EXPIRED = '00000000-0000-4000-8000-000000000001';
const AT_LIMIT = '00000000-0000-4000-8000-000000000002';
const RECENT = '00000000-0000-4000-8000-000000000003';
const OLD_BUT_ACTIVE = '00000000-0000-4000-8000-000000000004';

async function insert(id: string, createdAt: string, lastActivityAt: string) {
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO requests (id, created_at, last_activity_at, name, email, reason, message,
         site, lang, consent_at, privacy_version)
       VALUES (?1, ?2, ?3, 'Ada Lovelace', 'ada@example.org', 'open-position',
         'We are hiring a backend engineer and your profile fits.', 'portfolio.example.com',
         'en', ?2, '2026-12-29')`
    ).bind(id, createdAt, lastActivityAt),
    env.DB.prepare(
      "INSERT INTO request_events (request_id, at, kind) VALUES (?, ?, 'created')"
    ).bind(id, createdAt),
    env.DB.prepare(
      "INSERT INTO request_events (request_id, at, kind, detail) VALUES (?, ?, 'note', 'Called.')"
    ).bind(id, lastActivityAt)
  ]);
}

async function remaining() {
  const { results } = await env.DB.prepare('SELECT id FROM requests ORDER BY id').all();
  return results.map((row) => row['id']);
}

async function eventsOf() {
  const { results } = await env.DB.prepare(
    'SELECT DISTINCT request_id FROM request_events ORDER BY request_id'
  ).all();
  return results.map((row) => row['request_id']);
}

function run(testEnv: Env = env) {
  const controller = createScheduledController({
    scheduledTime: new Date(RUN),
    cron: '0 3 * * *'
  });
  return worker.scheduled(controller, testEnv);
}

beforeEach(async () => {
  await env.DB.exec('DELETE FROM requests');
  await insert(EXPIRED, '2025-12-01T10:00:00.000Z', '2026-01-02T02:59:59.999Z');
  await insert(AT_LIMIT, '2025-12-01T10:00:00.000Z', '2026-01-02T03:00:00.000Z');
  await insert(RECENT, '2026-12-20T10:00:00.000Z', '2026-12-20T10:00:00.000Z');
  await insert(OLD_BUT_ACTIVE, '2025-06-01T10:00:00.000Z', '2026-06-01T10:00:00.000Z');
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('nightly purge', () => {
  it('deletes the requests whose last activity is past the retention period, and no other', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    await run();
    expect(await remaining()).toEqual([AT_LIMIT, RECENT, OLD_BUT_ACTIVE]);
  });

  it('deletes their history with them, and keeps the history of the others', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    await run();
    expect(await eventsOf()).toEqual([AT_LIMIT, RECENT, OLD_BUT_ACTIVE]);
  });

  it('logs how many requests went, and nothing about them', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    await run();
    expect(log.mock.calls).toEqual([['purge: 1 expired requests deleted']]);
  });

  it('deletes nothing when nothing has expired', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    await env.DB.prepare('DELETE FROM requests WHERE id = ?').bind(EXPIRED).run();
    await run();
    expect(await remaining()).toEqual([AT_LIMIT, RECENT, OLD_BUT_ACTIVE]);
    expect(log.mock.calls).toEqual([['purge: 0 expired requests deleted']]);
  });

  it.each(['0', '-1', '1.5', 'twelve', ''])(
    'fails and deletes nothing when RETENTION_MONTHS is %j',
    async (value) => {
      await expect(run({ ...env, RETENTION_MONTHS: value })).rejects.toThrow('RETENTION_MONTHS');
      expect(await remaining()).toEqual([EXPIRED, AT_LIMIT, RECENT, OLD_BUT_ACTIVE]);
    }
  );
});

describe('retention period', () => {
  it.each([
    ['2027-01-02T03:00:00.000Z', 12, '2026-01-02T03:00:00.000Z'],
    ['2027-03-31T03:00:00.000Z', 1, '2027-02-28T03:00:00.000Z'],
    ['2028-03-31T03:00:00.000Z', 1, '2028-02-29T03:00:00.000Z'],
    ['2028-02-29T03:00:00.000Z', 12, '2027-02-28T03:00:00.000Z'],
    ['2027-01-15T00:00:00.000Z', 1, '2026-12-15T00:00:00.000Z'],
    ['2027-05-31T23:59:59.999Z', 3, '2027-02-28T23:59:59.999Z'],
    ['2027-01-02T03:00:00.000Z', 25, '2024-12-02T03:00:00.000Z']
  ])('%s minus %i months is %s', (now, months, expected) => {
    expect(cutoff(new Date(now), months).toISOString()).toBe(expected);
  });

  it('reads RETENTION_MONTHS', () => {
    expect(retentionMonths({ ...env, RETENTION_MONTHS: '6' })).toBe(6);
    expect(retentionMonths({ ...env, RETENTION_MONTHS: '1' })).toBe(1);
  });
});
