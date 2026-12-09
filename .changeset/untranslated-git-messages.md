---
'type-git': patch
---

Fix error classification under a non-English locale. Git translates its messages under `LANG` / `LC_*`, and `GitError.category` is read from Git's English messages. Before this fix, a translated message left the category `unknown`. In that case, `isRetryable()` was false for network failures and `needsAuthentication()` was false for authentication failures.

type-git now sets `GIT_TEXTDOMAINDIR` to a path that cannot be a directory, so Git prints its messages untranslated. This also replaces any `GIT_TEXTDOMAINDIR` passed in the `env` of `createGit()` or `git.open()`; one passed in the `env` of a single call is still used. Git sets up translation only when that variable names a directory, and it skips the rest of that setup too:

- Git's messages are untranslated.
- `LC_TIME` is not applied, so dates formatted with `%c`, `%a` or `%b` are in English.
- With Git before 2.39, `LC_CTYPE` is not applied either, so case-insensitive matching of non-ASCII text (`grep -i`, `log -i --grep`) follows the C locale. Git 2.39 and later apply `LC_CTYPE` separately.

To keep Git's translations, along with any `GIT_TEXTDOMAINDIR` passed in `env`, pass the new option `localizedMessages: true` to `createGit()`, `TypeGit` or `git.open()`.
