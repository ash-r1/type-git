import type { StrictGit } from '../../src/strict/index.js';
declare const git: StrictGit;
// @ts-expect-error setup_revisions refuses an empty revision word.
git.command('log', [{ operand: '' }]);
// @ts-expect-error parse_pathspec refuses an empty pathspec after "--".
git.command('log', [{ operand: 'HEAD' }, ['--'], { operand: '' }]);
// An earlier --ignore-missing skips the empty word.
git.command('log', [['--ignore-missing'], { operand: '' }]);
git.command('log', [['--ignore-missing'], { operand: '' }, ['--ignore-missing']]);
// @ts-expect-error A later --ignore-missing does not reach back to the empty word.
git.command('log', [{ operand: '' }, ['--ignore-missing']]);
// @ts-expect-error --ignore-missing never skips an empty pathspec.
git.command('log', [['--ignore-missing'], ['--'], { operand: '' }]);
// @ts-expect-error setup_revisions refuses an empty revision word.
git.command('show', [{ operand: '' }]);
git.command('show', [['--ignore-missing'], { operand: '' }]);
// @ts-expect-error A later --ignore-missing does not reach back to the empty word.
git.command('diff-tree', [{ operand: '' }, ['--ignore-missing'], { operand: 'HEAD' }]);
git.command('diff-tree', [{ operand: 'HEAD' }, ['--ignore-missing'], { operand: '' }]);
// @ts-expect-error parse_pathspec refuses an empty pathspec after "--".
git.command('diff-tree', [{ operand: 'HEAD' }, ['--'], { operand: '' }]);
// shortlog parses every option before the revision words.
git.command('shortlog', [{ operand: '' }, ['--ignore-missing']]);
// @ts-expect-error setup_revisions refuses an empty revision word.
git.command('shortlog', [{ operand: '' }]);
// @ts-expect-error parse_pathspec refuses an empty pathspec after "--".
git.command('whatchanged', [['--i-still-use-this'], ['--'], { operand: '' }]);
// @ts-expect-error A lone "^" negates an empty revision.
git.command('log', [{ operand: '^' }]);
git.command('log', [['--ignore-missing'], { operand: '^' }]);
// @ts-expect-error A later --ignore-missing does not reach back to a lone "^".
git.command('diff-tree', [{ operand: '^' }, ['--ignore-missing'], { operand: 'HEAD' }]);
// After "--" a lone "^" is an ordinary pathspec.
git.command('log', [{ operand: 'HEAD' }, ['--'], { operand: '^' }]);
// @ts-expect-error An object name that starts with "^" or "~" never resolves after a leading "^".
git.command('log', [{ operand: '^^HEAD' }]);
// @ts-expect-error With "--", a "~" object name is a bad revision.
git.command('show', [{ operand: '~1' }, ['--']]);
// Without "--" Git tries "~1" as a path, which depends on the work tree.
git.command('show', [{ operand: '~1' }]);
// "^@" and "^!" can name refs, so Git decides them.
git.command('log', [{ operand: '^@' }]);
git.command('log', [{ operand: '^!' }]);
git.command('shortlog', [['--ignore-missing'], { operand: '^~' }]);
// Without "--", a word after a path is a path, so only the first word is a sure revision.
git.command('log', [{ operand: 'f' }, { operand: '^' }]);
git.command('log', [{ operand: 'f' }, { operand: '^^HEAD' }]);
// @ts-expect-error With "--", every earlier word is a revision.
git.command('log', [{ operand: 'f' }, { operand: '^' }, ['--']]);
// @ts-expect-error A lone "^" first, before a later --ignore-missing.
git.command('log', [{ operand: '^' }, ['--ignore-missing']]);
// @ts-expect-error A first word that starts with "^" and never resolves, before a later --ignore-missing.
git.command('log', [{ operand: '^^' }, ['--ignore-missing']]);
// @ts-expect-error The same word, with a repeated later --ignore-missing.
git.command('show', [{ operand: '^~1' }, ['--ignore-missing'], ['--ignore-missing']]);
// @ts-expect-error With "--" every earlier word is a revision; "~1" never resolves.
git.command('log', [{ operand: 'HEAD' }, { operand: '~1' }, ['--ignore-missing'], ['--']]);
// @ts-expect-error With "--", ":" never resolves either.
git.command('diff-tree', [{ operand: ':' }, ['--ignore-missing'], ['--']]);
// @ts-expect-error whatchanged reads its words in the same order.
git.command('whatchanged', [['--i-still-use-this'], { operand: '^:' }, ['--ignore-missing']]);
// An earlier --ignore-missing skips them.
git.command('log', [['--ignore-missing'], { operand: '^^' }]);
git.command('log', [{ operand: 'HEAD' }, ['--ignore-missing'], { operand: '~1' }, ['--']]);
// @ts-expect-error Without "--" "~1" starts the paths, so a later option word is refused.
git.command('log', [{ operand: 'HEAD' }, { operand: '~1' }, ['--ignore-missing']]);
// @ts-expect-error The same for a first word.
git.command('log', [{ operand: '~1' }, ['--ignore-missing']]);
// Without "--" and without a later option, "~1" may be a path, so it stays with Git.
git.command('log', [{ operand: '~1' }]);
// shortlog parses every option before the revision words.
git.command('shortlog', [{ operand: '^^' }, ['--ignore-missing']]);
git.command('shortlog', [{ operand: '~1' }, ['--ignore-missing'], ['--']]);
// A runtime word stays a runtime check.
declare const word: string;
git.command('log', [{ operand: word }, ['--ignore-missing'], ['--']]);
// @ts-expect-error Without "--", an option word that setup_revisions reads after "~1" is refused.
git.command('log', [{ operand: '~1' }, ['--stat']]);
// @ts-expect-error The same for a numeric count.
git.command('log', [{ operand: 'HEAD' }, { operand: '~1' }, ['-5']]);
// @ts-expect-error diff-tree hands every option to setup_revisions.
git.command('diff-tree', [{ operand: ':' }, ['-p']]);
// @ts-expect-error shortlog leaves the pseudo revision arguments to setup_revisions.
git.command('shortlog', [{ operand: '~1' }, ['--all']]);
// The first option pass of log reads --decorate before setup_revisions.
git.command('log', [{ operand: '~1' }, ['--decorate']]);
// An option before the word, an earlier --ignore-missing, or shortlog's own options are fine.
git.command('log', [['--stat'], { operand: '~1' }]);
git.command('log', [['--ignore-missing'], { operand: '~1' }, ['--stat']]);
git.command('shortlog', [{ operand: '~1' }, ['--all'], ['--ignore-missing']]);
git.command('shortlog', [{ operand: '~1' }, ['--stat']]);
git.command('log', [{ operand: word }, ['--stat']]);
