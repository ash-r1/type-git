---
"type-git": patch
---

Strict `command()` now accepts `['--end-of-options']` in `status`, `add` (and `stage`), `commit`, `switch`, `restore`, `branch`, `checkout`, `clone`, `fetch`, `pull`, `push`, `merge`, `rebase`, `reset` and `stash push`, which Git accepts and which were refused as an unknown option. Their option pass consumes the marker and leaves a later `--` to the command's operand phase, so the spelling follows Git's reading of it: `checkout` (the first `--`), `reset` (at operand index 0 or 1) and `stash push` (as the first word) read it as the boundary, written `['--']`; elsewhere Git reads it as an ordinary path, branch, revision or repository word, written `{ operand: '--' }`, and a typed `['--']` there is refused because it would separate nothing. `pull` refuses both, because it forwards the word to `fetch`. An operand starting with `-` may follow the marker; an option tuple may not. `diff` still refuses the marker, because Git's `--no-index` scan reads past it.
