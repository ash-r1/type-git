/**
 * Compile-time checks of literal argument values for the convenience API.
 *
 * Each type returns its argument unchanged, or `RefusedLiteral` when the argument is a string literal (or
 * a union of them) that Git refuses in every repository. A value whose type is not a finite set
 * of literals (`string`, a branded string, a template literal type with a hole) is returned
 * unchanged: the runtime check refuses it before Git runs.
 *
 * A caller generic over the value (`<S extends string>(s: S)`) cannot be checked. The empty-value
 * checks (`NonEmptyLiteral` and the types built on it) accept it like a plain `string`; the others
 * need the type argument named, as in `branchCreate<string>(repo, name)`.
 */
import type { CommitAuthorLiteral, CommitDateLiteral } from '../constraints/commit-ident-types.js';
import type { RefSortKeyLiteral } from '../constraints/ref-format-types.js';
import type { BranchNameLiteral } from '../constraints/refname-types.js';
import type { StringCallbackLiteral } from '../constraints/string-callback-types.js';
import type { TrackStartPointLiteral } from '../constraints/types.js';

declare const refusedLiteral: unique symbol;

/**
 * The parameter type in place of a literal that Git refuses in every repository. No string literal
 * has this type, so the call is a type error that names `Reason`.
 */
export type RefusedLiteral<Reason extends string> = string & { readonly [refusedLiteral]: Reason };

/**
 * Whether `T` is a finite union of string literals, the only values these types check. Each member
 * is tested on its own, so a union with one non-finite member (``'HEAD' | `feature/${string}` ``) is
 * not a literal.
 */
type IsLiteral<T> = [T] extends [never]
  ? false
  : [T] extends [string]
    ? true extends IsNonFinite<T>
      ? false
      : true
    : false;

/** For each member of `T`, whether it is not a literal (`string`, a branded string, a template hole). */
type IsNonFinite<T> = T extends unknown ? ({} extends Record<T & string, 1> ? true : false) : never;

/** `T`, or `RefusedLiteral<Reason>` when `T` is a literal and `Valid` (computed from it) is not `true`. */
type Checked<T, Valid, Reason extends string> = IsLiteral<T> extends true
  ? [Valid] extends [true]
    ? T
    : RefusedLiteral<Reason>
  : T;

/**
 * `T`, or `RefusedLiteral<Reason>` when `T` is the literal `''` (or a union of literals holding it):
 * for an argument Git refuses when it is empty. A `string` variable is not checked.
 */
export type NonEmptyLiteral<T, Reason extends string> = Checked<
  T,
  '' extends T ? false : true,
  Reason
>;

/** A revision argument: Git rejects an empty revision in every repository. */
export type NonEmptyRevision<T> = NonEmptyLiteral<T, 'Git rejects an empty revision'>;

/** An existing branch name: Git finds no branch with an empty name. */
export type ExistingBranchName<T> = NonEmptyLiteral<T, 'Git finds no branch with an empty name'>;

/**
 * Whether `T` is `true` itself (not `boolean` and not possibly undefined). Without
 * `strictNullChecks`, `undefined` (a flag left out) is assignable to `true` and an explicit
 * `undefined` is inferred as `any`, so there the flag must also be neither wider than `true` nor
 * `any`; with the setting the first test decides alone.
 */
type IsTrue<T> = [T] extends [true]
  ? undefined extends true
    ? 0 extends 1 & T
      ? false
      : [true] extends [T]
        ? true
        : false
    : true
  : false;

/**
 * A new branch name: `T`, or `RefusedLiteral` when Git refuses the literal in every repository (`git
 * check-ref-format --branch`, `HEAD`, or a leading `-`), as `branchCreate`, `branchRename`,
 * `branchCopy`, `stashBranch` and `switch` with `create`, `forceCreate` or `orphan` do at runtime.
 */
export type NewBranchName<T extends string> = Checked<
  T,
  BranchNameLiteral<T>,
  'Git refuses this branch name (git check-ref-format --branch)'
>;

/**
 * Whether `T` is exactly `'no'`. Without `strictNullChecks` `undefined` is assignable to `'no'`,
 * so a flag left out is checked as `IsTrue` does.
 */
type IsNo<T> = [T] extends ['no']
  ? 0 extends 1 & T
    ? false
    : ['no'] extends [T]
      ? true
      : false
  : false;

/** Whether `T` is known not to be `true` (only `false` or `undefined`). */
type IsInactive<T> = [T] extends [false | undefined] ? true : false;

/**
 * A `switch` target: a new branch name when `create`, `forceCreate` or `orphan` is `true`; with
 * `track` set to `true` and the other three known to be unset, a start point that names the new
 * branch after its first `/` (as in `origin/topic`); and otherwise any nonempty word.
 */
export type SwitchTarget<
  T extends string,
  Create,
  ForceCreate,
  Orphan,
  Track = undefined,
> = true extends IsTrue<Create> | IsTrue<ForceCreate> | IsTrue<Orphan>
  ? NewBranchName<T>
  : [
        true extends IsTrue<Track> | IsNo<Track> ? true : false,
        IsInactive<Create | ForceCreate | Orphan>,
      ] extends [true, true]
    ? Checked<
        T,
        TrackStartPointLiteral<T>,
        "with track alone, Git names the new branch after the target's first '/' (missing branch name)"
      >
    : Checked<T, T extends '' ? false : true, 'Git refuses an empty switch target'>;

/**
 * A `commit` author: `T`, or `RefusedLiteral` when the literal contains `>` but is not `Name <email>` with a
 * nonempty name, which Git refuses (`malformed --author parameter`, `empty ident name`).
 */
export type CommitAuthor<T> = Checked<
  Exclude<T, undefined>,
  CommitAuthorLiteral<Exclude<T, undefined>>,
  "an author with '>' must be 'Name <email>' with a nonempty name"
>;

/**
 * A `commit` fixup: `T`, or `RefusedLiteral` when the literal is empty or starts with letters and a
 * colon that are not `amend:` or `reword:`, which Git refuses as an unknown option.
 */
export type CommitFixup<T> = Checked<
  Exclude<T, undefined>,
  '' extends Exclude<T, undefined>
    ? false
    : StringCallbackLiteral<Exclude<T, undefined>, 'commit-fixup'>,
  'Git rejects an empty fixup commit; the only fixup suboptions are amend: and reword:'
>;

/**
 * A `commit` date: `T`, or `RefusedLiteral` when the literal has no digit and no date word Git knows (such
 * as `main`), which Git refuses (`invalid date format`).
 */
export type CommitDate<T> = Checked<
  Exclude<T, undefined>,
  CommitDateLiteral<Exclude<T, undefined>>,
  'Git cannot read this date (invalid date format)'
>;

/** The `commit` and `commitEx` options whose literal values are checked. */
export type CommitLiterals<Author, DateValue, Fixup> = {
  author?: CommitAuthor<Author> | undefined;
  // A Date is matched on its own, so that it adds no candidate for the literal check.
  date?: CommitDate<DateValue> | Date | undefined;
  fixup?: CommitFixup<Fixup> | undefined;
};

/**
 * A ref-filter sort key: `T`, or `RefusedLiteral` when the literal names no field Git knows (`unknown
 * field name`). The field's argument (after `:`) is checked at runtime.
 */
export type RefSortKey<T> = Checked<
  Exclude<T, undefined>,
  RefSortKeyLiteral<Exclude<T, undefined>>,
  'Git knows no sort field of this name (unknown field name)'
>;
