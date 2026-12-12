import process from 'node:process';
import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    // Tests read JSON fixtures with readJsonFixture (fs), which leaves them out of the module
    // graph, so watch mode reruns on a fixture change only through this trigger.
    forceRerunTriggers: [...configDefaults.forceRerunTriggers, '**/test/fixtures/**'],
    // Native Git/Perl/LFS process chains need time on hosted Windows workers.
    ...(process.platform === 'win32'
      ? { fileParallelism: false, testTimeout: 30_000, hookTimeout: 30_000 }
      : {}),
    exclude: [
      '**/node_modules/**',
      '**/dist/**',
      'test/bun/**',
      'test/deno/**',
    ],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      exclude: [
        'node_modules/',
        'dist/',
        '**/*.test.ts',
        '**/*.spec.ts',
        '**/types.ts',
        'src/adapters/bun/**',
        'src/adapters/deno/**',
      ],
    },
  },
});
