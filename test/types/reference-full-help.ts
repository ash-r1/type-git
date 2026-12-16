import type { GitContext } from '../../src/core/context.js';
import { command as strictCommand } from '../../src/strict/index.js';
declare const git:GitContext;
for(const command of ['branch','for-each-ref','tag','show-branch'] as const){
 strictCommand(git, command,[['--help-all']]);
 strictCommand(git, command,[['--help-all'],['--git-completion-helper']]);
}
strictCommand(git, 'branch',[['--help-all'],['--track','invalid']]);
strictCommand(git, 'for-each-ref',[['--help-all'],['--count','invalid']]);
strictCommand(git, 'tag',[['--help-all'],['-n','invalid']]);
strictCommand(git, 'show-branch',[['--help-all'],['--more','invalid']]);
// @ts-expect-error The earlier track callback still fails.
strictCommand(git, 'branch',[['--track','invalid'],['--help-all']]);
// @ts-expect-error The earlier count callback still fails.
strictCommand(git, 'for-each-ref',[['--count','invalid'],['--help-all']]);
// @ts-expect-error The earlier numeric callback still fails.
strictCommand(git, 'tag',[['-n','invalid'],['--help-all']]);
// @ts-expect-error The earlier more callback still fails.
strictCommand(git, 'show-branch',[['--more','invalid'],['--help-all']]);
