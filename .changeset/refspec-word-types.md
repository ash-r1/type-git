---
'type-git': patch
---

New compile-time refusal of a value Git refuses: strict `command()` for `fetch`, `pull` and `push` refuses, at compile time, a literal refspec word that `parse_refspec` refuses in every repository and the runtime already refused before Git runs ("fatal: invalid refspec"), for example a name with a space or `..`, an empty `push` word, a `push` destination left empty (`main:`), or a bare `^`. A pattern (with `*`), a negative refspec without a `:`, and a word typed as `string` or a template are left to the runtime check; a negative refspec with a `:` (`^a:b`) is refused.
