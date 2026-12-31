---
'type-git': patch
---

Behavior change: the `GitError` message now carries the reason Git printed around its first line.

- A refused `push()` adds each rejected ref to "failed to push some refs to '<url>'" (`: ! [rejected]
  main -> main (fetch first)`), from stderr or, with `porcelain`, from stdout, and the remote's own
  lines when the remote refused (a hook's message). An atomic push does the same after its "atomic
  push failed for ref ..." line. With `localizedMessages: true` the ref lines, which Git does not
  translate, are added to the translated closing line too.
- A `fatal:` line that only closes the refusal gives way to the `error:` line before it: Git 2.25's
  `branchRename()` of a missing branch says "refname refs/heads/<name> not found" rather than
  "Branch rename failed", and a transport that hung up after a refused atomic push names the refs.
- A line that ends with `:` keeps the list after it, and a sentence Git wraps keeps its next lines,
  up to the next line Git prefixes or an empty line: `add()` of an ignored path names the path, and
  `rm()` of a file with staged and unstaged changes names the file.
- With nothing on stderr, the message is the last line Git printed on stdout, so a `commit()` with
  nothing to commit says "nothing to commit, working tree clean" (or "nothing added to commit but
  untracked files present ...") instead of "Git exited with code 1".
- The message is trimmed, so a remote's padded `remote: error:` line has no trailing spaces.
