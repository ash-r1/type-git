---
'type-git': patch
---

Type-checking code that uses the option types is lighter. Mutually exclusive options and
forbidden combinations are now expanded together instead of one rule at a time, so option types
such as `PushOpts` and `LfsMigrateImportOpts` produce far fewer intermediate types (about a third
of the types and half of the memory for a small program on TypeScript 5.9). The accepted and
refused option objects are unchanged.
