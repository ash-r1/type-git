---
'type-git': patch
---

Add the remaining whitespace options and the diff algorithm to `diff()` and `show()`, the other
diff options to `show()`, and the conflict stages to `diff()`.

- `diff()`, `diffEx()` and `show()`: `ignoreSpaceChange` (`-b`), `ignoreBlankLines`,
  `ignoreSpaceAtEol`, `ignoreCrAtEol` and `diffAlgorithm` (`'default'`, `'myers'`, `'minimal'`,
  `'patience'` or `'histogram'`, in any letter case at run time as Git reads them; an unknown name
  is refused before Git runs, as Git refuses it).
- `show()`: `numstat`, `ignoreWhitespace` (`-w`), `firstParent` (a merge commit's diff against
  its first parent) and `diffMerges` (`--diff-merges`: `'off'`, `'on'`, `'first-parent'`,
  `'separate'`, `'combined'`, `'dense-combined'`, `'remerge'`, or Git's short names `'none'`,
  `'1'`, `'m'`, `'c'`, `'cc'` and `'r'`; needs Git 2.31, `'on'` 2.32 and `'remerge'`/`'r'` 2.36).
  With `quiet`, `numstat` (and `stat`) print on Git 2.42 and later only, as Git does.
- `diff()` and `diffEx()`: `stage` (`'base'`, `'ours'` or `'theirs'`, Git's `--base`, `--ours`
  and `--theirs`) compares the working tree with that stage of a conflicted path. Git refuses it
  with `staged` or a target, so those are refused: `staged` in the types too.
- `hasDiff()`: `ignoreSpaceChange`, `ignoreSpaceAtEol`, `ignoreCrAtEol` and `stage`, as in `diff()`
  (`stage` refused with `staged` or a target). `stage` does not change the answer, since Git counts
  every unmerged path as a difference. `ignoreBlankLines` is left out: with the `--no-ext-diff` that
  `hasDiff()` always passes, Git's `--quiet` does not apply it.
