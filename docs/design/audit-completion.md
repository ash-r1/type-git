# When an audit scope is complete

`spec/command-audit.json` records one audit scope per Git command or operation. Until this
criterion existed, a scope could only become `complete` when its free-text `remaining`
field was empty, yet that field also held what had been achieved and what was delegated, and
the ledger rightly says that a finite native corpus does not establish completeness. No
scope could ever reach `complete`.

This document defines `complete` so that it is reachable without treating a finite corpus as
proof of exhaustiveness. `scripts/audit-completion.mjs` is its executable form.

## What "complete" claims

A complete scope claims that **every obligation that the pinned Git source places on the
argv of this scope has been identified and closed**. It does not claim that every argv or
repository state was tried. The claim rests on an enumeration derived from the source, not on
corpus size:

- the refusal sites (`die()`, usage, `error()` and `exit()` calls) of the audited functions are
  extracted mechanically from the pinned source by `scripts/refusal-sites.mjs`. The result is
  recorded in `spec/upstream/git-refusal-sites.json` (for a closure that still names an
  earlier release, in `spec/upstream/git-refusal-sites-<release>.json`, see step 6 of the
  workflow), which `scripts/verify-upstream.mjs` reproduces byte for byte from the source, like
  the other upstream snapshots;
- `pnpm constraints:check` (CI) compares every closure with the snapshot of its release: each
  extracted site must be named by exactly one obligation, each named site must exist, the source
  file must match a pinned fingerprint (the inventory pins the baseline only; an earlier
  snapshot must record exactly the functions its closures list, and only its reproduction from
  that release guards its contents), and every same-file function that an audited function
  calls or references (option callbacks appear as bare identifiers in option tables) must be
  audited as well or waived with a reason;
- obligations that have no refusal site of their own (parse-options behavior, value
  languages, operands, configuration and repository state, platform differences) must each
  be addressed by at least one explicit obligation;
- native corpora and compiler tests are evidence that each **modeled** obligation behaves as
  the source says. They witness a mapping; they never stand in for the enumeration.

The claim is relative to the pinned baseline (`spec/upstream/command-inventory.json`,
currently Git 2.56.1). A baseline change reopens every closure.

The extraction is syntactic. It finds every call site in the listed functions, including
sites that argv cannot reach; those are still named, typically as `delegated` with the
runtime input that reaches them. Helpers defined in other files (for example
`parse_pathspec` or `die_if_checked_out`) are not enumerated per command; an audited function
that calls one must address what it refuses through an obligation, and the reviewer of the
closure checks that it does.

## The criterion

A scope is complete when all of the following hold. The state is derived, not asserted:
`pnpm constraints:check` fails when a scope that meets the criterion is still `partial`, or a
`complete` scope has any gap.

1. **Facets.** Every facet in `facets` has evidence. Only `operand-grammar` and
   `combination-rules` may instead be listed in `inapplicableFacets`, with a reason (for
   example, a command that takes no operands).
2. **Closure.** The scope has a `closure` for the pinned baseline. It names its `entry`
   function and the audited `sources` (file to function names). Every same-file function
   that a listed function calls or references is listed too or named in `waived` with a
   reason. Function names are unique within a closure.
3. **Refusal sites.** Every site in the snapshot for the listed functions is named by exactly
   one `refusal` obligation, and every named site is in the snapshot.
4. **Required kinds.** The closure has at least one obligation of each kind `parser`,
   `values`, `operands`, `state` and `platform`, and at least one `modeled` obligation.
5. **Dispositions.** Every obligation is one of:
   - `modeled`: the typed API encodes it; `evidence` lists files under `test/`, `scripts/`,
     `src/` or `docs/` that witness it, and the coverage check fails if one is missing;
   - `delegated`: native Git decides it at runtime from input that the argv alone does not
     determine. `reason` says why and `basis` names that input: `configuration`,
     `repository-state`, `object-resolution`, `filesystem`, `environment`, `terminal`,
     `file-content` or `platform`;
   - `excluded`: outside the claim under one of the declared `completion.exclusions`, which
     also lists the kinds it may cover. A refusal site is never excluded.
   An `open` obligation (with a `reason`) is allowed in a partial scope and is reported as a
   gap.
6. **No unclassified prose.** `remaining` is empty. Narrative that is useful to keep moves to
   `notes`, which the criterion does not read.

## Git LFS closures

A Git LFS scope (`lfs …`) is audited against the pinned git-lfs source (`baselines.lfs` in
`spec/upstream/command-inventory.json`, currently 3.8.0) instead of Git's. Its closure names
`"lfs": "3.8.0"` in place of `"git"`, and its `sources` are paths in the git-lfs tree, such as
`commands/command_track.go`. A method is listed as `Type.name`.

