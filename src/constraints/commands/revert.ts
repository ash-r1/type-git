import type { Constraint } from '../model.js';
import { NUMERIC_CALLBACK_PARSERS } from '../numeric-callbacks.generated.js';
import { active, contract, git, present } from './helpers.js';

export const revertConstraints = [
  {
    id: 'revert.abort-continue-skip',
    kind: 'exclusive',
    keys: ['abort', 'continue', 'skip', 'quit'],
    origin: 'git',
    reason: 'Git rejects these simultaneous modes or operands.',
    source: git('builtin/revert.c'),
  },
  {
    id: 'revert.unsupported',
    kind: 'unsupported',
    keys: ['noVerify'],
    removed: true,
    origin: 'git',
    reason: 'These options are absent from the command syntax.',
    source: git('builtin/revert.c'),
  },
  {
    id: 'revert.mainline',
    kind: 'integer',
    key: 'mainline',
    min: -2147483648,
    max: 2147483647,
    origin: 'type-git',
    reason:
      'Numeric options use integers from -2147483648 to 2147483647: Git reads them into an int, and builds read a larger value differently.',
    source: contract,
  },
  {
    id: 'revert.mainline-range',
    kind: 'scalar',
    key: 'mainline',
    parser: NUMERIC_CALLBACK_PARSERS.mainline,
    origin: 'git',
    reason:
      'Git requires a positive mainline after decimal strtol conversion and narrowing to int.',
    source: 'https://github.com/git/git/blob/v2.55.0/builtin/revert.c',
  },
  {
    id: 'revert.abort-options',
    kind: 'conflicts',
    when: active('abort'),
    others: [
      active('noCommit'),
      active('signoff'),
      active('mainline'),
      { key: 'strategyOption', test: 'sent' },
      present('rerereAutoupdate'),
    ],
    origin: 'git',
    reason:
      'The sequencer rejects this option with a control operation; --strategy is applied after the check, so Git accepts it.',
    source: git('builtin/revert.c'),
  },
  {
    id: 'revert.quit-options',
    kind: 'conflicts',
    when: active('quit'),
    others: [
      active('noCommit'),
      active('signoff'),
      active('mainline'),
      { key: 'strategyOption', test: 'sent' },
      present('rerereAutoupdate'),
    ],
    origin: 'git',
    reason:
      'The sequencer rejects this option with a control operation; --strategy is applied after the check, so Git accepts it.',
    source: git('builtin/revert.c'),
  },
  {
    id: 'revert.continue-options',
    kind: 'conflicts',
    when: active('continue'),
    others: [
      active('noCommit'),
      active('signoff'),
      active('mainline'),
      { key: 'strategyOption', test: 'sent' },
      present('rerereAutoupdate'),
    ],
    origin: 'git',
    reason:
      'The sequencer rejects this option with a control operation; --strategy is applied after the check, so Git accepts it.',
    source: git('builtin/revert.c'),
  },
  {
    id: 'revert.skip-options',
    kind: 'conflicts',
    when: active('skip'),
    others: [
      active('noCommit'),
      active('signoff'),
      active('mainline'),
      { key: 'strategyOption', test: 'sent' },
      present('rerereAutoupdate'),
    ],
    origin: 'git',
    reason:
      'The sequencer rejects this option with a control operation; --strategy is applied after the check, so Git accepts it.',
    source: git('builtin/revert.c'),
  },
] as const satisfies readonly Constraint[];
