---
'type-git': patch
---

The convenience API now refuses, at compile time, literal values that Git refuses in every repository and that the runtime already refused before Git runs:

- `commit()` and `commitEx()`: an `author` that contains `>` but is not `Name <email>` with a nonempty name, a `date` Git cannot read (no digit and no date word, as in `'main'`), and a `fixup` with a suboption other than `amend:` or `reword:`.
- `branchCreate()` `name`, `branchRename()` `newName` and `stashBranch()` `branch`: a literal that is not a valid branch name (`git check-ref-format --branch`, `HEAD`, or a leading `-`).
- `switch()`: an empty target, and with `create`, `forceCreate` or `orphan` set to `true`, an invalid branch name.
- `branchList()` `sort`: a key whose field name Git does not know (as in `'date'`).

The error names the reason through the `RefusedLiteral<Reason>` parameter type; it and the checking types (`NewBranchName`, `SwitchTarget`, `CommitLiterals`, `RefSortKey`, ...) are exported. Values typed as `string`, a template literal type with a hole, or a union with such a member (``'HEAD' | `feature/${string}` ``) still compile and are refused at runtime. Code that is generic over the value no longer compiles as written (`<S extends string>(name: S) => branchCreate(repo, name)` is a type error, because TypeScript cannot check a type parameter); it passes the type arguments explicitly, as with `reset()`: `branchCreate<string>(repo, name)`, `switch<string>(repo, name, opts)`, `branchList<string>(repo, { sort })`, and `commit<string, string, string>(repo, opts)` for a generic `author`, `date` and `fixup`.
