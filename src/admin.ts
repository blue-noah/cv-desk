// /admin: the owner's private pages (spec §7). Cloudflare Access stands in front of them; the
// Worker also refuses any request that Access did not authenticate, or that it authenticated
// for anyone but ADMIN_EMAIL, so a wrong Access policy cannot expose the data.
import { escapeHtml, html } from './html.ts';
import { json, readText, text } from './http.ts';

export const statuses = ['new', 'cv-sent', 'declined', 'closed'] as const;
type Status = (typeof statuses)[number];

const MAX_NOTE_LENGTH = 2000;
const MAX_FORM_BYTES = 16 * 1024;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

interface RequestRow {
  id: string;
  created_at: string;
  last_activity_at: string;
  status: Status;
  name: string;
  email: string;
  reason: string;
  message: string;
  company: string | null;
  role: string | null;
  link: string | null;
  site: string;
  lang: 'it' | 'en';
  consent_at: string;
  privacy_version: string;
}

interface EventRow {
  at: string;
  kind: 'created' | 'status' | 'note';
  detail: string | null;
}

/** Who may come in: someone Access authenticated, and only as the configured owner. */
async function isOwner(env: Env, ctx: ExecutionContext): Promise<boolean> {
  if (ctx.access === undefined) return false;
  const admin = env.ADMIN_EMAIL.trim().toLowerCase();
  if (admin === '') return false;
  const identity = await ctx.access.getIdentity();
  return identity?.email?.toLowerCase() === admin;
}

function forbidden(): Response {
  return text('Forbidden.\n', 403, { 'Cache-Control': 'no-store' });
}

function notFound(): Response {
  return text('Not found.\n', 404, { 'Cache-Control': 'no-store' });
}

function seeOther(location: string): Response {
  return new Response(null, {
    status: 303,
    headers: { Location: location, 'Cache-Control': 'no-store' }
  });
}

/** An ISO 8601 time as a date, and as a date and minute, in UTC. */
function day(iso: string): string {
  return iso.slice(0, 10);
}

function minute(iso: string): string {
  return `${iso.slice(0, 16).replace('T', ' ')} UTC`;
}

// --- Pages -------------------------------------------------------------------------------

async function list(env: Env, filter: string | null): Promise<Response> {
  const status = statuses.find((candidate) => candidate === filter);
  const query =
    status === undefined
      ? env.DB.prepare('SELECT * FROM requests ORDER BY created_at DESC')
      : env.DB.prepare('SELECT * FROM requests WHERE status = ? ORDER BY created_at DESC').bind(
          status
        );
  const { results } = await query.all<RequestRow>();

  const filters = [
    ['All', '/admin/requests', status === undefined] as const,
    ...statuses.map(
      (option) => [option, `/admin/requests?status=${option}`, option === status] as const
    )
  ]
    .map(
      ([label, href, current]) =>
        `<a href="${href}"${current ? ' aria-current="page"' : ''}>${label}</a>`
    )
    .join(' · ');

  const rows = results
    .map(
      (row) => `<tr>
<td>${escapeHtml(day(row.created_at))}</td>
<td><a href="/admin/requests/${row.id}">${escapeHtml(row.name)}</a></td>
<td>${escapeHtml(row.company ?? '—')}</td>
<td>${escapeHtml(row.reason)}</td>
<td>${escapeHtml(row.site)}</td>
<td>${escapeHtml(row.status)}</td>
</tr>`
    )
    .join('\n');

  const count = results.length === 1 ? '1 request' : `${String(results.length)} requests`;
  const table =
    results.length === 0
      ? '<p>No requests.</p>'
      : `<table>
<thead><tr><th>Date</th><th>Name</th><th>Company</th><th>Reason</th><th>Site</th><th>Status</th></tr></thead>
<tbody>
${rows}
</tbody>
</table>`;

  return html({
    lang: 'en',
    admin: true,
    title: 'CV requests · cv-desk',
    body: `<h1>CV requests</h1>
<nav class="filters">${filters}</nav>
<p>${count}</p>
${table}`
  });
}

