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

  it('refuses --[no-]graph-indent without --graph in every revision-group scope', () => {
    const scopes = [
      ['log', []],
      ['show', []],
      ['rev-list', [{ operand: 'HEAD' }]],
      ['format-patch', [{ operand: 'HEAD' }]],
      ['blame', [['--'], { operand: 'file' }]],
      ['stash show', []],
      ['cherry-pick', [{ operand: 'HEAD' }]],
      ['revert', [{ operand: 'HEAD' }]],
    ] as const;
    for (const [command, rest] of scopes) {
      for (const word of ['--graph-indent', '--no-graph-indent']) {
        expect(() => commandArguments(command, [[word], ...rest] as never)).toThrow(
          /revision\.graph-indent/,
        );
        expect(() =>
          commandArguments(command, [['--graph'], ['--no-graph'], [word], ...rest] as never),
        ).toThrow(/revision\.graph-indent/);
      }
    }
    // Git 2.56.1 accepts these with a final --graph.
    for (const [command, rest] of [
      ['format-patch', [['--stdout'], { operand: 'HEAD' }]],
      ['blame', [['--'], { operand: 'file' }]],
      ['stash show', []],
    ] as const) {
      expect(() =>
        commandArguments(command, [['--graph'], ['--graph-indent'], ...rest] as never),
      ).not.toThrow();
    }
  });

  it('follows the final --graph of log and show around --[no-]graph-indent', () => {
    // Observed with Git 2.56.1: a later --graph satisfies the check, a later --no-graph does not.
    expect(commandArguments('log', [['--graph-indent'], ['--graph']])).toEqual([
      'log',
      '--graph-indent',
      '--graph',
    ]);
    expect(commandArguments('show', [['--do-walk'], ['--graph'], ['--no-graph-indent']])).toEqual([
      'show',
      '--do-walk',
      '--graph',
      '--no-graph-indent',
    ]);
    expect(() =>
      commandArguments('log', [['--graph'], ['--graph-indent'], ['--no-graph']]),
    ).toThrow(/revision\.graph-indent/);
    expect(() =>
      commandArguments('show', [['--do-walk'], ['--graph'], ['--graph-indent'], ['--no-graph']]),
    ).toThrow(/revision\.graph-indent/);
    // show keeps --no-walk unless --do-walk follows, and Git refuses --no-walk with --graph first.
    expect(() => commandArguments('show', [['--graph'], ['--graph-indent']])).toThrow(
      /revision\.no-walk-graph/,
    );
  });

  it('checks the operand count and an empty message of the refs update operations', () => {
    const oid = 'a'.repeat(40);
    const counts = { create: [2, 2], delete: [1, 2], update: [2, 3], rename: [2, 2] } as const;
    for (const [operation, [min, max]] of Object.entries(counts)) {
      const command = `refs ${operation}` as 'refs create';
      for (let size = 0; size <= 4; size += 1) {
        const operands = Array.from({ length: size }, (_, index) => ({
          operand: index === 0 ? 'refs/heads/topic' : oid,
        }));
        if (size >= min && size <= max) {
          expect(commandArguments(command, operands)).toHaveLength(2 + size);
        } else {
          expect(() => commandArguments(command, operands)).toThrow(GitArgumentError);
        }
      }
      const valid = Array.from({ length: min }, (_, index) => ({
        operand: index === 0 ? 'refs/heads/topic' : oid,
      }));
      // "refusing to perform update with empty message"; --no-message clears it, help exits first.
      expect(() => commandArguments(command, [['--message', ''], ...valid])).toThrow(
        GitArgumentError,
      );
      expect(() =>
        commandArguments(command, [['--message', ''], ['--no-message'], ...valid]),
      ).not.toThrow();
      expect(() => commandArguments(command, [['--message', ''], ['-h'], ...valid])).not.toThrow();
    }
  });

  it('refuses a rev-list path that the raw pre-scan reads as --missing-only', () => {
    const head = { operand: 'HEAD' };
    expect(commandArguments('rev-list', [head, ['--'], { operand: 'path' }])).toEqual([
      'rev-list',
      'HEAD',
      '--',
      'path',
    ]);
    expect(() =>
      commandArguments('rev-list', [head, ['--'], { operand: '--missing-only' }]),
    ).toThrow(/raw-path-missing-only/);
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

  it('delegates the words after a history root operation, like the other root dispatchers', () => {
    // The root checks only the operation name; `history drop` checks the revision count.
    expect(commandArguments('history', [{ operand: 'drop' }])).toEqual(['history', 'drop']);
    expect(() => commandArguments('history', [{ operand: 'unknown' }])).toThrow(GitArgumentError);
  });

  it('refuses an empty --forked value, which can never resolve', () => {
    expect(commandArguments('branch', [['--forked', 'main']])).toEqual(['branch', '--forked=main']);
    // ref_filter_forked_add: "'' is not a valid branch or pattern".
    expect(() => commandArguments('branch', [['--forked', '']])).toThrow(GitArgumentError);
  });
});
