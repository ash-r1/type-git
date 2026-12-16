import type { StrictGit } from '../../src/strict/index.js';
declare const git: StrictGit;
declare const word: string;
// setup_revisions dies when --no-walk and --graph are both in effect; only an uninteresting
// revision clears no_walk while the words are read.
// @ts-expect-error A positive revision keeps --no-walk.
git.command('log', [['--no-walk'], ['--graph'], { operand: 'HEAD' }]);
// @ts-expect-error A path keeps --no-walk too.
git.command('rev-list', [
  ['--no-walk'],
  ['--graph'],
  { operand: 'HEAD' },
  ['--'],
  { operand: 'f' },
]);
// @ts-expect-error show starts with --no-walk.
git.command('show', [['--graph'], { operand: 'HEAD' }]);
// @ts-expect-error diff-index reads the same revision options.
git.command('diff-index', [['--no-walk'], ['--graph'], { operand: 'HEAD' }]);
git.command('log', [['--no-walk'], ['--graph'], { operand: '^HEAD' }]);
git.command('log', [['--no-walk'], ['--graph'], { operand: 'HEAD~1..HEAD' }]);
git.command('log', [['--no-walk'], ['--graph'], { operand: 'HEAD^!' }]);
git.command('log', [['--no-walk'], ['--graph'], ['--not'], { operand: 'HEAD' }]);
git.command('log', [['--no-walk'], ['--graph'], ['-1'], { operand: 'HEAD' }]);
git.command('show', [['--graph'], ['--do-walk'], { operand: 'HEAD' }]);
// A broad word may be uninteresting, so it is checked at runtime.
git.command('log', [['--no-walk'], ['--graph'], { operand: word }]);
git.command('log', [['--no-walk'], ['--graph'], ['-n', '1'], { operand: 'HEAD' }]);
// A pending-object option is left to Git.
git.command('log', [['--no-walk'], ['--graph'], ['--all'], { operand: 'HEAD' }]);
// @ts-expect-error A count before --no-walk does not clear it.
git.command('log', [['-1'], ['--no-walk'], ['--graph'], { operand: 'HEAD' }]);
// Each --not flips the words after it, so an even number leaves them interesting.
// @ts-expect-error Two --not words cancel.
git.command('log', [['--no-walk'], ['--graph'], ['--not'], ['--not'], { operand: 'HEAD' }]);
// @ts-expect-error A --not after the words changes nothing.
git.command('log', [['--no-walk'], ['--graph'], { operand: 'HEAD' }, ['--not']]);
git.command('log', [['--no-walk'], ['--graph'], ['--not'], { operand: 'HEAD' }, ['--not']]);
// shortlog and blame apply counts before --no-walk, so a count does not clear it.
// @ts-expect-error The count is applied first.
git.command('shortlog', [['--no-walk'], ['--graph'], ['-1'], { operand: 'HEAD' }]);
git.command('shortlog', [['--no-walk'], ['--graph'], ['--do-walk'], { operand: 'HEAD' }]);
// cherry-pick and revert start with --no-walk like show.
// @ts-expect-error A positive revision keeps it.
git.command('cherry-pick', [['--graph'], { operand: 'HEAD' }]);
git.command('cherry-pick', [['--graph'], ['-1'], { operand: 'HEAD' }]);
git.command('revert', [['--graph'], { operand: 'HEAD~1..HEAD' }]);
// A union token may be --not, so the rule is left to the runtime.
declare const maybeNot: ['--not'] | ['--all'];
git.command('log', [['--no-walk'], ['--graph'], maybeNot, { operand: 'HEAD' }]);
