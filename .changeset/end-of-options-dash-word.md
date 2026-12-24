---
"type-git": patch
---

Strict `command()` now refuses, in `log` and `stash show`, a dash word after `--end-of-options` and before `--` that no ref can hold: a word without revision syntax (`:`, `{`, `^`, `~`, `..`) whose name `check_refname_format` refuses (a control character, a space, `\`, `*`, `?`, `[`, `//`, a component starting with `.`, or an end in `/` or `.lock`; a final `.` stays with Git, because `refs/remotes/<word>/HEAD` may hold it). Git 2.56.1 dies on such a word with "option must come before non-option arguments" (or "bad revision" before `--`), even when a hand-written packed-refs entry has that name. `--ignore-missing` still skips it, and dash words a ref may hold stay with Git. Describe-shaped words such as `-x y-1-g<abbrev>` are refused too, as Git 2.56.1 does; an older Git can differ, as the README section on `type-git/strict` on older Git describes.