function replySubject(lang: 'it' | 'en'): string {
  return lang === 'it' ? 'La tua richiesta di CV' : 'Your CV request';
}

async function detail(env: Env, id: string): Promise<Response> {
  const row = await env.DB.prepare('SELECT * FROM requests WHERE id = ?')
    .bind(id)
    .first<RequestRow>();
  if (row === null) return notFound();
  const { results: events } = await env.DB.prepare(
    'SELECT at, kind, detail FROM request_events WHERE request_id = ? ORDER BY id'
  )
    .bind(id)
    .all<EventRow>();

  const field = (label: string, value: string | null) =>
    `<dt>${label}</dt><dd>${value === null ? '—' : escapeHtml(value)}</dd>`;
  const link =
    row.link === null
      ? '—'
      : `<a href="${escapeHtml(row.link)}" rel="noopener noreferrer nofollow">${escapeHtml(row.link)}</a>`;
  const address = encodeURIComponent(row.email).replace('%40', '@');
  const mailto = `mailto:${address}?subject=${encodeURIComponent(replySubject(row.lang))}`;
  const options = statuses
    .map(
      (option) =>
        `<option value="${option}"${option === row.status ? ' selected' : ''}>${option}</option>`
    )
    .join('');
  const history = events
    .map((event) => {
      const what =
        event.kind === 'created'
          ? 'Received'
          : event.kind === 'status'
            ? `Status: ${escapeHtml(event.detail ?? '')}`
            : `Note<div class="note">${escapeHtml(event.detail ?? '')}</div>`;
      return `<li>${escapeHtml(minute(event.at))} — ${what}</li>`;
    })
    .join('\n');
  const base = `/admin/requests/${row.id}`;

  return html({
    lang: 'en',
    admin: true,
    title: `${row.name} · cv-desk`,
    body: `<nav><a href="/admin/requests">All requests</a></nav>
<h1>${escapeHtml(row.name)}</h1>
<div class="actions">
<a href="${escapeHtml(mailto)}">Reply by email</a>
<a href="${base}/export" download>Export as JSON</a>
</div>
<dl>
${field('Status', row.status)}
${field('Email', row.email)}
${field('Company', row.company)}
${field('Role', row.role)}
${field('Reason', row.reason)}
<dt>Link</dt><dd>${link}</dd>
${field('Site', row.site)}
${field('Language', row.lang)}
${field('Received', minute(row.created_at))}
${field('Last activity', minute(row.last_activity_at))}
${field('Consent', `${minute(row.consent_at)}, privacy note ${row.privacy_version}`)}
</dl>
<h2>Message</h2>
<div class="message">${escapeHtml(row.message)}</div>
<h2>Status</h2>
<form method="post" action="${base}/status">
<label for="status">Change to</label>
<select id="status" name="status">${options}</select>
<button type="submit">Save status</button>
</form>
<h2>Private note</h2>
<form method="post" action="${base}/notes">
<label for="note">Only you see it.</label>
<textarea id="note" name="note" maxlength="${String(MAX_NOTE_LENGTH)}" required></textarea>
<button type="submit">Add note</button>
</form>
<h2>History</h2>
<ul>
${history}
</ul>
<h2>Delete</h2>
<form method="post" action="${base}/delete">
<label class="confirm"><input type="checkbox" name="confirm" value="yes" required> <span>Delete this request and its history now. This cannot be undone.</span></label>
<button type="submit" class="danger">Delete</button>
</form>`
  });
}

async function exportJson(env: Env, id: string): Promise<Response> {
  const row = await env.DB.prepare('SELECT * FROM requests WHERE id = ?')
    .bind(id)
    .first<RequestRow>();
  if (row === null) return notFound();
  const { results: events } = await env.DB.prepare(
    'SELECT at, kind, detail FROM request_events WHERE request_id = ? ORDER BY id'
  )
    .bind(id)
    .all<EventRow>();
  return json({ request: row, events }, 200, {
    'Content-Disposition': `attachment; filename="cv-request-${id}.json"`
  });
}

