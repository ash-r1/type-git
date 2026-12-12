import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'svn clone', [['--log-window-size', '18446744073709551616'], ['-h']]);
command(git, 'svn clone', [['--log-window-size', 18446744073709551616n], ['-h']]);
command(git, 'svn clone', [['--log-window-size', '1_000'], ['-h']]);
command(git, 'svn clone', [['--log-window-size', '1\n'], ['-h']]);
declare const integerText: `${number}`;
command(git, 'svn clone', [['--log-window-size', integerText], ['-h']]);
declare const opaqueIntegerText: string & { readonly integerInput: unique symbol };
command(git, 'svn clone', [['--log-window-size', opaqueIntegerText], ['-h']]);
declare const invalidOrOpaqueInteger: '1x' | typeof opaqueIntegerText;
// @ts-expect-error An opaque alternative does not repair a known invalid alternative.
command(git, 'svn clone', [['--log-window-size', invalidOrOpaqueInteger], ['-h']]);
// @ts-expect-error Getopt::Long rejects invalid integer literals before help.
command(git, 'svn clone', [['--log-window-size', '1x'], ['-h']]);
// @ts-expect-error The integer parser is decimal, not hexadecimal.
command(git, 'svn clone', [['--log-window-size', '0x10'], ['-h']]);
// @ts-expect-error Perl permits only one final LF.
command(git, 'svn clone', [['--log-window-size', '1\n\n'], ['-h']]);
// @ts-expect-error Unicode line separators are not the Perl final LF.
command(git, 'svn clone', [['--log-window-size', '1\u2028'], ['-h']]);
// @ts-expect-error The supplied number must serialize as an integer.
command(git, 'svn clone', [['--log-window-size', 1.5], ['-h']]);
command(git, 'svn', [{ operand: 'fetch' }, ['--revision', '1:5']]);
command(git, 'svn clone', [['--trunk', 'trunk'], ['--branches', 'a'], ['--branches', 'b'], { operand: 'file:///fixture' }]);
// @ts-expect-error Fetch takes at most one remote.
command(git, 'svn fetch', [{ operand: 'a' }, { operand: 'b' }]);
// @ts-expect-error Branch names cannot be empty.
command(git, 'svn branch', [{ operand: '' }]);
// @ts-expect-error Perl treats the string zero as false.
command(git, 'svn find-rev', [{ operand: '0' }]);
// @ts-expect-error A property value is required.
command(git, 'svn propset', [{ operand: 'name' }]);
command(git, 'svn propset', [{ operand: '' }, { operand: '' }]);
command(git, 'svn find-rev', [['--before'], ['--after'], { operand: 'r1' }]);
command(git, 'svn commit-diff', [{ operand: 'one' }, { operand: 'two' }]);
// @ts-expect-error Both explicit message sources conflict, even when empty.
command(git, 'svn commit-diff', [['-m', ''], ['-F', ''], { operand: 'one' }, { operand: 'two' }]);
// @ts-expect-error Metadata initialization permits only one field.
command(git, 'svn init', [['--rewrite-root', ''], ['--rewrite-uuid', '']]);
command(git, 'svn multi-init', []);
command(git, 'svn reset', []);
command(git, 'svn dcommit', [['-i', 'id'], ['--interactive']]);
// @ts-expect-error The global id declaration replaces dcommit's -i alias.
command(git, 'svn dcommit', [['-i']]);
// @ts-expect-error mixedCase fields are config-only, removed before GetOptions.
command(git, 'svn fetch', [['--noMetadata']]);
command(git, 'svn log', [{ operand: '--all' }, ['--limit', 2]]);
command(git, 'svn clone', [['--version']]);

// Long valid integer literals defer to runtime rather than imposing a compiler-size Git limit.
command(git, 'svn clone', [['--log-window-size', '111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111'], ['-h']]);

// Every expansion of these templates is rejected by native Getopt::Long.
declare const invalidIntegerPrefix: `x${string}`;
declare const invalidIntegerSuffix: `${number}x`;
// @ts-expect-error An unknown tail cannot repair a known invalid integer prefix.
command(git, 'svn clone', [['--log-window-size', invalidIntegerPrefix], ['-h']]);
// @ts-expect-error A known invalid suffix remains invalid with a dynamic numeric prefix.
command(git, 'svn clone', [['--log-window-size', invalidIntegerSuffix], ['-h']]);

declare const invalidIntegerDot: `.${string}`;
declare const invalidIntegerSpace: `${number} ${string}`;
// @ts-expect-error A known dot cannot occur in the native integer grammar.
command(git, 'svn clone', [['--log-window-size', invalidIntegerDot], ['-h']]);
// @ts-expect-error An unknown part cannot repair a known space.
command(git, 'svn clone', [['--log-window-size', invalidIntegerSpace], ['-h']]);
