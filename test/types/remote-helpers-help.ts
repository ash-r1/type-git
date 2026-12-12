import type { GitContext } from '../../src/core/context.js';
import { command as strictCommand } from '../../src/strict/index.js';
declare const git: GitContext;
declare const remoteHelperUsage: '-h' | '--help-all';
declare const remoteHelperUsageOrDocs: '-h' | '--help';
declare const remoteHelperName: '-h' | 'fixture';
declare const remoteHelperUrl: string;
for (const command of ['remote-fd', 'remote-ext'] as const) {
  strictCommand(git, command, [['-h']]);
  strictCommand(git, command, [['--help-all']]);
  strictCommand(git, command, [{ operand: '-h' }]);
  strictCommand(git, command, [{ operand: '--help-all' }]);
  strictCommand(git, command, [[remoteHelperUsage]]);
  strictCommand(git, command, [[remoteHelperUsageOrDocs]]);
  strictCommand(git, command, [{ operand: 'fixture' }, { operand: remoteHelperUrl }], { stdin: 'capabilities\n' });
  strictCommand(git, command, [{ operand: remoteHelperName }, { operand: remoteHelperUrl }]);
  strictCommand(git, command, [['--help'], ['--man']]);
  // @ts-expect-error A single ordinary remote word lacks its URL.
  strictCommand(git, command, [{ operand: 'fixture' }]);
  // @ts-expect-error Every one-word union arm must be a usage spelling.
  strictCommand(git, command, [{ operand: remoteHelperName }]);
  // @ts-expect-error Missing remote and URL.
  strictCommand(git, command, []);
  // @ts-expect-error Canonical usage tuples only represent sole usage.
  strictCommand(git, command, [['-h'], { operand: remoteHelperUrl }]);
  // @ts-expect-error No canonical usage union arm accepts a second word.
  strictCommand(git, command, [[remoteHelperUsage], { operand: remoteHelperUrl }]);
  // @ts-expect-error Too many normal operands.
  strictCommand(git, command, [{ operand: 'fixture' }, { operand: remoteHelperUrl }, { operand: 'extra' }]);
  // @ts-expect-error Documentation dispatch must be first-word.
  strictCommand(git, command, [{ operand: 'fixture' }, ['--help']]);
  // @ts-expect-error No separator option.
  strictCommand(git, command, [['--']]);
  // @ts-expect-error Flag takes no value.
  strictCommand(git, command, [['-h', true]]);
}