- **Refusal sites** are the calls in the `commands` package that end a command or report a
  fatal or logged error: `Exit`, `ExitWithError`, `ExitWithCode`, `FullError`, `LoggedError`
  (these two only print and return), `Panic`, the builtin `panic` and `os.Exit`, plus the cobra
  argument validators (`cobra.ExactArgs`, `cobra.ExactValidArgs`, `cobra.MinimumNArgs`,
  `cobra.MaximumNArgs` and `cobra.RangeArgs` when called, `cobra.NoArgs` and
  `cobra.OnlyValidArgs` when passed as the `Args` value). The site text is the first string
  literal of the message (both forms of `tr.Tr.GetN`), the expression in angle brackets when
  there is no literal, and `exit <status>` for the status calls, followed by
  `after <message>` when an `Error` or `Print` call precedes the exit in the same block. A
  label that still repeats within a function gets an ordinal (`<err> #2`), so every site is
  named once. `Print` and `Error` only write output and are neither sites nor references.
- **Parser refusals** that cobra and pflag raise before `Run` (unknown flag, bad flag value,
  unknown subcommand: `root.Execute()` fails and git-lfs exits 127) are not sites in the
  `commands` package. A closure covers them with `parser` obligations.
- **References** are package functions that a listed function calls or passes by name
  (`RegisterCommand("track", trackCommand, …)`); a struct key or label (`Run:`) is not one.
  A selector `x.name` whose chain does not start at an imported package also references
  every package method `T.name` that has a refusal site or reaches one through its own
  references (`uploadContext.ReportErrors` from `ctx.ReportErrors()`), whatever the type of
  `x`; a closure lists such a method or waives it. A Go package spans its directory, so a
  reference is closed by a function listed for any file of the closure, not only the same
  file. References are closed by bare name, so a function defined once per build tag
  (`path_nix.go`, `path_windows.go`) is closed by listing either copy; list both when their
  refusals differ.
- `node scripts/import-lfs-refusal-sites.mjs <git-lfs-baseline-source>` records the snapshot
  in `spec/upstream/lfs-refusal-sites.json`; `pnpm commands:upstream-check` reproduces it, and
  `pnpm constraints:check` compares every LFS closure with it and with the pinned
  fingerprints of the git-lfs files.

The criterion itself is the same: facets, closure, every site named once, every required
kind, and closed dispositions. Delegation bases keep their meaning; git-lfs reads Git's
configuration and repository, its own `.lfsconfig`, the LFS server and the terminal.

## Exclusions

Exclusions are declared once in `completion.exclusions` and are deliberately few:

- `other-git-versions`: behavior of other releases, including the legacy 2.25.1 CI job, is
  covered by regression tests but is not part of the claim.
- `completion-output` (parser obligations only): the option list printed by
  `--git-completion-helper` is a shell completion protocol. Its parser exits stay ordinary
  obligations; only the listing is out of scope.

## Closure record

```json
"closure": {
  "git": "2.55.0",
  "entry": "cmd_status",
  "sources": { "builtin/commit.c": ["cmd_status", "finalize_deferred_config"] },
  "waived": { "status_init_config": "Reads configuration only; see the configuration obligation." },
  "obligations": [
    {
      "id": "long-with-nul",
      "kind": "refusal",
      "sites": ["finalize_deferred_config: options '%s' and '%s' cannot be used together [--long, -z]"],
      "disposition": "modeled",
      "summary": "--long with -z is refused.",
      "evidence": ["test/fixtures/status-closure-corpus.json"]
    },
    {
      "id": "configuration",
      "kind": "state",
      "disposition": "delegated",
      "basis": "configuration",
      "summary": "status.* configuration changes defaults only.",
      "reason": "Configuration is read by native Git at runtime."
    }
  ]
}
```

A site label is `<function>: <diagnostic format>`, followed by the literal format arguments in
brackets when the call has any, so sites that share a format stay distinct. A conditional
message (`die(copy ? _("a") : _("b"))`) yields one site per branch, a non-literal message is
labeled by its expression in angle brackets, and usage calls without a message by the call
name. Calls with the same label in one function are one site; the snapshot keeps every
occurrence with its line.

## Workflow

1. Write or extend the closure in `spec/command-audit.json`.
2. Run `node scripts/import-refusal-sites.mjs <git-source>` with the source of the closure's
   release (the baseline, or the earlier release it still names) to refresh the snapshot
   (`node scripts/import-lfs-refusal-sites.mjs <git-lfs-baseline-source>` for an LFS closure).
3. Run `pnpm constraints:check`; it lists uncovered sites, unknown sites and unlisted
   references.
