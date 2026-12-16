import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'upload-archive--writer', [['-h']]);
command(git, 'upload-archive--writer', [['--help-all']]);
command(git, 'upload-archive--writer', [{ operand: '-h' }]);
command(git, 'upload-archive--writer', [{ operand: '--help-all' }]);
command(git, 'upload-archive--writer', [{ operand: '/fixture/repo' }], { stdin: '0000' });
command(git, 'upload-archive--writer', [['--help'], ['--man']]);
declare const uploadWriterUsage: '-h' | '--help-all';
command(git, 'upload-archive--writer', [[uploadWriterUsage]]);
declare const uploadWriterUsageOrDocs: '-h' | '--help';
command(git, 'upload-archive--writer', [[uploadWriterUsageOrDocs]]);
// @ts-expect-error One repository word is required.
command(git, 'upload-archive--writer', []);
// @ts-expect-error Canonical usage cannot hide another argument.
command(git, 'upload-archive--writer', [['-h'], { operand: '/fixture/repo' }]);
// @ts-expect-error Union usage cannot hide another argument.
command(git, 'upload-archive--writer', [[uploadWriterUsage], { operand: '/fixture/repo' }]);
// @ts-expect-error Tagged usage words remain subject to raw arity.
command(git, 'upload-archive--writer', [{ operand: '-h' }, { operand: '/fixture/repo' }]);
// @ts-expect-error Documentation dispatch must be first-word.
command(git, 'upload-archive--writer', [{ operand: '/fixture/repo' }, ['--help']]);
// @ts-expect-error No separator option.
command(git, 'upload-archive--writer', [['--']]);
// @ts-expect-error Flag takes no value.
command(git, 'upload-archive--writer', [['-h', true]]);
