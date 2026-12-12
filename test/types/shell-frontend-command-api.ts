import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'shell', []);
command(git, 'shell', [['-c', 'custom argument']]);
command(git, 'shell', [{ operand: 'cvs server' }]);
// @ts-expect-error Command mode takes no extra words.
command(git, 'shell', [['-c', 'custom'], { operand: 'extra' }]);
// @ts-expect-error Repeating -c is a native argc error.
command(git, 'shell', [['-c', 'custom'], ['-c', 'custom']]);
// @ts-expect-error Only the special compatibility word is accepted without -c.
command(git, 'shell', [{ operand: 'custom' }]);
command(git, 'filter-branch', [['--env-filter', ':'], ['--'], { operand: 'HEAD' }]);
// @ts-expect-error Even an empty explicit commit filter conflicts with prune-empty.
command(git, 'filter-branch', [['--prune-empty'], ['--commit-filter', '']]);
command(git, 'quiltimport', [['--dry-run'], { operand: 'ignored' }]);
command(git, 'instaweb', [{ operand: 'start' }, { operand: 'stop' }]);
// @ts-expect-error All action words are checked, not just operand zero.
command(git, 'instaweb', [{ operand: 'stop' }, { operand: 'unknown' }]);
command(git, 'instaweb stop', [['--port', 'unvalidated-by-stop']]);
// @ts-expect-error Git installs this as a sourced library, not a standalone command.
command(git, 'sh-setup', [{ operand: '-h' }]);
// @ts-expect-error The other sourced library is not a standalone command either.
command(git, 'sh-i18n', [{ operand: '-h' }]);


import type { Constraint } from '../../src/constraints/model.js';
const valueRule: Extract<Constraint, { kind: 'value' }> = {
  id: 'test.value-discrimination', kind: 'value', key: 'action', allowed: ['stop'],
  origin: 'git', source: 'fixture', reason: 'Value rules retain a separate discriminator.',
};
const elementRule = {
  id: 'test.elements-discrimination', kind: 'elements', key: 'actions', allowed: ['stop'],
  origin: 'git', source: 'fixture', reason: 'Element rules retain a separate discriminator.',
} as const satisfies Extract<Constraint, { kind: 'elements' }>;
void [valueRule, elementRule];
declare const dynamicAction: string;
declare const opaqueAction: string & { readonly __action: unique symbol };
declare const templateAction: `st${string}`;
command(git, 'instaweb', [{ operand: dynamicAction }]);
command(git, 'instaweb', [{ operand: opaqueAction }]);
command(git, 'instaweb', [{ operand: templateAction }]);
declare const mixedAction: 'stop' | 'invalid';
// @ts-expect-error All finite element alternatives must be valid actions.
command(git, 'instaweb', [{ operand: mixedAction }]);


import type { Constrained } from '../../src/constraints/types.js';
// @ts-expect-error Known object elements cannot belong to a primitive vocabulary.
const invalidObjects: Constrained<{ actions: readonly object[] }, readonly [typeof elementRule]> = { actions: [{}] };
void invalidObjects;


command(git, 'shell', [['--help']]);
command(git, 'shell', [['--help'], { operand: 'ignored' }]);
// @ts-expect-error Global documentation dispatch only starts at the first argument.
command(git, 'shell', [['-c', 'fixture'], ['--help']]);
// @ts-expect-error Short -h is not the global documentation dispatcher here.
command(git, 'shell', [['-h']]);


import type { GitCommandName } from '../../src/commands/types.js';
type AssertNoCommand<T extends never> = T;
export type SourcedLibrariesHaveNoStandaloneCommand = AssertNoCommand<
  Extract<GitCommandName, 'sh-setup' | 'sh-i18n'>
>;


command(git, 'filter-branch', [['-h']]);
command(git, 'filter-branch', [['--help']]);
// @ts-expect-error Late short help does not invoke the sourced-library early exit.
command(git, 'filter-branch', [['--prune-empty'], ['--commit-filter', ''], ['-h']]);
// @ts-expect-error Late long help is not Git's global documentation dispatch.
command(git, 'filter-branch', [['--prune-empty'], ['--commit-filter', ''], ['--help']]);

