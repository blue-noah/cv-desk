// Setup files run outside the per-test-file storage isolation and may run more than once:
// applyD1Migrations() applies only the migrations that are not applied yet.
import { applyD1Migrations } from 'cloudflare:test';
import { env } from 'cloudflare:workers';

await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
