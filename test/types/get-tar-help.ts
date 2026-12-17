import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'get-tar-commit-id', []);
command(git, 'get-tar-commit-id', [], { stdin: new Uint8Array(1024) });
command(git, 'get-tar-commit-id', [['-h']]);
command(git, 'get-tar-commit-id', [['--help-all']]);
command(git, 'get-tar-commit-id', [{ operand: '-h' }]);
command(git, 'get-tar-commit-id', [{ operand: '--help-all' }]);
command(git, 'get-tar-commit-id', [['--help'], ['--man']]);
// @ts-expect-error Ordinary input mode does not accept operands.
command(git, 'get-tar-commit-id', [{ operand: 'ordinary' }]);
// @ts-expect-error Canonical help cannot hide another word.
command(git, 'get-tar-commit-id', [['-h'], { operand: 'ignored' }]);
// @ts-expect-error Tagged usage words remain sole-word-only.
command(git, 'get-tar-commit-id', [{ operand: '-h' }, { operand: 'ignored' }]);
// @ts-expect-error Flag shape remains enforced.
command(git, 'get-tar-commit-id', [['--help-all', true]]);
// @ts-expect-error No separator option is supported.
command(git, 'get-tar-commit-id', [['--']]);
declare const getTarHelp: '-h' | '--help-all';
command(git, 'get-tar-commit-id', [[getTarHelp]]);
command(git, 'get-tar-commit-id', [{ operand: getTarHelp }]);
declare const getTarMaybeHelp: '-h' | 'ordinary';
// @ts-expect-error Every operand union arm must be a usage spelling.
command(git, 'get-tar-commit-id', [{ operand: getTarMaybeHelp }]);
// @ts-expect-error No flag union arm permits another word.
command(git, 'get-tar-commit-id', [[getTarHelp], { operand: 'ignored' }]);

// @ts-expect-error Only first-word --help selects documentation dispatch.
command(git, 'get-tar-commit-id', [{ operand: 'ordinary' }, ['--help']]);
