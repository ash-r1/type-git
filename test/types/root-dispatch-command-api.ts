import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'bundle', [{ operand: 'verify' }, { operand: '--quiet' }, { operand: 'file.bundle' }]);
command(git, 'commit-graph', [{ operand: 'verify' }]);
command(git, 'commit-graph verify', [['--object-dir', '.git/objects']]);
// @ts-expect-error Git 2.98 no longer reads --object-dir before the commit-graph operation.
command(git, 'commit-graph', [['--object-dir', '.git/objects'], { operand: 'verify' }]);
command(git, 'multi-pack-index', [['--no-progress'], { operand: 'verify' }]);
command(git, 'history', [{ operand: 'reword' }, { operand: '--dry-run' }, { operand: 'HEAD' }]);
command(git, 'hook', [{ operand: 'run' }, { operand: '--ignore-missing' }, { operand: 'pre-commit' }]);
command(git, 'maintenance', [{ operand: 'run' }]);
command(git, 'refs', [{ operand: 'verify' }]);
command(git, 'repo', [{ operand: 'info' }]);
// @ts-expect-error Bundle requires an operation.
command(git, 'bundle', []);
// @ts-expect-error The dispatcher does not accept unknown operations.
command(git, 'refs', [{ operand: 'unknown' }]);
// @ts-expect-error Subcommand flags must follow the operation as delegated words.
command(git, 'bundle', [['--quiet'], { operand: 'verify' }, { operand: 'file.bundle' }]);
// @ts-expect-error Parsed parent options cannot follow the operation.
command(git, 'commit-graph', [{ operand: 'verify' }, ['--object-dir', '.git/objects']]);

command(git, 'bundle', [{ operand: 'verify' }, { operand: '--' }, { operand: 'file.bundle' }]);
// @ts-expect-error Native root dispatch cannot select an operation after a parsed separator.
command(git, 'bundle', [['--'], { operand: 'verify' }]);
// @ts-expect-error Native root dispatch cannot select an operation after a parsed separator.
command(git, 'commit-graph', [['--'], { operand: 'verify' }]);
// @ts-expect-error Native root dispatch cannot select an operation after a parsed separator.
command(git, 'history', [['--'], { operand: 'reword' }]);
// @ts-expect-error Native root dispatch cannot select an operation after a parsed separator.
command(git, 'hook', [['--'], { operand: 'run' }]);
// @ts-expect-error Native root dispatch cannot select an operation after a parsed separator.
command(git, 'maintenance', [['--'], { operand: 'run' }]);
// @ts-expect-error Native root dispatch cannot select an operation after a parsed separator.
command(git, 'multi-pack-index', [['--'], { operand: 'verify' }]);
// @ts-expect-error Native root dispatch cannot select an operation after a parsed separator.
command(git, 'refs', [['--'], { operand: 'verify' }]);
// @ts-expect-error Native root dispatch cannot select an operation after a parsed separator.
command(git, 'repo', [['--'], { operand: 'info' }]);
