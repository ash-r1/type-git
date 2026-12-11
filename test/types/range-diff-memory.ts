import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
declare const dynamic: string;
command(git, 'range-diff', [['--max-memory', '0'], ['-h']]);
command(git, 'range-diff', [['--max-memory', '1'], ['-h']]);
command(git, 'range-diff', [['--max-memory', '+1'], ['-h']]);
command(git, 'range-diff', [['--max-memory', ' 1'], ['-h']]);
command(git, 'range-diff', [['--max-memory', '1k'], ['-h']]);
command(git, 'range-diff', [['--max-memory', '1K'], ['-h']]);
command(git, 'range-diff', [['--max-memory', '0x10'], ['-h']]);
command(git, 'range-diff', [['--max-memory', '010'], ['-h']]);
command(git, 'range-diff', [['--max-memory', '1g'], ['-h']]);
command(git, 'range-diff', [['--max-memory', '4294967296'], ['-h']]);
command(git, 'range-diff', [['--max-memory', '18446744073709551615'], ['-h']]);
command(git, 'range-diff', [['--max-memory', dynamic], ['-h']]);
command(git, 'range-diff', [['--no-max-memory'], ['-h']]);
command(git, 'range-diff', [['-h'], ['--max-memory', 'bad']]);
// @ts-expect-error A reached memory-size callback rejects this literal.
command(git, 'range-diff', [['--max-memory', ""], ['-h']]);
// @ts-expect-error A reached memory-size callback rejects this literal.
command(git, 'range-diff', [['--max-memory', "-1"], ['-h']]);
// @ts-expect-error A reached memory-size callback rejects this literal.
command(git, 'range-diff', [['--max-memory', "08"], ['-h']]);
// @ts-expect-error A reached memory-size callback rejects this literal.
command(git, 'range-diff', [['--max-memory', "18446744073709551616"], ['-h']]);
// @ts-expect-error A reached memory-size callback rejects this literal.
command(git, 'range-diff', [['--max-memory', "bad"], ['-h']]);
// @ts-expect-error A reached memory-size callback rejects this literal.
command(git, 'range-diff', [['--max-memory', "1GB"], ['-h']]);
// @ts-expect-error A reached memory-size callback rejects this literal.
command(git, 'range-diff', [['--max-memory', "1.0"], ['-h']]);
// @ts-expect-error A reached memory-size callback rejects this literal.
command(git, 'range-diff', [['--max-memory', "1\n"], ['-h']]);
// @ts-expect-error A reached memory-size callback rejects this literal.
command(git, 'range-diff', [['--max-memory', "+"], ['-h']]);
// @ts-expect-error A reached memory-size callback rejects this literal.
command(git, 'range-diff', [['--max-memory', "١"], ['-h']]);
command(git, 'range-diff', [['--max-memory', 1], ['-h']]);
command(git, 'range-diff', [['--max-memory', 4294967296n], ['-h']]);
command(git, 'range-diff', [['--help-all'], ['--max-memory', 'bad']]);
// @ts-expect-error A later valid setting cannot repair an earlier invalid callback.
command(git, 'range-diff', [['--max-memory', 'bad'], ['--max-memory', '1k'], ['-h']]);
// @ts-expect-error No-op negation does not repair an earlier invalid callback.
command(git, 'range-diff', [['--max-memory', 'bad'], ['--no-max-memory'], ['-h']]);
// @ts-expect-error Required values cannot be omitted.
command(git, 'range-diff', [['--max-memory'], ['-h']]);
// @ts-expect-error Negation is valueless.
command(git, 'range-diff', [['--no-max-memory', '1'], ['-h']]);
// @ts-expect-error NUL stays invalid after an early help exit.
command(git, 'range-diff', [['-h'], ['--max-memory', '1\0']]);
command(git, 'range-diff', [['-h'], ['--type-git-unknown-tail']]);
command(git, 'range-diff', [['--max-memory', '1k'], ['-h'], ['--type-git-unknown-tail', 'raw']]);
// @ts-expect-error An earlier invalid callback is not repaired by a help exit with raw tail.
command(git, 'range-diff', [['--max-memory', 'bad'], ['-h'], ['--type-git-unknown-tail']]);
// @ts-expect-error Unknown words are not permitted before a reached help exit.
command(git, 'range-diff', [['--type-git-unknown-tail'], ['-h']]);
// @ts-expect-error Raw ignored words retain independent NUL validation.
command(git, 'range-diff', [['-h'], ['--type-git-unknown-tail', 'x\0']]);
