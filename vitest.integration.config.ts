import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Integration tests read the built site in dist/, so run `npm run build` first.
export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: { include: ['tests/integration/**/*.test.ts'] },
});
