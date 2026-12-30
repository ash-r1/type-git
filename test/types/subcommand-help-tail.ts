import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;

// parse_options exits at a reached -h or --help, so Git never reads a later unknown option.
command(git, 'remote remove', [['--help'], ['--bogus']]);
command(git, 'remote remove', [['--help'], ['--end-of-options']]);
command(git, 'stash store', [['--help'], ['--end-of-options']]);
command(git, 'commit', [['-h'], ['--bogus']]);
command(git, 'notes list', [['-h'], ['-x']]);
// @ts-expect-error An unknown option before help is still refused.
command(git, 'remote remove', [['--bogus'], ['--help']]);
// @ts-expect-error A known option keeps its tuple shape after help.
command(git, 'commit', [['-h'], ['--message']]);
