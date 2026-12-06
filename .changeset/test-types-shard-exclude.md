---
"type-git": patch
---

Make the sharded `test:types` check skip `test/types/*.test.ts` and `*.spec.ts` files, matching the `exclude` of `tsconfig.contracts.json` (development tooling only; no runtime or type change).
