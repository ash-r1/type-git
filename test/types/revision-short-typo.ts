import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';

declare const git: GitContext;

// A leading unknown short still runs native Git's single-dash long typo check.
// @ts-expect-error -follow requires two dashes even before a completion exit.
command(git, 'log', [{ operand: '-follow' }, { operand: '--git-completion-helper' }]);
// @ts-expect-error The typo check also applies without a later exit.
command(git, 'log', [{ operand: '-follow' }, { operand: 'HEAD' }]);
// A short unknown word that is too short or matches no long name is deferred to the exit.
command(git, 'log', [{ operand: '-fo' }, { operand: '--git-completion-helper' }]);
command(git, 'log', [{ operand: '-xyzzy' }, { operand: '--git-completion-helper' }]);
// Known short clusters keep their existing typo handling.
command(git, 'log', [{ operand: '-p' }, { operand: '--git-completion-helper' }]);
