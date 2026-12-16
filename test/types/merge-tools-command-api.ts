import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'merge-recursive', [['--ours'], ['--theirs'], ['--'], { operand: 'HEAD' }, { operand: 'other' }]);
command(git, 'merge-subtree', [['--'], { operand: 'HEAD' }, { operand: 'other' }]);
// @ts-expect-error Heads must follow a separator.
command(git, 'merge-recursive', [{ operand: 'HEAD' }, { operand: 'other' }]);
// @ts-expect-error Only two heads.
command(git, 'merge-recursive-theirs', [['--'], { operand: 'HEAD' }, { operand: 'other' }, { operand: 'third' }]);
command(git, 'merge-index', [['-o'], { operand: 'true' }]);
// @ts-expect-error The native entrypoint requires two words.
command(git, 'merge-index', [{ operand: 'true' }]);
command(git, 'difftool', [['--extcmd', 'true'], ['--no-prompt']]);
// @ts-expect-error Explicit GUI and tool selections conflict.
command(git, 'difftool', [['--gui'], ['--tool', 'vimdiff']]);
// @ts-expect-error A final empty external command is invalid.
command(git, 'difftool', [['--extcmd', '']]);
command(git, 'difftool', [['--tool-help'], ['--gui'], ['--tool', 'unused'], ['--diff-algorithm', 'unknown']]);
command(git, 'mergetool', [['--gui'], ['--tool', 'unused']]);
command(git, 'request-pull', [{ operand: 'HEAD~1' }, ['-p'], { operand: 'repo' }, { operand: 'HEAD' }, { operand: 'ignored' }]);
// @ts-expect-error A start and URL are required.
command(git, 'request-pull', [{ operand: 'HEAD' }]);

command(git, 'merge-recursive', [['--help']]);
command(git, 'merge-recursive', [['--help'], ['--']]);
// @ts-expect-error Later --help is not global dispatch in the manual merge parser.
command(git, 'merge-recursive', [['--ours'], ['--help']]);

command(git, 'merge-recursive-ours', [['--help']]);
command(git, 'merge-recursive-ours', [['--help'], ['--']]);
// @ts-expect-error Later --help is not global dispatch in the manual merge parser.
command(git, 'merge-recursive-ours', [['--ours'], ['--help']]);

command(git, 'merge-recursive-theirs', [['--help']]);
command(git, 'merge-recursive-theirs', [['--help'], ['--']]);
// @ts-expect-error Later --help is not global dispatch in the manual merge parser.
command(git, 'merge-recursive-theirs', [['--ours'], ['--help']]);

command(git, 'merge-subtree', [['--help']]);
command(git, 'merge-subtree', [['--help'], ['--']]);
// @ts-expect-error Later --help is not global dispatch in the manual merge parser.
command(git, 'merge-subtree', [['--ours'], ['--help']]);

declare const chooseHelp: boolean;
const helpVariants = chooseHelp ? [['--help']] as const : [['--help'], ['--']] as const;
command(git, 'merge-recursive', helpVariants);

