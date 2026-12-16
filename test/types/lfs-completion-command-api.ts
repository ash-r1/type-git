import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'lfs __complete', [{ operand: '' }]);
command(git, 'lfs __completeNoDesc', [{ operand: 'fetch' }, { operand: '--recent' }, { operand: '' }]);
command(git, 'lfs __complete', [{ operand: '--help' }]);
// @ts-expect-error The native helper requires at least one literal word.
command(git, 'lfs __complete', []);
// @ts-expect-error Flag parsing is disabled; pass --help as a literal completion input.
command(git, 'lfs __completeNoDesc', [['--help']]);
// @ts-expect-error There is no helper end-of-options marker.
command(git, 'lfs __complete', [['--'], { operand: '' }]);
