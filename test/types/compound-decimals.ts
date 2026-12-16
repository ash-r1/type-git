import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
import type { CompoundDecimalLiteral } from '../../src/constraints/compound-decimal-types.js';
import type { GitDecimalValue } from '../../src/constraints/git-decimal-types.js';
import type { COMPOUND_DECIMALS } from '../../src/constraints/compound-decimals.generated.js';
type Check<T extends true> = T;
type Equal<A, B> = [A] extends [B] ? [B] extends [A] ? true : false : false;
export type CompoundCases = readonly [
  Check<Equal<GitDecimalValue<'-18446744073709551540', typeof COMPOUND_DECIMALS['shortlog-wrap']['decimal']>, 76>>,
  Check<Equal<GitDecimalValue<'18446744073709551616', typeof COMPOUND_DECIMALS['show-branch-reflog']['decimal']>, -1>>,
  Check<Equal<CompoundDecimalLiteral<`76,${number},9`, 'shortlog-wrap'>, true>>,
  Check<Equal<CompoundDecimalLiteral<`76,${number},77`, 'shortlog-wrap'>, false>>,
  Check<Equal<CompoundDecimalLiteral<'76' | '76\n', 'shortlog-wrap'>, false>>,
  Check<Equal<CompoundDecimalLiteral<string, 'shortlog-wrap'>, true>>,
  Check<Equal<CompoundDecimalLiteral<`1,${string}`, 'show-branch-reflog'>, true>>,
];
declare const git: GitContext;
declare const dynamic: string;
command(git, 'shortlog', [['-w', '-18446744073709551540'], ['-h']]);
command(git, 'shortlog', [['-w', '0,2147483647,2147483647'], ['-h']]);
command(git, 'shortlog', [['-w', undefined], ['-h']]);
command(git, 'shortlog', [['-w', dynamic], ['-h']]);
command(git, 'shortlog', [['-h'], ['-w', '76\n']]);
command(git, 'shortlog', [['-h'], ['--color', 'invalid']]);
command(git, 'show-branch', [['--reflog', '1,date\n'], ['-h']]);
// @ts-expect-error An unsigned-long overflow saturates before the INT_MAX range check.
command(git, 'shortlog', [['-w', '-18446744073709551616'], ['-h']]);
// @ts-expect-error A trailing newline is not a consumed numeric character.
command(git, 'shortlog', [['-w', '76\n'], ['-h']]);
// @ts-expect-error Width must exceed both nonzero indentations.
command(git, 'shortlog', [['-w', '9,0,9'], ['-h']]);
// @ts-expect-error There are only three tuple fields.
command(git, 'shortlog', [['-w', '76,6,9,'], ['-h']]);
// @ts-expect-error Reflog's opaque tail starts only after the comma.
command(git, 'show-branch', [['--reflog', '1\n'], ['-h']]);
// @ts-expect-error shortlog's delegated color callback is reached before help.
command(git, 'shortlog', [['--color', 'invalid'], ['-h']]);
