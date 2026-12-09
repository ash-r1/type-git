---
'type-git': patch
---

Check `rev-parse` against Git 2.55.0 and close its audit. The strict builder now refuses `--verify` or `--short` with no revision and no usable `--default`, with more than one plain revision, with only range or parent shorthands (which Git shows instead of counting), with a lone `^`, or when the first of them follows a revision (which Git prints unverified); an empty revision where Git refuses it, including after an empty `--prefix`; a second `--exclude-hidden`, or `--branches`, `--tags` or `--remotes`, while an earlier `--exclude-hidden` is still pending; and, as type-git restrictions, a ref selector after `--default` under `--verify`, and repeating `--default`, `--prefix`, `--git-path`, `--resolve-git-dir` or `-n` after a `--` value.
