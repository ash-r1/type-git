import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
import type { GitCommandArgument } from '../../src/strict/index.js';
declare const git: GitContext;
declare const colorOrPrefix: '--color' | '--src-prefix';

// diff: accepted modes are ASCII case insensitive; the bare option means always.
command(git, 'diff', [['--color', 'AuTo'], ['-h']]);
command(git, 'diff', [['--color'], ['-h']]);
// @ts-expect-error Invalid color callbacks before help are reached.
command(git, 'diff', [['--color', 'invalid'], ['-h']]);
// @ts-expect-error Every possible reached flag must accept its value.
command(git, 'diff', [[colorOrPrefix, 'invalid'], ['-h']]);
// @ts-expect-error This parser continues checking color callbacks after short help.
command(git, 'diff', [['-h'], ['--color', 'invalid']]);
// @ts-expect-error Even ignored color values cannot contain NUL.
command(git, 'diff', [['-h'], ['--color', '\0']]);

// diff-files: accepted modes are ASCII case insensitive; the bare option means always.
command(git, 'diff-files', [['--color', 'AuTo'], ['-h']]);
command(git, 'diff-files', [['--color'], ['-h']]);
// @ts-expect-error Invalid color callbacks before help are reached.
command(git, 'diff-files', [['--color', 'invalid'], ['-h']]);
// @ts-expect-error Every possible reached flag must accept its value.
command(git, 'diff-files', [[colorOrPrefix, 'invalid'], ['-h']]);
// @ts-expect-error This parser continues checking color callbacks after short help.
command(git, 'diff-files', [['-h'], ['--color', 'invalid']]);
// @ts-expect-error Even ignored color values cannot contain NUL.
command(git, 'diff-files', [['-h'], ['--color', '\0']]);

// diff-index: accepted modes are ASCII case insensitive; the bare option means always.
command(git, 'diff-index', [['--color', 'AuTo'], ['-h']]);
command(git, 'diff-index', [['--color'], ['-h']]);
// @ts-expect-error Invalid color callbacks before help are reached.
command(git, 'diff-index', [['--color', 'invalid'], ['-h']]);
// @ts-expect-error Every possible reached flag must accept its value.
command(git, 'diff-index', [[colorOrPrefix, 'invalid'], ['-h']]);
// @ts-expect-error This parser continues checking color callbacks after short help.
command(git, 'diff-index', [['-h'], ['--color', 'invalid']]);
// @ts-expect-error Even ignored color values cannot contain NUL.
command(git, 'diff-index', [['-h'], ['--color', '\0']]);

// diff-tree: accepted modes are ASCII case insensitive; the bare option means always.
command(git, 'diff-tree', [['--color', 'AuTo'], ['-h']]);
command(git, 'diff-tree', [['--color'], ['-h']]);
// @ts-expect-error Invalid color callbacks before help are reached.
command(git, 'diff-tree', [['--color', 'invalid'], ['-h']]);
// @ts-expect-error Every possible reached flag must accept its value.
command(git, 'diff-tree', [[colorOrPrefix, 'invalid'], ['-h']]);
// @ts-expect-error This parser continues checking color callbacks after short help.
command(git, 'diff-tree', [['-h'], ['--color', 'invalid']]);
// @ts-expect-error Even ignored color values cannot contain NUL.
command(git, 'diff-tree', [['-h'], ['--color', '\0']]);

// rev-list: accepted modes are ASCII case insensitive; the bare option means always.
command(git, 'rev-list', [['--color', 'AuTo'], ['-h']]);
command(git, 'rev-list', [['--color'], ['-h']]);
// @ts-expect-error Invalid color callbacks before help are reached.
command(git, 'rev-list', [['--color', 'invalid'], ['-h']]);
// @ts-expect-error Every possible reached flag must accept its value.
command(git, 'rev-list', [[colorOrPrefix, 'invalid'], ['-h']]);
// @ts-expect-error This parser continues checking color callbacks after short help.
command(git, 'rev-list', [['-h'], ['--color', 'invalid']]);
// @ts-expect-error Even ignored color values cannot contain NUL.
command(git, 'rev-list', [['-h'], ['--color', '\0']]);

// diff --no-index: accepted modes are ASCII case insensitive; the bare option means always.
command(git, 'diff --no-index', [['--color', 'AuTo'], ['-h']]);
command(git, 'diff --no-index', [['--color'], ['-h']]);
// @ts-expect-error Invalid color callbacks before help are reached.
command(git, 'diff --no-index', [['--color', 'invalid'], ['-h']]);
// @ts-expect-error Every possible reached flag must accept its value.
command(git, 'diff --no-index', [[colorOrPrefix, 'invalid'], ['-h']]);
// Native local usage stops before the later callback.
command(git, 'diff --no-index', [['-h'], ['--color', 'invalid']]);
command(git, 'diff --no-index', [['-h'], ['--unknown-tail', 'kept']]);
// @ts-expect-error Even ignored color values cannot contain NUL.
command(git, 'diff --no-index', [['-h'], ['--color', '\0']]);

