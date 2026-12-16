import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'credential', [['-h']]);
command(git, 'credential', [['--help-all']]);
command(git, 'credential', [{ operand: '-h' }]);
command(git, 'credential', [{ operand: '--help-all' }]);
command(git, 'credential', [{ operand: 'approve' }], { stdin: 'protocol=https\nhost=fixture.invalid\n\n' });
command(git, 'credential', [{ operand: 'reject' }]);
command(git, 'credential', [{ operand: 'capability' }]);
command(git, 'credential', [['--help'], ['--man']]);
declare const credentialUsage: '-h' | '--help-all';
command(git, 'credential', [[credentialUsage]]);
declare const credentialUsageOrDocs: '-h' | '--help';
command(git, 'credential', [[credentialUsageOrDocs]]);
declare const credentialOpOrUsage: 'approve' | '-h';
command(git, 'credential', [{ operand: credentialOpOrUsage }]);
declare const credentialInvalidUsage: '-h' | 'ordinary';
// @ts-expect-error Every operand union arm must be a supported operation or usage word.
command(git, 'credential', [{ operand: credentialInvalidUsage }]);
// @ts-expect-error One operation word is required.
command(git, 'credential', []);
// @ts-expect-error Unknown operation.
command(git, 'credential', [{ operand: 'ordinary' }]);
// @ts-expect-error Canonical usage cannot hide another argument.
command(git, 'credential', [['-h'], { operand: 'approve' }]);
// @ts-expect-error Tagged usage is subject to raw arity.
command(git, 'credential', [{ operand: '-h' }, { operand: 'approve' }]);
// @ts-expect-error No flag union arm permits a second word.
command(git, 'credential', [[credentialUsage], { operand: 'approve' }]);
// @ts-expect-error Documentation dispatch must be first-word.
command(git, 'credential', [{ operand: 'approve' }, ['--help']]);
// @ts-expect-error No separator option.
command(git, 'credential', [['--']]);
// @ts-expect-error Flag takes no attached value.
command(git, 'credential', [['-h', true]]);
