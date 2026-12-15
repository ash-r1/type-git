import type { StrictGit } from '../../src/strict/index.js';
declare const git: StrictGit;
declare const word: string;
// diff-index needs exactly one tree-ish after setup_revisions.
git.command('diff-index', [{ operand: 'HEAD' }]);
git.command('diff-index', [{ operand: 'HEAD' }, ['--'], { operand: 'f' }]);
git.command('diff-index', [['--cached'], { operand: 'HEAD' }, { operand: 'f' }]);
// @ts-expect-error No word and no ref-listing option names the tree-ish.
git.command('diff-index', [['--cached']]);
// @ts-expect-error The words before "--" are all revisions, so none names the tree-ish.
git.command('diff-index', [['--'], { operand: 'f' }]);
// @ts-expect-error Two revisions before "--" are one too many.
git.command('diff-index', [{ operand: 'HEAD' }, { operand: 'HEAD~1' }, ['--']]);
// "<rev>^@" adds nothing for a root commit, and a word without "--" can be a path.
git.command('diff-index', [{ operand: 'ROOT^@' }, { operand: 'HEAD' }, ['--']]);
git.command('diff-index', [{ operand: 'HEAD' }, { operand: 'f' }]);
// A broad word is checked at runtime.
git.command('diff-index', [{ operand: word }, { operand: 'HEAD' }, ['--']]);
// diff-files takes no revision.
git.command('diff-files', []);
git.command('diff-files', [{ operand: 'f' }]);
git.command('diff-files', [['--'], { operand: 'f' }]);
git.command('diff-files', [['--ignore-missing'], { operand: 'nope' }, ['--'], { operand: 'f' }]);
// @ts-expect-error A word before "--" is a revision.
git.command('diff-files', [{ operand: 'HEAD' }, ['--'], { operand: 'f' }]);
// @ts-expect-error --default adds a revision when none was given.
git.command('diff-files', [['--default', 'HEAD']]);
git.command('diff-files', [['--default', 'HEAD'], ['--stdin']]);
// A ref-listing option marks revision input as seen, so --default is skipped.
git.command('diff-files', [['--default', 'HEAD'], ['--tags']]);
// @ts-expect-error --merge always adds two or more revisions.
git.command('diff-index', [['--merge'], { operand: 'HEAD' }, ['--']]);
// @ts-expect-error --merge adds revisions, and diff-files takes none.
git.command('diff-files', [['--merge']]);
// After -g a revision goes to the reflog walk, not to the pending list.
git.command('diff-files', [['-g'], { operand: 'HEAD' }, ['--']]);
// "^@" alone is ^HEAD, one revision.
// @ts-expect-error "^@" and HEAD are two revisions before "--".
git.command('diff-index', [{ operand: 'HEAD' }, { operand: '^@' }, ['--']]);
// @ts-expect-error "^@" before "--" is a revision.
git.command('diff-files', [{ operand: '^@' }, ['--']]);
// Without "--", a path makes every later word a path, so a later option dies.
// @ts-expect-error An option after a word that is a revision or a path.
git.command('diff-files', [{ operand: 'f' }, ['-p']]);
// @ts-expect-error "^@" alone is a revision, and diff-files takes none.
git.command('diff-files', [{ operand: '^@' }, ['-p']]);
git.command('diff-index', [{ operand: '^@' }, ['-p']]);
// A help word anywhere is left to Git, and so are --ignore-missing and -g after the words.
git.command('diff-files', [{ operand: 'f' }, ['-p'], ['-h']]);
git.command('diff-files', [{ operand: 'f' }, ['--ignore-missing']]);
git.command('diff-files', [{ operand: 'f' }, ['-h']]);
// @ts-expect-error An option after two words that are two revisions or include a path.
git.command('diff-index', [{ operand: 'HEAD' }, { operand: 'f' }, ['-p']]);
git.command('diff-index', [{ operand: 'HEAD' }, ['-p'], { operand: 'f' }]);
git.command('diff-files', [['-p'], { operand: 'f' }]);
git.command('diff-files', [{ operand: 'ROOT^@' }, ['-p']]);
git.command('diff-files', [['--ignore-missing'], { operand: 'f' }, ['-p']]);
git.command('diff-files', [['-g'], { operand: 'HEAD' }, ['-p']]);
// A broad word is checked at runtime.
git.command('diff-files', [{ operand: word }, ['-p']]);
