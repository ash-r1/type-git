import type { Constraint } from '../model.js';
import { contract } from './helpers.js';

export const lsRemoteConstraints = [
  {
    id: 'lsRemote.unsupported',
    kind: 'unsupported',
    keys: ['getUrl', 'symref'],
    removed: true,
    origin: 'type-git',
    reason: 'The ref-list result cannot represent URL-only output or symbolic-ref records.',
    source: contract,
  },
] as const satisfies readonly Constraint[];
