import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
declare const word: string;
// diff-index needs exactly one tree-ish after setup_revisions.
command(git, 'diff-index', [{ operand: 'HEAD' }]);
command(git, 'diff-index', [{ operand: 'HEAD' }, ['--'], { operand: 'f' }]);
command(git, 'diff-index', [['--cached'], { operand: 'HEAD' }, { operand: 'f' }]);
// @ts-expect-error No word and no ref-listing option names the tree-ish.
command(git, 'diff-index', [['--cached']]);
// @ts-expect-error The words before "--" are all revisions, so none names the tree-ish.
command(git, 'diff-index', [['--'], { operand: 'f' }]);
// @ts-expect-error Two revisions before "--" are one too many.
command(git, 'diff-index', [{ operand: 'HEAD' }, { operand: 'HEAD~1' }, ['--']]);
// "<rev>^@" adds nothing for a root commit, and a word without "--" can be a path.
command(git, 'diff-index', [{ operand: 'ROOT^@' }, { operand: 'HEAD' }, ['--']]);
command(git, 'diff-index', [{ operand: 'HEAD' }, { operand: 'f' }]);
// A broad word is checked at runtime.
command(git, 'diff-index', [{ operand: word }, { operand: 'HEAD' }, ['--']]);
// diff-files takes no revision.
command(git, 'diff-files', []);
command(git, 'diff-files', [{ operand: 'f' }]);
command(git, 'diff-files', [['--'], { operand: 'f' }]);
command(git, 'diff-files', [['--ignore-missing'], { operand: 'nope' }, ['--'], { operand: 'f' }]);
// @ts-expect-error A word before "--" is a revision.
command(git, 'diff-files', [{ operand: 'HEAD' }, ['--'], { operand: 'f' }]);
// @ts-expect-error --default adds a revision when none was given.
command(git, 'diff-files', [['--default', 'HEAD']]);
command(git, 'diff-files', [['--default', 'HEAD'], ['--stdin']]);
// A ref-listing option marks revision input as seen, so --default is skipped.
command(git, 'diff-files', [['--default', 'HEAD'], ['--tags']]);
// @ts-expect-error --merge always adds two or more revisions.
command(git, 'diff-index', [['--merge'], { operand: 'HEAD' }, ['--']]);
// @ts-expect-error --merge adds revisions, and diff-files takes none.
command(git, 'diff-files', [['--merge']]);
// After -g a revision goes to the reflog walk, not to the pending list.
command(git, 'diff-files', [['-g'], { operand: 'HEAD' }, ['--']]);
// "^@" alone is ^HEAD, one revision.
// @ts-expect-error "^@" and HEAD are two revisions before "--".
command(git, 'diff-index', [{ operand: 'HEAD' }, { operand: '^@' }, ['--']]);
// @ts-expect-error "^@" before "--" is a revision.
command(git, 'diff-files', [{ operand: '^@' }, ['--']]);
// Without "--", a path makes every later word a path, so a later option dies.
// @ts-expect-error An option after a word that is a revision or a path.
command(git, 'diff-files', [{ operand: 'f' }, ['-p']]);
// @ts-expect-error "^@" alone is a revision, and diff-files takes none.
command(git, 'diff-files', [{ operand: '^@' }, ['-p']]);
command(git, 'diff-index', [{ operand: '^@' }, ['-p']]);
// A help word anywhere is left to Git.
command(git, 'diff-files', [{ operand: 'f' }, ['-p'], ['-h']]);
command(git, 'diff-files', [{ operand: 'f' }, ['-h']]);
// --ignore-missing and -g after a word are option words like any other.
// @ts-expect-error --ignore-missing after a word that is a revision or a path.
command(git, 'diff-files', [{ operand: 'f' }, ['--ignore-missing']]);
// @ts-expect-error -g after a word that is a revision or a path.
command(git, 'diff-files', [{ operand: 'f' }, ['-g'], ['-p']]);
// @ts-expect-error A lone "-" is an option word to setup_revisions.
command(git, 'diff-files', [{ operand: 'f' }, { operand: '-' }]);
// @ts-expect-error A lone "-" after two words that are two revisions or include a path.
command(git, 'diff-index', [{ operand: 'HEAD' }, { operand: 'f' }, { operand: '-' }]);
// Words after --ignore-missing or -g may not become paths, so they are left to Git.
command(git, 'diff-files', [['--ignore-missing'], { operand: 'f' }, { operand: '-' }]);
command(git, 'diff-index', [{ operand: 'HEAD' }, ['--ignore-missing'], { operand: 'x' }, ['-p']]);
// A lone "-" with nothing before it, after "--", or as a broad word is left to Git.
command(git, 'diff-files', [{ operand: '-' }]);
command(git, 'diff-files', [['--'], { operand: 'f' }, { operand: '-' }]);
command(git, 'diff-files', [{ operand: 'f' }, { operand: word }]);
declare const dashOrPath: '-' | 'x';
command(git, 'diff-files', [{ operand: 'f' }, { operand: dashOrPath }]);
// @ts-expect-error Either option word after a word that is a revision or a path.
command(git, 'diff-files', [{ operand: 'f' }, ['--walk-reflogs']]);
// @ts-expect-error An option after two words that are two revisions or include a path.
command(git, 'diff-index', [{ operand: 'HEAD' }, { operand: 'f' }, ['-p']]);
command(git, 'diff-index', [{ operand: 'HEAD' }, ['-p'], { operand: 'f' }]);
command(git, 'diff-files', [['-p'], { operand: 'f' }]);
command(git, 'diff-files', [{ operand: 'ROOT^@' }, ['-p']]);
command(git, 'diff-files', [['--ignore-missing'], { operand: 'f' }, ['-p']]);
command(git, 'diff-files', [['-g'], { operand: 'HEAD' }, ['-p']]);
// A broad word is checked at runtime.
command(git, 'diff-files', [{ operand: word }, ['-p']]);
