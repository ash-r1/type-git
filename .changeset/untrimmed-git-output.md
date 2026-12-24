---
'type-git': patch
---

Functions that return a ref name, path or URL from Git's output no longer trim whitespace that
belongs to the value; only the line end is removed. A branch or tag name may end (or begin) in
Unicode whitespace such as U+3000, and a path or URL may end in spaces. This affects
`branchCurrent()`, `symbolicRef()`, `revParse()`, `remoteGetUrl()`, `remoteList()`,
`remotePrune()`, `tagList()`, `clean()`, `submoduleList()` and the path fields of `lfsEnv()`.
`lfsEnv()` now also reads the indented `SSH=` line under the default endpoint into `sshEndpoint`,
which it always left unset. Names that hold U+2028 or U+2029 are no longer cut or dropped either.
