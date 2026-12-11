import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'unpack-file', [['-h']]);
command(git, 'unpack-file', [['--help-all']]);
command(git, 'unpack-file', [{ operand: 'missing-blob' }]);
command(git, 'unpack-file', [{ operand: '--' }]);
// @ts-expect-error Canonical help flags must be the sole command word.
command(git, 'unpack-file', [['--help-all'], { operand: 'missing-blob' }]);
// @ts-expect-error The short help flag also cannot accompany another word.
command(git, 'unpack-file', [['-h'], { operand: 'missing-blob' }]);
// @ts-expect-error A call without a sole usage shortcut still requires a blob.
command(git, 'unpack-file', []);
// @ts-expect-error A multiword help flag does not bypass final operand arity.
command(git, 'unpack-file', [['--help-all'], { operand: 'one' }, { operand: 'two' }]);
// @ts-expect-error This handwritten parser has no separator option tuple.
command(git, 'unpack-file', [['--']]);
// @ts-expect-error This handwritten parser has no completion shortcut.
command(git, 'unpack-file', [['--git-completion-helper']]);
// @ts-expect-error Flag shape remains enforced.
command(git, 'unpack-file', [['-h', true]]);
// @ts-expect-error NUL is never an argv byte.
command(git, 'unpack-file', [['-h'], { operand: '\0' }]);
declare const unpackFileSoleHelp: '-h' | '--help-all';
// @ts-expect-error Every help flag union arm must remain sole-word-only.
command(git, 'unpack-file', [[unpackFileSoleHelp], { operand: 'missing-blob' }]);
