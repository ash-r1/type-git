---
'type-git': patch
---

`repo.checkout()` with `createBranch`, `forceCreateBranch` or `orphan` now puts the target directly after `-b`, `-B` or `--orphan`. Before, other options such as `track`, `createReflog` or `force` came in between, so Git read the first of them (for example `--track`) as the new branch name and refused it. `repo.checkout()` also now refuses, before running Git:

- an empty target, an invalid new branch name, and, with `track` but no creation mode, a target from which Git cannot derive a branch name (such as `main`);
- `force` with `merge` or `conflict`, `track` with `detach` or `orphan`, and, when checking out paths, `force` with `ours` or `theirs`;
- a `startPoint` without `createBranch`, `forceCreateBranch` or `orphan`, which Git reads as a path to check out of the target (use `checkout(paths, { source })` for that);
- a path checkout with an empty path list and no (or an empty) `pathspecFromFile`, which Git ran as a branch switch: `checkout([], { source })` moved HEAD to the source, and `force` discarded local changes.

The strict `checkout` now matches Git 2.55.0 for every argument refusal that does not depend on the repository, in types and at runtime:

- an empty operand, an empty or invalid `-b`, `-B` or `--orphan` name, and `--track` or `--no-track` without a creation mode when the first word cannot name a new branch (it is missing, follows `--`, or has no `/` part);
- path-only options (`--overlay`, `--no-overlay`, `--ours`, `--theirs`) when checkout is certain to switch branches, branch-only options (`-b`, `-B`, `--orphan`, `-l`, `--detach`, `--track`) when it is certain to update paths, which includes any second operand, and any path-only option together with any branch-only option, which Git refuses in either mode;
- `--ours` or `--theirs` with `--force` or a merge, and `--merge`, `--conflict`, `--ours` or `--theirs` when a reference before `--` names the tree to check paths out of.

Refusals that depend on whether a single operand resolves, or on what a pathspec file contains, are still left to Git. The checkout audit now records a closure over its Git 2.55.0 source, checked against independent Git runs.
