import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;

// Actual Git 2.25/2.47 accepts these decimal values before -h. Unknown native
// parser families must retain that valid possibility rather than impose 2.55.
command(git, 'column', [['--width', 2147483648], ['-h']]);
command(git, 'column', [['--width', '4294967297'], ['-h']]);

// Decimal leading zeros are not octal in the older int parser.
command(git, 'column', [['--width', '08'], ['-h']]);

// @ts-expect-error no observed integer family accepts the bad union arm
command(git, 'column', [['--width', '1' as '1' | 'bad'], ['-h']]);

// @ts-expect-error each family must accept the whole input tuple; legacy rejects units while modern rejects overflow
command(git, 'column', [['--width', '1k' as '1k' | '2147483648'], ['-h']]);

// @ts-expect-error unsafe JS numbers are rejected by the precision policy in both parser families
command(git, 'column', [['--width', 9007199254740992], ['-h']]);

// @ts-expect-error invalid syntax is not erased by a later valid assignment in either family
command(git, 'column', [['--width', 'bad'], ['--width', 1], ['-h']]);
