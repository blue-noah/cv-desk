import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from '../src/index.ts';
import { ENDPOINT, ORIGIN, storedRequests, turnstileSays, valid, without } from './helpers.ts';

type Sent = Parameters<SendEmail['send']>[0];

// The type of a request as the Worker receives it.
const IncomingRequest = Request<unknown, IncomingRequestCfProperties>;

/** A stand-in for the send_email binding that records what it is asked to send. */
function fakeNotify(fail = false) {
  const sent: Sent[] = [];
  const binding = {
    send: vi.fn((message: Sent) => {
      sent.push(message);
      return fail
        ? Promise.reject(new Error('destination not verified: owner@example.com'))
        : Promise.resolve({ messageId: 'test' });
    })
  };
  return { binding: binding as unknown as SendEmail, sent };
}

/** Posts a request straight to the Worker with the given env, and waits for its background work. */
async function postWith(testEnv: Env, body: unknown): Promise<Response> {
  const ctx = createExecutionContext();
  const request = new IncomingRequest(ENDPOINT, {
    method: 'POST',
    headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const response = await worker.fetch(request, testEnv, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

beforeEach(async () => {
  await env.DB.exec('DELETE FROM requests');
  turnstileSays(true);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('notice email', () => {
  it('tells the owner about a new request, with a reply going to the sender', async () => {
    const notify = fakeNotify();

    const response = await postWith({ ...env, NOTIFY: notify.binding }, valid);

    expect(response.status).toBe(201);
    expect(notify.sent).toHaveLength(1);
    const [message] = notify.sent;
    const [stored] = await storedRequests();
    expect(message).toMatchObject({
      from: { name: 'cv-desk', email: 'cv-desk@example.com' },
      to: 'owner@example.com',
      replyTo: 'ada@example.org',
      subject: 'CV request: Ada Lovelace (Analytical Engines)'
    });
    const text = message && 'text' in message ? message.text : '';
    for (const line of [
      'Name:     Ada Lovelace',
      'Email:    ada@example.org',
      'Company:  Analytical Engines',
      'Role:     Hiring manager',
      'Reason:   open-position',
      'Link:     https://example.org/jobs/42',
      'Site:     portfolio.example.com',
      'Language: en',
      valid.message,
      `Open it: https://cv.example.com/admin/requests/${String(stored?.['id'])}`
    ]) {
      expect(text).toContain(line);
    }
    // The real link comes before anything the sender wrote.
    expect(text.indexOf('Open it:')).toBeLessThan(text.indexOf('Name:'));
    expect(text.split('Open it:')).toHaveLength(2);
  });

  it('names the site in the subject when no company is given', async () => {
    const notify = fakeNotify();

    await postWith({ ...env, NOTIFY: notify.binding }, without('company', 'role', 'link'));

    const [message] = notify.sent;
    expect(message?.subject).toBe('CV request: Ada Lovelace (portfolio.example.com)');
    const text = message && 'text' in message ? message.text : '';
    expect(text).toContain('Company:  —');
  });

  it('is skipped when the installation has no notice', async () => {
    const withoutNotice = Object.fromEntries(
      Object.entries(env).filter(([name]) => !name.startsWith('NOTIFY'))
    ) as unknown as Env;

    const response = await postWith(withoutNotice, valid);

    expect(response.status).toBe(201);
    expect(await storedRequests()).toHaveLength(1);
  });

  it('does not fail the request when it cannot be sent, and logs no personal data', async () => {
    const notify = fakeNotify(true);
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const response = await postWith({ ...env, NOTIFY: notify.binding }, valid);

    expect(response.status).toBe(201);
    expect(await storedRequests()).toHaveLength(1);
    expect(log).toHaveBeenCalledOnce();
    const line = JSON.stringify(log.mock.calls);
    for (const personal of ['Ada', 'ada@example.org', 'owner@example.com', 'Analytical']) {
      expect(line).not.toContain(personal);
    }
  });

  it('is not sent for a refused request', async () => {
    const notify = fakeNotify();

    const response = await postWith({ ...env, NOTIFY: notify.binding }, { ...valid, lang: 'fr' });

    expect(response.status).toBe(422);
    expect(notify.sent).toHaveLength(0);
  });
});
