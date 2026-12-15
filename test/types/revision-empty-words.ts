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
