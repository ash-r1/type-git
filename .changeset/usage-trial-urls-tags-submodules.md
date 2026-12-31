---
'type-git': patch
---

- `remoteSetUrl()` takes `add` (`--add`), `delete` (`--delete`, `url` read as a regular
  expression) and `oldUrl` (replace only the URL that matches). `add` with `delete`, and `oldUrl`
  with either, are refused in the types and at run time, as Git refuses them.
- `remoteGetUrl()` takes `all` and then resolves with every URL as an array (`--all`).
- `tagDelete()` takes several names and deletes them in one `git tag -d`. When some are missing
  Git still deletes the others, and the call throws. A name given twice is passed once.
- Behavior change: `submoduleList()` entries have `path` and, for a checked-out submodule,
  `describe` instead of `pathAndDescribe`. The two are split at the last ` (` of the line (exact
  unless a tag object's name holds ` (`; on Git 2.25 a submodule initialized but not checked out
  is listed as current with no name, so a path ending in ` (...)` is misread there).
- Behavior change: `TagInfo.message` (`tagShow()`) keeps the closing line ending Git stores,
  as `Commit.body` does (`'Release 1.0\n'` instead of `'Release 1.0'`).
