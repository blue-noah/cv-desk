# cv-desk

A self-hosted desk for job applications, running on your own Cloudflare account.

> **In development, not ready to install.** Nothing here works yet: this
> notice goes away with the first release, v0.1.0.

## What it will do

Step 1 is **CV requests**. Your portfolio sites keep their own style and
host a short form. Visitors use it to ask for your CV, and cv-desk:

- checks that the request comes from one of your sites and from a person
  (Turnstile);
- stores it in a D1 database in the EU jurisdiction;
- emails you a notice, so a plain reply goes to the requester;
- lets you review, answer and track requests on a private page behind
  Cloudflare Access;
- deletes each request automatically after a retention period you choose.

Your CV is never public and never passes through cv-desk: you send it
yourself.

Later steps cover outbound applications, the link between the two,
reminders and statistics.

## Principles

- **Single user, self-hosted.** One installation per person, on their own
  Cloudflare account. Not a hosted service.
- **Free tier first.** Every part runs on Cloudflare's free plans.
- **Collect little, keep it briefly, say exactly what happens.**

## Documentation

**[blue-noah.github.io/cv-desk](https://blue-noah.github.io/cv-desk/)**: overview,
specification and privacy model. The site is built from this repository by
`pnpm run docs` (sources in `site/` and `docs/`).

- [Step 1 specification: CV requests](docs/spec/step-1-cv-requests.md)

## Development

Node.js (version in `.node-version`) and pnpm (version in `package.json`).

```sh
pnpm install
pnpm run check   # types, formatting, lint, typecheck, tests in the Workers runtime, docs
pnpm run docs    # the documentation site, in _site/
```

## License

[GNU Affero General Public License v3.0](LICENSE).
