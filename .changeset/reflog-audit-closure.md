---
'type-git': patch
---

Check the `reflog` subcommands `list`, `exists`, `write`, `delete`, `drop` and `expire` against Git 2.55.0 and close their audits. The strict API now refuses, at runtime and for literal types, what Git refuses from argv alone: an invalid ref name for `reflog exists` and `reflog write`, `reflog write` object IDs whose first 40 characters are not hex digits, `reflog delete` operands without a name before `@{`, empty `reflog drop` and `reflog expire` operands, and `--expire`/`--expire-unreachable` values that Git cannot parse as a date. Template literal types with holes, such as `` `HEAD${string}` ``, are left to the runtime check. Internal help, `--help-all` and the completion helpers now exit at their position for these subcommands.
