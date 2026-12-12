---
'type-git': patch
---

Check `am` against Git 2.55.0 and close its audit. The strict API now accepts `--help-all` and the completion helpers (only as the sole word) as Git does, and treats `-h`, `--help` (when not first) and `--help-all` as help exits at their position, so a later bad value or conflicting mode is not refused after them. Negated `--whitespace` and `--directory`, which Git refuses only when a patch is applied, stay refused unless `--abort`, `--quit` or `--show-current-patch` returns first.
