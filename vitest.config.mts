import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const from = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@': from('./src'),
      // Next replaces this marker package at build time. Outside Next it would throw.
      'server-only': from('./node_modules/next/dist/compiled/server-only/empty.js'),
    },
  },
  test: { include: ['tests/unit/**/*.test.ts'], testTimeout: 30_000 },
});
