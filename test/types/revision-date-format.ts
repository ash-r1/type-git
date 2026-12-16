import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;
command(git, 'log', [['--date', 'iso8601-strict-local']]);
command(git, 'log', [['--date', 'local']]);
command(git, 'show', [['--date', 'format:']]);
command(git, 'log', [['--date', 'format-local:%Y-%m-%d']]);
// auto: suffix interpretation depends on native stdout/pager state.
command(git, 'log', [['--date', 'auto:invalid']]);
command(git, 'log', [['--date', 'auto:']]);
command(git, 'log', [['--date', 'auto:auto:invalid']]);
declare const dynamic: string;
command(git, 'log', [['--date', dynamic]]);
command(git, 'log', [['-h'], ['--date', 'invalid']]);
// @ts-expect-error Unknown date formats are rejected by the immediate callback.
command(git, 'log', [['--date', 'invalid']]);
// @ts-expect-error strftime format requires a colon.
command(git, 'log', [['--date', 'format']]);
// @ts-expect-error The local suffix is accepted only once.
command(git, 'log', [['--date', 'iso-local-local']]);
// @ts-expect-error Date mode names are case-sensitive.
command(git, 'log', [['--date', 'ISO']]);
// @ts-expect-error Empty direct date mode is invalid.
command(git, 'log', [['--date', '']]);
// @ts-expect-error A later valid mode cannot repair an immediate callback error.
command(git, 'log', [['--date', 'invalid'], ['--date', 'iso']]);
// log first-pass help preempts its revision callback, in either argv order.
command(git, 'log', [['--date', 'invalid'], ['-h']]);
declare const mode: 'iso' | 'invalid';
// @ts-expect-error Every known literal alternative must satisfy the callback.
command(git, 'log', [['--date', mode]]);

// No stash ref returns success before invoking the log date callback.
command(git, 'stash list', [['--date', 'invalid']]);

// The initial pass exits before this retained callback.
command(git, 'backfill', [['--date', 'invalid'], ['-h']]);
// Streaming blame help exits before later revision callbacks.
command(git, 'blame', [['-h'], ['--date', 'invalid']]);
// @ts-expect-error Streaming revision callback executes before final path resolution.
command(git, 'annotate', [['--date', 'invalid'], { operand: 'file' }]);
