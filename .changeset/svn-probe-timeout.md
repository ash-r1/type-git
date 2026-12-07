---
"type-git": patch
---

Make intermittent Windows CI failures in the test suite less likely: the native `git svn` availability probe gets a 45-second budget, and the native help tests retry removing their copied executable while Windows still holds it (test-only; no runtime or type change).
