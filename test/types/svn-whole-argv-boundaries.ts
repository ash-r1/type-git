import type { GitContext } from '../../src/core/context.js';
import { command } from '../../src/strict/index.js';
declare const git: GitContext;

command(git, 'svn clone', [['--m'], ['-h']]);
command(git, 'svn', [{ operand: 'clone' }, ['--m'], ['-h']]);
command(git, 'svn branch', [['--m', 'message'], ['-h']]);
command(git, 'svn', [{ operand: 'branch' }, ['--m', 'message'], ['-h']]);
command(git, 'svn', [{ operand: 'dcommit' }, ['--revision', 1], ['-h']]);
// @ts-expect-error clone's --m is a flag even though another child's --m takes a value
command(git, 'svn', [{ operand: 'clone' }, ['--m', 'message'], ['-h']]);
// @ts-expect-error branch's --m requires its message even though clone's --m is a flag
command(git, 'svn', [{ operand: 'branch' }, ['--m'], ['-h']]);

declare const idFlag: '-i' | '--id';
// @ts-expect-error long equals selects init, which rejects the fetch-only option
command(git, 'svn', [[idFlag, 'fetch'], { operand: 'init' }, ['--log-window-size', '1'], ['-h']]);

declare const optionToken: readonly ['--log-window-size', '1'] | readonly ['--log-window-size', '1x'];
// @ts-expect-error a known invalid integer arm must not become opaque input
command(git, 'svn', [{ operand: 'ignored' }, { operand: 'fetch' }, optionToken, ['-h']]);

command(git, 'svn', [{ operand: 'ignored' }, { operand: 'help' }, { operand: 'fetch' }, ['--log-window-size', '1x']]);
command(git, 'svn', [['-i', 'help'], { operand: 'fetch' }, ['--log-window-size', '1x']]);
// @ts-expect-error -h is parsed after GetOptions validates all supplied integers
command(git, 'svn', [{ operand: 'fetch' }, ['-h'], ['--log-window-size', '1x']]);
// @ts-expect-error command selection consumes fetch, leaving -i without its argument
command(git, 'svn', [['-i', 'fetch']]);

declare const validToken: readonly ['--log-window-size', '1'] | readonly ['--log-window-size', '2'];
command(git, 'svn', [{ operand: 'ignored' }, { operand: 'fetch' }, validToken, ['-h']]);
declare const validIdFlag: '-i' | '--id';
command(git, 'svn', [[validIdFlag, 'fetch'], { operand: 'init' }, ['-h']]);
