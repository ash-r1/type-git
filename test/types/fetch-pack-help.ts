import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'fetch-pack', [['--help-all']]);
// @ts-expect-error Full usage tuples must be sole words.
command(git, 'fetch-pack', [['--help-all'], { operand: 'ignored' }]);
// @ts-expect-error Full usage does not bypass ordinary options in a multiword call.
command(git, 'fetch-pack', [['--quiet'], ['--help-all']]);
// @ts-expect-error Flag values remain invalid.
command(git, 'fetch-pack', [['--help-all', true]]);
