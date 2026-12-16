import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
import type { GitBooleanCallbackLiteral, GitBooleanCallbackValue, GitBooleanLiteral, GitBooleanValue } from '../../src/constraints/git-boolean-types.js';
type Equal<A, B> = [A] extends [B] ? [B] extends [A] ? true : false : false;
type Check<T extends true> = T;
export type CallbackStateCases = readonly [
  Check<Equal<GitBooleanValue<'0k'>, false>>,
  Check<Equal<GitBooleanValue<'-0x80000000'>, true>>,
  Check<Equal<GitBooleanCallbackValue<'m', 'pull-rebase'>, 'merges'>>,
  Check<Equal<GitBooleanCallbackValue<'i', 'pull-rebase'>, 'interactive'>>,
  Check<Equal<GitBooleanCallbackValue<'only-is-on-demand', 'push-recurse', 'only'>, 'on-demand'>>,
  Check<Equal<GitBooleanCallbackValue<'only-is-on-demand', 'push-recurse', 'only' | false>, 'on-demand' | false>>,
  Check<Equal<GitBooleanCallbackValue<'only-is-on-demand', 'push-recurse', undefined>, undefined>>,
  Check<Equal<GitBooleanCallbackLiteral<'true' | 'false', 'push-recurse'>, false>>,
  Check<Equal<GitBooleanLiteral<'false' | '2147483648'>, false>>,
  Check<Equal<GitBooleanCallbackLiteral<`${number}`, 'push-recurse'>, true>>,
  Check<Equal<GitBooleanCallbackLiteral<`if-${string}`, 'push-signed'>, true>>,
  Check<Equal<GitBooleanCallbackLiteral<string, 'fetch-recurse'>, true>>,
  Check<Equal<GitBooleanLiteral<undefined>, false>>,
];
declare const git: GitContext;
declare const dynamic: string;
command(git, 'push', [['--recurse-submodules', '0k'], ['-h']]);
command(git, 'push', [['--recurse-submodules', 'only'], ['--recurse-submodules', 'only-is-on-demand'], ['-h']]);
command(git, 'push', [['--signed', undefined], ['-h']]);
command(git, 'fetch', [['--recurse-submodules', undefined], ['-h']]);
command(git, 'pull', [['--rebase', 'm'], ['-h']]);
command(git, 'checkout', [['--recurse-submodules', dynamic], ['-h']]);
command(git, 'push', [['-h'], ['--recurse-submodules', 'true']]);
// @ts-expect-error A truthy numeric value is invalid for the push recursion callback.
command(git, 'push', [['--recurse-submodules', '1k'], ['-h']]);
// @ts-expect-error Boolean configuration integers have signed 32-bit bounds.
command(git, 'fetch', [['--recurse-submodules', '2147483648'], ['-h']]);
// @ts-expect-error The callback uses ASCII matching, not Unicode case folding.
command(git, 'push', [['--signed', 'if-asKed'], ['-h']]);
// @ts-expect-error Numeric-looking junk is not a boolean or a pull rebase mode.
command(git, 'pull', [['--rebase', '1junk'], ['-h']]);
// @ts-expect-error Known invalid members of a literal union must not be erased.
command(git, 'push', [['--recurse-submodules', '' as 'true' | 'false'], ['-h']]);

command(git, 'fetch', [['--porcelain'], ['--recurse-submodules', '0k']]);
command(git, 'fetch', [['--porcelain'], ['--recurse-submodules', dynamic]]);
// @ts-expect-error Normalize a valid nonzero integer before checking recursion conflicts.
command(git, 'fetch', [['--porcelain'], ['--recurse-submodules', '1k']]);
