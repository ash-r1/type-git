import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'upload-pack', [['--advertise-refs'], { operand: 'repo' }]);
command(git, 'receive-pack', [['--stateless-rpc'], ['--advertise-refs'], { operand: 'repo' }]);
// @ts-expect-error Server directory is required.
command(git, 'upload-pack', []);
// @ts-expect-error Exactly one server directory.
command(git, 'receive-pack', [{ operand: 'repo' }, { operand: 'extra' }]);
command(git, 'fetch-pack', [['--depth', 'nonsense'], ['--diag-url'], { operand: 'repo' }]);
// @ts-expect-error The manual fetch parser does not recognize automatic negations.
command(git, 'fetch-pack', [['--no-thin'], { operand: 'repo' }]);
// @ts-expect-error Fetch options precede the destination.
command(git, 'fetch-pack', [{ operand: 'repo' }, ['--quiet']]);
command(git, 'send-pack', [['--dry-run'], ['--all'], { operand: 'repo' }]);
// @ts-expect-error All and mirror conflict.
command(git, 'send-pack', [['--all'], ['--mirror'], { operand: 'repo' }]);
// @ts-expect-error Mirror does not accept explicit refspecs.
command(git, 'send-pack', [['--mirror'], { operand: 'repo' }, { operand: 'HEAD' }]);
command(git, 'remote-ext', [{ operand: '--literal-name' }, { operand: 'true' }]);
command(git, 'remote-fd', [{ operand: 'origin' }, { operand: '0,1' }]);
// @ts-expect-error Helpers require a name and URL.
command(git, 'remote-fd', [{ operand: 'origin' }]);

// Parser-family and C-long uncertainty defer this old-Git alternative to runtime.
command(git, 'upload-pack', [['--timeout', 2147483648], ['--timeout', 0], { operand: 'repo' }]);
// Parser-family and C-long uncertainty defer this old-Git alternative to runtime.
command(git, 'upload-pack', [['--timeout', -2147483649], ['--timeout', 0], { operand: 'repo' }]);
command(git, 'upload-pack', [['--timeout', 2147483647], ['--timeout', 0], { operand: 'repo' }]);
command(git, 'upload-pack', [['--timeout', -2147483648], ['--timeout', 0], { operand: 'repo' }]);
command(git, 'receive-pack', [['--advertise-refs'], { operand: 'repo' }], { stdout: 'bytes' }).then((result) => { result.stdout satisfies Uint8Array; });
