import { env, exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import worker from '../src/index.ts';

const SERVICE = 'https://cv.example.com';

function get(path: string, init?: RequestInit): Promise<Response> {
  return exports.default.fetch(`${SERVICE}${path}`, init);
}

/** The page's text without its markup, with the spaces folded. */
async function visibleText(response: Response): Promise<string> {
  const page = await response.text();
  return page
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

describe('privacy note', () => {
  it.each([
    ['/privacy', 'it', 'Privacy: richieste di CV', 'Io, Jane Doe.', '12 mesi dall'],
    ['/en/privacy', 'en', 'Privacy: CV requests', 'Me, Jane Doe.', '12 months from']
  ])('%s is in its language, with the configured values', async (path, lang, title, who, how) => {
    const response = await get(path);

    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('text/html; charset=utf-8');
    const page = await response.clone().text();
    expect(page).toContain(`<html lang="${lang}">`);
    expect(page).toContain('href="mailto:privacy@example.com"');
    const words = await visibleText(response);
    for (const expected of [title, who, how, 'privacy@example.com', 'Turnstile', 'Garante']) {
      expect(words).toContain(expected);
    }
  });

  it('links each language to the other', async () => {
    expect(await (await get('/privacy')).text()).toContain('href="/en/privacy"');
    expect(await (await get('/en/privacy')).text()).toContain('href="/privacy"');
  });

  it('says what Cloudflare logs and how long logs and backups keep it', async () => {
    const italian = await visibleText(await get('/privacy'));
    expect(italian).toContain(
      'il tuo indirizzo IP, il browser che usi e la tua posizione approssimativa'
    );
    expect(italian).toContain('I registri tecnici si cancellano da soli dopo 7 giorni.');
    expect(italian).toContain('ancora per 30 giorni al massimo.');
    const english = await visibleText(await get('/en/privacy'));
    expect(english).toContain('your IP address, the browser you use and your approximate location');
    expect(english).toContain('The technical logs delete themselves after 7 days.');
    expect(english).toContain('keep a deleted request for up to 30 more days.');
  });

  it('says which version of the note it is', async () => {
    expect(await visibleText(await get('/privacy'))).toContain('Versione del 2027-01-02');
    expect(await visibleText(await get('/en/privacy'))).toContain('Version of 2027-01-02');
  });

  it('writes one month in the singular', async () => {
    const one = { ...env, RETENTION_MONTHS: '1' };
    const page = (lang: string) =>
      worker.fetch(new Request(`${SERVICE}${lang}/privacy`), one, {} as ExecutionContext);

    expect(await visibleText(await page(''))).toContain('1 mese dall');
    expect(await visibleText(await page('/en'))).toContain('1 month from');
  });

  it('escapes the configured values', async () => {
    const hostile = {
      ...env,
      CONTROLLER_NAME: '<script>alert(1)</script>',
      PRIVACY_CONTACT: 'a"onmouseover="x@example.com'
    };

    const response = await worker.fetch(
      new Request(`${SERVICE}/privacy`),
      hostile,
      {} as ExecutionContext
    );

    const page = await response.text();
    expect(page).not.toContain('<script>');
    expect(page).toContain('&lt;script&gt;');
    expect(page).not.toContain('"onmouseover="');
  });
});

describe('pages', () => {
  it.each(['/', '/privacy', '/en/privacy'])(
    '%s loads nothing from elsewhere and is not indexed',
    async (path) => {
      const response = await get(path);

      expect(response.headers.get('Content-Security-Policy')).toBe(
        "default-src 'none'; style-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
      );
      expect(response.headers.get('X-Robots-Tag')).toBe('noindex');
      expect(response.headers.get('Strict-Transport-Security')).toBe('max-age=31536000');
      expect(response.headers.get('Set-Cookie')).toBeNull();
      const page = await response.text();
      expect(page).not.toMatch(/<(script|img|iframe)\b/);
      expect(page).not.toMatch(/<link[^>]+href="https?:/);
    }
  );

  it('the home page links the privacy note', async () => {
    const page = await (await get('/')).text();

    expect(page).toContain('href="/privacy"');
    expect(page).toContain('href="/en/privacy"');
  });

  it('serves its own stylesheet, in oklch', async () => {
    const response = await get('/style.css');

    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('text/css; charset=utf-8');
    const css = await response.text();
    expect(css).toContain('oklch(');
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(|hsl\(/i);
  });

  it('answers 405 to a POST on a page', async () => {
    const response = await get('/privacy', { method: 'POST' });

    expect(response.status).toBe(405);
    expect(response.headers.get('Allow')).toBe('GET, HEAD');
  });
});
