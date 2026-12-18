---
"type-git": patch
---

Make argument errors name the function and the target it expects. The open functions now prefix their option errors with `openRepo:`, `openBareRepo:` or `openAnyRepo:` instead of `open:` (for example `openRepo: probeBare must be a boolean`). Passing a context where a repository handle is expected, or the reverse, now says which one was passed, and `raw`, `lsRemote`, `lfsVersion` and `command` name both accepted targets. Only the messages change; the error class (`GitArgumentError`) is the same.
