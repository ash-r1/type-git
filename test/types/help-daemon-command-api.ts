import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'help', [['--all'], ['--no-aliases'], ['--no-external-commands']]);
command(git, 'help', [['--guides'], ['--man'], ['--no-man']]);
// @ts-expect-error Listing modes exclude explicit document operands.
command(git, 'help', [['--guides'], { operand: 'git' }]);
// @ts-expect-error Modes conflict immediately.
command(git, 'help', [['--guides'], ['--all']]);
// @ts-expect-error An explicit negative selector still requires all.
command(git, 'help', [['--no-aliases']]);
// @ts-expect-error Listing modes do not launch viewers.
command(git, 'help', [['--guides'], ['--web']]);
command(git, 'daemon', [['--serve'], ['--export-all'], ['--max-connections', -1]]);
// @ts-expect-error Inetd cannot detach.
command(git, 'daemon', [['--inetd'], ['--detach']]);
// @ts-expect-error An empty explicit group still requires a user.
command(git, 'daemon', [['--group', '']]);
// @ts-expect-error Strict paths needs at least one directory.
command(git, 'daemon', [['--strict-paths']]);
command(git, 'fsmonitor--daemon', [{ operand: 'status' }]);
command(git, 'fsmonitor--daemon run', [['--ipc-threads', 2], ['--start-timeout', -1]]);
// @ts-expect-error The root requires an operation.
command(git, 'fsmonitor--daemon', []);
// @ts-expect-error Fixed operations do not accept extra operands.
command(git, 'fsmonitor--daemon status', [{ operand: 'extra' }]);

command(git, 'daemon', [['--serve'], ['--timeout', 4294967295]]);
// Older daemon atoi assigns the narrowed value into unsigned32 storage.
command(git, 'daemon', [['--serve'], ['--timeout', 4294967296], ['--timeout', 1]]);
command(git, 'daemon', [['--serve'], ['--init-timeout', 4294967295]]);
// Older daemon atoi assigns the narrowed value into unsigned32 storage.
command(git, 'daemon', [['--serve'], ['--init-timeout', 4294967296], ['--init-timeout', 1]]);
command(git, 'daemon', [['--serve'], ['--max-connections', -2147483648]]);
// Older daemon atoi accepts overflowing incoming values before replacement.
command(git, 'daemon', [['--serve'], ['--max-connections', 2147483648], ['--max-connections', 1]]);
// Older daemon atoi accepts this lower-bound overflow before replacement.
command(git, 'daemon', [['--serve'], ['--max-connections', -2147483649], ['--max-connections', 1]]);
// Older supported-platform OPTION_INTEGER handlers narrow before overwrite.
command(git, 'fsmonitor--daemon start', [['--ipc-threads', 2147483648], ['--ipc-threads', 2]]);
// Older supported-platform OPTION_INTEGER handlers narrow before overwrite.
command(git, 'fsmonitor--daemon start', [['--start-timeout', 2147483648], ['--start-timeout', 2]]);
// Older supported-platform OPTION_INTEGER handlers narrow before overwrite.
command(git, 'fsmonitor--daemon run', [['--ipc-threads', 2147483648], ['--ipc-threads', 2]]);
// Older supported-platform OPTION_INTEGER handlers narrow before overwrite.
command(git, 'fsmonitor--daemon run', [['--start-timeout', 2147483648], ['--start-timeout', 2]]);
// Older supported-platform OPTION_INTEGER handlers narrow before overwrite.
command(git, 'fsmonitor--daemon stop', [['--ipc-threads', 2147483648], ['--ipc-threads', 2]]);
// Older supported-platform OPTION_INTEGER handlers narrow before overwrite.
command(git, 'fsmonitor--daemon stop', [['--start-timeout', 2147483648], ['--start-timeout', 2]]);
// Older supported-platform OPTION_INTEGER handlers narrow before overwrite.
command(git, 'fsmonitor--daemon status', [['--ipc-threads', 2147483648], ['--ipc-threads', 2]]);
// Older supported-platform OPTION_INTEGER handlers narrow before overwrite.
command(git, 'fsmonitor--daemon status', [['--start-timeout', 2147483648], ['--start-timeout', 2]]);
command(git, 'fsmonitor--daemon status', [['--ipc-threads', 0], ['--ipc-threads', 2]]);
