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
    min: -2147483648,
    max: 2147483647,
    origin: 'type-git',
    reason:
      'Numeric options use integers from -2147483648 to 2147483647: Git reads them into an int, and builds read a larger value differently.',
    source: contract,
  },
] as const satisfies readonly Constraint[];
