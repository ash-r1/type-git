---
'type-git': patch
---

Strict `command()` no longer fails to compile with "Type instantiation is excessively deep and possibly infinite" on long literal argument lists that Git accepts. Before, eight literal operands (for example eight `push` refspecs or eight `add` paths) or about forty options were enough. The types now check lists of up to 64 words, and a longer list is accepted by the types and checked at runtime, as a list typed as `string[]` already was. A few options that update more parser state per word, such as `diff -G` and `log -S`, still reach the limit when repeated about 30 times.
