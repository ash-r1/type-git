---
'type-git': patch
---

`strict(repo).command()` follows Git more closely for revision words in `log`, `show`, `whatchanged`, `diff-tree` and `shortlog`:

- `log`, `show`, `whatchanged` and `shortlog` accept `["--end-of-options"]`. Git keeps the marker for `setup_revisions`, which reads every later word as a revision. An operand `"--"` after the marker is refused (use `["--"]`), and so is the marker after a revision word that never resolves. For `shortlog`, an operand that starts with `-` after the marker is refused, because Git 2.55 reads it as an option again.
- A word whose `^-` parent number no supported Git reads (such as `HEAD^-0` or `HEAD^-1x`) is refused even after `--ignore-missing`. Git checks that number before it looks the name up. Numbers that only Git 2.39 and later refuse (a sign, or past the int range) and words ending in `^@` or `^!`, whose base Git looks up first, are now left to Git.
- A revision name that starts with `.` (such as `./`, `.x` or `.~1`) is refused where a lone `.` was, since no ref name component or object name starts with `.`.
- A range word is left to Git only when a `:` or `{` comes before its first `..`. Words such as `HEAD..^{tree}` or `~1..HEAD:f` are now refused like other ranges with a side that never resolves.
- Words with `-g` and four hex digits are left to Git. Git before 2.49 reads them as `git describe` output and may find the abbreviated commit, so words such as `~x-1-gabcd` are no longer refused on those versions.
- `diff-tree` without `--`, `--stdin`, `--ignore-missing` or a ref-listing option refuses a first word that never resolves (such as `diff-tree --stat ~1`). Git reads that word and every later word as a path, so no tree is left.
- Words with `@{` (such as `.x@{u}` or `~y@{push}`) are left to Git, because `@{upstream}` and `@{push}` read the branch configuration whatever the branch name is.
