# Privacy model

cv-desk stores personal data about the people who ask for a CV, so this page
says what it keeps, where and for how long. The code must never store more
than this page and the installation's own privacy note say.

## What a request contains

What the visitor writes in the form:

- **Required:** name, email, reason, message, and consent to the privacy note.
- **Optional:** company, the sender's role, and a link (for example to the job
  post).

cv-desk adds the site and the language the form was used in, the time of the
consent and the version of the privacy note the visitor accepted.

## What it never keeps

- No IP address, user agent or other request metadata. The client IP is used
  only to verify the Turnstile token, and is not stored.
- No cookies on cv-desk's public pages, and no analytics or third-party
  resources.
- No copy of the CV: the owner sends it from their own mailbox.

## Where it lives

| Data                 | Where                                                 |
| -------------------- | ----------------------------------------------------- |
| Requests and history | A D1 database created in the EU jurisdiction          |
| Notice email         | The owner's inbox, the only address it can reach      |
| Anti-bot check       | Cloudflare Turnstile, on the site that hosts the form |

The `send_email` binding is pinned to one verified destination, so the Worker
cannot email anyone but the owner, even if its code were wrong.

## How long

Each request is deleted automatically when its last activity (arrival, a
status change or a note) is older than the retention period the installation
sets: 12 months, for example. A nightly Cron Trigger does the deletion.

## The visitor's rights

From the admin page the owner can, for any request:

- **export** it as JSON, for the right to data portability;
- **delete** it at once, for the right to erasure and when consent is
  withdrawn.

## The privacy note

Each installation publishes its own privacy note on its cv-desk domain, in
Italian and English, filled in from its configuration: who handles the data,
the contact address for questions, and the retention period. Its version is
recorded with every consent.
