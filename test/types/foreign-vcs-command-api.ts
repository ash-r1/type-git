import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'archimport', [['-D', 'arbitrary'], { operand: 'archive/branch' }]);
// @ts-expect-error Arch has no implemented -o despite its usage text.
command(git, 'archimport', [['-o', 'branch'], { operand: 'archive/branch' }]);
// @ts-expect-error Arch requires a target.
command(git, 'archimport', []);
command(git, 'cvsimport', [['-M', 'one'], ['-M', 'two'], { operand: 'module' }]);
// @ts-expect-error CVS import accepts at most one module.
command(git, 'cvsimport', [{ operand: 'one' }, { operand: 'two' }]);
command(git, 'cvsexportcommit', [{ operand: 'ignored' }, { operand: 'parent' }, { operand: 'commit' }]);
// @ts-expect-error CVS export requires at least one commit identifier.
command(git, 'cvsexportcommit', []);
command(git, 'cvsserver', [['--export-all'], ['--version']]);
// @ts-expect-error Method selector is not a root directory.
command(git, 'cvsserver', [['--export-all'], { operand: 'server' }]);
command(git, 'cvsserver server', [['--export-all'], { operand: '/root' }]);
// @ts-expect-error Version-less export requires an explicit root.
command(git, 'cvsserver pserver', [['--export-all']]);
