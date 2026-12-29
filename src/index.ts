// cv-desk: receives CV requests from the owner's sites. Step 1 is being built: for now the
// Worker only answers on its home page.

const securityHeaders = {
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex'
};

export default {
  fetch(request): Response {
    const url = new URL(request.url);
    if (url.pathname === '/' && (request.method === 'GET' || request.method === 'HEAD')) {
      return new Response('cv-desk: CV requests.\n', {
        headers: { ...securityHeaders, 'Content-Type': 'text/plain; charset=utf-8' }
      });
    }
    return new Response('Not found.\n', {
      status: 404,
      headers: { ...securityHeaders, 'Content-Type': 'text/plain; charset=utf-8' }
    });
  }
} satisfies ExportedHandler<Env>;