4. Before publishing, run `pnpm commands:upstream-check <git-baseline-source> <git-lfs-3.8.0>
   <cobra-1.10.2>` to reproduce the snapshot from the source; add `--earlier-git=<git-source>`
   once for each `spec/upstream/git-refusal-sites-<release>.json`, with the source of that
   release (none is needed while no such file exists). CI runs the same check on pull requests
   and pushes to main (the `Upstream snapshots` job, with the versions read from `baselines`).
   It checks the C option tables and numeric options by source hash only; reproducing their
   preprocessing needs `--c-tables` on the compiler/target profile recorded in
   `git-option-tables.json` and `git-numeric-options.json`, so run it there when an importer
   or those snapshots change.

`pnpm commands:progress` reports `Completion gaps` for every scope, for example
`facet:serialization`, `closure`, `kind:platform`, `open:<id>` or `unclassified-remaining`.
A scope with no gaps is complete.

## Changing the baseline

The baseline of record is `baselines.git` in `spec/upstream/command-inventory.json`. Every
importer reads it and refuses a source tree of another release (except that
`import-refusal-sites.mjs` also accepts an earlier release that a closure still names, see step
6), so the baseline moves in one place:

1. Extract both releases. In two scratch copies of the repository, run the importers that
   write `command-inventory`, `git-option-tables`, `git-numeric-options` and
   `git-revision-options` against the current and the new source (in the new copy, start with
   `node scripts/import-command-inventory.mjs <git> <lfs> <cobra> --rebaseline`). Skip
   `import-refusal-sites.mjs` in the new copy: it only reads closures that name the release of
   its source, so before step 5 it records no function.
2. Run `pnpm commands:baseline-diff <old-git> <new-git> --snapshots <old>/spec/upstream
   <new>/spec/upstream`. It lists, for every closure function, added or removed refusal sites,
   added or removed same-file references and signature or body changes (comments and spacing
   ignored), the complete scopes they touch, and the option-table, numeric, revision and
   command differences. The old source must be the current baseline.
3. Review the cross-cutting changes once: parse-options.c, revision.c, diff.c and the other
   shared files are not part of any one closure, but their behavior reaches many obligations
   (for example Git 2.56 exits 0 instead of 129 on a directly requested `-h`).
4. Replay the native corpora against the new release before any closure moves: run each
   `scripts/*-corpus.mjs` with the new Git first on `PATH` in a scratch worktree and compare the
   fixtures it writes with the checked-in ones. A script that still pins the previous release
   refuses any other `git --version`; for the replay, run it with a build of the new release whose
   reported version is the pinned one (for example `make GIT_VERSION=<pinned>`), and keep the
   checked-in fixture. Such a script moves to `gitBaseline()` when its scopes are re-audited.
   Differences that only reflect a cross-cutting change already reviewed in step 3 (an exit status
   of a help request, a usage line, a `BUG()` line number) do not reopen a scope. Any change in
   acceptance, or in a status that an obligation states, keeps the scope open until it is
   re-audited. A corpus that a re-audit regenerates reads the release it requires from
   `baselines.git` (`gitBaseline()` in `scripts/upstream-baseline.mjs`); a fixture that was only
   replayed keeps the release it was recorded with.
5. Move the baseline in the repository (`--rebaseline`, then the other importers). Update the
   `git` of each closure that steps 2 to 4 leave untouched, and re-audit the scopes the report or
   the replay names; a re-audited closure moves when its re-audit lands, and the others keep the
   previous release. A scope whose functions are all unchanged still needs step 3, but not a new
   enumeration. The source fingerprints of the callback registries (`spec/git-*-callbacks.json`,
   `spec/git-compound-decimals.json`) and of native fixtures that pin sources move too, after the
   functions they cite are compared. Run `node scripts/import-refusal-sites.mjs <new-source>`
   after the closures' `git` fields are updated, and again whenever another closure moves: the
   importer records only the closures that name the release of its source, so a run made before
   the closures move writes a baseline snapshot without their functions.
6. A scope whose closure still names the previous release is partial (`closure-baseline`), and
   the README lists it as audited against that release until its re-audit lands. Its refusal
   sites stay checked against the release it names: run `node scripts/import-refusal-sites.mjs
   <previous-source>` to record `spec/upstream/git-refusal-sites-<previous>.json`, and again
   whenever a closure leaves that release, since its functions then drop out of the file (the
   baseline run of the importer only reads closures that name the baseline, so a function the new
   release removed no longer stops it). `command-coverage.mjs` compares each closure with the
   snapshot of its own release, refuses a closure release without one and a snapshot that no
   closure names, and the upstream-snapshots CI job fetches that release and reproduces the file
   (`verify-upstream.mjs --earlier-git=<source>`). The file goes away with the last such closure.
   A corpus script of such a scope keeps the release it was recorded with instead of
   `gitBaseline()`, so the native corpus check still runs it with that release.
