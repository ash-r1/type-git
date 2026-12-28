---
'type-git': patch
---

Classify more of Git's messages for a damaged or missing object as `corruption` instead of
`unknown`, from real Git 2.25, 2.43 and 2.56 output:

- A damaged loose object (`error: unable to unpack <oid> header` before Git 2.38,
  `error: header for <oid> too long, exceeds 32 bytes` since), also when the command then ends
  with a message of its own such as `fatal: not a valid branch point` or
  `fatal: Could not parse object`.
- An object that a tree or ref of the repository names but that is not there:
  `fatal: unable to read <oid>`, `error: unable to read sha1 file of <path> (<oid>)`,
  `fatal: missing blob object '<oid>'` (and tree, commit or tag), and `git fsck`'s
  `error: <ref>: invalid sha1 pointer <oid>`.

The failures of a full object ID that does not exist are unchanged (`fatal: bad object <oid>`
stays `corruption`, `Not a valid object name` and the like stay `unknown`): Git prints the same
for an ID that was never in the repository and for one that a ref names but that was lost.
