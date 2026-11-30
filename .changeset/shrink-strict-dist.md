---
"type-git": patch
---

Shrink the published `type-git/strict` files from about 8.6 MB to about 5.4 MB without changing its API or types.

- `dist/strict/index.d.cts` goes from 5.4 MB to 3.6 MB. The generated command catalogue already shares repeated option, effect, predicate and parser definitions in source, but declaration emit expanded each shared definition at every use; the declarations now refer to the shared definition with `typeof` instead. The resulting types are the same.
- The compact command catalogue (1.5 MB of text) was embedded in both `dist/strict/index.js` and `dist/strict/index.cjs`. It now lives once in `dist/strict/command-data.cjs`, which the CommonJS entry loads with `require()` and the ESM entry with a default import. The file holds only a string, so loading it from both module systems does not duplicate any class or state. ESM bundlers need CommonJS interop for this file (esbuild, webpack, Vite and Rollup with `@rollup/plugin-commonjs` provide it).

The main, `node`, `bun` and `deno` entry points are unchanged and still do not load anything from `dist/strict`. Applications that never import `type-git/strict` can leave `node_modules/type-git/dist/strict/` out of what they ship.
