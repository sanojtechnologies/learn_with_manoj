import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// Unit tests. The thresholds are a project rule (CLAUDE.md, section 4): never
// lower them or add exclusions without the owner's approval.
export default defineConfig({
  resolve: {
    alias: {
      'astro:content': path('./tests/stubs/astro-content.ts'),
      '@': path('./src'),
    },
  },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    restoreMocks: true,
    unstubEnvs: true,
    unstubGlobals: true,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts', 'scripts/**/*.mjs'],
      reporter: ['text', 'json-summary'],
      thresholds: { statements: 100, branches: 100, functions: 100, lines: 100 },
    },
  },
});
