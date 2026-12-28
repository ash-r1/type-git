---
'type-git': patch
---

Classify `fatal: unable to get password from user` as `auth` instead of `unknown`: Git prints it
for a server that asks for credentials when it may not prompt (`credential.interactive` set to
`false` or `never`) and no credential helper has them, also when a partial clone fetches a
missing object later.
