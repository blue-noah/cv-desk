// The cv-desk Worker. Everything that belongs to one installation comes from
// installation.json (see installation.ts), so this file stays the same for everyone.
import { bindings, defineConfig, triggers } from 'cf/config';
import * as entrypoint from './src/index.ts' with { type: 'cf-worker' };
import { loadInstallation } from './installation.ts';

export default defineConfig(async ({ mode }) => {
  const installation = await loadInstallation(mode);
  const { notify } = installation;
  return {
    worker: {
      name: 'cv-desk',
      compatibilityDate: '2026-12-16',
      entrypoint,
      domains: [installation.domain],
      workersDev: false,
      // The nightly purge of expired requests (spec §9). Cron times are in UTC.
      triggers: [triggers.scheduled({ schedule: '0 3 * * *' })],
      env: {
        // Created on the first deploy, in the EU jurisdiction: it cannot be changed later.
        DB: bindings.d1({ name: 'cv-desk', jurisdiction: 'eu' }),
        ALLOWED_ORIGINS: bindings.text(installation.allowedOrigins.join(',')),
        // Set with `cf`, never written in a file. The tests use Turnstile's test secret.
        TURNSTILE_SECRET: bindings.secret(),
        // The Worker lets into /admin only this identity, even if the Access policy is wrong.
        ADMIN_EMAIL: bindings.text(installation.adminEmail),
        CONTROLLER_NAME: bindings.text(installation.controllerName),
        PRIVACY_CONTACT: bindings.text(installation.privacyContact),
        RETENTION_MONTHS: bindings.text(String(installation.retentionMonths)),
        // The notice email: pinned to the owner's address, so the Worker cannot write to
        // anyone else even if the code is wrong. Without `notify` the binding does not exist.
        ...(notify && {
          NOTIFY: bindings.sendEmail({
            destinationAddress: notify.to,
            allowedSenderAddresses: [notify.from]
          }),
          NOTIFY_FROM: bindings.text(notify.from),
          NOTIFY_TO: bindings.text(notify.to)
        })
      }
    }
  };
});
