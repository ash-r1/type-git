---
'type-git': patch
---

`NonEmptyOperand<T>` (the `diff` and `reset` target) now uses the same check as the other
arguments that refuse a literal `''`. A literal `''`, or a union of literals holding it, is still a
type error; `reset` and `diff` with options now name the reason ("Git rejects an empty revision").
A caller generic over the target (`<S extends string>(s: S) => reset(repo, s)`) compiles without
naming the type argument for `reset`, `hasDiff` and a worktree `diff`, and relies on the runtime
check, as a plain `string` does.

As a type, `NonEmptyOperand<''>` is now `RefusedLiteral<...>` instead of `never`, and
`NonEmptyOperand<'a' | ''>` no longer narrows to `'a'`.
