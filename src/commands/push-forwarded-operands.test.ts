import { describe, expect, it } from 'vitest';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';

// Git 2.55.0 builtin/push.c:push_multiple runs `git push <options> <remote> <refspecs>` for each
// member of a remote group without a separator, so a dash-prefixed refspec after the parent's
// -- becomes a child option (`push --dry-run -- <group> --porcelain` prints porcelain output).
describe('push forwarded operands', () => {
  const build = (args: unknown[]) => commandArguments('push', args as never, true);

  it('refuses dash-prefixed refspec operands even after --', () => {
    for (const args of [
      [['--'], { operand: 'group' }, { operand: '--force' }],
      [{ operand: 'origin' }, ['--'], { operand: '-x' }],
      [['--'], { operand: '-h' }, { operand: '--porcelain' }],
    ]) {
      expect(() => build(args), JSON.stringify(args)).toThrow(GitArgumentError);
      expect(() => build(args), JSON.stringify(args)).toThrow(/forwarded operand/);
    }
  });

  it('keeps plain operands, a lone dash and operands after a help exit', () => {
    expect(build([['--'], { operand: 'origin' }, { operand: 'main' }])).toEqual([
      'push',
      '--',
      'origin',
      'main',
    ]);
    expect(build([{ operand: 'origin' }, ['--'], { operand: '-' }])).toEqual([
      'push',
      'origin',
      '--',
      '-',
    ]);
    expect(build([['-h'], ['--'], { operand: '--x' }])).toEqual(['push', '-h', '--', '--x']);
    // The repository word is not forwarded: each child receives a member remote's name.
    expect(build([['--dry-run'], ['--'], { operand: '-h' }, { operand: 'main' }])).toEqual([
      'push',
      '--dry-run',
      '--',
      '-h',
      'main',
    ]);
  });
});
