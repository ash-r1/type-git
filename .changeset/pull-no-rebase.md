---
"type-git": patch
---

Options whose default Git's configuration can turn on accept `'no'`, which passes their
`--no-<option>` form and overrides that configuration. `false` keeps its meaning: it passes nothing
(or, where it did before, the `--no-` form), so existing code behaves as before.

- `pull()`: `rebase: 'no'` (`--no-rebase`) merges whatever `pull.rebase` says; without a choice,
  Git 2.33.1 and later refuse to reconcile divergent branches. Also `prune`, `autostash`,
  `verifySignatures` and `log`.
- `fetch()`: `prune`, `pruneTags`, `writeCommitGraph`.
- `merge()`: `autostash`, `verifySignatures`, `log`. Unlike `rebase()`, where `autostash: false`
  passes `--no-autostash`, `false` passes nothing here.
- `push()`: `followTags`, `forceIfIncludes`, `signed`.
- `branchCreate()`, `switch()`, `checkout()` and `worktreeAdd()`: `track` (`branch.autoSetupMerge`).
- `switch()` and `reset()`: `recurseSubmodules` (`submodule.recurse`).
- `rebase()`: `rebaseMerges` (`rebase.rebaseMerges`); `'no'` is accepted with `apply`, as Git does.
- `commit()`: `verbose` (`commit.verbose`); `status()`: `showStash` (`status.showStash`);
  `show()`: `useMailmap` (`log.mailmap`); `add()`: `ignoreErrors` (`add.ignoreErrors`).
- `merge()`, `pull()`, `cherryPick()`, `revert()` and `rebase()`: `gpgSign: 'no'` (`--no-gpg-sign`,
  overriding `commit.gpgSign`; `rebase()` before Git 2.27 still signs). The string `'no'` was passed as a key ID (`-Sno`) before.
  `commit()` already has `noGpgSign`.
- The options that accept `'no'` now refuse a value outside their types, such as `'false'` (which used to turn the option on), with a `GitArgumentError` before running Git. The other values of each type are accepted as before, such as `pull()` `rebase: 'merges'`, a `log` count, or a `gpgSign` key ID. Before this release, a `'no'` from JavaScript was treated like any other string: it turned `prune`, `pruneTags`, `writeCommitGraph`, `autostash`, `verifySignatures`, `followTags`, `forceIfIncludes`, `track`, `recurseSubmodules`, `rebaseMerges`, `verbose`, `showStash`, `useMailmap` and `ignoreErrors` on, `gpgSign` passed it as the key ID `-Sno`, and `pull()` `rebase` and `log`, `merge()` `log` and `push()` `signed` dropped it. It now passes the `--no-` form.
