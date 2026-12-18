import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
declare const word: string;
// setup_revisions dies when --no-walk and --graph are both in effect; only an uninteresting
// revision clears no_walk while the words are read.
// @ts-expect-error A positive revision keeps --no-walk.
command(git, 'log', [['--no-walk'], ['--graph'], { operand: 'HEAD' }]);
// @ts-expect-error A path keeps --no-walk too.
command(git, 'rev-list', [
  ['--no-walk'],
  ['--graph'],
  { operand: 'HEAD' },
  ['--'],
  { operand: 'f' },
]);
// @ts-expect-error show starts with --no-walk.
command(git, 'show', [['--graph'], { operand: 'HEAD' }]);
// @ts-expect-error diff-index reads the same revision options.
command(git, 'diff-index', [['--no-walk'], ['--graph'], { operand: 'HEAD' }]);
command(git, 'log', [['--no-walk'], ['--graph'], { operand: '^HEAD' }]);
command(git, 'log', [['--no-walk'], ['--graph'], { operand: 'HEAD~1..HEAD' }]);
command(git, 'log', [['--no-walk'], ['--graph'], { operand: 'HEAD^!' }]);
command(git, 'log', [['--no-walk'], ['--graph'], ['--not'], { operand: 'HEAD' }]);
command(git, 'log', [['--no-walk'], ['--graph'], ['-1'], { operand: 'HEAD' }]);
command(git, 'show', [['--graph'], ['--do-walk'], { operand: 'HEAD' }]);
// A broad word may be uninteresting, so it is checked at runtime.
command(git, 'log', [['--no-walk'], ['--graph'], { operand: word }]);
command(git, 'log', [['--no-walk'], ['--graph'], ['-n', '1'], { operand: 'HEAD' }]);
// A pending-object option is left to Git.
command(git, 'log', [['--no-walk'], ['--graph'], ['--all'], { operand: 'HEAD' }]);
// @ts-expect-error A count before --no-walk does not clear it.
command(git, 'log', [['-1'], ['--no-walk'], ['--graph'], { operand: 'HEAD' }]);
// Each --not flips the words after it, so an even number leaves them interesting.
// @ts-expect-error Two --not words cancel.
command(git, 'log', [['--no-walk'], ['--graph'], ['--not'], ['--not'], { operand: 'HEAD' }]);
// @ts-expect-error A --not after the words changes nothing.
command(git, 'log', [['--no-walk'], ['--graph'], { operand: 'HEAD' }, ['--not']]);
command(git, 'log', [['--no-walk'], ['--graph'], ['--not'], { operand: 'HEAD' }, ['--not']]);
// shortlog and blame apply counts before --no-walk, so a count does not clear it.
// @ts-expect-error The count is applied first.
command(git, 'shortlog', [['--no-walk'], ['--graph'], ['-1'], { operand: 'HEAD' }]);
command(git, 'shortlog', [['--no-walk'], ['--graph'], ['--do-walk'], { operand: 'HEAD' }]);
// cherry-pick and revert start with --no-walk like show.
// @ts-expect-error A positive revision keeps it.
command(git, 'cherry-pick', [['--graph'], { operand: 'HEAD' }]);
command(git, 'cherry-pick', [['--graph'], ['-1'], { operand: 'HEAD' }]);
command(git, 'revert', [['--graph'], { operand: 'HEAD~1..HEAD' }]);
// A union token may be --not, so the rule is left to the runtime.
declare const maybeNot: ['--not'] | ['--all'];
command(git, 'log', [['--no-walk'], ['--graph'], maybeNot, { operand: 'HEAD' }]);
