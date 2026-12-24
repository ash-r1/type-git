---
"type-git": patch
---

Strict `command()` checks a value typed as a union of literals member by member in more rules: two terms that may be equal (`bisect start --term-good`/`--term-bad`), and the revision and operand word checks, now refuse the call when any member would be refused. For these word checks, unions of whole argument tokens, union words with more than eight members, and inputs with more than two union words stay runtime checks.

`merge` now refuses a second `-s` strategy outside the built-in table in the types as well when the names are literals: Git resolves only the first custom strategy (checked on Git 2.56.1), so a second one, even the same name again or one after `--no-strategy`, is not found.
