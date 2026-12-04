---
"type-git": patch
---

Update the README for the 0.8 release line: the development status now describes the light main entry point and the opt-in `type-git/strict` entry, and lists which command scopes are audited against Git 2.55.0 (31 of 428) and which are typed but not yet audited. Add a migration guide for 0.8 (`docs/migrations/0.8.0.md`, also on the documentation site in English and Japanese) that covers the calls whose meaning changed (`status` `findRenames`, `reset` with a path, `branch.create` with `setUpstreamTo`, `switch` with `create`, empty strings), the calls now refused before Git runs, and the `open()` error changes of 0.8.3 and 0.8.4.
