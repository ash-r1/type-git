import type { Constraint } from '../model.js';
import { contract } from './helpers.js';

export const configListConstraints = [
  {
    id: 'configList.unsupported',
    kind: 'unsupported',
    keys: ['nameOnly'],
    origin: 'type-git',
    reason: 'Config entries require values; names-only output does not provide them.',
    source: contract,
  },
] as const satisfies readonly Constraint[];
