import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
declare const dynamic: string;
declare const opaqueColumn: string & { readonly opaqueColumn: unique symbol };

declare const symbolic: `row,${string}`;
declare const unsafeColumn: 'never' | 'always';
declare const unsafeUntracked: 'all' | 'bad';
// @ts-expect-error A bare --contains takes the next word (-h) as its commit, so it is no help request.
command(git, 'branch', [['--contains'], ['-h'], ['--color', 'never']]);
command(git, 'branch', [['--contains']]);
command(git, 'branch', [['--track'], ['-h']]);
command(git, 'tag', [['--column', 'never,row'], ['-n', '0']]);
command(git, 'tag', [['--column', 'row,always'], ['-n', '-1']]);
command(git, 'tag', [['--column', 'auto'], ['-n', '0']]);
command(git, 'tag', [['--column', dynamic], ['-n', '0']]);
command(git, 'tag', [['--column', opaqueColumn], ['-n', '0']]);
command(git, 'tag', [['--column', symbolic], ['-n', '0']]);
command(git, 'status', [['--untracked-files', 'Yes']]);
command(git, 'status', [['--untracked-files', '0x10']]);
command(git, 'status', [['--untracked-files', 'bad'], ['-h']]);
command(git, 'status', [['--untracked-files', dynamic], ['--ignored', 'matching']]);
command(git, 'commit', [['--dry-run'], ['--untracked-files', '-1']]);
command(git, 'commit', [['--cleanup', 'bad'], ['-h']]);
// @ts-expect-error LASTARG_DEFAULT consumes -h as an object name before the invalid color callback.
command(git, 'branch', [['--contains'], ['-h'], ['--color', 'bad']]);
// @ts-expect-error A reached object callback cannot resolve an empty name.
command(git, 'tag', [['--contains', ''], ['-h']]);
// @ts-expect-error Explicit column enable conflicts with requested message lines.
command(git, 'tag', [['--column', 'row'], ['-n', '0']]);
// @ts-expect-error A union containing an invalid final column state is unsafe.
command(git, 'tag', [['--column', unsafeColumn], ['-n', '0']]);
// @ts-expect-error Column grammar is evaluated immediately, before later help.
command(git, 'status', [['--column', 'row\tnever'], ['-h']]);
// @ts-expect-error False-valued Git configuration integers suppress untracked files.
command(git, 'status', [['--ignored', 'matching'], ['--untracked-files', '-0']]);
// @ts-expect-error Untracked mode is checked after parsing when help does not exit.
command(git, 'status', [['--untracked-files', 'bad']]);
// @ts-expect-error A union with an invalid mode cannot bypass the final scalar check.
command(git, 'status', [['--untracked-files', unsafeUntracked]]);
// @ts-expect-error Cleanup validation still runs for dry-run.
command(git, 'commit', [['--dry-run'], ['--cleanup', 'bad']]);

// Every literal alternative remains valid when final checks are preempted or overwritten.
command(git, 'tag', [['--column', unsafeColumn], ['-n', '0'], ['-h']]);
command(git, 'tag', [['--column', unsafeColumn], ['--no-column'], ['-n', '0']]);
// @ts-expect-error Opaque column text cannot hide a known unrepresentable argv word.
command(git, 'tag', [['--column', opaqueColumn], { operand: 'bad\0word' }]);
