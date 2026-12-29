---
'type-git': minor
---

`switchBranch`, `checkout` and `merge` take a `progress` option (`--progress`, or `--no-progress`
with `false`), and call `onProgress` and `onLfsProgress`. They accepted the callbacks with the other
execution options but never called them: Git reports this progress to a pipe only with
`--progress`, which is now passed when a callback is given and `progress` is left out.

- `switchBranch` and `checkout` report updating files, and files a filter such as Git LFS delays
  (`checkout` by path reports only the latter). `quiet` does not suppress an explicit
  `--progress`.
- `merge` reports rename detection with `--progress`; Git reports updating files whatever it
  says. `progress` is refused with `abort`, `continue` and `quit`, as Git refuses any other
  option with them.

Git reports progress only once an operation has run for two seconds (`GIT_PROGRESS_DELAY`).
