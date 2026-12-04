import type { Constraint } from '../model.js';
import { contract, git } from './helpers.js';

export const lsTreeConstraints = [
  {
    id: 'lsTree.nameOnly-objectOnly-long',
    kind: 'exclusive',
    keys: ['nameOnly', 'objectOnly', 'long'],
    origin: 'git',
    reason: 'Git rejects these simultaneous modes or operands.',
    source: git('builtin/ls-tree.c'),
  },
  {
    id: 'lsTree.abbrev',
    kind: 'integer',
    key: 'abbrev',
    allowBoolean: true,
    min: Number.MIN_SAFE_INTEGER,
    origin: 'type-git',
    reason:
      'Numeric options use safe integers to avoid fractional truncation or loss of precision.',
    source: contract,
  },
] as const satisfies readonly Constraint[];
