import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git:GitContext;
command(git, 'grep',[['--threads',1],['--help'],['--threads','invalid']]);
command(git, 'grep',[['--threads',-1],['--help']]);
command(git, 'grep',[['--cached'],['--no-index'],['--help']]);
command(git, 'grep',[['-h'],['-e','base']]);
command(git, 'grep',[{operand:'base'},{operand:'--help'}]);
// @ts-expect-error A reached integer callback still fails before help.
command(git, 'grep',[['--threads','invalid'],['--help']]);
// @ts-expect-error Short h does not preempt a later invalid integer callback.
command(git, 'grep',[['-h'],['--threads','invalid'],['-e','base']]);
// @ts-expect-error Short h does not supply a pattern or select help.
command(git, 'grep',[['-h'],['--threads',1]]);

// The native one-word shortcut precedes registered filename suppression.
command(git, 'grep',[['-h']]);

command(git, 'grep',[['--help-all']]);
command(git, 'grep',[['--threads',1],['--help-all'],['--threads','invalid']]);
command(git, 'grep',[['--threads',-1],['--help-all']]);
command(git, 'grep',[['-h'],['--help-all'],['--threads','invalid']]);
command(git, 'grep',[['-e','--help-all']]);
// @ts-expect-error Full help still follows earlier integer callbacks.
command(git, 'grep',[['--threads','invalid'],['--help-all']]);

for(const completion of ['--git-completion-helper','--git-completion-helper-all'] as const){
 command(git, 'grep',[[completion]]);
 command(git, 'grep',[['--help-all'],[completion],['--threads','invalid']]);
 command(git, 'grep',[['-e',completion]]);
 // @ts-expect-error Completion helpers are unknown options when another word is present.
 command(git, 'grep',[[completion],['--help-all']]);
 // @ts-expect-error A preceding ordinary option prevents the single-word shortcut.
 command(git, 'grep',[['--threads',1],[completion]]);
}
