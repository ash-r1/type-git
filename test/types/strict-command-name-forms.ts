import type { GitCommandName } from '../../src/commands/types.js';
import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
declare const anyName: any;
declare const everyName: GitCommandName;
declare const twoNames: 'log' | 'show';
// @ts-expect-error A command name typed any stays refused, even with words some command accepts.
command(git, anyName, [['--oneline']]);
// @ts-expect-error A command name typed any stays refused with an empty list.
command(git, anyName, []);
// A name typed as every command gets the word check only (its rules are checked at run time).
command(git, everyName, [['--oneline']]);
// @ts-expect-error A word no command has is still refused for every name.
command(git, everyName, [['--definitely-not-an-option']]);
command(git, twoNames, [['--oneline']]);
// @ts-expect-error A union of a few names is checked as before.
command(git, twoNames, [['--definitely-not-an-option']]);
