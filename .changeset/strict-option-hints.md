---
'type-git': patch
---

Strict `command()`: the run-time refusal of an option word says how to write it as tuples when
Git would accept it on the command line: a value attached to the option (`-n5`, `--format=%h`),
several short options in one word (`-sb`, `-am`), `-` meant as an operand, and `--no-index` given
to `diff` (run as the command `diff --no-index`). A missing value says to give it in the same
tuple. What is refused is unchanged.
