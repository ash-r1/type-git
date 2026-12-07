---
"type-git": patch
---

Give the native `git svn` availability probe in the test suite a 45-second budget, so slow Perl start-up on hosted Windows runners no longer fails the suite (test-only; no runtime or type change).
