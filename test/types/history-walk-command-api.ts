import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'rev-list', [{ operand: 'HEAD' }]);
command(git, 'rev-list', [['--count'], ['--all']]);
command(git, 'rev-list', [['--objects']]);
command(git, 'rev-list', [['--stdin']]);
command(git, 'rev-list', [['-p'], ['-s'], { operand: 'HEAD' }]);
command(git, 'rev-list', [['--notes'], ['--no-notes'], { operand: 'HEAD' }]);
command(git, 'rev-list', [['--exclude-promisor-objects'], ['--missing', 'unknown'], { operand: 'HEAD' }]);
command(git, 'rev-list', [['--missing', 'print'], ['--missing', 'error'], ['--exclude-promisor-objects'], { operand: 'HEAD' }]);
// @ts-expect-error Unknown missing actions preserve the previous recognized selection.
command(git, 'rev-list', [['--missing', 'print'], ['--missing', 'unknown'], ['--exclude-promisor-objects'], { operand: 'HEAD' }]);
// @ts-expect-error A source is required.
command(git, 'rev-list', []);
// @ts-expect-error rev-list rejects diff output.
command(git, 'rev-list', [['-p'], { operand: 'HEAD' }]);
// @ts-expect-error Notes are not supported.
command(git, 'rev-list', [['--notes'], { operand: 'HEAD' }]);
// @ts-expect-error Default notes apply without an explicit selection.
command(git, 'rev-list', [['--show-notes-by-default'], { operand: 'HEAD' }]);
// @ts-expect-error NUL output conflicts with header output.
command(git, 'rev-list', [['-z'], ['--pretty', 'oneline'], { operand: 'HEAD' }]);
// @ts-expect-error NUL output conflicts with marked output.
command(git, 'rev-list', [['-z'], ['--left-right'], { operand: 'HEAD' }]);
// @ts-expect-error Marked object counts are unsupported.
command(git, 'rev-list', [['--objects'], ['--count'], ['--cherry-mark'], { operand: 'HEAD' }]);
command(git, 'diff', [['--diff-algorithm', 'DeFaUlT']]);
command(git, 'log', [['--diff-algorithm', 'HiStOgRaM']]);
command(git, 'bundle create', [['--version', 3], { operand: 'out.bundle' }, { operand: '--all' }]);
command(git, 'bundle verify', [{ operand: 'out.bundle' }, { operand: 'ignored' }]);
command(git, 'bundle list-heads', [{ operand: 'out.bundle' }]);
command(git, 'bundle unbundle', [{ operand: 'out.bundle' }]);
// @ts-expect-error A bundle file is required.
command(git, 'bundle verify', []);
// @ts-expect-error Unsupported bundle version.
command(git, 'bundle create', [['--version', 4], { operand: 'out.bundle' }, { operand: '--all' }]);
command(git, 'history fixup', [['--dry-run'], ['--empty', 'keep'], { operand: 'HEAD' }]);
command(git, 'history reword', [['--dry-run'], ['--update-refs', 'head'], { operand: 'HEAD' }]);
command(git, 'history split', [['--dry-run'], { operand: 'HEAD' }, { operand: 'tracked' }]);
// @ts-expect-error Native history callback is case-sensitive.
command(git, 'history fixup', [['--empty', 'KEEP'], { operand: 'HEAD' }]);
// @ts-expect-error Reword takes one revision.
command(git, 'history reword', []);
command(git, 'repo info', [['--format', 'table'], ['-z'], ['--keys']]);
command(git, 'repo info', [{ operand: 'object.format' }]);
command(git, 'repo structure', [['--format', 'table']]);
// @ts-expect-error Table formatting is not supported by info's final state.
command(git, 'repo info', [['--format', 'table']]);
// @ts-expect-error All and explicit keys conflict.
command(git, 'repo info', [['--all'], { operand: 'object.format' }]);
// @ts-expect-error The callback rejects unknown values before later correction.
command(git, 'repo structure', [['--format', 'unknown'], ['--format', 'lines']]);

// Native --missing=print conflicts here, while unknown preserves the previous
// selection. Every possible value must remain represented in the parser state.
declare const maybePrint: 'print' | 'unknown';
// @ts-expect-error The print member can conflict with promisor exclusion.
command(git, 'rev-list', [['--missing', maybePrint], ['--exclude-promisor-objects'], ['--all']]);
declare const errorOrUnknown: 'error' | 'unknown';
command(git, 'rev-list', [['--missing', errorOrUnknown], ['--exclude-promisor-objects'], ['--all']]);
declare const printTemplate: `print${string}`;
// @ts-expect-error The template can contain the recognized print action.
command(git, 'rev-list', [['--missing', printTemplate], ['--exclude-promisor-objects'], ['--all']]);
declare const opaqueAction: string & { readonly actionBrand: unique symbol };
// @ts-expect-error An opaque action may select a conflicting recognized action.
command(git, 'rev-list', [['--missing', opaqueAction], ['--exclude-promisor-objects'], ['--all']]);
command(git, 'rev-list', [['--missing', opaqueAction], ['--all']]);

// A subsequent recognized action replaces every possible prior selection.
command(git, 'rev-list', [['--missing', maybePrint], ['--missing', 'error'], ['--exclude-promisor-objects'], ['--all']]);
// @ts-expect-error A subsequent unknown action preserves the possible print selection.
command(git, 'rev-list', [['--missing', maybePrint], ['--missing', 'unknown'], ['--exclude-promisor-objects'], ['--all']]);

// @ts-expect-error An output path alone selects no references for a bundle.
command(git, 'bundle create', [{ operand: 'out.bundle' }]);
command(git, 'bundle create', [{ operand: 'out.bundle' }, { operand: '--stdin' }], { stdin: 'HEAD\n' });

// The default revision is used when no other revision source was supplied.
command(git, 'rev-list', [['--default', 'HEAD']]);
