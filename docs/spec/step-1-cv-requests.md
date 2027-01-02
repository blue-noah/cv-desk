# cv-desk — step 1 specification: CV requests

Status: approved, 2026-12-29.
Nothing in this file names a real person, domain, address or account id:
every installation-specific value is configuration (see §8).

## 1. Goal

Let visitors of one or more static portfolio sites ask the owner for their
CV through a short form, and let the owner review, answer and track those
requests from a private page. The CV itself is never public and never
handled by cv-desk: the owner sends it from their own mailbox.

Step 1 is only this inbound flow. Outbound applications, linking the two,
reminders, statistics and export come later and are out of scope (§12).

## 2. Principles

- **Single user, self-hosted.** Anyone installs cv-desk on their own
  Cloudflare account. No multi-tenancy, no hosted offering.
- **Free tier first.** Every part must run on Cloudflare's free plans.
- **Sites keep their own look.** cv-desk serves an API and its own pages
  (privacy note, admin); each site owns its form markup and style.
- **Collect little, keep it briefly, say exactly what happens.** The
  privacy note is the contract: the code must never store more than it says.
- **License:** AGPL-3.0.

## 3. Architecture

One Cloudflare Worker on a custom domain (for example `cv.example.com`):

| Piece           | Cloudflare product                                 | Role                                             |
| --------------- | -------------------------------------------------- | ------------------------------------------------ |
| API and pages   | Workers                                            | `POST /api/requests`, privacy note, admin        |
| Storage         | D1, created with `jurisdiction: "eu"`              | requests and their history                       |
| Anti-bot        | Turnstile (one widget, up to 10 hostnames)         | token checked server-side                        |
| Admin login     | Cloudflare Access (Zero Trust free)                | protects `/admin/*`                              |
| Notice email    | Email Service, Email Sending, `send_email` binding | one email per request, to the owner only         |
| Privacy contact | Email Service, Email Routing                       | forwards an alias (e.g. `privacy@`) to the owner |
| Purge           | Cron Trigger                                       | nightly deletion of expired requests             |

On the free plan `send_email` can only reach verified destination addresses;
the binding is also pinned with `destination_address`, so the Worker cannot
email anyone but the owner even if the code is wrong.

## 4. Public API

### `POST /api/requests`

Called with `fetch` from an allowed site. JSON body:

