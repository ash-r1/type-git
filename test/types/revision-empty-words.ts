import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
// @ts-expect-error setup_revisions refuses an empty revision word.
command(git, 'log', [{ operand: '' }]);
// @ts-expect-error parse_pathspec refuses an empty pathspec after "--".
command(git, 'log', [{ operand: 'HEAD' }, ['--'], { operand: '' }]);
// An earlier --ignore-missing skips the empty word.
command(git, 'log', [['--ignore-missing'], { operand: '' }]);
command(git, 'log', [['--ignore-missing'], { operand: '' }, ['--ignore-missing']]);
// @ts-expect-error A later --ignore-missing does not reach back to the empty word.
command(git, 'log', [{ operand: '' }, ['--ignore-missing']]);
// @ts-expect-error --ignore-missing never skips an empty pathspec.
command(git, 'log', [['--ignore-missing'], ['--'], { operand: '' }]);
// @ts-expect-error setup_revisions refuses an empty revision word.
command(git, 'show', [{ operand: '' }]);
command(git, 'show', [['--ignore-missing'], { operand: '' }]);
// @ts-expect-error A later --ignore-missing does not reach back to the empty word.
command(git, 'diff-tree', [{ operand: '' }, ['--ignore-missing'], { operand: 'HEAD' }]);
command(git, 'diff-tree', [{ operand: 'HEAD' }, ['--ignore-missing'], { operand: '' }]);
// @ts-expect-error parse_pathspec refuses an empty pathspec after "--".
command(git, 'diff-tree', [{ operand: 'HEAD' }, ['--'], { operand: '' }]);
// shortlog parses every option before the revision words.
command(git, 'shortlog', [{ operand: '' }, ['--ignore-missing']]);
// @ts-expect-error setup_revisions refuses an empty revision word.
command(git, 'shortlog', [{ operand: '' }]);
// @ts-expect-error parse_pathspec refuses an empty pathspec after "--".
command(git, 'whatchanged', [['--i-still-use-this'], ['--'], { operand: '' }]);
// @ts-expect-error A lone "^" negates an empty revision.
command(git, 'log', [{ operand: '^' }]);
command(git, 'log', [['--ignore-missing'], { operand: '^' }]);
// @ts-expect-error A later --ignore-missing does not reach back to a lone "^".
command(git, 'diff-tree', [{ operand: '^' }, ['--ignore-missing'], { operand: 'HEAD' }]);
// After "--" a lone "^" is an ordinary pathspec.
command(git, 'log', [{ operand: 'HEAD' }, ['--'], { operand: '^' }]);
// @ts-expect-error An object name that starts with "^" or "~" never resolves after a leading "^".
command(git, 'log', [{ operand: '^^HEAD' }]);
// @ts-expect-error With "--", a "~" object name is a bad revision.
command(git, 'show', [{ operand: '~1' }, ['--']]);
// Without "--" Git tries "~1" as a path, which depends on the work tree.
command(git, 'show', [{ operand: '~1' }]);
// "^@" and "^!" can name refs, so Git decides them.
command(git, 'log', [{ operand: '^@' }]);
command(git, 'log', [{ operand: '^!' }]);
command(git, 'shortlog', [['--ignore-missing'], { operand: '^~' }]);
// Without "--", a word after a path is a path, so only the first word is a sure revision.
command(git, 'log', [{ operand: 'f' }, { operand: '^' }]);
command(git, 'log', [{ operand: 'f' }, { operand: '^^HEAD' }]);
// @ts-expect-error With "--", every earlier word is a revision.
command(git, 'log', [{ operand: 'f' }, { operand: '^' }, ['--']]);
// @ts-expect-error A lone "^" first, before a later --ignore-missing.
command(git, 'log', [{ operand: '^' }, ['--ignore-missing']]);
// @ts-expect-error A range whose side starts with "^" never resolves, and the word starts with "^".
command(git, 'log', [{ operand: '^..HEAD' }]);
// @ts-expect-error With "--", a range with a "~" side is a bad revision.
command(git, 'log', [{ operand: 'HEAD..~1' }, ['--']]);
// @ts-expect-error With "--", a symmetric range with a "^" side is a bad revision.
command(git, 'show', [{ operand: 'HEAD...^' }, ['--']]);
// Without "--" Git tries "HEAD..~1" as a path, which depends on the work tree.
command(git, 'log', [{ operand: 'HEAD..~1' }]);
// An empty side means HEAD.
command(git, 'log', [{ operand: 'HEAD^..' }, ['--']]);
command(git, 'log', [{ operand: '..HEAD' }, ['--']]);
// A range word with ":" or "{" may still name one object as a whole; left to Git.
command(git, 'log', [{ operand: ':/fix..x' }, ['--']]);
command(git, 'log', [{ operand: 'HEAD..^{tree}' }, ['--']]);
// An earlier --ignore-missing skips it.
command(git, 'log', [['--ignore-missing'], { operand: '^..' }]);
// "..." has two empty sides, which mean HEAD.
command(git, 'log', [{ operand: '...' }, ['--']]);
// @ts-expect-error "...." splits into "" and ".", and a side that starts with "." never resolves.
command(git, 'log', [{ operand: '....' }, ['--']]);
// @ts-expect-error The same holds for the left side.
command(git, 'log', [{ operand: '.x..HEAD' }, ['--']]);
// @ts-expect-error A side that starts with "^" never resolves, also next to "!".
command(git, 'log', [{ operand: 'HEAD..^!' }, ['--']]);
// diff-tree reads -h only after setup_revisions, so the revision words are checked first.
command(git, 'diff-tree', [['-h']]);
command(git, 'diff-tree', [{ operand: 'HEAD' }, ['-h']]);
// @ts-expect-error setup_revisions refuses the empty word before diff-tree reaches -h.
command(git, 'diff-tree', [{ operand: '' }, ['-h']]);
// @ts-expect-error setup_revisions refuses the empty word before diff-tree reaches -h.
command(git, 'diff-tree', [['-h'], { operand: '' }]);
// @ts-expect-error Without --stdin, diff-tree needs a tree.
command(git, 'diff-tree', [['-p']]);
// @ts-expect-error Words after "--" are paths, not trees.
command(git, 'diff-tree', [['-r'], ['--'], { operand: 'f' }]);
command(git, 'diff-tree', [['--stdin']], { stdin: '' });
command(git, 'diff-tree', [['--all']]);
command(git, 'diff-tree', [['--default', 'HEAD']]);
command(git, 'diff-tree', [['--help-all']]);
// blame reads --ignore-missing in its option pass; only an empty path stays refused.
command(git, 'blame', [['--ignore-missing'], { operand: '' }, { operand: 'f' }]);
command(git, 'blame', [{ operand: '' }, ['--ignore-missing'], { operand: 'f' }]);
command(git, 'blame', [['--ignore-missing'], ['--'], { operand: 'f' }, { operand: '' }]);
// @ts-expect-error setup_revisions refuses an empty revision word.
command(git, 'blame', [{ operand: '' }, { operand: 'f' }]);
// @ts-expect-error The last word is the path, and an empty path is never found.
command(git, 'blame', [['--ignore-missing'], { operand: 'f' }, { operand: '' }]);
// @ts-expect-error The first word after "--" is the path.
command(git, 'blame', [['--ignore-missing'], ['--'], { operand: '' }, { operand: 'f' }]);
// @ts-expect-error The word after "--" is the path.
command(git, 'blame', [['--ignore-missing'], { operand: 'HEAD' }, ['--'], { operand: '' }]);
// stash list reads its words only when a stash exists.
command(git, 'stash list', [{ operand: '' }]);
