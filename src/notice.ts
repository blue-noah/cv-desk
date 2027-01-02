// The notice email: one plain-text email to the owner for each request (spec §6).
import type { CvRequest } from './validate.ts';

export interface StoredRequest extends CvRequest {
  id: string;
  site: string;
  createdAt: string;
}

const none = '—';

export function noticeSubject(request: StoredRequest): string {
  return `CV request: ${request.name} (${request.company ?? request.site})`;
}

export function noticeText(request: StoredRequest, adminUrl: string): string {
  return [
    'A new CV request.',
    '',
    // Before anything the sender wrote, so a message cannot put a fake link above it.
    `Open it: ${adminUrl}`,
    '',
    `Name:     ${request.name}`,
    `Email:    ${request.email}`,
    `Company:  ${request.company ?? none}`,
    `Role:     ${request.role ?? none}`,
    `Reason:   ${request.reason}`,
    `Link:     ${request.link ?? none}`,
    `Site:     ${request.site}`,
    `Language: ${request.lang}`,
    `Received: ${request.createdAt}`,
    '',
    'Message:',
    '',
    request.message,
    '',
    `Reply to this email to answer ${request.name}.`
  ].join('\n');
}

/**
 * Sends the notice, if the installation has one. Never throws: a failed email must not
 * fail the request, and its log line holds no personal data.
 */
export async function sendNotice(
  env: Env,
  request: StoredRequest,
  serviceOrigin: string
): Promise<void> {
  if (env.NOTIFY === undefined || env.NOTIFY_FROM === undefined || env.NOTIFY_TO === undefined) {
    return;
  }
  const adminUrl = `${serviceOrigin}/admin/requests/${request.id}`;
  try {
    await env.NOTIFY.send({
      from: { name: 'cv-desk', email: env.NOTIFY_FROM },
      // The binding refuses any other destination: see cloudflare.config.ts.
      to: env.NOTIFY_TO,
      replyTo: request.email,
      subject: noticeSubject(request),
      text: noticeText(request, adminUrl)
    });
  } catch (error) {
    const kind = error instanceof Error ? error.name : 'unknown error';
    console.error(`notice email for request ${request.id} not sent: ${kind}`);
  }
}
