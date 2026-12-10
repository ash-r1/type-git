import type { StrictGit } from '../../src/strict/index.js';
declare const git: StrictGit;
declare const dynamic: string;
declare const branchRef: `refs/heads/${string}`;
// A later --short or --verify after a counted revision changes nothing about the count.
git.command('rev-parse', [['--verify'], { operand: 'HEAD' }, ['--short']]);
git.command('rev-parse', [['--short'], { operand: 'HEAD' }, ['--verify']]);
// @ts-expect-error The first --verify after a revision leaves that revision unverified.
git.command('rev-parse', [{ operand: 'HEAD' }, ['--verify'], { operand: 'side' }]);
// @ts-expect-error A range whose ends resolve is shown, not counted, so nothing is verified.
git.command('rev-parse', [['--verify'], { operand: 'HEAD..side' }]);
// @ts-expect-error A parent shorthand is never a single revision.
git.command('rev-parse', [['--short'], { operand: 'HEAD^@' }]);
git.command('rev-parse', [['--verify'], { operand: 'HEAD:x..y' }]);
git.command('rev-parse', [['--verify'], { operand: dynamic }]);
git.command('rev-parse', [['--verify'], { operand: 'HEAD' }, { operand: 'HEAD..side' }]);
// @ts-expect-error A resolving shorthand clears --default.
git.command('rev-parse', [['--verify'], ['--default', 'HEAD'], { operand: 'HEAD^!' }]);
git.command('rev-parse', [['--verify'], ['--default', 'HEAD']]);
git.command('rev-parse', [['--verify'], ['--no-revs'], ['--default', 'HEAD'], { operand: 'HEAD..side' }]);
// @ts-expect-error A lone "^" never resolves.
git.command('rev-parse', [['--verify'], { operand: '^' }]);
// @ts-expect-error A lone "^" is a bad revision when argv has "--".
git.command('rev-parse', [{ operand: '^' }, ['--']]);
// A --default of "--" resolves when refs/heads/-- exists.
git.command('rev-parse', [['--verify'], ['--default', '--']]);
// @ts-expect-error The "--" separator shows --default and clears it before --verify counts.
git.command('rev-parse', [['--verify'], ['--default', 'HEAD'], ['--']]);
// @ts-expect-error With a revision the separator still shows --default, so two objects are printed.
git.command('rev-parse', [['--verify'], ['--default', 'HEAD'], { operand: 'HEAD' }, ['--']]);
git.command('rev-parse', [['--verify'], ['--no-revs'], ['--default', 'HEAD'], ['--']]);
// "^@" shows nothing for a root commit and then keeps --default.
git.command('rev-parse', [['--verify'], ['--default', 'HEAD'], { operand: 'side^@' }]);
// @ts-expect-error Without --default, "^@" alone verifies nothing.
git.command('rev-parse', [['--verify'], { operand: 'side^@' }]);
// A template word may be a shorthand (refs/heads/main^!), so its count is left to runtime.
git.command('rev-parse', [['--verify'], { operand: 'HEAD' }, { operand: branchRef }]);
// @ts-expect-error Two literal plain revisions are never a single revision.
git.command('rev-parse', [['--verify'], { operand: 'HEAD' }, { operand: 'side' }]);
// @ts-expect-error A lone "^" is a bad revision when a value "--" is in argv.
git.command('rev-parse', [['--revs-only'], { operand: '^' }, ['--default', '--']]);
git.command('rev-parse', [['--verify'], ['--default', '--'], { operand: 'HEAD' }]);
// @ts-expect-error Under --verify a ref selector after --default clears it.
git.command('rev-parse', [['--verify'], ['--default', 'HEAD'], ['--all']]);
git.command('rev-parse', [['--verify'], ['--all'], ['--default', 'HEAD']]);
git.command('rev-parse', [['--verify'], ['--no-revs'], ['--default', 'HEAD'], ['--all']]);
// @ts-expect-error An earlier "--" value still counts as "--" in argv.
git.command('rev-parse', [['--revs-only'], ['-n', '--'], ['-n', '5'], { operand: '' }]);
// @ts-expect-error An empty --prefix names no directory.
git.command('rev-parse', [['--prefix', ''], { operand: '' }]);
git.command('rev-parse', [['--prefix', 'sub/'], { operand: '' }]);
