import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'prune', [['-h']]);
command(git, 'prune', [['--help-all']]);
command(git, 'prune', [['--git-completion-helper']]);
command(git, 'prune', [['--git-completion-helper-all']]);
command(git, 'prune', [['--help-all'], ['--git-completion-helper']]);
command(git, 'prune', [['--dry-run'], ['--help']]);
command(git, 'prune', [['--help-all'], ['--expire', 'not-a-date']]);
// Natural-language expiry remains native-delegated; this can fail before help.
command(git, 'prune', [['--expire', 'not-a-date'], ['--help-all']]);
// @ts-expect-error Reached multiword completion is an unknown native option.
command(git, 'prune', [['--git-completion-helper'], ['--help-all']]);
// @ts-expect-error A helper after another option is still multiword.
command(git, 'prune', [['--dry-run'], ['--git-completion-helper']]);
// @ts-expect-error Help cannot permit embedded NUL in argv.
command(git, 'prune', [['--help-all'], ['--expire', '\0']]);
// @ts-expect-error Help flags are always value-less.
command(git, 'prune', [['--help-all'], ['-h', true]]);
