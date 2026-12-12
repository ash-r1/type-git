import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
declare const dynamic: string;
command(git, 'diff', [['--ws-error-highlight', '']]);
command(git, 'diff', [['--ws-error-highlight', 'new']]);
command(git, 'diff', [['--ws-error-highlight', 'new,']]);
command(git, 'diff', [['--ws-error-highlight', 'new,old,context']]);
command(git, 'diff', [['--ws-error-highlight', 'all,none,new']]);
command(git, 'diff', [['--ws-error-highlight', 'none,none,']]);
command(git, 'diff', [['--ws-error-highlight', dynamic]]);
// @ts-expect-error Tokens are case-sensitive.
command(git, 'diff', [['--ws-error-highlight', 'NEW']]);
// @ts-expect-error Leading empty tokens fail.
command(git, 'diff', [['--ws-error-highlight', ',new']]);
// @ts-expect-error Interior empty tokens fail.
command(git, 'diff', [['--ws-error-highlight', 'new,,old']]);
// @ts-expect-error Only one trailing separator is accepted.
command(git, 'diff', [['--ws-error-highlight', 'new,,']]);
// @ts-expect-error ASCII whitespace is not trimmed.
command(git, 'diff', [['--ws-error-highlight', ' new']]);
// @ts-expect-error Trailing whitespace is not trimmed.
command(git, 'diff', [['--ws-error-highlight', 'new ']]);
// @ts-expect-error Later none cannot repair an earlier unknown token.
command(git, 'diff', [['--ws-error-highlight', 'unknown,none']]);
// @ts-expect-error Unknown tokens after none also fail.
command(git, 'diff', [['--ws-error-highlight', 'none,unknown']]);
// @ts-expect-error Diff full help does not hide a reached invalid callback.
command(git, 'diff', [['-h'], ['--ws-error-highlight', 'NEW']]);
// @ts-expect-error Blame reaches an earlier invalid callback before help.
command(git, 'blame', [['--ws-error-highlight', 'NEW'], ['-h']]);
command(git, 'blame', [['-h'], ['--ws-error-highlight', 'NEW']]);
command(git, 'log', [['--ws-error-highlight', 'NEW'], ['-h']]);
command(git, 'difftool', [['--ws-error-highlight', 'NEW'], ['--tool-help']]);
// @ts-expect-error Clearing tool-help restores the reached callback.
command(git, 'difftool', [['--ws-error-highlight', 'NEW'], ['--tool-help'], ['--no-tool-help']]);
declare const alternative: 'new' | 'NEW';
// @ts-expect-error Every literal value alternative must be valid.
command(git, 'diff', [['--ws-error-highlight', alternative]]);
// @ts-expect-error Required strings do not accept booleans.
command(git, 'diff', [['--ws-error-highlight', true]]);
// @ts-expect-error A later valid occurrence cannot repair an earlier invalid callback.
command(git, 'diff', [['--ws-error-highlight', 'NEW'], ['--ws-error-highlight', 'new']]);
// @ts-expect-error NUL is invalid even after help.
command(git, 'blame', [['-h'], ['--ws-error-highlight', 'new\0']]);
