import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
declare const dynamic: string;
command(git, 'pack-objects', [['--index-version', ""], ['-h']]);
command(git, 'pack-objects', [['--index-version', "0"], ['-h']]);
command(git, 'pack-objects', [['--index-version', "1"], ['-h']]);
command(git, 'pack-objects', [['--index-version', "2"], ['-h']]);
command(git, 'pack-objects', [['--index-version', "+1"], ['-h']]);
command(git, 'pack-objects', [['--index-version', " 1"], ['-h']]);
command(git, 'pack-objects', [['--index-version', ",1"], ['-h']]);
command(git, 'pack-objects', [['--index-version', "4294967296"], ['-h']]);
command(git, 'pack-objects', [['--index-version', "1,0x10"], ['-h']]);
command(git, 'pack-objects', [['--index-version', "1,010"], ['-h']]);
command(git, 'pack-objects', [['--index-version', "1,4294967296"], ['-h']]);
command(git, 'pack-objects', [['-h'], ['--index-version', 'bad']]);
command(git, 'pack-objects', [['--index-version', dynamic], ['-h']]);
// @ts-expect-error A reached native index-version parser rejects this literal.
command(git, 'pack-objects', [['--index-version', "3"], ['-h']]);
// @ts-expect-error A reached native index-version parser rejects this literal.
command(git, 'pack-objects', [['--index-version', "bad"], ['-h']]);
// @ts-expect-error A reached native index-version parser rejects this literal.
command(git, 'pack-objects', [['--index-version', "1,08"], ['-h']]);
// @ts-expect-error A reached native index-version parser rejects this literal.
command(git, 'pack-objects', [['--index-version', "1,2147483648"], ['-h']]);
command(git, 'index-pack', [['--index-version', ""], ['-h']]);
command(git, 'index-pack', [['--index-version', "0"], ['-h']]);
command(git, 'index-pack', [['--index-version', "1"], ['-h']]);
command(git, 'index-pack', [['--index-version', "2"], ['-h']]);
command(git, 'index-pack', [['--index-version', "+1"], ['-h']]);
command(git, 'index-pack', [['--index-version', " 1"], ['-h']]);
command(git, 'index-pack', [['--index-version', ",1"], ['-h']]);
command(git, 'index-pack', [['--index-version', "4294967296"], ['-h']]);
command(git, 'index-pack', [['--index-version', "1,0x10"], ['-h']]);
command(git, 'index-pack', [['--index-version', "1,010"], ['-h']]);
command(git, 'index-pack', [['--index-version', "1,4294967296"], ['-h']]);
command(git, 'index-pack', [['-h'], ['--index-version', 'bad']]);
command(git, 'index-pack', [['--index-version', dynamic], ['-h']]);
// @ts-expect-error A reached native index-version parser rejects this literal.
command(git, 'index-pack', [['--index-version', "3"], ['-h']]);
// @ts-expect-error A reached native index-version parser rejects this literal.
command(git, 'index-pack', [['--index-version', "bad"], ['-h']]);
// @ts-expect-error A reached native index-version parser rejects this literal.
command(git, 'index-pack', [['--index-version', "1,08"], ['-h']]);
// @ts-expect-error A reached native index-version parser rejects this literal.
command(git, 'index-pack', [['--index-version', "1,2147483648"], ['-h']]);
command(git, 'index-pack', [['--index-version', '1,'], ['-h']]);
// @ts-expect-error The pack-objects callback requires a value after a comma.
command(git, 'pack-objects', [['--index-version', '1,'], ['-h']]);
// @ts-expect-error A later valid value cannot repair an earlier invalid callback.
command(git, 'pack-objects', [['--index-version', 'bad'], ['--index-version', '1'], ['-h']]);
// @ts-expect-error Each finite union member must be accepted.
command(git, 'index-pack', [['--index-version', '1' as '1' | 'bad'], ['-h']]);
// @ts-expect-error Independent NUL validation is not bypassed by help.
command(git, 'index-pack', [['-h'], ['--index-version', '1\0']]);

// Long valid whitespace prefixes defer to runtime rather than exhausting the compiler.
command(git, 'pack-objects', [['--index-version', '1,                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            0'], ['-h']]);
