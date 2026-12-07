---
'type-git': patch
---

Align the `remote` subcommands with Git 2.55.0 and close their audit scopes.

- `repo.remote.add()` and strict `remote add` refuse a name that Git's `valid_remote_name` rejects (for example `''`, `'a b'` or `'n/'`), and `remote rename` refuses such a new name unless it equals the old one. With `-f`, strict `remote add` refuses a `-t` branch that makes the written fetch refspec unparsable (for example an empty branch).
- `repo.remote.setHead()` and strict `remote set-head` refuse a remote and branch whose `refs/remotes/<remote>/<branch>` cannot be a valid ref name, a remote whose name fails `valid_remote_name` with `auto`, and a `delete` of a remote with an empty, `.` or `..` path component. Strict `remote set-url --delete` without `--push` refuses a pattern that its conservative POSIX extended regex reader can show matches every URL (such as `''`, `'^'`, `'.*'`, `'x*'`, `'[[:alpha:]]*'`, `'^.*$'` or `'^$|^.+$'`), which Git always refuses; patterns the reader does not model (such as collating elements like `'[[.a.]]*'`) or whose reading differs between regex libraries (such as `'(^.*$){2,}'`) are passed to Git, which decides.
- Strict `remote update` now refuses dash-prefixed operands even after `--`, because Git passes them to `git fetch` without a separator, where they are read as options such as `--upload-pack`. Strict `remote add` and `remote rename` refuse a (new) name starting with `-` (other than a lone `-`) for the same reason: `git remote add -f`, `git fetch --all` and `git remote update` later pass remote names to `git fetch` the same way.
- Strict `remote` dispatches a known subcommand word (after an optional `-v`, `--verbose` or `--no-verbose`) to that subcommand's grammar and refuses any other operand as an unknown subcommand, and the subcommands accept Git's help words and completion helpers where Git's option parser exits on them.
- `remote` and its eleven subcommands are complete under docs/design/audit-completion.md, checked against 4,393 independent Git 2.55.0 outcomes (scripts/remote-closure-corpus.mjs).
