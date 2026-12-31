/**
 * CommitPathStates writes out the commit rules marked `typedByOptionType`. Its states must be the
 * ones the generic expansion of those rules gives; `pnpm typecheck:tests` checks the assertions.
 */
import { describe, expect, it } from 'vitest';
import type { OptionalUndefined } from '../core/option-rules.js';
import type { CommitDryRunOpts, CommitOpts, CommitPathStates } from '../core/repo.js';
import type { commitConstraints, commitDryRunConstraints } from './commands/commit.js';
import type { Constrained } from './types.js';

type Rule = (typeof commitConstraints)[number];
type Untyped<R> = { [K in keyof R as K extends 'typedByOptionType' ? never : K]: R[K] };
type Marked<Id extends string> = Untyped<Extract<Rule, { id: Id }>>;
type PathRules = [
  Marked<'commit.include-only-all'>,
  Marked<'commit.all-pathspec-file'>,
  Marked<'commit.include-paths'>,
  Marked<'commit.paths'>,
  Marked<'commit.pathspecFileNul-pathspecFromFile'>,
];
type PathFields = OptionalUndefined<{
  include?: boolean;
  only?: boolean;
  all?: boolean;
  paths?: string[];
  pathspecFromFile?: string;
  pathspecFileNul?: boolean;
}>;
type Expanded = Constrained<PathFields, PathRules>;
type Written = PathFields & CommitPathStates;
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type MarkedIds = Extract<Rule, { typedByOptionType: true }>['id'];

// Every combination of representative values (undefined stands for a key left out): a literal
// list, an empty one, a list typed string[], a literal file, an empty one, a file typed string,
// and the wide types a variable has (boolean, string[] | undefined, string | undefined), which a
// union of states may refuse although each of their values is accepted. Each value is wrapped in a
// tuple so that the combinations are not spread over the members of the wide types.
type Flag = [undefined] | [false] | [true] | [boolean];
type PathsValue = [undefined] | [[]] | [[string]] | [string[]] | [string[] | undefined];
type FileValue = [undefined] | [''] | ['f'] | [string] | [string | undefined];
type Disagrees<C> = [C] extends [Expanded]
  ? [C] extends [Written]
    ? never
    : C
  : [C] extends [Written]
    ? C
    : never;
type Mismatches<
  I extends [unknown] = Flag,
  O extends [unknown] = Flag,
  A extends [unknown] = Flag,
  P extends [unknown] = PathsValue,
  F extends [unknown] = FileValue,
  N extends [unknown] = Flag,
> = I extends unknown
  ? O extends unknown
    ? A extends unknown
      ? P extends unknown
        ? F extends unknown
          ? N extends unknown
            ? Disagrees<{
                include: I[0];
                only: O[0];
                all: A[0];
                paths: P[0];
                pathspecFromFile: F[0];
                pathspecFileNul: N[0];
              }>
            : never
          : never
        : never
      : never
    : never
  : never;

// The written union accepts exactly the states the expanded rules accept.
const same: [Mismatches] extends [never] ? true : false = true;
// commitDryRun() has the same path rules, so CommitDryRunOpts uses the same written union.
type DryRule = (typeof commitDryRunConstraints)[number];
type DryMarked<Id extends string> = Untyped<Extract<DryRule, { id: Id }>>;
type DryExpanded = Constrained<
  PathFields,
  [
    DryMarked<'commitDryRun.include-only-all'>,
    DryMarked<'commitDryRun.all-pathspec-file'>,
    DryMarked<'commitDryRun.include-paths'>,
    DryMarked<'commitDryRun.paths'>,
    DryMarked<'commitDryRun.pathspecFileNul-pathspecFromFile'>,
  ]
>;
const sameDry: Same<DryExpanded, Expanded> = true;
const dryMarked: Same<
  Extract<DryRule, { typedByOptionType: true }>['id'],
  | 'commitDryRun.include-only-all'
  | 'commitDryRun.all-pathspec-file'
  | 'commitDryRun.include-paths'
  | 'commitDryRun.paths'
  | 'commitDryRun.pathspecFileNul-pathspecFromFile'
> = true;
// @ts-expect-error -- include needs paths or a pathspec file
const dryNoPaths: CommitDryRunOpts = { include: true };
const dryAccepted: CommitDryRunOpts = { include: true, paths: ['a'], untrackedFiles: 'no' };
// Exactly the five path rules are marked.
const marked: Same<
  MarkedIds,
  | 'commit.include-only-all'
  | 'commit.all-pathspec-file'
  | 'commit.include-paths'
  | 'commit.paths'
  | 'commit.pathspecFileNul-pathspecFromFile'
> = true;

const someFile: string = 'list.txt';
const somePaths: string[] = ['a'];
const someFlag: boolean = Date.now() > 0;
const accepted: CommitOpts[] = [
  { message: 'm', paths: ['a'] },
  { message: 'm', include: true, paths: ['a'] },
  { message: 'm', only: true, paths: ['a'] },
  { message: 'm', include: true, pathspecFromFile: someFile, pathspecFileNul: true },
  { message: 'm', paths: somePaths },
  { message: 'm', all: true },
  { message: 'm', paths: ['a'], pathspecFromFile: '' },
  { message: 'm', all: someFlag, amend: someFlag },
  { message: 'm', include: someFlag, paths: ['a'] },
];
// @ts-expect-error -- include needs paths or a pathspec file
const noPaths: CommitOpts = { message: 'm', include: true };
// @ts-expect-error -- paths with all
const pathsAll: CommitOpts = { message: 'm', all: true, paths: ['a'] };
// @ts-expect-error -- paths with a nonempty pathspec file
const pathsFile: CommitOpts = { message: 'm', paths: ['a'], pathspecFromFile: someFile };
// @ts-expect-error -- a NUL file without a pathspec file
const nulOnly: CommitOpts = { message: 'm', pathspecFileNul: true };
// @ts-expect-error -- include with only
const includeOnly: CommitOpts = { message: 'm', include: true, only: true, paths: ['a'] };
// @ts-expect-error -- all with a pathspec file
const allFile: CommitOpts = { message: 'm', all: true, pathspecFromFile: someFile };

describe('CommitPathStates', () => {
  it('is checked by the type checker', () => {
    expect([same, marked, sameDry, dryMarked, accepted.length]).toEqual([
      true,
      true,
      true,
      true,
      9,
    ]);
    void [noPaths, pathsAll, pathsFile, nulOnly, includeOnly, allFile, dryNoPaths, dryAccepted];
  });
});
