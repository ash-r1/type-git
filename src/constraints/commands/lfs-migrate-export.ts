import type { Constraint } from '../model.js';

export const lfsMigrateExportConstraints = [
  {
    id: 'lfsMigrateExport.everything-includeRef',
    kind: 'forbid',
    when: [
      {
        key: 'everything',
        test: 'active',
      },
      {
        key: 'includeRef',
        test: 'nonempty',
      },
    ],
    origin: 'git',
    reason: 'Everything cannot be combined with explicit reference selection.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/commands/command_migrate.go',
  },
  {
    id: 'lfsMigrateExport.everything-excludeRef',
    kind: 'forbid',
    when: [
      {
        key: 'everything',
        test: 'active',
      },
      {
        key: 'excludeRef',
        test: 'nonempty',
      },
    ],
    origin: 'git',
    reason: 'Everything cannot be combined with explicit reference selection.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/commands/command_migrate.go',
  },
  {
    id: 'lfsMigrateExport.everything-refs',
    kind: 'forbid',
    when: [
      {
        key: 'everything',
        test: 'active',
      },
      {
        key: 'refs',
        test: 'nonempty',
      },
    ],
    origin: 'git',
    reason: 'Everything cannot be combined with explicit reference selection.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/commands/command_migrate.go',
  },
  {
    id: 'lfsMigrateExport.include',
    kind: 'required',
    required: [
      {
        key: 'include',
        test: 'nonblank',
      },
    ],
    origin: 'git',
    reason: 'Export requires at least one inclusion pattern.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/commands/command_migrate_export.go',
  },
  {
    id: 'lfsMigrateExport.unknown-options',
    kind: 'unsupported',
    keys: ['above', 'top', 'unit', 'pointers', 'fixup'],
    origin: 'git',
    reason: 'These options do not exist for migrate export.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/commands/command_migrate.go',
  },
] as const satisfies readonly Constraint[];
