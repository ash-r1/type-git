// Exclusive rules must stay cheap to expand as they grow, and must not reach TS2589 or the depth
// limit, either of which would silently accept conflicting options.
import type { Constrained } from '../../src/constraints/types.js';

// Independent pairs: each pair doubles the accepted shapes.
type PairsOpts = { a0?: boolean; b0?: boolean; a1?: boolean; b1?: boolean; a2?: boolean; b2?: boolean; a3?: boolean; b3?: boolean; a4?: boolean; b4?: boolean; a5?: boolean; b5?: boolean; a6?: boolean; b6?: boolean; a7?: boolean; b7?: boolean; a8?: boolean; b8?: boolean; a9?: boolean; b9?: boolean; a10?: boolean; b10?: boolean; a11?: boolean; b11?: boolean; };
type PairsRules = readonly [
  { id: 'r0'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['a0', 'b0'] },
  { id: 'r1'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['a1', 'b1'] },
  { id: 'r2'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['a2', 'b2'] },
  { id: 'r3'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['a3', 'b3'] },
  { id: 'r4'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['a4', 'b4'] },
  { id: 'r5'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['a5', 'b5'] },
  { id: 'r6'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['a6', 'b6'] },
  { id: 'r7'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['a7', 'b7'] },
  { id: 'r8'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['a8', 'b8'] },
  { id: 'r9'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['a9', 'b9'] },
  { id: 'r10'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['a10', 'b10'] },
  { id: 'r11'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['a11', 'b11'] },
];
declare function takePairs(o: Constrained<PairsOpts, PairsRules>): void;
takePairs({  });
takePairs({ a0: true, a1: true, a2: true, a3: true, a4: true, a5: true, a6: true, a7: true, a8: true, a9: true, a10: true, a11: true });
takePairs({ b0: true, b1: true, b2: true, b3: true, b4: true, b5: true, b6: true, b7: true, b8: true, b9: true, b10: true, b11: true });
// @ts-expect-error The first pair conflicts.
takePairs({ a0: true, b0: true });
// @ts-expect-error The last pair conflicts.
takePairs({ a0: true, a1: true, a2: true, a3: true, a4: true, a5: true, a6: true, a7: true, a8: true, a9: true, a10: true, a11: true, b11: true });

// One key shared by many pairs, as when one option conflicts with each of several others.
type HubOpts = { hub?: boolean; k0?: boolean; k1?: boolean; k2?: boolean; k3?: boolean; k4?: boolean; k5?: boolean; k6?: boolean; k7?: boolean; k8?: boolean; k9?: boolean; k10?: boolean; k11?: boolean; k12?: boolean; k13?: boolean; k14?: boolean; };
type HubRules = readonly [
  { id: 'r0'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['hub', 'k0'] },
  { id: 'r1'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['hub', 'k1'] },
  { id: 'r2'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['hub', 'k2'] },
  { id: 'r3'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['hub', 'k3'] },
  { id: 'r4'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['hub', 'k4'] },
  { id: 'r5'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['hub', 'k5'] },
  { id: 'r6'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['hub', 'k6'] },
  { id: 'r7'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['hub', 'k7'] },
  { id: 'r8'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['hub', 'k8'] },
  { id: 'r9'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['hub', 'k9'] },
  { id: 'r10'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['hub', 'k10'] },
  { id: 'r11'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['hub', 'k11'] },
  { id: 'r12'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['hub', 'k12'] },
  { id: 'r13'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['hub', 'k13'] },
  { id: 'r14'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['hub', 'k14'] },
];
declare function takeHub(o: Constrained<HubOpts, HubRules>): void;
takeHub({ hub: true });
takeHub({ k0: true, k1: true, k2: true, k3: true, k4: true, k5: true, k6: true, k7: true, k8: true, k9: true, k10: true, k11: true, k12: true, k13: true, k14: true });
// @ts-expect-error The shared key conflicts with the last pair.
takeHub({ hub: true, k14: true });

