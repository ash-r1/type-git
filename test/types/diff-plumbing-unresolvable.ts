import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
declare const word: string;
// diff-index and diff-files hand every word to setup_revisions first, their own options included.
// @ts-expect-error An option after a word that never resolves.
command(git, 'diff-index', [{ operand: '~1' }, ['-p']]);
// @ts-expect-error A command option after a word that never resolves.
command(git, 'diff-index', [{ operand: ':' }, ['--cached']]);
// @ts-expect-error A later --ignore-missing does not reach back to the word.
command(git, 'diff-index', [{ operand: '^^' }, ['--ignore-missing']]);
// @ts-expect-error Without "--" a bare ".." starts the paths.
command(git, 'diff-index', [{ operand: '..' }, ['-p']]);
// @ts-expect-error -g does not skip a word that never resolves.
command(git, 'diff-files', [['-g'], { operand: '~1' }, ['-p']]);
// @ts-expect-error A later --ignore-missing does not reach back to the word.
command(git, 'diff-files', [{ operand: '~1' }, ['--ignore-missing']]);
// An earlier --ignore-missing skips the word, and after "--" it is a path.
command(git, 'diff-index', [{ operand: 'HEAD' }, ['--ignore-missing'], { operand: '~1' }, ['-p']]);
command(git, 'diff-index', [['-p'], { operand: 'HEAD' }, ['--'], { operand: '~1' }]);
command(git, 'diff-files', [['--ignore-missing'], { operand: '~1' }, ['-p']]);
command(git, 'diff-index', [{ operand: 'HEAD' }, ['-p']]);
// A broad word is checked at runtime.
command(git, 'diff-index', [{ operand: word }, ['--cached']]);
