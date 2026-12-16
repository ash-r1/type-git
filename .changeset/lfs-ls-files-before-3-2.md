---
'type-git': patch
---

`repo.lfs.lsFiles()` and `repo.lfsExtra.preDownload({ ref })` now work with Git LFS releases before 3.2. Those releases reject `git lfs ls-files --json` as an unknown flag. When that happens, type-git reads the same fields (path, object ID, exact size, checkout and download state) from `git lfs ls-files --debug`. Any other failure is reported as before.

The fallback differs from `--json` in two ways:

- **It runs from the top-level directory.** Before 3.2, Git LFS checked the checkout state relative to the current directory.
- **It refuses some repositories with a ParseError.** The `--debug` listing does not quote paths, so a path that contains a line feed could spell out made-up records. If the selected scope (the index and `HEAD`, a ref, `deleted`, or `all`) holds such a path, type-git raises a ParseError that asks for Git LFS 3.2 or later.

Results were checked against git-lfs 2.13.3, 3.0.2, 3.1.4 and 3.8.0. They matched in every scope, including when the repository is opened from a subdirectory.
