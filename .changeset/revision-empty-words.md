---
'type-git': patch
---

Refuse empty revisions and empty pathspecs in strict `log`, `show`, `whatchanged`, `diff-tree` and `shortlog`, and a detached `--` option value in strict `diff-tree`, as Git 2.55.0 does.

- An empty word before `--` is refused (Git: `ambiguous argument ''`, or `bad revision ''` when a `--` follows), unless `--ignore-missing` skips it. In `log`, `show`, `whatchanged` and `diff-tree` only an `--ignore-missing` that comes before the empty word skips it, because `setup_revisions` reads the words in order (`git log '' --ignore-missing` fails, `git log --ignore-missing ''` succeeds). `shortlog` parses every option first, so `--ignore-missing` anywhere skips it. The type-level check follows the same order for literal operands; once an operand typed as a plain `string` comes before `--ignore-missing`, the order check for that `--ignore-missing` is left to run time, even if a literal `''` also precedes it.
- A lone `^` before `--` is refused the same way (Git: `bad revision '^'`), with the same `--ignore-missing` exception; after `--` it stays an ordinary pathspec.
- An empty word after `--` is refused in all five commands (Git: `empty string is not a valid pathspec`), with or without `--ignore-missing`.
- Strict `diff-tree` refuses a detached `--` as an option value (`['-O', '--']`, `['--default', '--']`): `setup_revisions` takes the first `--` as the path separator before the option reads its value. `log`, `show` and `whatchanged` already refused it. `shortlog` and `blame` keep accepting it, because Git 2.55.0 gives them the `--` as the value.
- An option effect may now test the operands read before its option (`operandsBeforeSeparator`); the type-level effect check reads the compared key of an `includes` test.
