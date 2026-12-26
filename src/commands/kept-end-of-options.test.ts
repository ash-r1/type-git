import { describe, expect, it } from 'vitest';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';

// The compile-time cases of test/types/kept-end-of-options.ts, checked against the runtime
// builder: the types refuse exactly the calls the builder refuses here.
const E = ['--end-of-options'] as const;
const W = { operand: '--' } as const;
const refused: readonly [string, readonly unknown[]][] = [
  ['log', [E, ['--oneline']]],
  ['log', [E, { operand: 'HEAD' }, ['--'], ['--oneline']]],
  ['log', [E, W]],
  ['log', [E, { operand: 'HEAD' }, W]],
  ['log', [E, E]],
  ['show', [E, ['--stat']]],
  ['whatchanged', [['--i-still-use-this'], E, ['-p']]],
  ['show', [E, W]],
  ['reflog', [E, ['--all']]],
  ['reflog', [{ operand: 'show' }, E, ['--all']]],
  ['stash', [{ operand: 'show' }, E, ['-p']]],
  ['stash', [{ operand: 'list' }, E, W]],
];
const accepted: readonly [string, readonly unknown[]][] = [
  ['log', [E, { operand: 'HEAD' }]],
  ['log', [E, { operand: '-x' }]],
  ['log', [E, { operand: 'HEAD' }, ['--'], { operand: 'a' }]],
  ['log', [E, ['--'], W]],
  ['log', [['--oneline'], E, { operand: 'HEAD' }]],
  ['log', [['-h'], E, ['--oneline']]],
  ['show', [E, { operand: 'HEAD' }]],
  ['whatchanged', [['--i-still-use-this'], E, { operand: 'HEAD' }]],
  ['reflog', [{ operand: 'show' }, E, { operand: 'HEAD' }]],
  ['stash', [{ operand: 'show' }, E, { operand: 'stash@{0}' }]],
];

describe('commands that keep --end-of-options for setup_revisions', () => {
  it.each(refused)('%s refuses %j', (command, args) => {
    expect(() => commandArguments(command as never, args as never, true)).toThrow(GitArgumentError);
  });
  it.each(accepted)('%s accepts %j', (command, args) => {
    expect(() => commandArguments(command as never, args as never, true)).not.toThrow();
  });
});
