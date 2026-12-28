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
- `branchCreate()`, `switch()`, `checkout()` and `worktreeAdd()`: `track` (`branch.autoSetupMerge`).
  `worktreeAdd()` accepts `track: 'no'` with `detach`, as Git does from 2.35.
- `switch()` and `reset()`: `recurseSubmodules` (`submodule.recurse`).
- `rebase()`: `rebaseMerges` (`rebase.rebaseMerges`); `'no'` is accepted with `apply`, as Git does.
- `commit()`: `verbose` (`commit.verbose`); `status()`: `showStash` (`status.showStash`);
  `show()`: `useMailmap` (`log.mailmap`); `add()`: `ignoreErrors` (`add.ignoreErrors`).
- `merge()`, `pull()`, `cherryPick()`, `revert()` and `rebase()`: `gpgSign: 'no'` (`--no-gpg-sign`,
  overriding `commit.gpgSign`). The string `'no'` was passed as a key ID (`-Sno`) before.
  `commit()` already has `noGpgSign`.
