---
'type-git': patch
---

Strict `command()` for `tag` now refuses a bare `--contains`, `--no-contains`, `--with`, `--without`, `--merged`, `--no-merged` or `--points-at` followed by another argument, in the types and at runtime. Git takes the next word as the option's value in that position. Spell the value in the tuple, as in `['--contains', 'v1']`. A bare option remains accepted as the last argument, where Git uses `HEAD`.
