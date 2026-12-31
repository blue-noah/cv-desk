// cv-desk: receives CV requests from the owner's sites. Step 1 is being built: for now the
// Worker answers on its home page and accepts requests on /api/requests, with a notice email.
import { text } from './http.ts';
import { handleRequests } from './requests.ts';

export default {
  fetch(request, env, ctx): Response | Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api/requests') return handleRequests(request, env, ctx);
    if (url.pathname === '/' && (request.method === 'GET' || request.method === 'HEAD')) {
      return text('cv-desk: CV requests.\n');
    }
    return text('Not found.\n', 404);
  }
} satisfies ExportedHandler<Env>;
