import process from 'node:process';
import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    // Tests read JSON fixtures with readJsonFixture (fs), which leaves them out of the module
    // graph, so watch mode reruns on a fixture change only through this trigger.
    forceRerunTriggers: [...configDefaults.forceRerunTriggers, '**/test/fixtures/**'],
    // Most tests spawn real Git/Perl/LFS process chains while test files run in parallel. On
    // hosted CI workers (macOS especially, also Linux) a spawn-heavy test often takes 4-5s, so
    // the 5s default made them flake. Native process chains are slowest on hosted Windows
    // workers, which also run the files serially.
    testTimeout: 30_000,
    hookTimeout: 30_000,
    ...(process.platform === 'win32' ? { fileParallelism: false } : {}),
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