// First-word documentation dispatch belongs to git-help, including its usage-exit profile.
command(git, 'shell', [['--help'], ['--help']]);
// @ts-expect-error A help flag still cannot take a value.
command(git, 'shell', [['--help'], ['--help', 'extra']]);
// @ts-expect-error Unknown option shapes remain rejected after documentation dispatch.
command(git, 'shell', [['--help'], ['--unknown']]);
// @ts-expect-error OS argument strings cannot contain NUL, even after help.
command(git, 'shell', [['--help'], { operand: 'a\0b' }]);

// Manual format selectors are git-help options only after exact first-word --help.
command(git, 'shell', [['--help'], ['--man']]);
command(git, 'shell', [['--help'], ['-m']]);
command(git, 'shell', [['--help'], ['--no-man']]);
command(git, 'filter-branch', [['--help'], ['--no-man'], ['--man']]);
declare const manualSelector: '--man' | '-m' | '--no-man';
command(git, 'shell', [['--help'], [manualSelector]]);
// @ts-expect-error A manual selector is not a local shell option.
command(git, 'shell', [['--man']]);
// @ts-expect-error These selectors are not local filter-branch options.
command(git, 'filter-branch', [['--no-man']]);
// @ts-expect-error A preceding local option does not enter documentation dispatch.
command(git, 'shell', [['-c', 'fixture'], ['--help'], ['--man']]);
// @ts-expect-error Manual selectors are value-less flags.
command(git, 'shell', [['--help'], ['--man', true]]);
// @ts-expect-error Unknown options are still rejected in a documentation tail.
command(git, 'shell', [['--help'], ['--unknown']]);
// @ts-expect-error NUL remains unrepresentable after manual selection.
command(git, 'shell', [['--help'], ['--man'], { operand: 'a\0b' }]);
declare const possibleFirstWord: '--help' | '--man';
// @ts-expect-error Every possible first word must select documentation dispatch.
command(git, 'shell', [[possibleFirstWord], ['--man']]);

// Context-dependent selectors require a provable documentation prefix on dynamic arrays.
declare const unprefixedManualArray: readonly (readonly ['--man'])[];
// @ts-expect-error An arbitrary-length array does not establish the documentation prefix.
command(git, 'shell', unprefixedManualArray);
declare const mixedDocumentationArray: readonly (readonly ['--help'] | readonly ['--man'])[];
// @ts-expect-error This array may start with a manual selector.
command(git, 'shell', mixedDocumentationArray);
declare const mixedDocumentationWord: readonly (readonly ['--help' | '--man'])[];
// @ts-expect-error A union inside a token must not hide the manual-selector alternative.
command(git, 'shell', mixedDocumentationWord);
declare const prefixedManualArray: readonly [readonly ['--help'], ...(readonly ['--man' | '-m' | '--no-man'])[]];
command(git, 'shell', prefixedManualArray);
declare const ordinaryShellArray: readonly (readonly ['-c', string])[];
command(git, 'shell', ordinaryShellArray);
declare const ordinaryHelpArray: readonly (readonly ['--help'])[];
command(git, 'shell', ordinaryHelpArray);


