// cv-desk: receives CV requests from the owner's sites. Step 1 is being built: for now the
// Worker serves its home page and privacy note, accepts requests on /api/requests with a
// notice email, gives the owner their private pages under /admin, and deletes expired
// requests every night.
import { handleAdmin } from './admin.ts';
import { html, styles } from './html.ts';
import { text } from './http.ts';
import { privacyPage } from './privacy.ts';
import { handleRequests } from './requests.ts';
import { purgeExpired } from './retention.ts';

function home(): Response {
  return html({
    lang: 'en',
    title: 'cv-desk',
    body: `<h1>cv-desk</h1>
<p>This service receives CV requests from the forms of its owner's sites.
<a href="/privacy" hreflang="it" lang="it">Privacy (italiano)</a> ·
<a href="/en/privacy" hreflang="en">Privacy (English)</a></p>`
  });
}

const pages: Record<string, (env: Env) => Response> = {
  '/': home,
  '/privacy': (env) => privacyPage(env, 'it'),
  '/en/privacy': (env) => privacyPage(env, 'en'),
  '/style.css': styles
};

export default {
  fetch(request, env, ctx): Response | Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api/requests') return handleRequests(request, env, ctx);
    if (url.pathname === '/admin' || url.pathname.startsWith('/admin/')) {
      return handleAdmin(request, env, ctx);
    }
    const page = pages[url.pathname];
    if (page === undefined) return text('Not found.\n', 404);
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return text('Method not allowed.\n', 405, { Allow: 'GET, HEAD' });
    }
    return page(env);
  },

  // The Cron Trigger of cloudflare.config.ts. Only the count is logged: nothing about who.
  async scheduled(controller, env): Promise<void> {
    const deleted = await purgeExpired(env, new Date(controller.scheduledTime));
    console.log(`purge: ${String(deleted)} expired requests deleted`);
  }
} satisfies ExportedHandler<Env>;
