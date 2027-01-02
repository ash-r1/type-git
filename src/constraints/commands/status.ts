import type { Constraint } from '../model.js';
import { contract, git } from './helpers.js';

export const statusConstraints = [
  {
    id: 'status.unsupported',
    kind: 'unsupported',
    keys: ['verbose', 'porcelain', 'nullTerminated'],
    removed: true,
    origin: 'type-git',
    reason:
      'The status result contains porcelain v2 entries read with -z; there is no verbose patch output or other format to choose.',
    source: contract,
  },
  {
    id: 'status.untracked-value',
    kind: 'value',
    key: 'untracked',
    allowed: ['no', 'normal', 'all'],
    origin: 'git',
    reason: 'Git shows untracked files as no, normal or all.',
    source: git('builtin/commit.c'),
  },
  {
    id: 'status.ignored-value',
    kind: 'value',
    key: 'ignored',
    allowed: ['traditional', 'no', 'matching'],
    origin: 'git',
    reason: 'Git shows ignored files as traditional, no or matching.',
    source: git('builtin/commit.c'),
  },
  {
    id: 'status.ignored-untracked',
    kind: 'forbid',
    when: [
      { key: 'ignored', test: 'equals', value: 'matching' },
      { key: 'untracked', test: 'equals', value: 'no' },
    ],
    origin: 'git',
    reason: 'Matching ignored files requires showing untracked files.',
    source: git('builtin/commit.c'),
  },
  {
    id: 'status.findRenames',
    kind: 'integer',
    key: 'findRenames',
    min: 1,
    max: 2147483647,
    allowBoolean: true,
    origin: 'type-git',
    reason: 'A rename threshold is a whole percentage.',
    source: contract,
  },
  {
    id: 'status.findRenames-range',
    kind: 'range',
    key: 'findRenames',
    min: 1,
    max: 100,
    origin: 'type-git',
    // Git turns a zero score into its 50% default, so 0 would not mean 0%.
    reason: 'A rename threshold is a percentage from 1 to 100.',
    source: contract,
  },
] as const satisfies readonly Constraint[];
