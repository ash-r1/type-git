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
    removed: true,
    origin: 'git',
    reason: 'These options do not exist for migrate export.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/commands/command_migrate.go',
  },
  {
    id: 'lfsMigrateExport.ref',
    kind: 'eachScalar',
    key: 'refs',
    single: true,
    parser: 'lfs-migrate-ref',
    origin: 'git',
    reason:
      'includeExcludeRefs panics on an empty reference name and resolves ^ as the empty name, ' +
      'which never resolves; a name made only of carets never resolves either.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/commands/command_migrate.go',
  },
  {
    id: 'lfsMigrateExport.ref-word',
    kind: 'eachScalar',
    key: 'refs',
    single: true,
    parser: 'lfs-migrate-ref-word',
    origin: 'type-git',
    reason:
      'git-lfs passes each reference name to git rev-parse and git rev-list --stdin, which read ' +
      'a leading dash as an option.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/commands/command_migrate.go',
  },
  {
    id: 'lfsMigrateExport.includeRef-csv',
    kind: 'eachScalar',
    key: 'includeRef',
    single: true,
    parser: 'pflag-csv',
    // pflag reads the value while it parses the flags, before cobra looks at --help.
    beforeHelp: true,
    origin: 'git',
    reason:
      'pflag reads each --include-ref and --exclude-ref value as one CSV record, which refuses a ' +
      'stray double quote, an unclosed quoted field and a value made only of line ends.',
    source: 'https://github.com/spf13/pflag/blob/v1.0.9/string_slice.go',
  },
  {
    id: 'lfsMigrateExport.includeRef-word',
    kind: 'eachScalar',
    key: 'includeRef',
    single: true,
    parser: 'lfs-migrate-ref-list-word',
    origin: 'type-git',
    reason:
      'git-lfs writes each --include-ref and --exclude-ref field to git rev-list --stdin without ' +
      'resolving it, where a leading dash is read as an option and a line end starts another line.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/commands/command_migrate.go',
  },
  {
    id: 'lfsMigrateExport.excludeRef-csv',
    kind: 'eachScalar',
    key: 'excludeRef',
    single: true,
    parser: 'pflag-csv',
    // pflag reads the value while it parses the flags, before cobra looks at --help.
    beforeHelp: true,
    origin: 'git',
    reason:
      'pflag reads each --include-ref and --exclude-ref value as one CSV record, which refuses a ' +
      'stray double quote, an unclosed quoted field and a value made only of line ends.',
    source: 'https://github.com/spf13/pflag/blob/v1.0.9/string_slice.go',
  },
  {
    id: 'lfsMigrateExport.excludeRef-word',
    kind: 'eachScalar',
    key: 'excludeRef',
    single: true,
    parser: 'lfs-migrate-ref-list-word',
    origin: 'type-git',
    reason:
      'git-lfs writes each --include-ref and --exclude-ref field to git rev-list --stdin without ' +
      'resolving it, where a leading dash is read as an option and a line end starts another line.',
    source: 'https://github.com/git-lfs/git-lfs/blob/v3.8.0/commands/command_migrate.go',
  },
  {
    id: 'lfsMigrateExport.include-patterns',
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
    id: 'lfsMigrateExport.exclude-patterns',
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
