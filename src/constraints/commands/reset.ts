import type { Constraint } from '../model.js';
import { active, equal, pathspecFileNulRequiresFile } from './helpers.js';

export const resetConstraints = [
  {
    id: 'reset.intent-to-add-mode',
    kind: 'conflicts',
    when: active('intentToAdd'),
    others: [
      equal('mode', 'soft'),
      equal('mode', 'hard'),
      equal('mode', 'merge'),
      equal('mode', 'keep'),
    ],
    origin: 'git',
    reason: 'Intent-to-add requires mixed reset (the default mode).',
    source: 'https://github.com/git/git/blob/v2.55.0/builtin/reset.c',
  },
  {
    id: 'reset.paths-mode',
    kind: 'conflicts',
    when: { key: 'paths', test: 'nonempty' },
    others: [
      equal('mode', 'soft'),
      equal('mode', 'hard'),
      equal('mode', 'merge'),
      equal('mode', 'keep'),
    ],
    origin: 'git',
    reason: 'Git dies with "Cannot do <mode> reset with paths." for every mode but mixed.',
    source: 'https://github.com/git/git/blob/v2.55.0/builtin/reset.c',
  },
  {
    id: 'reset.pathspec',
    kind: 'conflicts',
    when: { key: 'pathspecFromFile', test: 'nonempty' },
    others: [{ key: 'paths', test: 'nonempty' }],
    origin: 'git',
    reason: 'Pathspec files cannot be combined with command-line pathspecs.',
    source: 'https://github.com/git/git/blob/v2.55.0/builtin/reset.c',
  },
  pathspecFileNulRequiresFile('reset', 'builtin/reset.c'),
] as const satisfies readonly Constraint[];
