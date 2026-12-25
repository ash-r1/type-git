---
"type-git": patch
---

`openRepo`, `openBareRepo` and `openAnyRepo` accept `literalPathspecs: true`, which has Git read
every path argument of the repository's commands literally (`GIT_LITERAL_PATHSPECS=1`), so that
pathspec magic and wildcards in a path are not interpreted. The README's security model notes that
path arguments are pathspecs. `checkIgnore`, `stashPush`,
`lfsPull` and `lfsCheckout` work on such a handle (`stashPush` refuses `pathspecFromFile` there;
LFS patterns stay git-lfs patterns).
