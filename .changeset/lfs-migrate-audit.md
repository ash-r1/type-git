---
'type-git': patch
---

`lfs migrate info`, `lfs migrate import` and `lfs migrate export` are now audited against git-lfs 3.8.0, with a closure over every refusal site and an independent native corpus. The audit adds these checks to both the light API (`repo.lfs.migrateInfo()`, `migrateImport()`, `migrateExport()`) and the strict API:

- `above` (and `--above`) must be a byte size that git-lfs's `humanize.ParseBytes` reads: an optional number with commas and one dot, then an optional unit (`b`, `kb`, `mb`, `gb`, `tb`, `pb`, `kib`, `mib`, `gib`, `tib`, `pib`, any case, surrounding spaces allowed), below 2^64 bytes. git-lfs exits with "cannot parse --above=<n>" for anything else. `migrateImport()` with `noRewrite` does not check it, because git-lfs never reads `--above` then.
- `unit` (`--unit`) must be one of those units.
- A reference to migrate must not be empty, which makes git-lfs 3.8.0 panic (`includeExcludeRefs` checks the `^` prefix with its arguments swapped), and must not consist only of carets, which never resolves. type-git also refuses a reference that starts with a dash, even after `--`: git-lfs hands it to `git rev-parse` and `git rev-list --stdin`, which read it as an option. The light API used to pass such references through.
- `migrateExport()` (and `lfs migrate export`) refuses an `include` pattern that is blank after the trimming git-lfs applies, which covers the Unicode spaces Go's `strings.TrimSpace` removes (for example U+0085 and U+3000), not only ASCII whitespace.
- In `migrateImport()`, a positive `above` together with `include`, `exclude` or `fixup` is now one conflict rule (git-lfs refuses each pair with the same message), which keeps the option type small enough for TypeScript to check.
- `includeRef` and `excludeRef` (`--include-ref`, `--exclude-ref`) are read by git-lfs as one CSV record per value, so a value with a stray double quote or an unclosed quoted field is now refused. A comma separates references and double quotes quote a field, as before. type-git also refuses a field that starts with a dash and a value that holds a line end, because git-lfs writes these fields to `git rev-list --stdin` without resolving them, where `--all` or `--not` would be read as options.
- A byte unit is lowered the way Go does, so U+0130 (İ) becomes a plain `i` and `1kİb` is read as `1kib`.
- `include` and `exclude` (`--include`, `--exclude`) refuse a pattern that git-lfs's wildmatch library panics on while it builds the path filter: an unknown character class such as `[[:bogus:]]`, a `[:` without `:]`, or a range dash at the end of a path component such as `[a-`. `migrateImport()` with `noRewrite` builds no filter and is not checked.
