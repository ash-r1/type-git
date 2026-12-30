---
'type-git': patch
---

`fetch()` and `push()` take `porcelain: true`, which runs Git with `--porcelain` and resolves
with the ref updates Git reports (`FetchRefUpdate[]`: status, old and new object ids, local ref;
`PushRefUpdate[]`: push URL, status, source, remote ref, summary and reason). Without it both still
resolve with `undefined`. `git fetch --porcelain` needs Git 2.41 or later, and Git refuses it with
submodule recursion, so `porcelain` with `recurseSubmodules: true`, `'yes'` or `'on-demand'` is
refused in the types and at run time. `GitError.pushRejections()` also reads the rejected refs of
a porcelain push from stdout (with full ref names).

Because of the new result, the type of `fetch` and `push` as a value changes: assigning them to a
function type that returns `Promise<void>` no longer type-checks (use `Promise<unknown>`).
