---
"type-git": patch
---

Strict `command()` checks a value typed as a union of literals member by member in more rules: two terms that may be equal (`bisect start --term-good`/`--term-bad`), and the revision and operand word checks, now refuse the call when any member would be refused. For these word checks, a list with one union word is checked member by member, and unions of whole argument tokens or lists with more than one union word stay runtime checks.

`merge` now refuses a second `-s` strategy outside the built-in table in the types as well: Git resolves only the first custom strategy (checked on Git 2.56.1), so a second one, even the same name again or one after `--no-strategy`, is not found. A value typed as a union is refused when any member would be that second custom strategy, whichever `-s` comes first. Broad strings stay runtime checks.

The types treat each union value on its own, as TypeScript does: two values chosen together by one condition (such as `fix ? 'a' : 'b'` and `fix ? 'b' : 'a'`) are checked as if any member of one could meet any member of the other, so such a call can be refused although no actual pair clashes. Widen those values to `string` to leave them to the runtime check. A union word with many thousands of members can reach the compiler's instantiation limit.
