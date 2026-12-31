import type { Constraint } from '../model.js';
import { active, contract, equal, git } from './helpers.js';

export const diffConstraints = [
  {
    id: 'diff.diffFilter',
    kind: 'scalar',
    key: 'diffFilter',
    parser: 'diff-filter-letters',
    origin: 'git',
    reason: 'Git refuses a --diff-filter letter outside its change classes.',
    source: git('diff.c'),
  },
  {
    id: 'diff.nameOnly-nameStatus',
    kind: 'exclusive',
    keys: ['nameOnly', 'nameStatus'],
    origin: 'git',
    reason: 'Git rejects simultaneous name-only and name-status output.',
    source: git('diff.c'),
  },
  {
    id: 'diff.noRenames-copies',
    kind: 'conflicts',
    when: equal('detectRenames', 'no'),
    others: [active('detectCopies'), active('findCopiesHarder')],
    origin: 'type-git',
    reason:
      '-C, which type-git sends after --no-renames, and --find-copies-harder in any position turn rename and copy detection back on, so detectRenames: "no" would have no effect.',
    source: git('diff.c'),
  },
  {
    id: 'diff.stage-staged',
    kind: 'conflicts',
    when: active('stage'),
    others: [active('staged')],
    origin: 'git',
    reason: 'Git accepts --base, --ours and --theirs only for the working tree against the index.',
    source: git('builtin/diff.c'),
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
