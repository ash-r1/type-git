---
'type-git': patch
---

Follow-ups for older Git and Git LFS releases:

- `lfs.fetch({ json })` is deprecated. `lfs.fetch()` returns nothing, so the JSON that `--json` prints is discarded, and the option only makes the call need Git LFS 3.7.0 (older releases refuse `--json` as an unknown flag). Omit it, or use `raw()` to read the JSON. The option still sends `--json`.
- `jobs` of `clone`, `fetch` and `pull` now documents that Git 2.39 aborts with `BUG()` on `0` (fixed in 2.40). Observed with `fetch` and `pull` unless they fetch one remote with submodule fetching off (`all: true` with several remotes aborts too), and with `clone` when it recurses into submodules; pass a positive number when the installed Git can be 2.39.
- On Git LFS before 3.2, `lfs.lsFiles()` and `lfsExtra.preDownload()` read the `--debug` listing; they now refuse a size with a leading zero, such as `size: 01`, as a ParseError. Git LFS prints the size with `%d`, so such a line is not its output.
- The 0.10.2 changelog entry for `strict(...).command('ls-tree', ...)` now states that strict refuses the mode conflicts before running the command only when it recognizes the wording that its `ls-tree -h` probe gets from Git, and otherwise passes the command on to Git.
