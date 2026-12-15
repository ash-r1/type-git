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
