---
"type-git": patch
---

Strict `command()` now refuses, in `branch`, a bare `['--contains']`, `['--no-contains']`, `['--with']`, `['--without']`, `['--merged']` or `['--no-merged']` that another token follows. These options are `PARSE_OPT_LASTARG_DEFAULT`: Git takes the next word as their value whenever one follows, even an option such as `-a` or a pattern operand, and defaults to `HEAD` only when the option is the last word. So `[['--contains'], ['-a']]` failed in Git ("malformed object name -a"), and `[['--merged'], { operand: 'main' }]` listed the branches merged into `main` instead of filtering by the pattern. Spell the value in the tuple, as in `['--contains', 'main']`, or put the bare option last. A tuple whose value is `undefined`, such as `['--contains', options.commit]` with no commit, is the bare option too, so the same rule applies. `tag`, `for-each-ref` and `refs list` read these options the same way and are not changed yet.
