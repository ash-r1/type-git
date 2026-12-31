---
'type-git': patch
---

Add the commit selection options `git log` users reach for most, `diffFilter` for `diff`, `log`
and `show`, and branch patterns for `branchList`.

- `log()`: `follow` (one path across renames), pickaxe (`pickaxe` for `-S`, `pickaxeGrep` for
  `-G`, `pickaxeRegex`, `pickaxeAll`), `committer`, `ignoreCase`, `allMatch`, `invertGrep`, the
  refs a walk starts from (`branches`, `tags`, `remotes`, `glob`, `exclude`) and `order`
  (`'topo'`, `'date'` or `'author-date'`). `grep` also takes several patterns.
  `logLineRange()` takes the same filters, but not the ref selectors (Git digs the line ranges
  from one commit) or `follow` (Git refuses it without a path); they are refused as `all` is.
  Git 2.54 and older do not apply `diffFilter`, `pickaxe` or `pickaxeGrep` to -L output.
- `diff()`, `diffEx()`, `log()` and `show()`: `diffFilter` (`--diff-filter`); a letter Git does not
  know is refused before Git runs.
- `branchList()`: `patterns` (`git branch --list <pattern>...`), passed after `--` so a pattern
  that starts with `-` stays a pattern.

Combinations Git refuses are refused by the types and before Git runs: `follow` without exactly one
path, and `pickaxe` with `pickaxeGrep`. `pickaxeRegex` with `pickaxeGrep` is passed to Git (Git
2.33 and later refuse it, older Git ignores `--pickaxe-regex` there). An empty `pickaxe` or
`pickaxeGrep` is refused before Git runs (Git 2.31 and older return nothing, Git 2.42 stops with an
internal error, newer Git refuses it). Switches that Git ignores in some combinations (`pickaxeRegex` without `pickaxe`,
`ignoreCase`, `allMatch` or `invertGrep` without a pattern) are passed to Git as written; their
docs say when Git ignores them. `exclude` is passed before each selector, so without one it is not
passed (Git would ignore it there).

Behavior change: an empty `grep` or `author` is now passed to Git (where it matches every commit)
instead of being dropped.
