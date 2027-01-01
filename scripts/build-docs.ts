// Builds the documentation site into _site/ for GitHub Pages: the hand-written home page, and
// the Markdown documents (the specification, the privacy model) rendered with a table of
// contents. Run with `pnpm run docs`; the Pages workflow publishes the result.
import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { marked } from 'marked';

const root = new URL('../', import.meta.url);
const out = new URL('_site/', root);
const siteUrl = 'https://blue-noah.github.io/cv-desk/';
const repoUrl = 'https://github.com/blue-noah/cv-desk';

interface Page {
  file: string;
  nav: 'overview' | 'spec' | 'privacy';
  title: string;
  description: string;
  html: () => Promise<string>;
}

const pages: Page[] = [
  {
    file: 'index.html',
    nav: 'overview',
    title: 'cv-desk: your CV, on request',
    description:
      'A self-hosted desk for job applications on your own Cloudflare account: CV requests from your portfolio sites, EU storage, a private admin page.',
    html: () => read('site/pages/index.html')
  },
  {
    file: 'spec.html',
    nav: 'spec',
    title: 'Step 1 specification: CV requests · cv-desk',
    description:
      'The design of cv-desk step 1: API, data model, notice email, admin, configuration and retention.',
    html: async () => documentPage(await read('docs/spec/step-1-cv-requests.md'))
  },
  {
    file: 'privacy.html',
    nav: 'privacy',
    title: 'Privacy model · cv-desk',
    description: 'What cv-desk keeps about the people who ask for a CV, where, and for how long.',
    html: async () => documentPage(await read('site/pages/privacy.md'))
  }
];

function read(path: string): Promise<string> {
  return readFile(new URL(path, root), 'utf8');
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/&[a-z]+;/g, '')
    .replace(/^\d+\.\s*/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

// A Markdown document as a page: its h2 headings get ids and form the table of contents.
async function documentPage(markdown: string): Promise<string> {
  const toc: { id: string; text: string }[] = [];
  let body = await marked.parse(markdown);
  body = body.replace(/<h2>(.*?)<\/h2>/g, (_match, inner: string) => {
    const id = slug(inner);
    toc.push({ id, text: inner.replace(/<[^>]+>/g, '') });
    return `<h2 id="${id}">${inner}</h2>`;
  });
  body = body
    .replaceAll('<table>', '<div class="table-wrap"><table>')
    .replaceAll('</table>', '</table></div>');
  const items = toc.map(({ id, text }) => `<li><a href="#${id}">${text}</a></li>`).join('\n');
  return `<div class="container doc-layout">
  <nav class="toc" aria-labelledby="toc-title">
    <h2 id="toc-title">On this page</h2>
    <ol>
${items}
    </ol>
  </nav>
  <article class="prose">
${body}
  </article>
</div>`;
}

function layout(page: Page, content: string): string {
  const current = (nav: Page['nav']) => (page.nav === nav ? ' aria-current="page"' : '');
  const url = siteUrl + (page.file === 'index.html' ? '' : page.file);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(page.title)}</title>
<meta name="description" content="${escapeHtml(page.description)}">
<link rel="canonical" href="${url}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="blue-noah">
<meta property="og:title" content="${escapeHtml(page.title)}">
<meta property="og:description" content="${escapeHtml(page.description)}">
<meta property="og:url" content="${url}">
<link rel="icon" href="logo.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="apple-touch-icon.png">
<link rel="stylesheet" href="style.css">
</head>
<body>
<a class="skip-link" href="#content">Skip to content</a>
<header class="site-header">
  <div class="container">
    <a class="brand" href="./"><img src="logo.svg" alt="" width="26" height="26"> cv-desk</a>
    <nav class="site-nav" aria-label="Documentation">
      <a href="./"${current('overview')}>Overview</a>
      <a href="spec.html"${current('spec')}>Specification</a>
      <a href="privacy.html"${current('privacy')}>Privacy</a>
      <a class="nav-optional" href="${repoUrl}">GitHub</a>
    </nav>
  </div>
</header>
<main id="content">
${content}
</main>
<footer class="site-footer">
  <div class="container">
    <p>cv-desk is a <a href="https://github.com/blue-noah">blue-noah</a> project, licensed under the <a href="${repoUrl}/blob/main/LICENSE">AGPL-3.0</a>.</p>
    <p><a href="${repoUrl}">Source on GitHub</a></p>
  </div>
</footer>
</body>
</html>
`;
}

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
for (const asset of ['style.css', 'logo.svg', 'apple-touch-icon.png']) {
  await copyFile(new URL(`site/${asset}`, root), new URL(asset, out));
}
for (const page of pages) {
  await writeFile(new URL(page.file, out), layout(page, await page.html()));
}
// GitHub Pages serves the files as they are, without Jekyll.
await writeFile(new URL('.nojekyll', out), '');
console.log(`Built ${String(pages.length)} pages in _site/`);
