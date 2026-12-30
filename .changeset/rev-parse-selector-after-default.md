---
"type-git": patch
---

strict `command()` now accepts a `rev-parse` ref selector (`--all`, `--tags`, `--branches`, `--remotes`, `--glob`, `--disambiguate`, `--bisect`) after `--default` under `--verify`, as Git does. Whether Git then succeeds depends on which refs exist (for example `--verify --default HEAD --tags` succeeds in a repository without tags), so the outcome is left to Git.
