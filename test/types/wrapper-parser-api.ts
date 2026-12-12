import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
import type { InitialParserPass } from '../../src/commands/initial-parser-pass-types.js';
import { COMMAND_SPECS } from '../../src/commands/generated.js';

declare const git: GitContext;
declare const dynamic: string;
declare const choice: 'bad' | 'full';
command(git, 'reflog show', [['--decorate', 'bad'], ['-h']]);
command(git, 'reflog', [{ operand: 'show' }, ['--decorate', 'bad'], ['-h']]);
command(git, 'reflog show', [['--help'], ['--decorate', 'bad']]);
command(git, 'reflog show', [['-G', '-L'], ['-h']]);
command(git, 'reflog show', [['--decorate', dynamic]]);
command(git, 'reflog show', [['--decorate', choice], ['-h']]);
command(git, 'reflog', [['--color', 'bad'], ['-h']]);
// @ts-expect-error Root fallback reaches the decorate callback before help.
command(git, 'reflog', [['--decorate', 'bad'], ['-h']]);
// @ts-expect-error A known invalid branch remains invalid when no wrapper exits.
command(git, 'reflog show', [['--decorate', choice]]);
// @ts-expect-error The root wrapper stops, and log consumes -h as the -L value.
command(git, 'reflog', [['-G', '-L'], ['-h']]);
// @ts-expect-error Early exits cannot pass NUL to the operating system.
command(git, 'reflog show', [['-h'], ['--decorate', 'bad\0']]);

type Check<T extends true> = T;
export type RetainedWrapperWords = Check<
  InitialParserPass<typeof COMMAND_SPECS['reflog show'], [['--color', 'bad']]> extends {
    exited: false;
    tokens: readonly [];
    remaining: readonly ['--color=bad'];
  } ? true : false
>;
export type DynamicWrapperWords = Check<
  InitialParserPass<typeof COMMAND_SPECS['reflog show'], [{ operand: `prefix${string}` }]> extends {
    exited: 'dynamic';
  } ? true : false
>;

command(git, 'reflog show', [{ operand: '-show' }, ['-h']]);
// @ts-expect-error Root subcommand names participate in native typo checks before help.
command(git, 'reflog', [{ operand: '-show' }, ['-h']]);
// @ts-expect-error Typo detection includes prefixes of at least three characters.
command(git, 'reflog', [{ operand: '-sho' }, ['-h']]);
