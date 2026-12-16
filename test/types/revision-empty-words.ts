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
// @ts-expect-error A range with a side that never resolves is refused the same way.
git.command('log', [{ operand: 'HEAD..~1' }, ['--stat']]);
// A range whose sides may resolve is not.
git.command('log', [{ operand: 'HEAD..HEAD' }, ['--stat']]);
// @ts-expect-error A bare "^" is a bad revision, also before a later option.
git.command('log', [{ operand: 'HEAD' }, { operand: '^' }, ['--oneline']]);
git.command('log', [['--ignore-missing'], { operand: 'HEAD' }, { operand: '^' }, ['--oneline']]);
// @ts-expect-error Without "--" a bare ".." is a path, so a later option is refused.
git.command('log', [{ operand: 'HEAD' }, { operand: '..' }, ['--stat']]);
// @ts-expect-error --ignore-missing does not change that.
git.command('log', [['--ignore-missing'], { operand: '..' }, ['--stat']]);
// With "--" it means HEAD..HEAD.
git.command('log', [{ operand: 'HEAD' }, { operand: '..' }, ['--stat'], ['--']]);
// @ts-expect-error A lone "." is a path, never a revision, so a later option is refused.
git.command('log', [{ operand: 'HEAD' }, { operand: '.' }, ['--oneline']]);
// @ts-expect-error With "--" it is a bad revision.
git.command('log', [{ operand: 'HEAD' }, { operand: '.' }, ['--']]);
// @ts-expect-error So is "^.".
git.command('show', [{ operand: '^.' }]);
// After "--" it is a path.
git.command('log', [{ operand: 'HEAD' }, ['--'], { operand: '.' }]);
// @ts-expect-error "<rev>^-<n>" needs a positive parent number, so "HEAD^-0" never resolves.
git.command('log', [{ operand: 'HEAD' }, { operand: 'HEAD^-0' }, ['--stat']]);
// A positive parent number may resolve.
git.command('log', [{ operand: 'HEAD' }, { operand: 'HEAD^-1' }, ['--stat']]);
git.command('log', [{ operand: 'HEAD' }, { operand: 'HEAD^-' }, ['--stat']]);
git.command('log', [{ operand: 'HEAD^-+01' }, ['--']]);
git.command('log', [{ operand: 'HEAD^- 2147483647' }, ['--']]);
// @ts-expect-error With "--", a malformed parent number is a bad revision.
git.command('log', [{ operand: 'HEAD^-1x' }, ['--']]);
// @ts-expect-error The same for a number past INT_MAX.
git.command('log', [{ operand: 'HEAD^-2147483648' }, ['--']]);
// @ts-expect-error The same for a range, which Git then tries as one word.
git.command('log', [{ operand: 'HEAD^-1..HEAD' }, ['--']]);
// @ts-expect-error The same after a leading "^", even without "--".
git.command('show', [{ operand: '^HEAD^-00' }]);
// A word with ":" or "{" can resolve as a range or as the base of "^@" first, so it stays with Git.
git.command('log', [{ operand: ':/msg^-0^@' }, ['--']]);
git.command('log', [{ operand: 'HEAD^{/msg^-0}..HEAD' }, ['--']]);
// The base of "^!" may resolve too, and Git then checks that base.
git.command('log', [{ operand: ':/msg^-^!' }, ['--']]);
// @ts-expect-error A malformed parent number in that base is still refused.
git.command('log', [{ operand: ':/msg^-0^!' }, ['--']]);
git.command('log', [{ operand: 'HEAD^-2147483647' }, ['--']]);
// @ts-expect-error A 10-digit number past INT_MAX.
git.command('log', [{ operand: 'HEAD^-4294967297' }, ['--']]);
// @ts-expect-error Without "^!", "^@" or "..", the "^-" check still comes first.
git.command('log', [{ operand: ':/msg^-0' }, ['--']]);
// @ts-expect-error The same for a numeric count.
git.command('log', [{ operand: 'HEAD' }, { operand: '~1' }, ['-5']]);
// @ts-expect-error diff-tree reads -h only after setup_revisions, so -h is refused there too.
git.command('diff-tree', [{ operand: '~1' }, ['-h']]);
// @ts-expect-error The same for an option before the -h.
git.command('diff-tree', [{ operand: ':' }, ['--stat'], ['-h']]);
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
// @ts-expect-error A range whose side starts with "^" never resolves, and the word starts with "^".
git.command('log', [{ operand: '^..HEAD' }]);
// @ts-expect-error With "--", a range with a "~" side is a bad revision.
git.command('log', [{ operand: 'HEAD..~1' }, ['--']]);
// @ts-expect-error With "--", a symmetric range with a "^" side is a bad revision.
git.command('show', [{ operand: 'HEAD...^' }, ['--']]);
// Without "--" Git tries "HEAD..~1" as a path, which depends on the work tree.
git.command('log', [{ operand: 'HEAD..~1' }]);
// An empty side means HEAD.
git.command('log', [{ operand: 'HEAD^..' }, ['--']]);
git.command('log', [{ operand: '..HEAD' }, ['--']]);
// A range word with ":" or "{" may still name one object as a whole; left to Git.
git.command('log', [{ operand: ':/fix..x' }, ['--']]);
git.command('log', [{ operand: 'HEAD..^{tree}' }, ['--']]);
// An earlier --ignore-missing skips it.
git.command('log', [['--ignore-missing'], { operand: '^..' }]);
// "..." has two empty sides, which mean HEAD.
git.command('log', [{ operand: '...' }, ['--']]);
// @ts-expect-error "...." splits into "" and ".", and a side that starts with "." never resolves.
git.command('log', [{ operand: '....' }, ['--']]);
// @ts-expect-error The same holds for the left side.
git.command('log', [{ operand: '.x..HEAD' }, ['--']]);
// @ts-expect-error A side that starts with "^" never resolves, also next to "!".
git.command('log', [{ operand: 'HEAD..^!' }, ['--']]);
// diff-tree reads -h only after setup_revisions, so the revision words are checked first.
git.command('diff-tree', [['-h']]);
git.command('diff-tree', [{ operand: 'HEAD' }, ['-h']]);
// @ts-expect-error setup_revisions refuses the empty word before diff-tree reaches -h.
git.command('diff-tree', [{ operand: '' }, ['-h']]);
// @ts-expect-error setup_revisions refuses the empty word before diff-tree reaches -h.
git.command('diff-tree', [['-h'], { operand: '' }]);
// @ts-expect-error Without --stdin, diff-tree needs a tree.
git.command('diff-tree', [['-p']]);
// @ts-expect-error Words after "--" are paths, not trees.
git.command('diff-tree', [['-r'], ['--'], { operand: 'f' }]);
git.command('diff-tree', [['--stdin']], { stdin: '' });
git.command('diff-tree', [['--all']]);
git.command('diff-tree', [['--default', 'HEAD']]);
git.command('diff-tree', [['--help-all']]);
// blame reads --ignore-missing in its option pass; only an empty path stays refused.
git.command('blame', [['--ignore-missing'], { operand: '' }, { operand: 'f' }]);
git.command('blame', [{ operand: '' }, ['--ignore-missing'], { operand: 'f' }]);
git.command('blame', [['--ignore-missing'], ['--'], { operand: 'f' }, { operand: '' }]);
// @ts-expect-error setup_revisions refuses an empty revision word.
git.command('blame', [{ operand: '' }, { operand: 'f' }]);
// @ts-expect-error The last word is the path, and an empty path is never found.
git.command('blame', [['--ignore-missing'], { operand: 'f' }, { operand: '' }]);
// @ts-expect-error The first word after "--" is the path.
git.command('blame', [['--ignore-missing'], ['--'], { operand: '' }, { operand: 'f' }]);
// @ts-expect-error The word after "--" is the path.
git.command('blame', [['--ignore-missing'], { operand: 'HEAD' }, ['--'], { operand: '' }]);
// stash list reads its words only when a stash exists.
git.command('stash list', [{ operand: '' }]);
