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
    id: 'reset.paths',
    kind: 'conflicts',
    when: { key: 'paths', test: 'nonempty' },
    others: [
      equal('mode', 'soft'),
      equal('mode', 'hard'),
      equal('mode', 'merge'),
      equal('mode', 'keep'),
      { key: 'pathspecFromFile', test: 'nonempty' },
    ],
    origin: 'git',
    reason:
      'Git dies with "Cannot do <mode> reset with paths." for every mode but mixed, and refuses command-line paths with a nonempty pathspec file.',
    source: 'https://github.com/git/git/blob/v2.55.0/builtin/reset.c',
  },
  pathspecFileNulRequiresFile('reset', 'builtin/reset.c'),
] as const satisfies readonly Constraint[];