// Usage selectors belong to git-help after its exact first-word dispatcher.
command(git, 'shell', [['--help'], ['-h']]);
command(git, 'shell', [['--help'], ['--help-all']]);
command(git, 'filter-branch', [['--help'], ['--help-all']]);
command(git, 'merge-recursive', [['--help'], ['-h']]);
declare const usageSelector: '-h' | '--help-all';
command(git, 'shell', [['--help'], [usageSelector]]);
// @ts-expect-error This help spelling is not a local shell option.
command(git, 'shell', [['--help-all']]);
// @ts-expect-error It is not a local filter-branch option either.
command(git, 'filter-branch', [['--help-all']]);
// @ts-expect-error Usage selectors cannot carry values.
command(git, 'shell', [['--help'], ['-h', true]]);
// @ts-expect-error Usage selectors cannot bypass the argv string boundary.
command(git, 'shell', [['--help'], ['--help-all'], { operand: 'a\0b' }]);
declare const unprefixedUsageArray: readonly (readonly ['-h' | '--help-all'])[];
// @ts-expect-error Neither new shell flag establishes the documentation prefix.
command(git, 'shell', unprefixedUsageArray);
declare const unprefixedFilterBranchHelpAll: readonly (readonly ['--help-all'])[];
// @ts-expect-error Unlike -h, --help-all needs documentation dispatch here.
command(git, 'filter-branch', unprefixedFilterBranchHelpAll);
declare const mixedUsageArray: readonly (readonly ['--help'] | readonly ['-h'])[];
// @ts-expect-error An array of possible help flags does not guarantee first-word --help.
command(git, 'shell', mixedUsageArray);
declare const mixedUsageWord: readonly (readonly ['--help' | '--help-all'])[];
// @ts-expect-error A union inside one token must not hide a context-only flag.
command(git, 'shell', mixedUsageWord);
declare const prefixedUsageArray: readonly [readonly ['--help'], ...(readonly ['-h' | '--help-all' | '--man' | '-m' | '--no-man'])[]];
command(git, 'shell', prefixedUsageArray);
// Existing local help arrays must remain accepted without documentation dispatch.
declare const localFilterBranchHelp: readonly (readonly ['-h'])[];
command(git, 'filter-branch', localFilterBranchHelp);
declare const localMergeHelp: readonly (readonly ['-h' | '--help-all'])[];
command(git, 'merge-recursive', localMergeHelp);
command(git, 'merge-recursive-ours', localMergeHelp);
command(git, 'merge-recursive-theirs', localMergeHelp);
command(git, 'merge-subtree', localMergeHelp);


// Contextual listing selectors retain native version-dependent success or failure.
command(git, 'shell', [['--help'], ['--all']]);
command(git, 'shell', [['--help'], ['-a']]);
command(git, 'shell', [['--help'], ['--guides']]);
command(git, 'shell', [['--help'], ['-g']]);
command(git, 'shell', [['--help'], ['--no-all']]);
command(git, 'shell', [['--help'], ['--no-guides']]);
command(git, 'filter-branch', [['--help'], ['--all']]);
command(git, 'merge-recursive', [['--help'], ['--guides']]);
declare const listingSelector: '--all' | '-a' | '--guides' | '-g' | '--no-all' | '--no-guides';
command(git, 'shell', [['--help'], [listingSelector]]);
// @ts-expect-error Listing is not a local shell operation.
command(git, 'shell', [['--all']]);
// @ts-expect-error A local option before --help does not select documentation dispatch.
command(git, 'shell', [['-c', 'fixture'], ['--help'], ['--guides']]);
// @ts-expect-error Listing flags are value-less.
command(git, 'shell', [['--help'], ['-a', true]]);
// @ts-expect-error Listing never bypasses the OS argv boundary.
command(git, 'shell', [['--help'], ['--all'], { operand: 'a\0b' }]);
declare const unprefixedListingArray: readonly (readonly ['--all' | '--guides'])[];
// @ts-expect-error Context-only listing arrays need a guaranteed documentation prefix.
command(git, 'shell', unprefixedListingArray);
declare const mixedListingWords: readonly (readonly ['--help' | '--all'])[];
// @ts-expect-error Unions of words cannot prove a documentation prefix.
command(git, 'shell', mixedListingWords);
declare const mixedListingTokens: readonly (readonly ['--help'] | readonly ['-g'])[];
// @ts-expect-error Unions of whole tokens cannot prove a documentation prefix either.
command(git, 'shell', mixedListingTokens);
declare const prefixedListingArray: readonly [readonly ['--help'], ...(readonly [typeof listingSelector])[]];
command(git, 'shell', prefixedListingArray);
