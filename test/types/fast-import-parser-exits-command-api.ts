import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;

command(git, 'fast-import', [['-h'], ['--signed-tags', 'bad']]);
command(git, 'fast-import', [['--quiet'], ['--help'], ['--signed-commits', 'bad']]);
command(git, 'fast-import', [['-h'], ['--date-format', 'bad']]);
command(git, 'fast-import', [['-h'], ['--depth', 8192]]);
command(git, 'fast-import', [['-h'], ['--active-branches', -1]]);
command(git, 'fast-import', [['-h'], ['--active-branches', 9007199254740992]]);
command(git, 'fast-import', [['-h'], ['--active-branches', Number.POSITIVE_INFINITY]]);
command(git, 'fast-import', [['-h'], ['--cat-blob-fd', 2147483648]]);
command(git, 'fast-import', [['-h'], { operand: '--unknown' }, { operand: 'unused' }]);
command(git, 'fast-import', [['-h'], ['--signed-tags', null as unknown as 'bad' | 'verbatim']]);
// @ts-expect-error A reached signing callback fails before the help word.
command(git, 'fast-import', [['--signed-tags', 'bad'], ['-h']]);
// @ts-expect-error Every reached enum value must be valid.
command(git, 'fast-import', [['--signed-tags', null as unknown as 'bad' | 'verbatim'], ['-h']]);
// @ts-expect-error The reached date-format callback remains constrained.
command(git, 'fast-import', [['--date-format', 'bad'], ['-h']]);
// @ts-expect-error The reached depth callback enforces MAX_DEPTH.
command(git, 'fast-import', [['--depth', 8192], ['-h']]);
// @ts-expect-error A reached file descriptor callback remains bounded.
command(git, 'fast-import', [['--cat-blob-fd', 2147483648], ['-h']]);
// @ts-expect-error A help word after -- is a literal operand.
command(git, 'fast-import', [['--'], { operand: '-h' }]);
// @ts-expect-error Ignored tail values still must be representable in argv.
command(git, 'fast-import', [['-h'], ['--signed-tags', 'bad\0']]);
// @ts-expect-error Ignored tail operands still must be representable in argv.
command(git, 'fast-import', [['-h'], { operand: 'bad\0' }]);

command(git, 'fast-import', [['--help-all'], ['--signed-tags', 'bad']]);

command(git, 'fast-import', [['-h'], ['--active-branches', Number.NaN]]);
command(git, 'fast-import', [['-h'], ['--active-branches', 1.5]]);
command(git, 'fast-import', [['-h'], ['--max-pack-size', '9007199254740992']]);
command(git, 'fast-import', [['-h'], ['--big-file-threshold', '1.5']]);
