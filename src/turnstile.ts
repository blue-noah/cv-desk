// Server-side check of a Turnstile token (spec §4, step 3).
// https://developers.cloudflare.com/turnstile/get-started/server-side-validation/

const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/** Tokens are at most 2048 characters long. */
const MAX_TOKEN_LENGTH = 2048;

export type TurnstileResult =
  /** Turnstile accepted the token, and it was issued on this host. */
  | 'valid'
  /** The token is missing, invalid, expired, used, or was issued on another host. */
  | 'invalid'
  /** Turnstile could not be asked: not the visitor's fault. */
  | 'unavailable';

export async function verifyTurnstile(
  secret: string,
  token: unknown,
  expectedHostname: string,
  remoteIp: string | null
): Promise<TurnstileResult> {
  if (typeof token !== 'string' || token === '' || token.length > MAX_TOKEN_LENGTH) {
    return 'invalid';
  }
  const form = new FormData();
  form.set('secret', secret);
  form.set('response', token);
  // Used only for this call: cv-desk stores it nowhere. Cloudflare's own request logs
  // record it for up to 7 days, as the privacy note says.
  if (remoteIp !== null) form.set('remoteip', remoteIp);

  let outcome: unknown;
  try {
    const response = await fetch(SITEVERIFY, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(5000)
    });
    if (!response.ok) return 'unavailable';
    outcome = await response.json();
  } catch {
    return 'unavailable';
  }
  if (typeof outcome !== 'object' || outcome === null) return 'unavailable';
  const { success, hostname } = outcome as { success?: unknown; hostname?: unknown };
  return success === true && hostname === expectedHostname ? 'valid' : 'invalid';
}
