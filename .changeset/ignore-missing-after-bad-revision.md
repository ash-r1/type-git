---
'type-git': patch
---

`strict(repo).command()` now refuses an option word that follows a revision word that never resolves (such as `^^`, `^:`, `:`, `~1`, or a range such as `HEAD..~1` with a side that never resolves), as Git does. In `log`, `show`, `whatchanged` and `diff-tree` this covers every option that `setup_revisions` reads, including `--ignore-missing`, `--stat` and `-5` (and, in `diff-tree`, a later `-h`, which Git reads only after the revision words). In `shortlog` it covers the pseudo revision arguments, such as `--all` and `--not`.

The same holds for a bare `^`, and for a bare `..` when the arguments hold no `--` (Git then reads `..` as a path, even after `--ignore-missing`).

A lone `.` (or `^.`) never resolves either, because no ref or object name is `.`. For example, `log HEAD . --oneline` and `log HEAD . --` are now refused, while `log HEAD -- .` is still accepted.

A word whose first `^-` is followed by anything other than a positive parent number, such as `HEAD^-0` or `HEAD^-1x`, also never resolves. It is now refused wherever such words are refused (before an option word, with `--`, and after a leading `^`), in `diff-files` and `diff-index` too. Git refuses it even after `--ignore-missing`; type-git still leaves that case to Git.

Git reads these words in order. With `--` it refuses such a word with "bad revision" as soon as it reaches it. Without `--` it reads the word and everything after it as paths, so a later option is refused as an option after a non-option argument.

The following are still accepted:
- options that come before the word;
- words that come after an earlier `--ignore-missing` (or after any `--ignore-missing` in `shortlog`, which reads it first);
- the options that the first option pass of `log`, `show` and `whatchanged` reads, such as `--decorate`.
