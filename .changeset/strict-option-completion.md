---
'type-git': patch
---

Strict `command()`: completing an option word in an editor no longer runs the grammar check and
its refusal reason on the argument list, in which the editor types the word being completed as
`any` (about 0.7 s to about 0.3 s per completion with the package's declarations). A list with a
word typed `any` is refused as before.
