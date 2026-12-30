---
'type-git': patch
---

A convenience function that refuses options which cannot be used together now names the options
it found in its error message (for example `(given: message, file)`), so the caller can see which
of the listed modes clashed.
