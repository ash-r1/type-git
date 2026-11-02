---
"type-git": minor
---

Convenience APIs no longer drop an empty revision or commit message. Previously an empty string was treated as omitted, so `repo.reset('')` ran `git reset` and unstaged changes, `repo.rebase({ upstream: '' })` rebased onto the configured upstream, and `repo.restore(path, { source: '' })` restored from the index, although Git rejects each of these words in every repository. `reset`, `diff`, `log` (`ref`), `rebase` (`upstream`, `onto`), `restore` (`source`), path `checkout` (`source`), `checkout`/`switch`/`branch.create` (`startPoint`) and `commit` (`fixup`, `squash`, `reuseMessage`, `file`) now refuse an empty value with `GitArgumentError` before running Git. `repo.commit({ message: '' })` now passes `-m ''`, so `allowEmptyMessage: true` creates a commit with an empty message instead of opening an editor, and without it Git reports the empty message. This includes `repo.commit({ amend: true, message: '' })`, which used to open the editor and now aborts on the empty message unless `allowEmptyMessage` is set, as `git commit --amend -m ''` does.

`repo.reset()` and `repo.diff()` also reject the literal `''` as `target` at compile time through the new `NonEmptyOperand<T>` type; a value typed as plain `string` still compiles and is refused at runtime. To run `git reset` or `git diff` without a revision, leave `target` out or pass `undefined`.

This is a compile-time breaking change for code that passes the literal `''` or a union containing it, and for wrappers generic over the target type (`<S extends string>(s: S) => repo.reset(s)`); such wrappers can pass the type argument explicitly (`repo.reset<string>(s)`) and rely on the runtime check.
