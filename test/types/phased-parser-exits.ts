import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
import type { InitialParserPass } from '../../src/commands/initial-parser-pass-types.js';
import type { COMMAND_SPECS } from '../../src/commands/generated.js';
declare const git: GitContext;
declare const dynamic: string;
declare const union: 'short' | 'bad';
declare const symbolic: `--${string}`;
declare const injectedUnion: '-h' | '--decorate=bad';
// Deferred callbacks are never reached, even if they precede the exit.
command(git, 'log', [['--color', 'bad'], ['-h']]);
command(git, 'show', [['--color', 'bad'], ['--help']]);
command(git, 'fast-export', [['--max-count', 'garbage'], ['-h']]);
command(git, 'cherry-pick', [['-h'], ['--empty', 'bad']]);
command(git, 'revert', [['-h'], ['--mainline', 'bad']]);
command(git, 'log', [['--decorate', dynamic], ['-h']]);
command(git, 'log', [['--decorate', undefined], ['-h']]);
command(git, 'log', [['--decorate', '0b1'], ['-h']]);
command(git, 'fast-export', [['--reencode', 'ABORT'], ['-h']]);
command(git, 'log', [['--default', symbolic], ['--decorate', 'bad'], ['-h']]);
// A split value becomes its own word in the initial pass.
command(git, 'log', [['-n', '-h']]);
command(git, 'log', [['--default', '-qh']]);
command(git, 'log', [['-n', '-L'], ['--decorate', 'bad'], ['-h']]);
// @ts-expect-error An initial-pass callback fails before help.
command(git, 'log', [['--decorate', 'bad'], ['-h']]);
// @ts-expect-error True is outside signed-32-bit boolean grammar here.
command(git, 'fast-export', [['--reencode', '2147483648'], ['-h']]);
// @ts-expect-error A known invalid union member remains invalid.
command(git, 'log', [['--decorate', union], ['-h']]);
// @ts-expect-error A possible injected callback failure cannot be dropped from a union.
command(git, 'log', [['--default', injectedUnion], ['-h']]);
// @ts-expect-error This split value is recognized as an initial callback.
command(git, 'log', [['-n', '--decorate=bad'], ['-h']]);
// @ts-expect-error A short cluster typo fails before later help.
command(git, 'log', [['--default', '-no-color'], ['-h']]);
// @ts-expect-error A known NUL remains impossible to serialize.
command(git, 'log', [['--color', 'a\0b'], ['-h']]);
// @ts-expect-error Value shape still applies to ignored options.
command(git, 'log', [['-h'], ['--color', 4]]);
// @ts-expect-error Initial global help dispatch is not an initial-pass command exit.
command(git, 'log', [['--help'], ['--decorate', 'bad']]);

type Check<T extends true> = T;
// The first pass consumes -h as -L's value. Later residual argv rules are a separate audit.
export type ConsumedHelp = Check<InitialParserPass<typeof COMMAND_SPECS.log, [['-G', '-L'], ['-h']]> extends { exited: false } ? true : false>;
export type SplitBoundary = Check<InitialParserPass<typeof COMMAND_SPECS.log, [['--default', '--end-of-options'], ['-h']]> extends { exited: false } ? true : false>;
export type UnionCheck = Check<import('../../src/commands/types.js').CheckedCommandArguments<'log', [['--decorate', 'short' | 'bad'], ['-h']]> extends never ? true : false>;
// The initial help pass suppresses both numeric callbacks before a later overwrite.
command(git, 'log', [['--unified', 'invalid'], ['--unified', 1], ['-h']]);
command(git, 'log', [['--inter-hunk-context', 'invalid'], ['--inter-hunk-context', 1], ['-h']]);
// @ts-expect-error Without help, the invalid decimal callback is reached before its overwrite.
command(git, 'log', [['--unified', 'invalid'], ['--unified', 1]]);
// @ts-expect-error Without help, the invalid native integer handler is reached before its overwrite.
command(git, 'log', [['--inter-hunk-context', 'invalid'], ['--inter-hunk-context', 1]]);
