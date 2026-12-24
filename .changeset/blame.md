---
"type-git": patch
---

Add `blame(repo, path, opts)` for `git blame`. It reads `--porcelain` output and returns every line with its commit (author, committer, summary, boundary), its original and final line numbers, the path in that commit (quoted paths are decoded), the previous commit and path Git followed it into, whether it was passed over by an ignored revision or could not be blamed (reported by Git 2.50 and later), and its text, plus the commits in the order they first appear. Options: `rev`, `lines` (`-L`), `ignoreRev`, `ignoreRevsFile` (`false` for `--no-ignore-revs-file`), `detectMoves`, `detectCopies`, `firstParent`, `ignoreWhitespace`, `since`, `root` (`false` for `--no-root`) and `contents`. The path is passed after `--`, so a path starting with `-` is blamed as a path. Names and summaries are read as UTF-8 (`--encoding=UTF-8`) whatever `i18n.logOutputEncoding` says.
