---
'type-git': patch
---

Add `logLineRange(repo, ranges, opts)`, which runs one `git log -L` and returns the commits that changed the given line ranges, following the file across renames (with `--find-renames`, so `diff.renames=false` does not turn that off). A range is in Git's form (`10,20:file`, `/regex/,+5:file`, `^/regex/,+5:file`, `:funcname:file`), and several ranges can be passed as an array. A literal range Git refuses before reading the repository (no file name, line 0, a zero relative length, an unterminated regular expression) is a type error, and the same check runs at runtime for other strings. The options are those of `log()` except `all` and `paths`: Git refuses `--all` next to `-L` whenever it lists more than one ref, and Git 2.30 and later refuse a pathspec (older Git limits the output to it). `log()` itself is unchanged.
