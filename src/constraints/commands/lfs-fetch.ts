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
  {
    id: 'lfsFetch.include-patterns',
    kind: 'eachScalar',
    key: 'include',
    single: true,
    parser: 'lfs-wildmatch-patterns',
    origin: 'git',
    reason:
      'git-lfs builds a wildmatch pattern from each comma-separated pattern, which panics on an ' +
      'unknown or unclosed character class or on a range or escape that ends a path component.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/filepathfilter/filepathfilter.go',
  },
  {
    id: 'lfsFetch.exclude-patterns',
    kind: 'eachScalar',
    key: 'exclude',
    single: true,
    parser: 'lfs-wildmatch-patterns',
    origin: 'git',
    reason:
      'git-lfs builds a wildmatch pattern from each comma-separated pattern, which panics on an ' +
      'unknown or unclosed character class or on a range or escape that ends a path component.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/filepathfilter/filepathfilter.go',
  },
] as const satisfies readonly Constraint[];
