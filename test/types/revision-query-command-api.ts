import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'shortlog', [['--group', 'AUTHOR'], ['-w', '76,6,9'], { operand: 'HEAD' }]);
command(git, 'show-branch', [['--merge-base'], ['--independent']]);
command(git, 'show-branch', [['--list'], ['--no-more'], ['--merge-base']]);
// @ts-expect-error Extra listing and merge-base conflict.
command(git, 'show-branch', [['--list'], ['--merge-base']]);
// @ts-expect-error Reflog accepts only one explicit branch.
command(git, 'show-branch', [['--reflog'], { operand: 'one' }, { operand: 'two' }]);
command(git, 'pull', [['--rebase', 'merges'], ['--dry-run'], { operand: '.' }]);
command(git, 'pull', [['--squash'], ['--commit'], ['--dry-run'], { operand: '.' }]);
// @ts-expect-error Fetch --all excludes an explicit repository.
command(git, 'pull', [['--all'], { operand: '.' }]);
// @ts-expect-error Depth and unshallow cannot be combined by fetch.
command(git, 'pull', [['--depth', '1'], ['--unshallow']]);
command(git, 'rev-parse', [['--git-path', 'objects']]);
command(git, 'rev-parse', [['--verify'], ['--default', 'HEAD']]);
// @ts-expect-error Path-format is a case-sensitive native enum.
command(git, 'rev-parse', [['--path-format', 'ABSOLUTE']]);
// @ts-expect-error Object-format display rejects unknown modes immediately.
command(git, 'rev-parse', [['--show-object-format', 'bad']]);
command(git, 'rev-parse --parseopt', [['--'], { operand: '-f' }]);
// @ts-expect-error Parseopt requires its separator even with no arguments.
command(git, 'rev-parse --parseopt', []);
command(git, 'rev-parse --sq-quote', [{ operand: '--help' }]);
command(git, 'pickaxe', [{ operand: 'tracked' }]);
command(git, 'whatchanged', [['--i-still-use-this']]);
// Older selected Git permits this without opt-in; newer Git returns its deprecation diagnostic.
command(git, 'whatchanged', []);
// @ts-expect-error Group names use case-sensitive trailer/format prefixes.
command(git, 'shortlog', [['--group', 'TRAILER:Reviewed-by']]);
// @ts-expect-error Mode names are case-sensitive even though booleans are not.
command(git, 'pull', [['--rebase', 'MERGES']]);

declare const opaqueGroup: string & { readonly groupBrand: unique symbol };
declare const opaqueRebase: string & { readonly rebaseBrand: unique symbol };
command(git, 'shortlog', [['--group', opaqueGroup], { operand: 'HEAD' }]);
command(git, 'pull', [['--rebase', opaqueRebase]]);
