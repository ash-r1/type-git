import type { Constraint } from '../model.js';
import { contract } from './helpers.js';

export const lfsStatusConstraints = [
  {
    id: 'lfsStatus.unsupported',
    kind: 'unsupported',
    keys: ['porcelain'],
    removed: true,
    origin: 'type-git',
    reason: 'LFS status metadata is parsed from JSON.',
    source: contract,
  },
  {
    id: 'lfsStatus.json',
    kind: 'value',
    key: 'json',
    allowed: [true],
    origin: 'type-git',
    reason: 'Structured LFS metadata is parsed from JSON.',
    source: contract,
  },
] as const satisfies readonly Constraint[];
