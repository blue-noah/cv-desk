// What the tests of POST /api/requests share.
import { env, exports } from 'cloudflare:workers';
import { vi } from 'vitest';

// installation.example.json allows this origin.
export const ORIGIN = 'https://portfolio.example.com';
export const ENDPOINT = 'https://cv.example.com/api/requests';

export const valid = {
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
export function without(...fields: (keyof typeof valid)[]): Partial<typeof valid> {
  return Object.fromEntries(
    Object.entries(valid).filter(([field]) => !fields.includes(field as keyof typeof valid))
  );
}

/**
 * Makes siteverify answer as given, and returns the spy to inspect its calls. The answer is
 * built on each call: Workers refuses a body made in another request's context.
 */
export function siteverify(answer: () => Response | Error) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(() => {
    const result = answer();
    return result instanceof Error ? Promise.reject(result) : Promise.resolve(result);
  });
}

export function turnstileSays(success: boolean, hostname = 'portfolio.example.com') {
  return siteverify(() => Response.json({ success, hostname }));
}

export function post(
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

export async function storedRequests() {
  const { results } = await env.DB.prepare('SELECT * FROM requests').all();
  return results;
}