command(git, 'merge-recursive', [['-h']]);
// @ts-expect-error Native short/all help requires the sole argument.
command(git, 'merge-recursive', [['-h'], ['--']]);
// @ts-expect-error Native short/all help requires the sole argument.
command(git, 'merge-recursive', [['--ours'], ['-h']]);
command(git, 'merge-recursive', [['--help-all']]);
// @ts-expect-error Native short/all help requires the sole argument.
command(git, 'merge-recursive', [['--help-all'], ['--']]);
// @ts-expect-error Native short/all help requires the sole argument.
command(git, 'merge-recursive', [['--ours'], ['--help-all']]);
command(git, 'merge-recursive-ours', [['-h']]);
// @ts-expect-error Native short/all help requires the sole argument.
command(git, 'merge-recursive-ours', [['-h'], ['--']]);
// @ts-expect-error Native short/all help requires the sole argument.
command(git, 'merge-recursive-ours', [['--ours'], ['-h']]);
command(git, 'merge-recursive-ours', [['--help-all']]);
// @ts-expect-error Native short/all help requires the sole argument.
command(git, 'merge-recursive-ours', [['--help-all'], ['--']]);
// @ts-expect-error Native short/all help requires the sole argument.
command(git, 'merge-recursive-ours', [['--ours'], ['--help-all']]);
command(git, 'merge-recursive-theirs', [['-h']]);
// @ts-expect-error Native short/all help requires the sole argument.
command(git, 'merge-recursive-theirs', [['-h'], ['--']]);
// @ts-expect-error Native short/all help requires the sole argument.
command(git, 'merge-recursive-theirs', [['--ours'], ['-h']]);
command(git, 'merge-recursive-theirs', [['--help-all']]);
// @ts-expect-error Native short/all help requires the sole argument.
command(git, 'merge-recursive-theirs', [['--help-all'], ['--']]);
// @ts-expect-error Native short/all help requires the sole argument.
command(git, 'merge-recursive-theirs', [['--ours'], ['--help-all']]);
command(git, 'merge-subtree', [['-h']]);
// @ts-expect-error Native short/all help requires the sole argument.
command(git, 'merge-subtree', [['-h'], ['--']]);
// @ts-expect-error Native short/all help requires the sole argument.
command(git, 'merge-subtree', [['--ours'], ['-h']]);
command(git, 'merge-subtree', [['--help-all']]);
// @ts-expect-error Native short/all help requires the sole argument.
command(git, 'merge-subtree', [['--help-all'], ['--']]);
// @ts-expect-error Native short/all help requires the sole argument.
command(git, 'merge-subtree', [['--ours'], ['--help-all']]);
// @ts-expect-error The required URL must not be empty.
command(git, 'request-pull', [{ operand: 'HEAD' }, { operand: '' }]);
declare const dynamicUrl: string;
command(git, 'request-pull', [{ operand: 'HEAD' }, { operand: dynamicUrl }]);
command(git, 'difftool', [['-S', '--tool-help'], { operand: 'HEAD' }, { operand: 'HEAD' }]);
command(git, 'difftool', [['--no-index'], { operand: 'left' }, { operand: 'right' }, ['--'], { operand: '*.ts' }]);
command(git, 'difftool', [['-G', '--tool-help'], { operand: 'HEAD' }, { operand: 'HEAD' }]);

// Older Git accepts an empty callback; the selected runtime may reject it.
command(git, 'difftool', [['-S', ''], { operand: 'HEAD' }, { operand: 'HEAD' }]);
// Older Git accepts an empty callback; the selected runtime may reject it.
command(git, 'difftool', [['-S', ''], ['-S', 'one']]);
command(git, 'difftool', [['-S', ''], ['--tool-help'], { operand: 'HEAD' }]);
command(git, 'difftool', [['--tool-help'], ['-S', '']]);
// Older Git accepts an empty callback; the selected runtime may reject it.
command(git, 'difftool', [['-G', ''], { operand: 'HEAD' }, { operand: 'HEAD' }]);
// Older Git accepts an empty callback; the selected runtime may reject it.
command(git, 'difftool', [['-G', ''], ['-G', 'one']]);
command(git, 'difftool', [['-G', ''], ['--tool-help'], { operand: 'HEAD' }]);
command(git, 'difftool', [['--tool-help'], ['-G', '']]);
// Older Git accepts an empty callback; the selected runtime may reject it.
command(git, 'difftool', [['--tool-help'], ['--no-tool-help'], ['-S', '']]);
declare const dynamicPattern: string;
command(git, 'difftool', [['-S', dynamicPattern]]);
declare const maybeEmptyPattern: '' | 'one';
// Older Git accepts an empty callback; the selected runtime may reject it.
command(git, 'difftool', [['-G', maybeEmptyPattern]]);

const mixedEmptyPatternModes = chooseHelp ? [['-S', ''], ['--tool-help']] as const : [['-S', '']] as const;
// Older Git accepts an empty callback; the selected runtime may reject it.
command(git, 'difftool', mixedEmptyPatternModes);
const validEmptyPatternHelpModes = chooseHelp ? [['-S', ''], ['--tool-help']] as const : [['--tool-help'], ['-G', '']] as const;
command(git, 'difftool', validEmptyPatternHelpModes);
