import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
import type { RawResult } from '../../src/index.js';
import type { GitCommandArgument } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'diff --no-index', [['--help-all']]);
command(git, 'diff --no-index', [['--name-only'], ['--help-all'], ['--unknown-tail', 'kept']]);
command(git, 'diff --no-index', [{ operand: 'first-path' }, ['--help-all'], ['--word-diff', 'invalid']]);
command(git, 'diff --no-index', [['--help'], ['--unknown-tail']]);
command(git, 'diff --no-index', [['-h'], ['--unknown-tail']]);
command(git, 'diff --no-index', [['--help-all'], { operand: '--ignored' }]);
command(git, 'diff --no-index', [{ operand: 'left' }, { operand: 'right' }]);
command(git, 'diff --no-index', [['--'], { operand: '--help-all' }, { operand: 'right' }]);
declare const noIndexDefiniteHelp: '--help-all' | '--help';
command(git, 'diff --no-index', [[noIndexDefiniteHelp], ['--unknown-tail']]);
declare const noIndexRawTail: readonly (readonly ['--unknown-tail', string])[];
command(git, 'diff --no-index', [['--help-all'], ...noIndexRawTail]);
const noIndexUsageBytes: Promise<RawResult<Uint8Array>> = command(git, 'diff --no-index', [['--help-all'], ['--unknown-tail']], { stdout: 'bytes' });
void noIndexUsageBytes;
// @ts-expect-error Ordinary comparison still requires two paths.
command(git, 'diff --no-index', [{ operand: 'left' }]);
// @ts-expect-error Unknown words before the exit remain errors.
command(git, 'diff --no-index', [['--unknown-before'], ['--help-all']]);
// @ts-expect-error Invalid earlier callbacks still run.
command(git, 'diff --no-index', [['--word-diff', 'invalid'], ['--help-all']]);
// @ts-expect-error Ordinary dynamic values remain narrow, without broad parser-exit unions.
export const noIndexInvalidDynamicWordDiff: readonly GitCommandArgument<'diff --no-index'>[] = [['--word-diff', 'invalid']];
export const noIndexDynamicWordDiff: readonly GitCommandArgument<'diff --no-index'>[] = [['--word-diff', 'porcelain']];
// A possible non-help first word cannot prove an exit.
declare const noIndexMaybeArgs: readonly [readonly ['--help-all' | '--name-only'], readonly ['--unknown-tail']];
// @ts-expect-error An unknown tail is not ordinary option vocabulary.
command(git, 'diff --no-index', noIndexMaybeArgs);
// @ts-expect-error Separator prevents later words from selecting help.
command(git, 'diff --no-index', [['--'], ['--help-all'], ['--unknown-tail']]);
// @ts-expect-error Unknown-tail values must have an explicit string representation.
command(git, 'diff --no-index', [['--help-all'], ['--unknown-tail', 42]]);
// @ts-expect-error Known flag shapes are retained after exit.
command(git, 'diff --no-index', [['--help-all'], ['--quiet', 'bad']]);
// @ts-expect-error NUL is invalid even in ignored words.
command(git, 'diff --no-index', [['--help-all'], ['--unknown-tail', '\0']]);
// @ts-expect-error No ignored-word vocabulary on unrelated commands.
command(git, 'diff-files', [['--help-all'], ['--unknown-tail']]);

declare const noIndexNodeClient: GitContext;
command(noIndexNodeClient, 'diff --no-index', [['--help-all'], ['--unknown-tail']]);
