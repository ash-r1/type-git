import type { Constraint } from '../model.js';
import { active, contract } from './helpers.js';

export const lfsLocksConstraints = [
  {
    id: 'lfsLocks.limit-nonnegative',
    kind: 'range',
    key: 'limit',
    min: 0,
    guard: [
      { key: 'local', test: 'inactive' },
      { key: 'cached', test: 'inactive' },
    ],
    origin: 'git',
    reason:
      'A remote lock search allocates a result slice with this capacity and panics for a ' +
      'negative limit; only --local and --cached searches get past that allocation.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/locking/locks.go',
  },
  {
    id: 'lfsLocks.verify-limit-nonnegative',
    kind: 'range',
    key: 'limit',
    min: 0,
    guard: [{ key: 'verify', test: 'active' }],
    origin: 'git',
    reason:
      'A verifiable lock search allocates its result slices with this capacity before it reads ' +
      'the cache or asks the server, so it panics for a negative limit even with --cached.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/locking/locks.go',
  },
  {
    id: 'lfsLocks.cached-limit-nonnegative',
    kind: 'range',
    key: 'limit',
    min: 0,
    guard: [
      { key: 'cached', test: 'active' },
      { key: 'local', test: 'inactive' },
      { key: 'json', test: 'inactive' },
    ],
    origin: 'git',
    reason:
      'A cached search refuses any nonzero limit and lfs locks then exits with "Error while ' +
      'retrieving locks", unless --json, which prints the empty result and exits 0.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/commands/command_locks.go',
  },
  {
    id: 'lfsLocks.limit-integer',
    kind: 'integer',
    key: 'limit',
    min: -2147483648,
    max: 2147483647,
    origin: 'type-git',
    reason:
      'Numeric options use integers from -2147483648 to 2147483647: git-lfs reads them into a Go int, which is 32 bits on some builds.',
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
