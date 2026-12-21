---
'type-git': patch
---

The functions that take only a worktree handle (`status`, `add`, `commit`, `lfsPull`, ...) now
name a worktree handle and its factories (`openRepo`, `openAnyRepo`, `clone`, `init`,
`worktreeAdd`) when they are given a value type-git did not create (or a context), instead of
listing `openBareRepo`, whose handle they do not accept. Functions that also accept a bare repository (`fetch`, `push`,
`remoteList`, ...) keep the repository-handle message.