| Field            | Required | Rule                                                            |
| ---------------- | -------- | --------------------------------------------------------------- |
| `name`           | yes      | 2–100 chars, trimmed                                            |
| `email`          | yes      | ≤ 254 chars, one `@`, a dot in the domain part, see below       |
| `reason`         | yes      | `open-position` \| `consulting` \| `talent-search` \| `other`   |
| `message`        | yes      | 20–2000 chars                                                   |
| `company`        | no       | ≤ 100 chars                                                     |
| `role`           | no       | ≤ 100 chars (the sender's role: HR, hiring manager, recruiter…) |
| `link`           | no       | `https://` URL, ≤ 500 chars                                     |
| `consent`        | yes      | must be `true`                                                  |
| `lang`           | yes      | `it` \| `en`                                                    |
| `turnstileToken` | yes      | from the widget                                                 |

Lengths count characters as a person sees them. Text fields are trimmed;
one-line fields hold no control characters, and `message` none but line
breaks and tabs. No field holds the bidirectional embedding, override or
isolate controls (U+202A–U+202E, U+2066–U+2069), which would turn a name
around in the notice and the admin page; joiners stay allowed. `email`
holds no whitespace and none of `< > ( ) [ ] \ , ; : "`, so `Reply-To` is
always one plain address. An optional field that is blank is stored as
empty.

Server-side, in this order; the first failure ends the request:

1. `Origin` must be in `ALLOWED_ORIGINS`, else `403`. CORS headers are sent
   only for allowed origins; `OPTIONS` preflight answers likewise.
2. Body ≤ 16 KiB and valid JSON, else `400`.
3. Turnstile `siteverify` with the secret: `success` must be true and the
   returned `hostname` must match the `Origin` host, else `403`. If
   `siteverify` cannot be reached or the secret is not set, `503`: nothing
   is stored, and the site shows its retry message.
4. Field rules above, else `422` with the list of invalid field names
   (no echo of the values).
5. Insert the request; `site` is the `Origin` host, `privacy_version` the
   current note version, `consent_at` and `last_activity_at` = now.
6. Send the notice email (§6). A failed email does not fail the request: it
   is logged (without personal data) and the admin list still shows it.
7. Answer `201 {"ok": true}`.

cv-desk stores no IP address, user agent or other request metadata: the
client IP goes only to Turnstile. Cloudflare's Workers Logs, on by default,
record each invocation with its request headers, the client IP included, for
up to 7 days; the privacy note says so. An installation that turns them off
(`observability` in `cloudflare.config.ts`) keeps a note that says more than
happens, never less.

### `GET /privacy` and `GET /en/privacy`

The privacy note in Italian and English, rendered from the approved text with
the configured values (controller name, contact address, retention months).
Its version is a constant in the code, bumped whenever the text changes.
Each page links the other language and shows the version. The note names
the Italian supervisory authority: an installation elsewhere changes that
sentence in `src/privacy.ts` and bumps the version.

### `GET /`

A one-line page saying what the service is, linking to the privacy note.

All public pages: `X-Robots-Tag: noindex`, strict CSP, no third-party
resources, no cookies. Every response built by the Worker sends
`Strict-Transport-Security: max-age=31536000`, for its own hostname only. Their one stylesheet is served by the Worker at
`/style.css`.

## 5. Data model (D1)

```sql
CREATE TABLE requests (
  id               TEXT PRIMARY KEY,         -- random UUID
  created_at       TEXT NOT NULL,            -- ISO 8601 UTC
  last_activity_at TEXT NOT NULL,
  status           TEXT NOT NULL DEFAULT 'new'
                   CHECK (status IN ('new','cv-sent','declined','closed')),
  name             TEXT NOT NULL,
  email            TEXT NOT NULL,
  reason           TEXT NOT NULL,
  message          TEXT NOT NULL,
  company          TEXT,
  role             TEXT,
  link             TEXT,
  site             TEXT NOT NULL,            -- host of the form's origin
  lang             TEXT NOT NULL,
  consent_at       TEXT NOT NULL,
  privacy_version  TEXT NOT NULL
);
CREATE INDEX requests_last_activity ON requests (last_activity_at);

CREATE TABLE request_events (
  id         INTEGER PRIMARY KEY,
  request_id TEXT NOT NULL REFERENCES requests (id) ON DELETE CASCADE,
  at         TEXT NOT NULL,
  kind       TEXT NOT NULL,                  -- created, status, note
  detail     TEXT                            -- new status or note text
);
```

Migrations live in `migrations/` and are applied with `cf d1 migrations`.

## 6. Notice email

- From the configured sender (e.g. `cv-desk@example.com`), to the binding's
  fixed destination (`NOTIFY_TO`, the same address), `Reply-To` set to the
  requester's address, so a plain reply in the owner's mailbox goes to them.
- Subject: `CV request: <name> (<company or site>)`.
- Plain-text body: the link to the request in the admin page first, before
  anything the sender wrote, then every field, the site and the language.
- Sent after the answer (`waitUntil`), so it never delays or fails the
  request; a failure is logged with the request id and the error's kind only.
- Optional: without `notify` in `installation.json` the binding does not
  exist and the step is skipped.

## 7. Admin (`/admin/*`)

Behind a Cloudflare Access application that allows only the owner. The
Worker also refuses any `/admin/*` request where `ctx.access` is undefined,
or where the identity Access reports is not `ADMIN_EMAIL` (fail closed), so
a misconfigured Access policy cannot expose the data.

- **List:** newest first, filter by status, shows name, company, reason,
  site, date, status.
- **Detail:** all fields and the event history.
- **Actions:** change status, add a private note, reply (a `mailto:` with a
  prefilled subject), export the request as JSON (right to portability),
  delete now (right to erasure), after ticking a confirmation. A status
  change and a note update `last_activity_at` and add an event; a status
  set to the one it has changes nothing. The reply link and the export
  change nothing: after replying, the owner records it with a status or
  a note.
- Routes: `/admin` sends to `/admin/requests` (`?status=` filters);
  `/admin/requests/<id>` and `/admin/requests/<id>/export`; forms post to
  `/admin/requests/<id>/status`, `/notes` and `/delete`, then redirect
  with `303`.
- The reply subject is in the request's language: "La tua richiesta di CV"
  or "Your CV request".
- Server-rendered HTML, no framework, no scripts, no third-party
  resources, `Cache-Control: no-store`. Every value is HTML-escaped.
  State-changing forms are `POST` and check that `Origin` equals the
  service's own origin.
- Language: English in step 1.

## 8. Configuration

The Worker is described by `cloudflare.config.ts` (the `cf` CLI's format), which is
the same for everyone. Everything specific to one installation comes from
`installation.json`, which is gitignored; the repository ships
`installation.example.json`, which the tests use. The bindings:

| Name               | Kind                                            | Example                                                   |
| ------------------ | ----------------------------------------------- | --------------------------------------------------------- |
| `ALLOWED_ORIGINS`  | var                                             | `https://portfolio.example.com,https://other.example.com` |
| `TURNSTILE_SECRET` | secret                                          | —                                                         |
| `ADMIN_EMAIL`      | var                                             | the owner's address, as Access reports it                 |
| `CONTROLLER_NAME`  | var                                             | `Jane Doe`                                                |
| `PRIVACY_CONTACT`  | var                                             | `privacy@example.com`                                     |
| `RETENTION_MONTHS` | var                                             | `12`                                                      |
| `NOTIFY_FROM`      | var                                             | `cv-desk@example.com`                                     |
| `NOTIFY_TO`        | var                                             | owner's verified address                                  |
| `NOTIFY`           | `send_email` binding with `destination_address` | owner's verified address                                  |
| `DB`               | D1 binding                                      | created on the first deploy, in the EU jurisdiction       |

Secrets are set with `cf`, never written in a file. The Turnstile site key is
public and belongs to each site.

## 9. Retention

A Cron Trigger runs nightly, at 03:00 UTC, and deletes requests whose
`last_activity_at` is older than `RETENTION_MONTHS` (events go with them by
cascade). The count of deleted requests is logged, nothing else.

- The limit is the run's scheduled time minus `RETENTION_MONTHS` calendar
  months, in UTC. On a day the earlier month lacks, it is that month's last day:
  one month before 31 March is the end of February.
- A request whose last activity is exactly at the limit stays until the next
  night.
- The count comes from `DELETE … RETURNING id`: D1's `meta.changes` also counts
  the events deleted by cascade.
- If `RETENTION_MONTHS` is not a whole number of at least 1, the run fails and
  deletes nothing; the privacy pages fail with it, so the mistake shows.
- D1 Time Travel can restore the database to any minute of the last 7 days
  (Workers Free) or 30 days (Workers Paid), so a deleted request stays
  recoverable that long. The privacy note says "up to 30 days", and the owner
  restores only after a failure.

## 10. Site integration (reference: the owner's first site)

- The form lives in the site, in its own style, and posts with `fetch`.
- The Turnstile script is loaded only when the form is opened, so visitors
  who never open it never contact Cloudflare's challenge servers.
- The form links the service's privacy note in the visitor's language.
- After a `201`, the site shows its own confirmation text; on `422` it marks
  the invalid fields; on any other error it shows a generic retry message.

## 11. Quality

- TypeScript, strict. pnpm. ESLint, Prettier.
- Tests with Vitest and `@cloudflare/vitest-plugin`, against a local
  D1 with the migrations applied: validation, origin and Turnstile checks
  (Turnstile's documented test keys), admin fail-closed, purge, email skip.
- CI on GitHub Actions: lint, typecheck, test, and a build of the Worker with
  the example installation (Vite and the Cloudflare Vite plugin, which
  `cf build` and `cf deploy` use). No deploy from CI in step 1.
- Secret scanning and push protection on.
- README says "in development, not ready to install" until v0.1.0.
- A security review precedes v0.1.0 and the first link from a real site.

## 12. Out of scope for step 1

Outbound applications, linking requests to applications, reminders,
statistics, bulk export, multiple admin users, automatic CV sending
(the free plan can only email verified addresses anyway), admin in Italian.

## 13. Done when (v0.1.0)

- A request from an allowed origin with a valid token is stored and the
  owner receives the notice; any other origin or token is refused.
- The admin page is reachable only through Access and supports every action
  in §7.
- The nightly purge deletes expired requests and nothing else.
- The privacy note pages render in both languages with the configured values.
- CI is green and the security review found nothing open.
