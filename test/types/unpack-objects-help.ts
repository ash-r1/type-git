import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'unpack-objects', [['--help-all']]);
// @ts-expect-error Full usage tuples must be sole words.
command(git, 'unpack-objects', [['--help-all'], { operand: 'ignored' }]);
// @ts-expect-error Full usage does not bypass ordinary options in a multiword call.
command(git, 'unpack-objects', [['-n'], ['--help-all']]);
// @ts-expect-error Flag values remain invalid.
command(git, 'unpack-objects', [['--help-all', true]]);
