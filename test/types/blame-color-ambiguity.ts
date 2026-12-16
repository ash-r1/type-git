import type { GitContext } from '../../src/core/context.js';
import { command as strictCommand } from '../../src/strict/index.js';
declare const blameColorGit: GitContext;
declare const blameColorUnion: '--color' | '--color-lines';
for (const command of ['blame', 'annotate', 'pickaxe'] as const) {
  strictCommand(blameColorGit, command, [['--color-lines'], ['-h']]);
  strictCommand(blameColorGit, command, [['-h'], ['--color', 'invalid']]);
  strictCommand(blameColorGit, command, [['-h'], ['--color']]);
  strictCommand(blameColorGit, command, [['-h'], [blameColorUnion]]);
  // @ts-expect-error The ambiguous spelling is rejected when reached, even without a value.
  strictCommand(blameColorGit, command, [['--color'], ['-h']]);
  // @ts-expect-error A valid enum value cannot disambiguate an option name.
  strictCommand(blameColorGit, command, [['--color', 'always'], ['-h']]);
  // @ts-expect-error Every possible reached flag arm must be valid.
  strictCommand(blameColorGit, command, [[blameColorUnion], ['-h']]);
  // @ts-expect-error NUL remains invalid after help.
  strictCommand(blameColorGit, command, [['-h'], ['--color', '\0']]);
  // @ts-expect-error An ignored optional string still requires a string representation.
  strictCommand(blameColorGit, command, [['-h'], ['--color', 42]]);
}
