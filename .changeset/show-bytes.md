---
'type-git': patch
---

`show()` takes `bytes: true` and then returns its output as a `Uint8Array` instead of text, so a
blob that is not UTF-8 text (an image, an archive) comes back byte for byte, as
`git show HEAD:file > file` writes it. The output is the same as without `bytes`, only not decoded:
Git shows a blob as stored, with no textconv and no end-of-line conversion. Without `bytes` the
result is text as before. Because `show()` now has overloads, `ReturnType<typeof show>` reads the
last one, `Promise<string | Uint8Array>`.
