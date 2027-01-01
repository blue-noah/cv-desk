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

export interface Page {
  lang: 'it' | 'en';
  title: string;
  /** The page's content, already HTML: build it with escapeHtml. */
  body: string;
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
<main>
${page.body}
</main>
</body>
</html>
`;
  return new Response(document, {
    status,
    headers: {
      ...securityHeaders,
      'Content-Security-Policy': pageCsp,
      'Content-Type': 'text/html; charset=utf-8'
    }
  });
}

const stylesheet = `:root {
  color-scheme: light dark;
  --color-text-primary: light-dark(oklch(25% 0.02 260), oklch(92% 0.01 260));
  --color-text-secondary: light-dark(oklch(45% 0.02 260), oklch(72% 0.015 260));
  --color-surface: light-dark(oklch(99% 0.003 260), oklch(18% 0.015 260));
  --color-border: light-dark(oklch(88% 0.01 260), oklch(32% 0.015 260));
  --color-accent: light-dark(oklch(48% 0.15 260), oklch(76% 0.11 260));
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
