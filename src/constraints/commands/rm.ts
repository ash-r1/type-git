import type { Constraint } from '../model.js';
import { pathspecFileNulRequiresFile } from './helpers.js';

export const rmConstraints = [
  pathspecFileNulRequiresFile('rm', 'builtin/rm.c'),
] as const satisfies readonly Constraint[];
