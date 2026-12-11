import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'column', [['--width', '  +010k'], ['-h']]);
command(git, 'column', [['--width', '-2G'], ['-h']]);
command(git, 'pack-objects', [['--max-pack-size', 18446744073709551615n], ['-h']]);
command(git, 'pack-objects', [['--max-pack-size', '0x0'], ['--stdout']]);
command(git, 'pack-objects', [['--max-pack-size', 0n], ['--stdout']]);
command(git, 'pack-objects', [['--max-pack-size', 1], ['--no-max-pack-size'], ['--stdout']]);
// Modern Git rejects overflow here; older decimal/int parsers accept it. Unknown source families defer this alternative.
command(git, 'column', [['--width', 2147483648], ['--width', 1], ['-h']]);
// Older unsigned magnitude parsing accepts negative zero; defer the selected sign policy.
command(git, 'pack-objects', [['--max-pack-size', '-0'], ['-h']]);
// @ts-expect-error A normalized nonzero pack size conflicts with stdout.
command(git, 'pack-objects', [['--max-pack-size', '0b1k'], ['--stdout']]);
// @ts-expect-error Uint64 overflow, despite the bigint input retaining precision.
command(git, 'pack-objects', [['--max-pack-size', 18446744073709551616n], ['-h']]);
// @ts-expect-error A number cannot retain precision above MAX_SAFE_INTEGER.
command(git, 'pack-objects', [['--max-pack-size', 9007199254740992], ['-h']]);
