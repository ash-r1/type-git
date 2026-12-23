---
'type-git': patch
---

`command(repo, 'hash-object', ...)` now refuses a `-t` value other than `blob`, `tree`, `commit`
or `tag` when a file or `--stdin` is hashed, as Git does. The `hash-object` audit against Git
2.56.1 classifies every refusal site of `builtin/hash-object.c`, and a native corpus of 730
outcomes confirms the strict grammar; missing files and content that fails the type's format
check are left to Git.
