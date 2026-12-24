import type { Constraint } from '../model.js';
import { active, contract } from './helpers.js';

export const logConstraints = [
  {
    id: 'log.unsupported',
    kind: 'unsupported',
    keys: ['stat', 'shortstat', 'nameOnly', 'nameStatus'],
    removed: true,
    origin: 'type-git',
    reason: 'The commit result has no fields for patches or file statistics.',
    source: contract,
  },
  {
    id: 'log.decorate',
    kind: 'value',
    key: 'decorate',
    allowed: [true, false],
    origin: 'type-git',
    reason: 'type-git always asks Git for full ref names, so decorate is a switch.',
    source: contract,
  },
  {
    id: 'log.source',
    kind: 'value',
    key: 'source',
    allowed: [true, false],
    origin: 'type-git',
    reason: 'source is a switch that adds Commit.source.',
    source: contract,
  },
  {
    id: 'log.decorateRefs-decorate',
    kind: 'requires',
    when: active('decorateRefs'),
    required: [active('decorate')],
    origin: 'type-git',
    reason: 'Decoration filters only change Commit.decorations, which needs decorate: true.',
    source: contract,
  },
  {
    id: 'log.decorateRefsExclude-decorate',
    kind: 'requires',
    when: active('decorateRefsExclude'),
    required: [active('decorate')],
    origin: 'type-git',
    reason: 'Decoration filters only change Commit.decorations, which needs decorate: true.',
    source: contract,
  },
  {
    id: 'log.maxCount',
    kind: 'integer',
    key: 'maxCount',
    min: Number.MIN_SAFE_INTEGER,
    origin: 'type-git',
    reason:
      'Numeric options use safe integers to avoid fractional truncation or loss of precision.',
    source: contract,
  },
  {
    id: 'log.skip',
    kind: 'integer',
    key: 'skip',
    min: Number.MIN_SAFE_INTEGER,
    origin: 'type-git',
    reason:
      'Numeric options use safe integers to avoid fractional truncation or loss of precision.',
    source: contract,
  },
] as const satisfies readonly Constraint[];
