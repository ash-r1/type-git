---
'type-git': patch
---

The published `type-git/strict` directory is about 8% smaller (about 6.2 MB to 5.6 MB unpacked).
Its declarations type the Git source references of the catalogue, and the reasons and ids outside
a command's final rules and parser exit, as `string` instead of string literals; no type reads
them, so every check and error message is unchanged. The runtime copy of the catalogue leaves the
source references of its constraints out.
