import { describe, expect, it } from 'vitest';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';

// Options and operations that Git 2.56 added to parsers whose grammar is already typed.
describe('Git 2.56 additions', () => {
  it('accepts --[no-]graph-indent only together with --graph', () => {
    for (const command of ['log', 'rev-list'] as const) {
      const rev = { operand: 'HEAD' };
      expect(commandArguments(command, [['--graph'], ['--graph-indent'], rev])).toEqual([
        command,
        '--graph',
        '--graph-indent',
        'HEAD',
      ]);
      expect(commandArguments(command, [['--graph'], ['--no-graph-indent'], rev])).toEqual([
        command,
        '--graph',
        '--no-graph-indent',
        'HEAD',
      ]);
      // setup_revisions: "the option '--[no-]graph-indent' requires '--graph'".
      expect(() => commandArguments(command, [['--graph-indent'], rev])).toThrow(GitArgumentError);
      expect(() => commandArguments(command, [['--no-graph-indent'], rev])).toThrow(
        GitArgumentError,
      );
      expect(() =>
        commandArguments(command, [['--graph'], ['--no-graph'], ['--graph-indent'], rev]),
      ).toThrow(GitArgumentError);
    }
  });

  it('dispatches history drop through the history root', () => {
    const argv = ['history', 'drop', 'HEAD'];
    expect(commandArguments('history', [{ operand: 'drop' }, { operand: 'HEAD' }])).toEqual(argv);
    expect(commandArguments('history drop', [{ operand: 'HEAD' }])).toEqual(argv);
    // cmd_history_drop: "command expects a single revision".
    expect(() => commandArguments('history drop', [])).toThrow(GitArgumentError);
    expect(() =>
      commandArguments('history drop', [{ operand: 'HEAD' }, { operand: 'HEAD~1' }]),
    ).toThrow(GitArgumentError);
  });

  it('refuses an empty --forked value, which can never resolve', () => {
    expect(commandArguments('branch', [['--forked', 'main']])).toEqual(['branch', '--forked=main']);
    // ref_filter_forked_add: "'' is not a valid branch or pattern".
    expect(() => commandArguments('branch', [['--forked', '']])).toThrow(GitArgumentError);
  });
});
