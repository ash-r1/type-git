---
'type-git': patch
---

Classify `fatal: unable to get password from user` as `auth` instead of `unknown`: Git prints it
when a server asks for credentials, no credential helper has them and none can be read from the
user, for example when `credential.interactive` (Git 2.47 and later) is `false` or `never`, also
when a partial clone fetches a missing object later.
