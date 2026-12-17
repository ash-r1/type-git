import type { Constraint } from '../model.js';
import { git, pathspecFileNulRequiresFile } from './helpers.js';

export const checkoutPathConstraints = [
  {
    id: 'checkoutPath.source-ours',
    kind: 'exclusive',
    keys: ['source', 'ours'],
    origin: 'git',
    reason: 'Git rejects these simultaneous modes or operands.',
    source: git('builtin/checkout.c'),
  },
  {
    id: 'checkoutPath.source-theirs',
    kind: 'exclusive',
    keys: ['source', 'theirs'],
    origin: 'git',
    reason: 'Git rejects these simultaneous modes or operands.',
    source: git('builtin/checkout.c'),
  },
  {
    id: 'checkoutPath.force-ours',
    kind: 'exclusive',
    keys: ['force', 'ours'],
    origin: 'git',
    reason: 'Git rejects --ours with --force when checking out paths.',
    source: git('builtin/checkout.c'),
  },
  {
    id: 'checkoutPath.force-theirs',
    kind: 'exclusive',
    keys: ['force', 'theirs'],
    origin: 'git',
    reason: 'Git rejects --theirs with --force when checking out paths.',
    source: git('builtin/checkout.c'),
  },
  pathspecFileNulRequiresFile('checkoutPath', 'builtin/checkout.c'),
] as const satisfies readonly Constraint[];
