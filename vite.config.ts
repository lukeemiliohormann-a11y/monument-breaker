import { defineConfig } from 'vitest/config';

export default defineConfig(({ command }) => ({
  base: './',
  // Testzugang window.__spoon nur im Entwicklungsserver; der Build wirft den Zweig samt Datei weg
  define: { __TEST_HOOKS__: JSON.stringify(command === 'serve') },
  build: { target: 'es2022', chunkSizeWarningLimit: 4000 },
  server: { watch: { ignored: ['**/_legacy/**', '**/logs/**', '**/artifacts/**'] } },
  test: {
    include: ['tests/**/*.test.ts'],
    exclude: ['_legacy/**', 'node_modules/**', 'tests/e2e/**'],
    testTimeout: 120_000,
  },
}));