// One wide rule.
type WideOpts = { w0?: boolean; w1?: boolean; w2?: boolean; w3?: boolean; w4?: boolean; w5?: boolean; w6?: boolean; w7?: boolean; w8?: boolean; w9?: boolean; w10?: boolean; w11?: boolean; w12?: boolean; w13?: boolean; w14?: boolean; w15?: boolean; w16?: boolean; w17?: boolean; w18?: boolean; w19?: boolean; w20?: boolean; w21?: boolean; w22?: boolean; w23?: boolean; w24?: boolean; w25?: boolean; w26?: boolean; w27?: boolean; w28?: boolean; w29?: boolean; w30?: boolean; w31?: boolean; w32?: boolean; w33?: boolean; w34?: boolean; w35?: boolean; w36?: boolean; w37?: boolean; w38?: boolean; w39?: boolean; w40?: boolean; w41?: boolean; w42?: boolean; w43?: boolean; w44?: boolean; w45?: boolean; w46?: boolean; w47?: boolean; w48?: boolean; w49?: boolean; w50?: boolean; w51?: boolean; w52?: boolean; w53?: boolean; w54?: boolean; w55?: boolean; w56?: boolean; w57?: boolean; w58?: boolean; w59?: boolean; };
type WideRules = readonly [
  { id: 'r0'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['w0', 'w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'w7', 'w8', 'w9', 'w10', 'w11', 'w12', 'w13', 'w14', 'w15', 'w16', 'w17', 'w18', 'w19', 'w20', 'w21', 'w22', 'w23', 'w24', 'w25', 'w26', 'w27', 'w28', 'w29', 'w30', 'w31', 'w32', 'w33', 'w34', 'w35', 'w36', 'w37', 'w38', 'w39', 'w40', 'w41', 'w42', 'w43', 'w44', 'w45', 'w46', 'w47', 'w48', 'w49', 'w50', 'w51', 'w52', 'w53', 'w54', 'w55', 'w56', 'w57', 'w58', 'w59'] },
];
declare function takeWide(o: Constrained<WideOpts, WideRules>): void;
takeWide({  });
takeWide({ w59: true });
// @ts-expect-error Any two keys of the rule conflict.
takeWide({ w0: true, w59: true });

// A chain of overlapping pairs: neighbours conflict, keys two apart do not.
type ChainOpts = { c0?: boolean; c1?: boolean; c2?: boolean; c3?: boolean; c4?: boolean; c5?: boolean; c6?: boolean; c7?: boolean; c8?: boolean; c9?: boolean; c10?: boolean; c11?: boolean; c12?: boolean; c13?: boolean; c14?: boolean; c15?: boolean; };
type ChainRules = readonly [
  { id: 'r0'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['c0', 'c1'] },
  { id: 'r1'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['c1', 'c2'] },
  { id: 'r2'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['c2', 'c3'] },
  { id: 'r3'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['c3', 'c4'] },
  { id: 'r4'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['c4', 'c5'] },
  { id: 'r5'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['c5', 'c6'] },
  { id: 'r6'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['c6', 'c7'] },
  { id: 'r7'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['c7', 'c8'] },
  { id: 'r8'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['c8', 'c9'] },
  { id: 'r9'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['c9', 'c10'] },
  { id: 'r10'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['c10', 'c11'] },
  { id: 'r11'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['c11', 'c12'] },
  { id: 'r12'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['c12', 'c13'] },
  { id: 'r13'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['c13', 'c14'] },
  { id: 'r14'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['c14', 'c15'] },
];
declare function takeChain(o: Constrained<ChainOpts, ChainRules>): void;
takeChain({ c0: true, c2: true, c4: true, c6: true, c8: true, c10: true, c12: true, c14: true });
takeChain({ c1: true, c4: true, c7: true, c10: true, c13: true });
// @ts-expect-error Neighbours conflict.
takeChain({ c0: true, c2: true, c14: true, c15: true });

// A wide rule with one more pair on one of its keys, a group too large to walk.
type OverlapOpts = { v0?: boolean; v1?: boolean; v2?: boolean; v3?: boolean; v4?: boolean; v5?: boolean; v6?: boolean; v7?: boolean; v8?: boolean; v9?: boolean; v10?: boolean; v11?: boolean; v12?: boolean; v13?: boolean; v14?: boolean; v15?: boolean; v16?: boolean; v17?: boolean; v18?: boolean; v19?: boolean; v20?: boolean; v21?: boolean; v22?: boolean; v23?: boolean; v24?: boolean; v25?: boolean; v26?: boolean; v27?: boolean; v28?: boolean; v29?: boolean; v30?: boolean; v31?: boolean; v32?: boolean; v33?: boolean; v34?: boolean; v35?: boolean; v36?: boolean; v37?: boolean; v38?: boolean; v39?: boolean; v40?: boolean; v41?: boolean; v42?: boolean; v43?: boolean; v44?: boolean; v45?: boolean; v46?: boolean; v47?: boolean; v48?: boolean; v49?: boolean; z?: boolean; };
type OverlapRules = readonly [
  { id: 'r0'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['v0', 'v1', 'v2', 'v3', 'v4', 'v5', 'v6', 'v7', 'v8', 'v9', 'v10', 'v11', 'v12', 'v13', 'v14', 'v15', 'v16', 'v17', 'v18', 'v19', 'v20', 'v21', 'v22', 'v23', 'v24', 'v25', 'v26', 'v27', 'v28', 'v29', 'v30', 'v31', 'v32', 'v33', 'v34', 'v35', 'v36', 'v37', 'v38', 'v39', 'v40', 'v41', 'v42', 'v43', 'v44', 'v45', 'v46', 'v47', 'v48', 'v49'] },
  { id: 'r1'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['v0', 'z'] },
];
declare function takeOverlap(o: Constrained<OverlapOpts, OverlapRules>): void;
takeOverlap({  });
takeOverlap({ v49: true, z: true });
takeOverlap({ v0: true });
// @ts-expect-error Two keys of the wide rule conflict.
takeOverlap({ v1: true, v49: true });
// @ts-expect-error The extra pair conflicts.
takeOverlap({ v0: true, z: true });

// Chains of four-key rules that share one key with the next: 16 keys are walked.
type Linked16Opts = { l0?: boolean; l1?: boolean; l2?: boolean; l3?: boolean; l4?: boolean; l5?: boolean; l6?: boolean; l7?: boolean; l8?: boolean; l9?: boolean; l10?: boolean; l11?: boolean; l12?: boolean; l13?: boolean; l14?: boolean; l15?: boolean; };
type Linked16Rules = readonly [
  { id: 'r0'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['l0', 'l1', 'l2', 'l3'] },
  { id: 'r1'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['l3', 'l4', 'l5', 'l6'] },
  { id: 'r2'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['l6', 'l7', 'l8', 'l9'] },
  { id: 'r3'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['l9', 'l10', 'l11', 'l12'] },
  { id: 'r4'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['l12', 'l13', 'l14', 'l15'] },
];
declare function takeLinked16(o: Constrained<Linked16Opts, Linked16Rules>): void;
takeLinked16({  });
takeLinked16({ l1: true, l4: true });
// @ts-expect-error Keys of the last rule conflict.
takeLinked16({ l14: true, l15: true });

// Pairs that also exclude a key the option type does not declare stay independent groups.
type BridgedOpts = { p0?: boolean; q0?: boolean; p1?: boolean; q1?: boolean; p2?: boolean; q2?: boolean; p3?: boolean; q3?: boolean; p4?: boolean; q4?: boolean; p5?: boolean; q5?: boolean; p6?: boolean; q6?: boolean; p7?: boolean; q7?: boolean; p8?: boolean; q8?: boolean; p9?: boolean; q9?: boolean; };
type BridgedRules = readonly [
  { id: 'r0'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['p0', 'q0'] },
  { id: 'r1'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['p1', 'q1'] },
  { id: 'r2'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['p2', 'q2'] },
  { id: 'r3'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['p3', 'q3'] },
  { id: 'r4'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['p4', 'q4'] },
  { id: 'r5'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['p5', 'q5'] },
  { id: 'r6'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['p6', 'q6'] },
  { id: 'r7'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['p7', 'q7'] },
  { id: 'r8'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['p8', 'q8'] },
  { id: 'r9'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['p9', 'q9'] },
  { id: 'r10'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['q0', 'gone'] },
  { id: 'r11'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['q1', 'gone'] },
  { id: 'r12'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['q2', 'gone'] },
  { id: 'r13'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['q3', 'gone'] },
  { id: 'r14'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['q4', 'gone'] },
  { id: 'r15'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['q5', 'gone'] },
  { id: 'r16'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['q6', 'gone'] },
  { id: 'r17'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['q7', 'gone'] },
  { id: 'r18'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['q8', 'gone'] },
  { id: 'r19'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['q9', 'gone'] },
];
declare function takeBridged(o: Constrained<BridgedOpts, BridgedRules>): void;
takeBridged({ q0: true, q1: true, q2: true, q3: true, q4: true, q5: true, q6: true, q7: true, q8: true, q9: true });
// @ts-expect-error The last pair conflicts.
takeBridged({ p9: true, q9: true });

// Rules with one declared key (an undeclared partner, a single key, a repeated key) ahead of
// the rules that share a key: they must not make the shared key be decided last.
type LateOpts = { g0?: boolean; g1?: boolean; g2?: boolean; g3?: boolean; g4?: boolean; g5?: boolean; g6?: boolean; g7?: boolean; g8?: boolean; g9?: boolean; g10?: boolean; g11?: boolean; g12?: boolean; g13?: boolean; g14?: boolean; z?: boolean; };
type LateRules = readonly [
  { id: 'r0'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['g0', 'gone'] },
  { id: 'r1'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['g1', 'gone'] },
  { id: 'r2'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['g2', 'gone'] },
  { id: 'r3'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['g3', 'gone'] },
  { id: 'r4'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['g4', 'gone'] },
  { id: 'r5'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['g5'] },
  { id: 'r6'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['g6'] },
  { id: 'r7'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['g7'] },
  { id: 'r8'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['g8'] },
  { id: 'r9'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['g9'] },
  { id: 'r10'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['g10', 'g10'] },
  { id: 'r11'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['g11', 'g11'] },
  { id: 'r12'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['g12', 'g12'] },
  { id: 'r13'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['g13', 'g13'] },
  { id: 'r14'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['g14', 'g14'] },
  { id: 'r15'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['g0', 'z'] },
  { id: 'r16'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['g1', 'z'] },
  { id: 'r17'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['g2', 'z'] },
  { id: 'r18'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['g3', 'z'] },
  { id: 'r19'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['g4', 'z'] },
  { id: 'r20'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['g5', 'z'] },
  { id: 'r21'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['g6', 'z'] },
  { id: 'r22'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['g7', 'z'] },
  { id: 'r23'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['g8', 'z'] },
  { id: 'r24'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['g9', 'z'] },
  { id: 'r25'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['g10', 'z'] },
  { id: 'r26'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['g11', 'z'] },
  { id: 'r27'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['g12', 'z'] },
  { id: 'r28'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['g13', 'z'] },
  { id: 'r29'; origin: 'git'; reason: 'fixture'; source: 'src/constraints/model.ts'; kind: 'exclusive'; keys: readonly ['g14', 'z'] },
];
declare function takeLate(o: Constrained<LateOpts, LateRules>): void;
takeLate({ g0: true, g1: true, g2: true, g3: true, g4: true, g5: true, g6: true, g7: true, g8: true, g9: true, g10: true, g11: true, g12: true, g13: true, g14: true });
takeLate({ z: true });
// @ts-expect-error The shared key conflicts with the last key.
takeLate({ g14: true, z: true });

