import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'check-ref-format', [['--help-all']]);
// @ts-expect-error Full usage tuples must be sole words.
command(git, 'check-ref-format', [['--help-all'], { operand: 'ignored' }]);
// @ts-expect-error Full usage does not bypass ordinary options in a multiword call.
command(git, 'check-ref-format', [['--normalize'], ['--help-all']]);
// @ts-expect-error Flag values remain invalid.
command(git, 'check-ref-format', [['--help-all', true]]);
