import type { Constraint } from '../model.js';
import { contract } from './helpers.js';

export const lfsLsFilesConstraints = [
  {
    id: 'lfsLsFiles.unsupported',
    kind: 'unsupported',
    keys: ['debug', 'nameOnly'],
    origin: 'type-git',
    reason: 'LFS file metadata requires JSON records with object IDs and sizes.',
    source: contract,
  },
  {
    id: 'lfsLsFiles.json',
    kind: 'value',
    key: 'json',
    allowed: [true],
    origin: 'type-git',
    reason: 'Structured LFS metadata is parsed from JSON.',
    source: contract,
  },
] as const satisfies readonly Constraint[];
