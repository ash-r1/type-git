---
'type-git': patch
---

`init(ctx, path, { initialBranch })` runs one Git process (behavior change). On Git before 2.28,
which has no `--initial-branch`, it no longer creates the repository again without the option and
points `HEAD` with `git symbolic-ref`; Git's refusal (exit 129) throws `GitError`, whose message
names the replacement below. To migrate on
such a Git, call `init(ctx, path)` and then `symbolicRef(repo, 'HEAD', 'refs/heads/<branch>')`.
