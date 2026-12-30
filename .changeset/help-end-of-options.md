---
"type-git": patch
---

strict `command()` now accepts `--end-of-options` for `help` and after a first `--help` of any command (for example `command(repo, 'stash', [['--help'], ['--end-of-options']])`), as Git's help parser does; later words are taken as topics.
