import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { include: ['packages/*/test/**/*.test.{ts,mjs}', 'apps/{api,web}/test/**/*.test.ts'], testTimeout: 20_000, hookTimeout: 60_000 } });
