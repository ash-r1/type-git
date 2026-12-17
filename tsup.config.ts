import { join } from 'node:path';
import { defineConfig } from 'tsup';

const declarations = process.env.TYPE_GIT_DECLARATIONS_DIR;

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    'adapters/node/index': 'src/adapters/node/index.ts',
    'adapters/bun/index': 'src/adapters/bun/index.ts',
    'adapters/deno/index': 'src/adapters/deno/index.ts',
    'lfs/index': 'src/lfs/index.ts',
    'plumbing/index': 'src/plumbing/index.ts',
    'legacy/index': 'src/legacy/index.ts',
    'strict/index': 'src/strict/index.ts',
  },
  format: ['esm', 'cjs'],
  dts: declarations
    ? { entry: {
        index: join(declarations, 'index.d.ts'),
        'adapters/node/index': join(declarations, 'adapters/node/index.d.ts'),
        'adapters/bun/index': join(declarations, 'adapters/bun/index.d.ts'),
        'adapters/deno/index': join(declarations, 'adapters/deno/index.d.ts'),
        'lfs/index': join(declarations, 'lfs/index.d.ts'),
        'plumbing/index': join(declarations, 'plumbing/index.d.ts'),
        'legacy/index': join(declarations, 'legacy/index.d.ts'),
        'strict/index': join(declarations, 'strict/index.d.ts'),
      } }
    : true,
  splitting: true,
  sourcemap: false,
  clean: true,
  outDir: 'dist',
});
