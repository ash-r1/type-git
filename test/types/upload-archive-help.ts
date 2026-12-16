import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'upload-archive', [['-h']]);
command(git, 'upload-archive', [['--help-all']]);
command(git, 'upload-archive', [{ operand: '-h' }]);
command(git, 'upload-archive', [{ operand: '--help-all' }]);
command(git, 'upload-archive', [{ operand: '/fixture/repo' }], { stdin: '0000' });
command(git, 'upload-archive', [['--help'], ['--man']]);
declare const uploadArchiveUsage: '-h' | '--help-all';
command(git, 'upload-archive', [[uploadArchiveUsage]]);
declare const uploadArchiveUsageOrDocs: '-h' | '--help';
command(git, 'upload-archive', [[uploadArchiveUsageOrDocs]]);
// @ts-expect-error One repository word is required.
command(git, 'upload-archive', []);
// @ts-expect-error Canonical usage cannot hide another argument.
command(git, 'upload-archive', [['-h'], { operand: '/fixture/repo' }]);
// @ts-expect-error Union usage cannot hide another argument.
command(git, 'upload-archive', [[uploadArchiveUsage], { operand: '/fixture/repo' }]);
// @ts-expect-error Tagged usage words remain subject to raw arity.
command(git, 'upload-archive', [{ operand: '-h' }, { operand: '/fixture/repo' }]);
// @ts-expect-error Documentation dispatch must be first-word.
command(git, 'upload-archive', [{ operand: '/fixture/repo' }, ['--help']]);
// @ts-expect-error No separator option.
command(git, 'upload-archive', [['--']]);
// @ts-expect-error Flag takes no value.
command(git, 'upload-archive', [['-h', true]]);