// range-diff: accepted modes are ASCII case insensitive; the bare option means always.
command(git, 'range-diff', [['--color', 'AuTo'], ['-h']]);
command(git, 'range-diff', [['--color'], ['-h']]);
// @ts-expect-error Invalid color callbacks before help are reached.
command(git, 'range-diff', [['--color', 'invalid'], ['-h']]);
// @ts-expect-error Every possible reached flag must accept its value.
command(git, 'range-diff', [[colorOrPrefix, 'invalid'], ['-h']]);
// Native local usage stops before the later callback.
command(git, 'range-diff', [['-h'], ['--color', 'invalid']]);
command(git, 'range-diff', [['-h'], ['--unknown-tail', 'kept']]);
// @ts-expect-error Even ignored color values cannot contain NUL.
command(git, 'range-diff', [['-h'], ['--color', '\0']]);

// diff-pairs: accepted modes are ASCII case insensitive; the bare option means always.
command(git, 'diff-pairs', [['--color', 'AuTo'], ['-h']]);
command(git, 'diff-pairs', [['--color'], ['-h']]);
// @ts-expect-error Invalid color callbacks before help are reached.
command(git, 'diff-pairs', [['--color', 'invalid'], ['-h']]);
// @ts-expect-error Every possible reached flag must accept its value.
command(git, 'diff-pairs', [[colorOrPrefix, 'invalid'], ['-h']]);
// Native local usage stops before the later callback.
command(git, 'diff-pairs', [['-h'], ['--color', 'invalid']]);
command(git, 'diff-pairs', [['-h'], ['--unknown-tail', 'kept']]);
// @ts-expect-error Even ignored color values cannot contain NUL.
command(git, 'diff-pairs', [['-h'], ['--color', '\0']]);

// backfill: accepted modes are ASCII case insensitive; the bare option means always.
command(git, 'backfill', [['--color', 'AuTo'], ['-h']]);
command(git, 'backfill', [['--color'], ['-h']]);
// The initial parse-options help exit precedes retained revision callbacks.
command(git, 'backfill', [['--color', 'invalid'], ['-h']]);
command(git, 'backfill', [['-h'], ['--color', 'invalid']]);
// @ts-expect-error Reached retained color callbacks reject invalid modes.
command(git, 'backfill', [['--color', 'invalid']]);
// @ts-expect-error Even ignored color values cannot contain NUL.
command(git, 'backfill', [['-h'], ['--color', '\0']]);

// last-modified: accepted modes are ASCII case insensitive; the bare option means always.
command(git, 'last-modified', [['--color', 'AuTo'], ['-h']]);
command(git, 'last-modified', [['--color'], ['-h']]);
// The initial parse-options help exit precedes retained revision callbacks.
command(git, 'last-modified', [['--color', 'invalid'], ['-h']]);
command(git, 'last-modified', [['-h'], ['--color', 'invalid']]);
// @ts-expect-error Reached retained color callbacks reject invalid modes.
command(git, 'last-modified', [['--color', 'invalid']]);
// @ts-expect-error Even ignored color values cannot contain NUL.
command(git, 'last-modified', [['-h'], ['--color', '\0']]);

// replay: accepted modes are ASCII case insensitive; the bare option means always.
command(git, 'replay', [['--color', 'AuTo'], ['-h']]);
command(git, 'replay', [['--color'], ['-h']]);
// The initial parse-options help exit precedes retained revision callbacks.
command(git, 'replay', [['--color', 'invalid'], ['-h']]);
command(git, 'replay', [['-h'], ['--color', 'invalid']]);
// @ts-expect-error Reached retained color callbacks reject invalid modes.
command(git, 'replay', [['--color', 'invalid']]);
// @ts-expect-error Even ignored color values cannot contain NUL.
command(git, 'replay', [['-h'], ['--color', '\0']]);

// Usage exits do not widen ordinary dynamic enum vocabulary.
// @ts-expect-error Unknown word-diff styles remain outside the ordinary argument type.
export const invalidNoIndexWordDiff: readonly GitCommandArgument<'diff --no-index'>[] = [['--word-diff', 'invalid']];

// Full usage follows the same initial parser exit for deferred callbacks.
command(git, 'backfill', [['--color', 'invalid'], ['--help-all']]);
command(git, 'backfill', [['--help-all'], ['--color', 'invalid']]);
command(git, 'last-modified', [['--color', 'invalid'], ['--help-all']]);
command(git, 'last-modified', [['--help-all'], ['--color', 'invalid']]);
command(git, 'replay', [['--color', 'invalid'], ['--help-all']]);
command(git, 'replay', [['--help-all'], ['--color', 'invalid']]);
// @ts-expect-error Multiword full help is not an early revision-parser exit.
command(git, 'diff-files', [['--color', 'always'], ['--help-all']]);
// @ts-expect-error Multiword full help is not an early revision-parser exit.
command(git, 'diff-index', [['--color', 'always'], ['--help-all']]);
// @ts-expect-error Multiword full help is not an early revision-parser exit.
command(git, 'diff-tree', [['--color', 'always'], ['--help-all']]);
// @ts-expect-error Multiword full help is not an early revision-parser exit.
command(git, 'rev-list', [['--color', 'always'], ['--help-all']]);
