import type { Constraint } from '../model.js';
import { git } from './helpers.js';

export const submoduleSummaryConstraints = [
  {
    id: 'submoduleSummary.cached-files',
    kind: 'exclusive',
    keys: ['cached', 'files'],
    origin: 'git',
    reason: 'Git refuses --cached with --files.',
    source: git('builtin/submodule--helper.c'),
  },
] as const satisfies readonly Constraint[];
