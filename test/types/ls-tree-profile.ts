import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
import type { CheckedCommandArguments } from '../../src/commands/types.js';
declare const git: GitContext;
command(git, 'ls-tree', [['--help-all']]);
command(git, 'ls-tree', [['--git-completion-helper']]);
command(git, 'ls-tree', [['--git-completion-helper-all']]);
command(git, 'ls-tree', [['-h'], ['--abbrev', 'bad']]);
command(git, 'ls-tree', [['--long'], ['--name-only'], ['-h']]);
command(git, 'ls-tree', [['--name-only'], ['--name-status'], ['--help-all']]);
command(git, 'ls-tree', [['-h'], ['--long'], ['--name-only'], ['--object-only']]);
command(git, 'ls-tree', [['--full-tree'], ['--help']]);
command(git, 'ls-tree', [['--help-all'], ['--'], { operand: '-h' }]);
// @ts-expect-error A reached malformed abbreviation remains invalid.
command(git, 'ls-tree', [['--abbrev', 'bad'], ['-h']]);
// The legacy bit family also permits this ordinary tree listing.
command(git, 'ls-tree', [['--long'], ['--name-only'], { operand: 'HEAD' }]);
// @ts-expect-error Modern-only object mode cannot borrow the old bit-mode family.
command(git, 'ls-tree', [['--long'], ['--object-only'], ['-h']]);
// @ts-expect-error A newer-only format cannot be mixed with legacy-only mode acceptance.
command(git, 'ls-tree', [['--long'], ['--name-only'], ['--format', '%(path)'], ['-h']]);
// @ts-expect-error Required help-looking values do not create an exit.
command(git, 'ls-tree', [['--format', '-h'], ['--abbrev', 'bad']]);
// @ts-expect-error Reached multiword completion remains invalid.
command(git, 'ls-tree', [['--git-completion-helper'], ['--help-all']]);
// @ts-expect-error Shape constraints remain after help.
command(git, 'ls-tree', [['-h'], ['--long', true]]);
// @ts-expect-error NUL remains impossible after help.
command(git, 'ls-tree', [['-h'], { operand: '\0' }]);
declare const lsTreeMaybeHelp: '-h' | '--full-tree';
// @ts-expect-error The non-help union arm still reaches the malformed callback.
command(git, 'ls-tree', [[lsTreeMaybeHelp], ['--abbrev', 'bad']]);
declare const lsTreeMixedMode: '--long' | '--object-only';
// @ts-expect-error Both modern mode arms conflict; the old alternative cannot lose the newer-only arm.
command(git, 'ls-tree', [[lsTreeMixedMode], ['--name-only'], ['-h']]);
command(git, 'ls-tree', [['--long'], { operand: 'HEAD' }]);
// @ts-expect-error Neither family permits a listing without its tree operand.
command(git, 'ls-tree', [['--long'], ['--name-only']]);
// @ts-expect-error Native abbreviation parsing still rejects a reached malformed value.
command(git, 'ls-tree', [['--long'], ['--name-only'], ['--abbrev', 'bad'], { operand: 'HEAD' }]);
// @ts-expect-error Neither family permits this combination: new object-only conflicts in modern and is absent in old Git.
command(git, 'ls-tree', [['--long'], ['--name-only'], ['--object-only'], { operand: 'HEAD' }]);
type Assert<T extends true> = T;
type Equal<A,B> = [A] extends [B] ? [B] extends [A] ? true : false : false;
type OldModes = readonly [readonly ['--long'], readonly ['--name-only'], readonly ['-h']];
type OrdinaryLong = readonly [readonly ['--long'], {readonly operand:'HEAD'}];
type OldModesWithoutHelp = readonly [readonly ['--long'], readonly ['--name-only'], {readonly operand:'HEAD'}];
type HelpWithNewFormat = readonly [readonly ['--long'], readonly ['--format','%(path)'], readonly ['-h']];
type SafeHelpOrLong = readonly [readonly ['-h' | '--long'], {readonly operand:'HEAD'}];
type UnsafeTupleUnion = OldModes | readonly [readonly ['--long'], readonly ['--object-only'], readonly ['-h']];
type InvalidOrdinaryModes = readonly [readonly ['--long'], readonly ['--name-only'], readonly ['--object-only'], {readonly operand:'HEAD'}];
type UnsafeOrdinaryTupleUnion = OrdinaryLong | InvalidOrdinaryModes;
type OldOrdinaryTupleUnion = OrdinaryLong | OldModesWithoutHelp;
type SafeOrdinaryAndLegacyHelp = OrdinaryLong | OldModes;
type NameAliasesWithoutHelp = readonly [readonly ['--name-only'], readonly ['--name-status'], {readonly operand:'HEAD'}];
export type LsTreeModePins = readonly [
 Assert<Equal<CheckedCommandArguments<'ls-tree', NameAliasesWithoutHelp, {lsTreeModes:'bits'}>, NameAliasesWithoutHelp>>,
 Assert<Equal<CheckedCommandArguments<'ls-tree', NameAliasesWithoutHelp, {lsTreeModes:'cmdmode'}>, never>>,
 Assert<Equal<CheckedCommandArguments<'ls-tree', OldOrdinaryTupleUnion, {lsTreeModes:'bits'}>, OldOrdinaryTupleUnion>>,
 Assert<Equal<CheckedCommandArguments<'ls-tree', OldOrdinaryTupleUnion>, OldOrdinaryTupleUnion>>,
 Assert<Equal<CheckedCommandArguments<'ls-tree', OldModesWithoutHelp, {lsTreeModes:'cmdmode'}>, never>>,
 Assert<Equal<CheckedCommandArguments<'ls-tree', UnsafeOrdinaryTupleUnion, {lsTreeModes:'bits'}>, never>>,
 Assert<Equal<CheckedCommandArguments<'ls-tree', UnsafeOrdinaryTupleUnion>, never>>,
 Assert<Equal<CheckedCommandArguments<'ls-tree', SafeOrdinaryAndLegacyHelp, {lsTreeModes:'bits'}>, SafeOrdinaryAndLegacyHelp>>,
 Assert<Equal<CheckedCommandArguments<'ls-tree', SafeOrdinaryAndLegacyHelp>, SafeOrdinaryAndLegacyHelp>>,
 Assert<Equal<CheckedCommandArguments<'ls-tree', UnsafeTupleUnion, {lsTreeModes:'bits'}>, never>>,
 Assert<Equal<CheckedCommandArguments<'ls-tree', UnsafeTupleUnion>, never>>,
 Assert<Equal<CheckedCommandArguments<'ls-tree', SafeHelpOrLong, {lsTreeModes:'bits'}>, SafeHelpOrLong>>,
 Assert<Equal<CheckedCommandArguments<'ls-tree', SafeHelpOrLong, {lsTreeModes:'cmdmode'}>, SafeHelpOrLong>>,
 Assert<Equal<CheckedCommandArguments<'ls-tree', HelpWithNewFormat, {lsTreeModes:'bits'}>, never>>,
 Assert<Equal<CheckedCommandArguments<'ls-tree', HelpWithNewFormat, {lsTreeModes:'cmdmode'}>, HelpWithNewFormat>>,
 Assert<Equal<CheckedCommandArguments<'ls-tree', OrdinaryLong, {lsTreeModes:'bits'}>, OrdinaryLong>>,
 Assert<Equal<CheckedCommandArguments<'ls-tree', OrdinaryLong, {lsTreeModes:'cmdmode'}>, OrdinaryLong>>,
 Assert<Equal<CheckedCommandArguments<'ls-tree', OldModesWithoutHelp, {lsTreeModes:'bits'}>, OldModesWithoutHelp>>,
 Assert<Equal<CheckedCommandArguments<'ls-tree', OldModes, {lsTreeModes:'bits'}>, OldModes>>,
 Assert<Equal<CheckedCommandArguments<'ls-tree', OldModes, {lsTreeModes:'cmdmode'}>, never>>
];
