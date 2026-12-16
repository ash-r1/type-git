import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
import type { CheckedCommandArguments } from '../../src/commands/types.js';
declare const git: GitContext;
command(git, 'gui', []);
command(git, 'gui', [{ operand: 'citool' }, ['--amend'], ['--nocommit'], ['--commitmsg']]);
command(git, 'citool', [['--amend']]);
// @ts-expect-error No positional words remain in the commit UI.
command(git, 'citool', [{ operand: 'extra' }]);
command(git, 'gui browser', [{ operand: 'HEAD' }, ['--'], { operand: 'src' }]);
command(git, 'gui browser', [['--'], { operand: 'HEAD' }, { operand: 'src' }]);
command(git, 'gui blame', [['--line', 2], { operand: 'HEAD' }, ['--'], { operand: 'file' }]);
command(git, 'gui blame', [{ operand: 'HEAD' }, ['--line', 2], { operand: 'file' }]);
command(git, 'gui blame', [['--line', 2]]);
command(git, 'gui blame', [{ operand: '--line=2' }]);
command(git, 'gui', [['--version']]);
command(git, 'citool', [{ operand: 'version' }]);
// @ts-expect-error The shell version shortcut must occupy the entire argument string.
command(git, 'gui', [['--trace'], ['--version']]);
// @ts-expect-error GUI browser has no named --help option; use a literal operand for a filename.
command(git, 'gui browser', [['--help']]);

type Reject<T extends never> = T;
export type BadModernSeparator = Reject<CheckedCommandArguments<'gui browser', readonly [readonly ['--'], {readonly operand:'HEAD'}, {readonly operand:'src'}], {guiGrammar:'positional'}>>;
export type BadModernLineOrder = Reject<CheckedCommandArguments<'gui blame', readonly [{readonly operand:'HEAD'}, readonly ['--line',2], {readonly operand:'file'}], {guiGrammar:'positional'}>>;
export type OldExtraPaths = CheckedCommandArguments<'gui browser', readonly [readonly ['--'], {readonly operand:'HEAD'}, {readonly operand:'src'}], {guiGrammar:'path-loop'}>;

declare const opaqueGuiWord: string & {readonly __guiWord: unique symbol};
declare const possibleGui: 'gui' | typeof opaqueGuiWord;
command(git, 'gui', [{operand:possibleGui}]);
declare const invalidGuiAlternative: 'not-a-gui-operation' | typeof opaqueGuiWord;
// @ts-expect-error A known invalid operation remains invalid alongside an opaque alternative.
command(git, 'gui', [{operand:invalidGuiAlternative}]);

declare const possibleSeparator: '--' | typeof opaqueGuiWord;
type ModernMaybeSeparator = CheckedCommandArguments<'gui blame', readonly [{readonly operand:'HEAD'}, {readonly operand:typeof possibleSeparator}, {readonly operand:'file'}], {guiGrammar:'positional'}>;
export const modernMaybeSeparator: ModernMaybeSeparator = [{operand:'HEAD'}, {operand:possibleSeparator}, {operand:'file'}];

export type BadKnownSeparatorAlongsideOpaque = Reject<CheckedCommandArguments<'gui browser', readonly [{readonly operand:typeof possibleSeparator}, {readonly operand:'HEAD'}, {readonly operand:'file'}], {guiGrammar:'positional'}>>;

declare const unrelatedGuiString: string;
// @ts-expect-error An opaque later operand does not repair an invalid operation.
command(git, 'gui', [{operand:'not-a-gui-operation'}, {operand:unrelatedGuiString}]);
export type NoDirectTclVersion = Reject<CheckedCommandArguments<'gui', readonly [readonly ['--version']], {guiLaunch:'direct-tcl'}>>;

// @ts-expect-error The UI cannot consume two remaining words; one trace removal cannot repair them.
command(git, 'gui gui', [{operand:unrelatedGuiString}, {operand:unrelatedGuiString}]);