// --- Actions -----------------------------------------------------------------------------

async function readForm(request: Request): Promise<URLSearchParams | null> {
  const type = request.headers.get('Content-Type') ?? '';
  if (!type.startsWith('application/x-www-form-urlencoded')) return null;
  try {
    const body = await readText(request.body, MAX_FORM_BYTES);
    return body === null ? null : new URLSearchParams(body);
  } catch {
    return null;
  }
}

async function exists(env: Env, id: string): Promise<boolean> {
  const row = await env.DB.prepare('SELECT id FROM requests WHERE id = ?').bind(id).first();
  return row !== null;
}

async function changeStatus(env: Env, id: string, form: URLSearchParams): Promise<Response> {
  const status = statuses.find((candidate) => candidate === form.get('status'));
  if (status === undefined) return text('Unknown status.\n', 422);
  const row = await env.DB.prepare('SELECT status FROM requests WHERE id = ?')
    .bind(id)
    .first<{ status: Status }>();
  if (row === null) return notFound();
  if (row.status !== status) {
    const now = new Date().toISOString();
    await env.DB.batch([
      env.DB.prepare('UPDATE requests SET status = ?, last_activity_at = ? WHERE id = ?').bind(
        status,
        now,
        id
      ),
      env.DB.prepare(
        "INSERT INTO request_events (request_id, at, kind, detail) VALUES (?, ?, 'status', ?)"
      ).bind(id, now, status)
    ]);
  }
  return seeOther(`/admin/requests/${id}`);
}

async function addNote(env: Env, id: string, form: URLSearchParams): Promise<Response> {
  const note = (form.get('note') ?? '').trim();
  if (note === '' || note.length > MAX_NOTE_LENGTH) return text('Invalid note.\n', 422);
  if (!(await exists(env, id))) return notFound();
  const now = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare('UPDATE requests SET last_activity_at = ? WHERE id = ?').bind(now, id),
    env.DB.prepare(
      "INSERT INTO request_events (request_id, at, kind, detail) VALUES (?, ?, 'note', ?)"
    ).bind(id, now, note)
  ]);
  return seeOther(`/admin/requests/${id}`);
}

async function remove(env: Env, id: string, form: URLSearchParams): Promise<Response> {
  if (form.get('confirm') !== 'yes') return text('Tick the box to confirm.\n', 422);
  // The events go with the request: ON DELETE CASCADE, which D1 enforces.
  const { meta } = await env.DB.prepare('DELETE FROM requests WHERE id = ?').bind(id).run();
  if (meta.changes === 0) return notFound();
  return seeOther('/admin/requests');
}

// --- Routing -----------------------------------------------------------------------------

export async function handleAdmin(
  request: Request,
  env: Env,
  ctx: ExecutionContext
): Promise<Response> {
  if (!(await isOwner(env, ctx))) return forbidden();

  const url = new URL(request.url);
  const parts = url.pathname.split('/').filter((part) => part !== '');
  // parts[0] is "admin".
  const [, section, id, action] = parts;

  if (request.method === 'GET' || request.method === 'HEAD') {
    if (section === undefined) return seeOther('/admin/requests');
    if (section !== 'requests' || parts.length > 4) return notFound();
    if (id === undefined) return list(env, url.searchParams.get('status'));
    if (!uuid.test(id)) return notFound();
    if (action === undefined) return detail(env, id);
    if (action === 'export') return exportJson(env, id);
    return notFound();
  }

  if (request.method === 'POST') {
    // Forms post only from the service's own pages.
    if (request.headers.get('Origin') !== url.origin) return forbidden();
    if (section !== 'requests' || id === undefined || !uuid.test(id) || parts.length !== 4) {
      return notFound();
    }
    const form = await readForm(request);
    if (form === null) return text('Bad form.\n', 400);
    if (action === 'status') return changeStatus(env, id, form);
    if (action === 'notes') return addNote(env, id, form);
    if (action === 'delete') return remove(env, id, form);
    return notFound();
  }

  return text('Method not allowed.\n', 405, { Allow: 'GET, HEAD, POST' });
}
