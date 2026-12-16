---
"type-git": patch
---

Strict commands that read revision options (`log`, `show`, `rev-list`, `diff-index`, `diff-files`, `diff-tree` and the others in the revision group) now refuse `--no-walk` with `--graph` even when revision or path words are given. Git dies on that pair unless an uninteresting revision clears `--no-walk`, so the check now looks only at whether a word can be uninteresting: words that start with `^` or hold `..`, `^!` or `^-`, and any word with `--not` in the arguments, are still left to Git. This also covers `show --graph <rev>`, which Git refuses because `show` starts with `--no-walk`.

The same check now follows Git more closely in three places. `cherry-pick` and `revert` start with `--no-walk`, like `show`, so `cherry-pick --graph <rev>` is refused. An even number of `--not` words cancels out, so `--not --not <rev>` keeps the conflict. `shortlog`, `blame`, `annotate` and `pickaxe` apply count options before `--no-walk`, so in those commands a count no longer clears it.
