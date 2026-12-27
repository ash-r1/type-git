import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
import type { GitCommandArgument } from '../../src/commands/types.js';
declare const git: GitContext;
command(git, 'hash-object', [{ operand: 'file' }]);
command(git, 'log', [['--format', 'text'], ['-h']]);
command(git, 'config', [{ operand: 'get' }, { operand: 'a.key' }]);
// @ts-expect-error An operand cannot contain NUL even when help suppresses semantic rules.
command(git, 'log', [['-h'], { operand: 'a\0b' }]);
// @ts-expect-error A long option value cannot contain NUL.
command(git, 'log', [['--format', 'a\0b'], ['-h']]);
// @ts-expect-error A short option value cannot contain NUL.
command(git, 'commit', [['-m', 'a\0b'], ['-h']]);
// @ts-expect-error Root dispatch must retain the argv string restriction.
command(git, 'config', [{ operand: 'get' }, { operand: 'a\0b' }]);
// @ts-expect-error NUL is forbidden after the end-of-options marker as well.
command(git, 'log', [['--'], { operand: 'a\0b' }]);
// @ts-expect-error LFS uses the same OS argv representation.
command(git, 'lfs pointer', [['--file', 'a\0b']]);
declare const union: 'valid' | 'bad\0value';
// @ts-expect-error An invalid member of a literal union must not escape checking.
command(git, 'hash-object', [{ operand: union }]);
declare const knownNulTemplate: `${string}\0${string}`;
// @ts-expect-error A template with a known NUL cannot be serialized.
command(git, 'log', [['--format', knownNulTemplate], ['-h']]);
declare const dynamic: string;
command(git, 'log', [['--format', dynamic], ['-h']]);
command(git, 'hash-object', [{ operand: dynamic }]);
declare const dynamicArgs: readonly GitCommandArgument<'log'>[];
command(git, 'log', dynamicArgs);

// stdin is a data stream and can carry NUL.
command(git, 'hash-object', [['--stdin']], { stdin: 'a\0b' });

// @ts-expect-error A dynamic value in another token cannot mask a known bad operand.
command(git, 'log', [['--format', dynamic], { operand: 'a\0b' }, ['-h']]);
// @ts-expect-error A dynamic operand cannot mask a known bad option value.
command(git, 'log', [['--format', 'a\0b'], { operand: dynamic }, ['-h']]);
// @ts-expect-error Even an unresolved dispatched operation cannot carry a known NUL value.
command(git, 'config', [{ operand: dynamic }, ['--file', 'a\0b']]);
command(git, 'config', [{ operand: dynamic }, ['--file', 'path']]);

declare const variadicBad: readonly [readonly ['--format', 'bad\0value'], ...{ readonly operand: string }[]];
// @ts-expect-error Known NUL in a variadic prefix is checked before the length escape.
command(git, 'log', variadicBad);
declare const badArray: readonly { readonly operand: 'bad\0value' }[];
// @ts-expect-error Known bad array element is not an unknown runtime string.
command(git, 'hash-object', badArray);
declare const variadicGood: readonly [readonly ['--format', 'text'], ...{ readonly operand: string }[]];
command(git, 'log', variadicGood);
