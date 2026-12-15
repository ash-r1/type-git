import type { Constraint } from '../model.js';
import { lfs } from './helpers.js';

export const lfsPullConstraints = [
  {
    id: 'lfsPull.unsupported',
    kind: 'unsupported',
    keys: ['ref'],
    origin: 'git',
    reason: 'These options are absent from the command syntax.',
    source: lfs('pull'),
  },
  {
    id: 'lfsPull.include-patterns',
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
    id: 'lfsPull.exclude-patterns',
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
