// The cv-desk Worker. Everything that belongs to one installation comes from
// installation.json (see installation.ts), so this file stays the same for everyone.
import { bindings, defineConfig } from 'cf/config';
import * as entrypoint from './src/index.ts' with { type: 'cf-worker' };
import { loadInstallation } from './installation.ts';

export default defineConfig(async ({ mode }) => {
  const installation = await loadInstallation(mode);
  return {
    worker: {
      name: 'cv-desk',
      compatibilityDate: '2026-12-16',
      entrypoint,
      domains: [installation.domain],
      workersDev: false,
      env: {
        // Created on the first deploy, in the EU jurisdiction: it cannot be changed later.
        DB: bindings.d1({ name: 'cv-desk', jurisdiction: 'eu' }),
        ALLOWED_ORIGINS: bindings.text(installation.allowedOrigins.join(',')),
        // Set with `cf`, never written in a file. The tests use Turnstile's test secret.
        TURNSTILE_SECRET: bindings.secret(),
        CONTROLLER_NAME: bindings.text(installation.controllerName),
        PRIVACY_CONTACT: bindings.text(installation.privacyContact),
        RETENTION_MONTHS: bindings.text(String(installation.retentionMonths))
      }
    }
  };
});
