---
'type-git': patch
---

Strict `command()` no longer fails to compile with "Type instantiation is excessively deep and possibly infinite" on long literal argument lists that Git accepts. Before, eight literal operands (for example eight `push` refspecs or eight `add` paths) or about forty options were enough. The types now check lists of up to 64 elements for `status`, `add`, `commit`, `switch`, `restore`, `branch`, `clone`, `fetch`, `pull`, `push`, `merge`, `reset` and `stash` (20 for `stash show`, which walks the diff option parser inside the dispatcher), and up to 32 elements for other commands, whose revision and diff option parsers reach the limit at about 40 repeated options. A longer list is accepted by the types and checked at runtime, as a list typed as `string[]` already was; in a union each list is measured on its own. One option still reaches the limit inside 32 elements: `diff -G` or `-S` repeated more than 25 times.
