---
'type-git': patch
---

Close the `init` audit against Git 2.55.0. `git.init()` and strict `init` now refuse `--shared`
values that Git refuses while it parses options (an octal mode without owner read and write
other than 0, 1 and 2, or text that is neither a sharing name nor a Git boolean; numbers are
still written in octal), an empty directory or `--separate-git-dir`, and an initial branch name
whose `refs/heads/<name>` is not a valid ref name. Git refuses such a branch name only after it
has created the repository files, and ignores it with a warning when it reinitializes; type-git
refuses it in both cases. Strict `init` also exits at `-h`, `--help-all` and a lone
`--git-completion-helper` like Git, without checking later words. The strict runner now also observes Git's boolean grammar for `init --shared`, so a value such as `--shared=0b1` is checked against the binary-integer support of the Git that will run it.
