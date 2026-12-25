import type { Constraint } from '../model.js';
import { contract } from './helpers.js';

export const lfsLsFilesConstraints = [
  {
    id: 'lfsLsFiles.unsupported',
    kind: 'unsupported',
    keys: ['debug', 'nameOnly'],
    removed: true,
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
  {
    id: 'lfsLsFiles.include-patterns',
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
    id: 'lfsLsFiles.exclude-patterns',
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
