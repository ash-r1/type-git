---
"type-git": patch
---

Options whose default Git's configuration can turn on accept `'no'`, which passes their
`--no-<option>` form and overrides that configuration. `false` keeps its meaning: it passes nothing
(or, where it did before, the `--no-` form), so existing code behaves as before.

- `pull()`: `rebase: 'no'` (`--no-rebase`) merges whatever `pull.rebase` says; without a choice,
  Git 2.34 and later refuse to reconcile divergent branches. Also `prune`, `autostash`,
  `verifySignatures` and `log`.
- `fetch()`: `prune`, `pruneTags`, `writeCommitGraph`.
- `merge()`: `autostash`, `verifySignatures`, `log`. Unlike `rebase()`, where `autostash: false`
  passes `--no-autostash`, `false` passes nothing here.
- `push()`: `followTags`, `forceIfIncludes`, `signed`.
- `branchCreate()` and `switch()`: `track` (`branch.autoSetupMerge`).
- `switch()` and `reset()`: `recurseSubmodules` (`submodule.recurse`).
- `rebase()`: `rebaseMerges` (`rebase.rebaseMerges`); `'no'` is accepted with `apply`, as Git does.
- `commit()`: `verbose` (`commit.verbose`); `status()`: `showStash` (`status.showStash`);
  `show()`: `useMailmap` (`log.mailmap`); `add()`: `ignoreErrors` (`add.ignoreErrors`).
