---
'type-git': patch
---

Check `check-ignore` against Git 2.55.0 and close its audit. The strict `command('check-ignore', …)` now refuses an empty path operand, which Git rejects as an empty pathspec. A native corpus of 1,595 Git outcomes checks each option word with twelve path shapes, and ordered pairs of option words with no path, one path and two paths.
