import type { Constraint } from '../model.js';
import { lfs } from './helpers.js';

export const lfsFetchConstraints = [
  {
    id: 'lfsFetch.all-include',
    kind: 'exclusive',
    keys: ['all', 'include'],
    origin: 'git',
    reason: 'Git rejects these simultaneous modes or operands.',
    source: lfs('fetch'),
  },
  {
    id: 'lfsFetch.all-exclude',
    kind: 'exclusive',
    keys: ['all', 'exclude'],
    origin: 'git',
    reason: 'Git rejects these simultaneous modes or operands.',
    source: lfs('fetch'),
  },
  {
    id: 'lfsFetch.all-recent',
    kind: 'exclusive',
    keys: ['all', 'recent'],
    origin: 'git',
    reason: 'Git rejects these simultaneous modes or operands.',
    source: lfs('fetch'),
  },
  {
    id: 'lfsFetch.json-prune',
    kind: 'exclusive',
    keys: ['json', 'prune'],
    origin: 'git',
    reason: 'git lfs fetch refuses --json with --prune.',
    source: lfs('fetch'),
  },
] as const satisfies readonly Constraint[];
