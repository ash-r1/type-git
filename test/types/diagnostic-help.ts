import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;

command(git, 'bugreport', [['-h'], ['--diagnose', 'invalid']]);
command(git, 'diagnose', [['-h'], ['--mode', 'invalid']]);
command(git, 'bugreport', [['--help-all'], ['--diagnose', 'invalid']]);
command(git, 'diagnose', [['--help-all'], ['--mode', 'invalid']]);
command(git, 'bugreport', [['--help-all'], ['--type-git-ignored-tail']]);
command(git, 'diagnose', [['--help-all'], ['--type-git-ignored-tail']]);
command(git, 'bugreport', [['--git-completion-helper']]);
command(git, 'diagnose', [['--git-completion-helper-all']]);
// @ts-expect-error A reached callback fails before later help.
command(git, 'bugreport', [['--diagnose', 'invalid'], ['-h']]);
// @ts-expect-error A reached callback fails before later help.
command(git, 'diagnose', [['--mode', 'invalid'], ['--help-all']]);
// @ts-expect-error Repeated valid values cannot repair an earlier callback error.
command(git, 'diagnose', [['--mode', 'invalid'], ['--mode', 'stats'], ['-h']]);
// @ts-expect-error A multiword completion helper is an unknown option before help.
command(git, 'bugreport', [['--git-completion-helper'], ['-h']]);
// @ts-expect-error A multiword completion helper is an unknown option before help.
command(git, 'diagnose', [['--git-completion-helper-all'], ['-h']]);
// @ts-expect-error A preceding unknown option cannot be hidden by later help.
command(git, 'bugreport', [['--type-git-unknown-prefix'], ['-h']]);
// @ts-expect-error Help never bypasses argv NUL boundaries.
command(git, 'diagnose', [['-h'], ['--mode', '\0']]);
// @ts-expect-error A missing declared value remains an invalid public tuple shape.
command(git, 'diagnose', [['-h'], ['--mode']]);
