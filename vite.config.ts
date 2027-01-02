// The build that `cf build` and `cf deploy` run: Vite with the Cloudflare plugin, which
// reads cloudflare.config.ts. The tests have their own config, vitest.config.ts.
import { cloudflare } from '@cloudflare/vite-plugin';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [cloudflare()]
});
