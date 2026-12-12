import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'merge-ours', [['--help-all']]);
command(git, 'merge-ours', [['--help-all'], { operand: 'ignored' }]);
command(git, 'merge-ours', [{ operand: '--git-completion-helper' }]);
command(git, 'merge-ours', [{ operand: 'base' }, { operand: '--' }, { operand: 'HEAD' }, { operand: 'remote' }]);
// @ts-expect-error There is no parse-options separator; use a tagged literal.
command(git, 'merge-ours', [['--']]);
// @ts-expect-error Flag shape is retained even for a help-looking word.
command(git, 'merge-ours', [['--help-all', true]]);
// @ts-expect-error NUL is never an argv byte.
command(git, 'merge-ours', [['--help-all'], { operand: '\0' }]);
// @ts-expect-error No parse-options completion shortcut is modeled for merge-ours.
command(git, 'merge-ours', [['--git-completion-helper']]);
