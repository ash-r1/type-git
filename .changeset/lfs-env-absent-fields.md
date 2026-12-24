---
"type-git": minor
---

`lfsEnv()` leaves `lfsVersion`, `gitVersion` and `endpoint` out when `git lfs env` prints no such line (a repository with no remote prints no endpoint), instead of returning `''`. The three fields are now optional in `LfsEnvInfo`.
