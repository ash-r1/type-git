---
'type-git': patch
---

Values outside the light option types, as JavaScript callers or untyped input pass them, are no longer dropped or split into other words. Some calls that the previous release accepted now throw:

- `clean()`, `stashPush()`, `log()`, `diff()`, `submoduleInit()`, `submoduleStatus()`, `submoduleSync()` and `submoduleAbsorbGitDirs()` throw a `GitArgumentError` for a `paths` that is not an array, such as a string or `null`. A string used to be spread into one path per character, so `'a.txt'` also named `.`, which matches every file: `clean({ force: true, paths: 'a.txt' })` removed every untracked file. Pass `['a.txt']`.
- `push({ remote: '' })` now runs `git push ''`, which Git refuses. The empty remote used to be dropped, so the push went to the default remote. `push()` throws a `GitArgumentError` for an empty or non-string `repo`, which also used to be dropped. (An empty `refspec` was already refused.)
- `fetch({ remote: '' })` throws a `GitArgumentError`. It used to fetch the default remote. `pull()` already refused an empty remote.
- `merge()` and `pull()` throw for an `ff` other than `'only'`, `'no'`, `true` or `false`, and `remoteAdd()` for a `mirror` other than `'fetch'` or `'push'`, including `null`. Such values used to be dropped.
- `clone()` throws for `branch`, `revision`, `template`, `referenceIfAble`, `bundleUri` or another string option that is not a string, such as an array or `null`. It used to be dropped.

The documentation of `ff` now says that `ff: true` adds no flag, so it does not override `merge.ff=false`.
