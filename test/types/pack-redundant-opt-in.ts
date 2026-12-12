import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'pack-redundant', [['--all']]);
command(git, 'pack-redundant', [['--all'], ['--verbose']]);
command(git, 'pack-redundant', [['--all'], ['--i-still-use-this']]);
command(git, 'pack-redundant', [{ operand: '.git/objects/pack/pack-a.pack' }, { operand: '.git/objects/pack/pack-b.pack' }]);
command(git, 'pack-redundant', [['--all'], { operand: 'ignored' }]);
// @ts-expect-error Source-independent pack/all arity remains enforced.
command(git, 'pack-redundant', []);
// @ts-expect-error Opt-in alone supplies neither all mode nor pack filenames.
command(git, 'pack-redundant', [['--i-still-use-this']]);
// @ts-expect-error Flags still take no value.
command(git, 'pack-redundant', [['--all', true]]);
declare const packRedundantMaybeAll: '--all' | '--verbose';
// @ts-expect-error Every union arm still needs all mode or a pack operand.
command(git, 'pack-redundant', [[packRedundantMaybeAll]]);
