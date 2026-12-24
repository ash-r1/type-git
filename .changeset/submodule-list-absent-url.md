---
"type-git": minor
---

`submoduleList()` leaves `url` out of an entry when `.gitmodules` has no usable URL for the submodule, instead of returning `''`, and leaves `branch` out instead of setting it to `undefined`. `SubmoduleInfo.url` is now optional.
