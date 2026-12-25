import type { Constraint } from '../model.js';
import { contract, git } from './helpers.js';

export const diffConstraints = [
  {
    id: 'diff.nameOnly-nameStatus',
    kind: 'exclusive',
    keys: ['nameOnly', 'nameStatus'],
    origin: 'git',
    reason: 'Git rejects simultaneous name-only and name-status output.',
    source: git('diff.c'),
  },
  {
    id: 'diff.unsupported',
    kind: 'unsupported',
    keys: ['noIndex'],
    removed: true,
    origin: 'type-git',
    reason: 'The repository diff API has no pair of filesystem operands for --no-index.',
    source: contract,
  },
  {
    id: 'diff.nul',
    kind: 'value',
    key: 'nullTerminated',
    allowed: [true],
    origin: 'type-git',
    reason: 'Structured paths use NUL delimiters to preserve all filenames.',
    source: contract,
  },
  {
    id: 'diff.context',
    kind: 'integer',
    key: 'context',
    min: Number.MIN_SAFE_INTEGER,
    origin: 'type-git',
    reason:
      'Numeric options use safe integers to avoid fractional truncation or loss of precision.',
    source: contract,
  },
  {
    id: 'diff.context-range',
    kind: 'range',
    key: 'context',
    min: 0,
    origin: 'git',
    reason: 'Git rejects values below 0 for context.',
    source: git('diff.c'),
  },
  {
    id: 'diff.renameLimit',
    kind: 'integer',
    key: 'renameLimit',
    min: Number.MIN_SAFE_INTEGER,
    origin: 'type-git',
    reason:
      'Numeric options use safe integers to avoid fractional truncation or loss of precision.',
    source: contract,
  },
  {
    id: 'diff.abbrev',
    kind: 'integer',
    key: 'abbrev',
    min: Number.MIN_SAFE_INTEGER,
    origin: 'type-git',
    reason:
      'Numeric options use safe integers to avoid fractional truncation or loss of precision.',
    source: contract,
  },
] as const satisfies readonly Constraint[];
