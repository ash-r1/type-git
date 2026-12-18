---
'type-git': patch
---

Releases are now tagged only as `type-git@<version>`, the tag that changesets creates and that each GitHub Release uses. The release workflow no longer adds a second `v<version>` tag at the same commit. Tags of earlier releases, including the `v<version>` ones, stay as they are.
