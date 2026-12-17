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
  pathspecFileNulRequiresFile('reset', 'builtin/reset.c'),
] as const satisfies readonly Constraint[];
