import type { Constraint } from '../model.js';
import { active, contract } from './helpers.js';

export const lfsLocksConstraints = [
  {
    id: 'lfsLocks.verify-limit',
    kind: 'range',
    key: 'limit',
    min: 0,
    when: active('verify'),
    origin: 'git',
    reason:
      'Lock verification allocates a result slice with this capacity and fails for negative limits.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/locking/locks.go',
  },
  {
    id: 'lfsLocks.limit-integer',
    kind: 'integer',
    key: 'limit',
    min: Number.MIN_SAFE_INTEGER,
    origin: 'type-git',
    reason: 'Numeric CLI options use safe integers to prevent truncation and precision loss.',
    source: contract,
  },
  {
    id: 'lfsLocks.cached',
    kind: 'conflicts',
    when: active('cached'),
    others: [
      active('local'),
      { key: 'limit', test: 'positive' },
      { key: 'id', test: 'nonempty' },
      { key: 'path', test: 'nonempty' },
    ],
    origin: 'git',
    reason: 'Cached locks reject positive limits, filters, and local mode.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/commands/command_locks.go',
  },
  {
    id: 'lfsLocks.verify',
    kind: 'conflicts',
    when: active('verify'),
    others: [active('local'), { key: 'id', test: 'nonempty' }, { key: 'path', test: 'nonempty' }],
    origin: 'git',
    reason: 'Lock verification rejects filters and local mode.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/commands/command_locks.go',
  },
] as const satisfies readonly Constraint[];
