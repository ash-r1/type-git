---
'type-git': patch
---

Check `rev-parse` against Git 2.55.0 and close its audit. The strict builder now refuses `--verify` or `--short` with no revision and no `--default`, with more than one plain revision, or after a revision (which Git prints unverified); an empty revision where Git refuses it; and a second `--exclude-hidden`, or `--branches`, `--tags` or `--remotes`, while an earlier `--exclude-hidden` is still pending.
