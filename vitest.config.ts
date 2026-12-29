// Tests run inside the Workers runtime (workerd), against the Worker of cloudflare.config.ts
// evaluated in "test" mode, with a local D1 that has every migration applied.
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig(async () => {
  const migrations = await readD1Migrations(new URL('migrations', import.meta.url).pathname);
  return {
    plugins: [
      cloudflareTest({
        config: true,
        miniflare: { bindings: { TEST_MIGRATIONS: migrations } }
      })
    ],
    test: { setupFiles: ['./test/apply-migrations.ts'] }
  };
});
