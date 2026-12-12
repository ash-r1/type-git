import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'repack', [['--max-pack-size', 'invalid'], ['-h']]);
command(git, 'repack', [['-h'], ['--max-pack-size', 'invalid']]);
import type { CheckedCommandArguments, GitCommandArgument } from '../../src/commands/types.js';
type Check<T extends true> = T;
type Accepted<A extends readonly GitCommandArgument<'repack'>[], P extends 'immediate'|'deferred'> = [CheckedCommandArguments<'repack',A,{repackMaxPackSize:P}>] extends [never] ? false : true;
export type RepackProfileCases = readonly [
  Check<Accepted<[['--max-pack-size','invalid'],['-h']],'deferred'>>,
  Check<Accepted<[['--max-pack-size','invalid'],['-h']],'immediate'> extends false ? true:false>,
  Check<Accepted<[['-h'],['--max-pack-size','invalid']],'immediate'>>,
  Check<Accepted<[['--max-pack-size','invalid'|'1k'],['--help-all']],'deferred'>>,
  Check<Accepted<[['--max-pack-size','invalid'|'1k'],['--help-all']],'immediate'> extends false ? true:false>
];
command(git, 'repack', [['--help-all'], ['--max-pack-size', 'invalid']]);
command(git, 'repack', [['--git-completion-helper']]);
// @ts-expect-error Without a real help exit the deferred alternative cannot hide a bad value.
command(git, 'repack', [['--max-pack-size', 'invalid']]);
// @ts-expect-error An end marker prevents a later help-looking word from being an exit.
command(git, 'repack', [['--max-pack-size', 'invalid'], '--', {operand:'-h'}]);
// @ts-expect-error A timing alternative cannot permit NUL in a value.
command(git, 'repack', [['--max-pack-size', 'bad\0value'], ['-h']]);
// @ts-expect-error A timing alternative cannot permit a boolean integer representation.
command(git, 'repack', [['--max-pack-size', true], ['-h']]);
// @ts-expect-error A deferred numeric value cannot hide a different malformed callback.
command(git, 'repack', [['--max-pack-size', 'invalid'], ['--geometric', 'invalid'], ['-h']]);
declare const invalidOtherFlag: '--max-pack-size' | '--filter';
// @ts-expect-error Every flag alternative must pass the same complete parser walk.
command(git, 'repack', [[invalidOtherFlag, 'invalid'], ['-h']]);
declare const oldStringFlag: '--max-pack-size' | '--window';
command(git, 'repack', [[oldStringFlag, 'invalid'], ['-h']]);
export type RepackFlagUnionCases = readonly [
  Check<Accepted<[[typeof oldStringFlag,'invalid'],['-h']],'immediate'> extends false ? true:false>,
  Check<Accepted<[[typeof oldStringFlag,'invalid'],['-h']],'deferred'>>
];
