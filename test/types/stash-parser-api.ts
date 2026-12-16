import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
declare const dynamic: string;
declare const branch: '--quiet' | '--quiet=1';
command(git, 'stash push', [['--unified', '-2'], ['-h']]);
command(git, 'stash save', [['--patch'], ['--include-untracked'], ['--help']]);
command(git, 'stash apply', [{ operand: '--label-o=ours' }, ['-h']]);
command(git, 'stash pop', [{ operand: '-qh' }]);
command(git, 'stash drop', [{ operand: '--n' }, ['-h']]);
command(git, 'stash store', [{ operand: '--unknown' }, ['-h']]);
command(git, 'stash store', [['--'], { operand: '-h' }]);
command(git, 'stash clear', [['-h'], { operand: '-unknown' }]);
command(git, 'stash push', [{ operand: dynamic }]);
command(git, 'stash save', [['--'], ['--unified', 'bad']]);
command(git, 'stash', [{ operand: 'push' }, ['--unified', '-2'], ['-h']]);
// Older parent parsing reaches help before the newer child integer callback.
command(git, 'stash push', [['--unified', 'bad'], ['-h']]);
// The older parent help exit precedes child abbreviation resolution.
command(git, 'stash apply', [{ operand: '--label=ours' }, ['-h']]);
// The older parent help exit also precedes child flag-value errors.
command(git, 'stash drop', [{ operand: '--n=1' }, ['-h']]);
// Both raw alternatives reach the older parent help exit.
command(git, 'stash pop', [{ operand: branch }, ['-h']]);
// Older parent help precedes clear arity checks.
command(git, 'stash clear', [{ operand: 'file' }, ['-h']]);
// Older parent help also precedes unknown child options.
command(git, 'stash apply', [{ operand: '--unknown' }, ['-h']]);
// @ts-expect-error Known NUL bytes remain unrepresentable even after help.
command(git, 'stash drop', [['-h'], { operand: 'x\0y' }]);

// Unpinned source context preserves the older native help outcome.
command(git, 'stash push', [['--unified', '2147483648'], ['-h']]);
command(git, 'stash save', [['--inter-hunk-context', '2147483648'], ['-h']]);

import type { CheckedCommandArguments } from '../../src/commands/types.js';
type Assert<T extends true> = T;
type ClearHelp = readonly [{ readonly operand: 'file' }, readonly ['-h']];
export type LegacyParentClearHelp = Assert<[CheckedCommandArguments<'stash clear', ClearHelp>] extends [never] ? false : true>;
export type ModernParentClearError = Assert<[CheckedCommandArguments<'stash clear', ClearHelp, { stashParent: 'modern' }>] extends [never] ? true : false>;
type BadIntegerHelp = readonly [readonly ['--unified', 'bad'], readonly ['-h']];
export type LegacyParentIntegerHelp = Assert<[CheckedCommandArguments<'stash push', BadIntegerHelp>] extends [never] ? false : true>;
export type ModernParentIntegerError = Assert<[CheckedCommandArguments<'stash push', BadIntegerHelp, { stashParent: 'modern' }>] extends [never] ? true : false>;

// Assumed push stops on the first path; later option-shaped words are literal paths.
command(git, 'stash', [['--patch'], { operand: 'file' }, ['--unified', 'bad']]);
command(git, 'stash', [['--'], ['--unified', 'bad']]);
command(git, 'stash', [['--']]);
command(git, 'stash', [['--unified', '-2'], ['-h']]);
command(git, 'stash', [{ operand: '-qh' }]);
// @ts-expect-error A later separator does not retroactively enable assumed push paths.
command(git, 'stash', [{ operand: 'file' }, ['--'], ['-h']]);
// Older parent scanning reaches help before assumed-push operand processing.
command(git, 'stash', [{ operand: 'file' }, ['-h']]);
// Older parent scanning reaches help before the child integer callback.
command(git, 'stash', [['--unified', 'bad'], ['-h']]);
// Older empty parent parsing reaches help before modern subcommand-name typo checks.
command(git, 'stash', [{ operand: '-push' }, ['-h']]);
