import process from 'node:process';
import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    // Tests read JSON fixtures with readJsonFixture (fs), which leaves them out of the module
    // graph, so watch mode reruns on a fixture change only through this trigger.
    forceRerunTriggers: [...configDefaults.forceRerunTriggers, '**/test/fixtures/**'],
    // Real-Git tests run with an empty home directory, not the developer's ~/.gitconfig.
    // Removals retry a directory Windows keeps busy for a moment (test/support/retry-rm.ts).
    setupFiles: ['test/support/retry-rm.ts', 'test/support/isolated-home.ts'],
    // Most tests spawn real Git/Perl/LFS process chains while test files run in parallel. On
    // hosted CI workers (macOS especially, also Linux) a spawn-heavy test often takes 4-5s, so
    // the 5s default made them flake. Native process chains are slowest on Windows, so its
    // runs use two workers: serial files took about 45 minutes on the 4-core hosted runner, and
    // more workers leave the spawn-heavy tests too little CPU for their timeouts.
    testTimeout: 30_000,
    hookTimeout: 30_000,
    // Vitest's minimum defaults to the CPU count minus one, which must not exceed the maximum.
    ...(process.platform === 'win32' ? { maxWorkers: 2, minWorkers: 1 } : {}),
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
