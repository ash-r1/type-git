import type { Constraint } from '../model.js';

export const lfsMigrateImportConstraints = [
  {
    id: 'lfsMigrateImport.above-include',
    kind: 'forbid',
    when: [
      { key: 'noRewrite', test: 'inactive' },
      { key: 'above', test: 'bytesPositive' },
      { key: 'include', test: 'present' },
    ],
    origin: 'git',
    reason:
      'Positive size thresholds cannot be combined with explicit filters or fixup when rewriting history.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/commands/command_migrate_import.go',
  },
  {
    id: 'lfsMigrateImport.above-exclude',
    kind: 'forbid',
    when: [
      { key: 'noRewrite', test: 'inactive' },
      { key: 'above', test: 'bytesPositive' },
      { key: 'exclude', test: 'present' },
    ],
    origin: 'git',
    reason:
      'Positive size thresholds cannot be combined with explicit filters or fixup when rewriting history.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/commands/command_migrate_import.go',
  },
  {
    id: 'lfsMigrateImport.above-fixup',
    kind: 'forbid',
    when: [
      { key: 'noRewrite', test: 'inactive' },
      { key: 'above', test: 'bytesPositive' },
      { key: 'fixup', test: 'active' },
    ],
    origin: 'git',
    reason:
      'Positive size thresholds cannot be combined with explicit filters or fixup when rewriting history.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/commands/command_migrate_import.go',
  },
  {
    id: 'lfsMigrateImport.everything-includeRef',
    kind: 'forbid',
    when: [
      {
        key: 'noRewrite',
        test: 'inactive',
      },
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
    id: 'lfsMigrateImport.everything-excludeRef',
    kind: 'forbid',
    when: [
      {
        key: 'noRewrite',
        test: 'inactive',
      },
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
    id: 'lfsMigrateImport.everything-refs',
    kind: 'forbid',
    when: [
      {
        key: 'noRewrite',
        test: 'inactive',
      },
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
    id: 'lfsMigrateImport.unknown-options',
    kind: 'unsupported',
    keys: ['object', 'top', 'unit', 'pointers'],
    origin: 'git',
    reason: 'These options do not exist for migrate import.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/commands/command_migrate.go',
  },
  {
    id: 'lfsMigrateImport.no-rewrite-fixup',
    kind: 'exclusive',
    keys: ['noRewrite', 'fixup'],
    origin: 'git',
    reason: 'No-rewrite and fixup cannot be combined.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/commands/command_migrate_import.go',
  },
  {
    id: 'lfsMigrateImport.files',
    kind: 'requires',
    when: {
      key: 'noRewrite',
      test: 'active',
    },
    required: [
      {
        key: 'files',
        test: 'nonempty',
      },
    ],
    origin: 'git',
    reason: 'No-rewrite requires one or more positional files.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/commands/command_migrate_import.go',
  },
  {
    id: 'lfsMigrateImport.file-mode',
    kind: 'requires',
    when: {
      key: 'files',
      test: 'nonempty',
    },
    required: [
      {
        key: 'noRewrite',
        test: 'active',
      },
    ],
    origin: 'type-git',
    reason: 'The files property denotes no-rewrite paths; use refs to select history.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/commands/command_migrate_import.go',
  },
  {
    id: 'lfsMigrateImport.refs-mode',
    kind: 'conflicts',
    when: {
      key: 'noRewrite',
      test: 'active',
    },
    others: [
      {
        key: 'refs',
        test: 'nonempty',
      },
    ],
    origin: 'type-git',
    reason: 'No-rewrite operands are files; use the files property in this mode.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/commands/command_migrate_import.go',
  },
  {
    id: 'lfsMigrateImport.fixup-patterns',
    kind: 'conflicts',
    when: {
      key: 'fixup',
      test: 'active',
    },
    others: [
      {
        key: 'include',
        test: 'present',
      },
      {
        key: 'exclude',
        test: 'present',
      },
    ],
    origin: 'git',
    reason: 'Fixup infers patterns from attributes and rejects explicit include/exclude.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/commands/command_migrate_import.go',
  },
] as const satisfies readonly Constraint[];
