import type { Constraint } from '../model.js';
import { active, contract, git, present } from './helpers.js';

export const pullConstraints = [
  {
    id: 'pull.branch-remote',
    kind: 'requires',
    // repo.pull emits an empty branch too (Git takes it as the remote's HEAD).
    when: active('branch'),
    required: [{ key: 'remote', test: 'nonempty' }],
    origin: 'git',
    reason:
      'Git reads the first positional word as the repository, so a branch needs an explicit remote.',
    source: git('builtin/pull.c'),
  },
  {
    id: 'pull.all-remote',
    kind: 'forbid',
    when: [active('all'), { key: 'remote', test: 'nonempty' }],
    origin: 'git',
    reason: 'Fetching from all remotes cannot name a repository.',
    source: git('builtin/fetch.c'),
  },
  {
    id: 'pull.tag-shorthand',
    kind: 'scalar',
    key: 'branch',
    parser: 'fetch-refspec-words',
    origin: 'git',
    reason:
      "Refspec words must parse as refspecs, and a word 'tag' must be followed by a tag name that forms one.",
    source: git('builtin/fetch.c'),
  },
  {
    id: 'pull.cleanup',
    kind: 'value',
    key: 'cleanup',
    guard: [{ key: 'cleanup', test: 'nonempty' }],
    allowed: ['default', 'verbatim', 'whitespace', 'strip', 'scissors'],
    origin: 'git',
    reason: 'Pull validates the final cleanup value before fetching.',
    source: git('builtin/pull.c'),
  },
  {
    id: 'pull.depth-unshallow',
    kind: 'exclusive',
    keys: ['depth', 'unshallow'],
    origin: 'git',
    reason: 'Unshallow cannot use an explicit depth.',
    source: git('builtin/fetch.c'),
  },
  {
    id: 'pull.deepen-depth',
    kind: 'forbid',
    when: [{ key: 'deepen', test: 'nonzero' }, present('depth')],
    origin: 'git',
    reason: 'A nonzero deepen value cannot be combined with depth.',
    source: git('builtin/fetch.c'),
  },
  {
    id: 'pull.deepen-unshallow',
    kind: 'forbid',
    when: [{ key: 'deepen', test: 'nonzero' }, active('unshallow')],
    origin: 'git',
    reason: 'A nonzero deepen value cannot be combined with unshallow.',
    source: git('builtin/fetch.c'),
  },
  {
    id: 'pull.depth',
    kind: 'integer',
    key: 'depth',
    min: Number.MIN_SAFE_INTEGER,
    origin: 'type-git',
    reason:
      'Numeric options use safe integers to avoid fractional truncation or loss of precision.',
    source: contract,
  },
  {
    id: 'pull.depth-range',
    kind: 'range',
    key: 'depth',
    min: 1,
    origin: 'git',
    reason: 'Git rejects values below 1 for depth.',
    source: git('builtin/pull.c'),
  },
  {
    id: 'pull.jobs',
    kind: 'integer',
    key: 'jobs',
    min: Number.MIN_SAFE_INTEGER,
    origin: 'type-git',
    reason:
      'Numeric options use safe integers to avoid fractional truncation or loss of precision.',
    source: contract,
  },
  {
    id: 'pull.deepen',
    kind: 'integer',
    key: 'deepen',
    min: Number.MIN_SAFE_INTEGER,
    origin: 'type-git',
    reason:
      'Numeric options use safe integers to avoid fractional truncation or loss of precision.',
    source: contract,
  },
  {
    id: 'pull.deepen-range',
    kind: 'range',
    key: 'deepen',
    min: 0,
    origin: 'git',
    reason: 'Git rejects values below 0 for deepen.',
    source: git('builtin/pull.c'),
  },
] as const satisfies readonly Constraint[];
