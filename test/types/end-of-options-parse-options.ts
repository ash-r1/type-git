import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;

// parse_options stops at --end-of-options, so a later dash word is an operand.
command(git, 'show-ref', [['--end-of-options']]);
command(git, 'show-ref', [['--end-of-options'], { operand: '-x' }]);
command(git, 'remote remove', [['--end-of-options'], { operand: '-x' }]);
command(git, 'for-each-ref', [['--end-of-options']]);
command(git, 'cat-file', [['-t'], ['--end-of-options'], { operand: 'HEAD' }]);
// @ts-expect-error An option after the marker is an operand word in Git; spell it as one.
command(git, 'show-ref', [['--end-of-options'], ['--heads']]);
// @ts-expect-error A later -- is an operand word there, spelled { operand: '--' }.
command(git, 'show-ref', [['--end-of-options'], ['--']]);
// @ts-expect-error mailsplit has its own argument loop and refuses the marker.
command(git, 'mailsplit', [['--end-of-options']]);
