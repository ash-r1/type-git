---
'type-git': patch
---

A literal `''` is now a type error for arguments that Git refuses when they are empty. These
calls already threw `GitArgumentError` at runtime:

- the revision of `show`, the branch of `merge(repo, branch)`, the commit of `stashStore`, and the
  `ref` option of `log` and `logLineRange`;
- the branch of `branchDelete`, `branchDeleteEx` and `branchUnsetUpstream`, the upstream of
  `branchSetUpstream` (its branch may stay `''`, which Git reads as the current branch), and the
  old name of `branchRename` and `branchCopy`;
- the `fixup` option of `commit`, and the path of `init`.

A union that includes `''` is refused too. A plain `string` variable, or a type parameter, still
compiles and is checked when the function runs.
