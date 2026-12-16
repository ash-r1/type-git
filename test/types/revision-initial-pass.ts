import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git:GitContext;
command(git, 'backfill',[['--date','invalid'],['-h']]);
command(git, 'backfill',[['-h'],['--min-batch-size','invalid']]);
command(git, 'last-modified',[['--date','invalid'],['-h']]);
command(git, 'last-modified',[['-h'],['--max-depth','invalid']]);
command(git, 'replay',[['--date','invalid'],['-h']]);
command(git, 'replay',[['--onto','HEAD'],['--advance','branch'],['-h']]);
command(git, 'replay',[['--onto','HEAD'],['--date','iso'],{operand:'HEAD^..HEAD'}]);
command(git, 'backfill',[['-h'],['--'],['--date','invalid']]);
// @ts-expect-error A direct invalid date reaches the retained callback.
command(git, 'backfill',[['--date','invalid'],{operand:'HEAD'}]);
// @ts-expect-error Date validation is no longer unconditionally deferred.
command(git, 'last-modified',[['--date','invalid'],{operand:'HEAD'}]);
// @ts-expect-error With a replay mode, direct invalid date is rejected.
command(git, 'replay',[['--onto','HEAD'],['--date','invalid'],{operand:'HEAD^..HEAD'}]);
// @ts-expect-error An earlier native initial callback fails before later help.
command(git, 'backfill',[['--min-batch-size','invalid'],['-h']]);
// @ts-expect-error last-modified also retains its initial callback order.
command(git, 'last-modified',[['--max-depth','invalid'],['-h']]);
// @ts-expect-error Backfill explicit diff-merges remains unsupported.
command(git, 'backfill',[['--diff-merges','cc'],{operand:'HEAD'}]);

// Preserve the API's exact integer representation policy across the initial pass.
// @ts-expect-error An unsafe JavaScript number is not made precise by tokenization.
command(git, 'backfill',[['--min-batch-size',9007199254740992],['--min-batch-size',1],['-h']]);
command(git, 'backfill',[['--min-batch-size','9007199254740992'],['-h']]);
command(git, 'backfill',[['--min-batch-size',9007199254740992n],['-h']]);
command(git, 'backfill',[['-h'],['--min-batch-size',9007199254740992]]);
command(git, 'backfill',[['--min-batch-size','9007199254740992'],['-h'],['--min-batch-size',9007199254740992]]);
declare const integerValue: 1 | 9007199254740992;
// @ts-expect-error A known unsafe union member must not be discarded.
command(git, 'backfill',[['--min-batch-size',integerValue],['-h']]);
