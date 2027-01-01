// Server-rendered pages: one layout, one stylesheet served by the Worker itself, nothing
// from third parties. Every value that comes from outside the code goes through escapeHtml.
import { securityHeaders } from './http.ts';

const entities: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => entities[character] ?? character);
}

/** The pages' CSP: their own stylesheet and nothing else. */
const pageCsp =
  "default-src 'none'; style-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

/** The admin pages' CSP: as the public pages, and their forms post to the service itself. */
export const adminCsp =
  "default-src 'none'; style-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

export interface Page {
  lang: 'it' | 'en';
  title: string;
  /** The page's content, already HTML: build it with escapeHtml. */
  body: string;
  /** A page with personal data: its own CSP, and never cached. */
  admin?: boolean;
}

export function html(page: Page, status = 200): Response {
  const document = `<!doctype html>
<html lang="${page.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta name="color-scheme" content="light dark">
<title>${escapeHtml(page.title)}</title>
<link rel="stylesheet" href="/style.css">
</head>
<body>
<main${page.admin === true ? ' class="wide"' : ''}>
${page.body}
</main>
</body>
</html>
`;
  return new Response(document, {
    status,
    headers: {
      ...securityHeaders,
      'Content-Security-Policy': page.admin === true ? adminCsp : pageCsp,
      'Content-Type': 'text/html; charset=utf-8',
      ...(page.admin === true && { 'Cache-Control': 'no-store' })
    }
  });
}

const stylesheet = `:root {
  color-scheme: light dark;
  --color-text-primary: light-dark(oklch(25% 0.02 260), oklch(92% 0.01 260));
  --color-text-secondary: light-dark(oklch(45% 0.02 260), oklch(72% 0.015 260));
  --color-surface: light-dark(oklch(99% 0.003 260), oklch(18% 0.015 260));
  --color-surface-muted: light-dark(oklch(95% 0.008 260), oklch(25% 0.015 260));
  --color-border: light-dark(oklch(88% 0.01 260), oklch(32% 0.015 260));
  --color-accent: light-dark(oklch(48% 0.15 260), oklch(76% 0.11 260));
  --color-feedback-error: light-dark(oklch(50% 0.19 25), oklch(72% 0.15 25));
}
* { box-sizing: border-box; }
body {
  margin: 0;
  background: var(--color-surface);
  color: var(--color-text-primary);
  font: 1.0625rem/1.6 system-ui, sans-serif;
}
main { max-width: 42rem; margin: 0 auto; padding: 3rem 1.25rem 4rem; }
h1 { font-size: 1.75rem; line-height: 1.25; margin: 0 0 1.5rem; }
p, ul { margin: 0 0 1rem; }
ul { padding-left: 1.25rem; }
a { color: var(--color-accent); text-underline-offset: 0.15em; }
nav { margin-bottom: 2rem; font-size: 0.9375rem; color: var(--color-text-secondary); }
main.wide { max-width: 64rem; }
h2 { font-size: 1.25rem; margin: 2rem 0 0.75rem; }
table { width: 100%; border-collapse: collapse; font-size: 0.9375rem; }
th, td { text-align: left; padding: 0.5rem 0.75rem 0.5rem 0; border-bottom: 1px solid var(--color-border); vertical-align: top; }
th { color: var(--color-text-secondary); font-weight: 600; }
dl { display: grid; grid-template-columns: max-content 1fr; gap: 0.25rem 1.25rem; margin: 0 0 1rem; }
dt { color: var(--color-text-secondary); }
dd { margin: 0; overflow-wrap: anywhere; }
.message { white-space: pre-wrap; overflow-wrap: anywhere; padding: 1rem; border: 1px solid var(--color-border); border-radius: 0.5rem; }
.filters a[aria-current="page"] { font-weight: 700; text-decoration: none; color: var(--color-text-primary); }
.actions { display: flex; flex-wrap: wrap; gap: 0.75rem 1.5rem; align-items: center; margin: 0 0 1rem; }
form { margin: 0 0 1.25rem; }
label { display: block; margin: 0 0 0.375rem; }
textarea { width: 100%; min-height: 6rem; }
textarea, select, button { font: inherit; color: inherit; }
textarea, select {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: 0.375rem;
  padding: 0.375rem 0.5rem;
}
button {
  background: var(--color-surface-muted);
  border: 1px solid var(--color-border);
  border-radius: 0.375rem;
  padding: 0.375rem 0.875rem;
  cursor: pointer;
}
button.danger { color: var(--color-feedback-error); border-color: var(--color-feedback-error); }
.confirm { display: flex; gap: 0.5rem; align-items: baseline; }
.note { white-space: pre-wrap; overflow-wrap: anywhere; margin: 0.25rem 0 0.5rem; color: var(--color-text-secondary); }
footer {
  margin-top: 2.5rem;
  padding-top: 1rem;
  border-top: 1px solid var(--color-border);
  font-size: 0.875rem;
  color: var(--color-text-secondary);
}
`;

export function styles(): Response {
  return new Response(stylesheet, {
    headers: {
      ...securityHeaders,
      'Content-Type': 'text/css; charset=utf-8',
      'Cache-Control': 'public, max-age=86400'
    }
  });
}
