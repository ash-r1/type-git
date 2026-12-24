// Independent exclusive pairs must stay cheap to expand: each pair doubles the accepted
// shapes, and the expansion must not fall back to TS2589 (which would accept conflicts).
import type { Constrained } from '../../src/constraints/types.js';

type Opts = { a0?: boolean; b0?: boolean; a1?: boolean; b1?: boolean; a2?: boolean; b2?: boolean; a3?: boolean; b3?: boolean; a4?: boolean; b4?: boolean; a5?: boolean; b5?: boolean; a6?: boolean; b6?: boolean; a7?: boolean; b7?: boolean; a8?: boolean; b8?: boolean; a9?: boolean; b9?: boolean; a10?: boolean; b10?: boolean; a11?: boolean; b11?: boolean; };
type Rules = readonly [
  { id: 'pair0'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['a0', 'b0'] },
  { id: 'pair1'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['a1', 'b1'] },
  { id: 'pair2'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['a2', 'b2'] },
  { id: 'pair3'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['a3', 'b3'] },
  { id: 'pair4'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['a4', 'b4'] },
  { id: 'pair5'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['a5', 'b5'] },
  { id: 'pair6'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['a6', 'b6'] },
  { id: 'pair7'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['a7', 'b7'] },
  { id: 'pair8'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['a8', 'b8'] },
  { id: 'pair9'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['a9', 'b9'] },
  { id: 'pair10'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['a10', 'b10'] },
  { id: 'pair11'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['a11', 'b11'] },
];
declare function take(o: Constrained<Opts, Rules>): void;

take({});
take({ a0: true, a1: true, a2: true, a3: true, a4: true, a5: true, a6: true, a7: true, a8: true, a9: true, a10: true, a11: true });
take({ b0: true, b1: true, b2: true, b3: true, b4: true, b5: true, b6: true, b7: true, b8: true, b9: true, b10: true, b11: true });
// @ts-expect-error The first pair conflicts.
take({ a0: true, b0: true });
// @ts-expect-error The last pair conflicts.
take({ a0: true, a1: true, a2: true, a3: true, a4: true, a5: true, a6: true, a7: true, a8: true, a9: true, a10: true, b11: true, a11: true });

