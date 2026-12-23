import type { Assignment, Domains } from './explore.js';
import {
  type Constraint,
  conditions,
  matches,
  type Predicate,
  predicateKeys,
  referencedKeys,
  violations,
} from './model.js';

/** A reduced ordered multi-valued decision diagram over explicitly bounded domains. */
export type Exploration = {
  keys: readonly string[];
  /** Number of internal nodes. IDs 0 and 1 are false and true; other IDs are internal nodes. */
  size: number;
  root: number;
  total: bigint;
  accepted: bigint;
  witness: Assignment | undefined;
  /** An assignment violating exactly this rule, or undefined if no such witness exists. */
  counterexamples: Readonly<Record<string, Assignment | undefined>>;
};

/** A growable list of 32-bit integers; large diagrams hold millions of nodes and edges. */
class IntList {
  public data = new Int32Array(1024);
  public length = 0;
  public push(value: number): void {
    if (this.length === this.data.length) {
      const grown = new Int32Array(this.data.length * 2);
      grown.set(this.data);
      this.data = grown;
    }
    this.data[this.length++] = value;
  }
}

/** Node IDs must fit in a signed 32-bit integer; in practice memory runs out first. */
const ID_LIMIT = 2 ** 31 - 1;

/** Mix one 32-bit value into a hash. */
function mix(hash: number, value: number): number {
  return Math.imul(hash ^ value, 0x9e3779b1) ^ (hash >>> 15);
}

/**
 * Exact within the supplied finite domains. Variables and branches have stable order;
 * no sampling, Git invocation, or heuristic cutoff is involved. Reduction shares equal
 * residual functions. Worst-case space remains exponential for arbitrary constraints.
 * This proves properties of a model, not that its rules cover every upstream behavior.
 * Nodes, the unique table and the intersection memo live in typed arrays, so that diagrams
 * with millions of nodes fit in a default Node.js heap.
 */
export function solve(
  rules: readonly Constraint[],
  domains: Domains,
  /**
   * Steps one counterexample search may take before its operands are intersected instead.
   * The command and constraint reports need at most about 8,000 steps for any rule; tests
   * pass a small budget to exercise the fallback.
   */
  searchBudget = 1 << 16,
): Exploration {
  const keys = Object.keys(domains).sort();
  const levels = new Map(keys.map((key, i) => [key, i]));
  for (const key of keys) {
    if (domains[key]?.length === 0) {
      throw new Error(`Empty domain: ${key}`);
    }
  }
  const widths = keys.map((key) => domains[key]!.length);
  const ids = new Set<string>();
  for (const rule of rules) {
    if (ids.has(rule.id)) {
      throw new Error(`Duplicate rule: ${rule.id}`);
    }
    ids.add(rule.id);
    for (const key of referencedKeys(rule)) {
      if (!levels.has(key)) {
        throw new Error(`Missing domain: ${key}`);
      }
    }
  }
  /** Level of node `id` (id >= 2). */
  const nodeLevels = new IntList();
  /** Offset of node `id`'s first edge in `edgePool`; a node has `widths[level]` edges. */
  const nodeStarts = new IntList();
  const edgePool = new IntList();
  const levelOf = (id: number): number => nodeLevels.data[id - 2]!;
  const edgeOf = (id: number, i: number): number => edgePool.data[nodeStarts.data[id - 2]! + i]!;

  // Unique table: open addressing over node IDs (0 marks an empty slot).
  let uniqueSlots = new Int32Array(1024);
  /** Hash of a node by its level and edges. */
  function nodeHash(level: number, edges: ArrayLike<number>, offset: number): number {
    let hash = mix(0x811c9dc5, level);
    for (let i = 0; i < widths[level]!; i++) {
      hash = mix(hash, edges[offset + i]!);
    }
    return hash >>> 0;
  }
  function insertUnique(slots: Int32Array, id: number, hash: number): void {
    const mask = slots.length - 1;
    let slot = hash & mask;
    while (slots[slot] !== 0) {
      slot = (slot + 1) & mask;
    }
    slots[slot] = id;
  }
  /** Intern a reduced node, merging identical residual branches. */
  function node(level: number, edges: readonly number[]): number {
    if (edges.every((edge) => edge === edges[0])) {
      return edges[0]!;
    }
    const hash = nodeHash(level, edges, 0);
    const found = findUnique(level, edges, hash);
    if (found !== 0) {
      return found;
    }
    const id = nodeLevels.length + 2;
    if (id >= ID_LIMIT) {
      throw new Error(`Decision diagram node IDs exceed ${ID_LIMIT}`);
    }
    nodeLevels.push(level);
    nodeStarts.push(edgePool.length);
    for (const edge of edges) {
      edgePool.push(edge);
    }
    if ((nodeLevels.length + 1) * 2 > uniqueSlots.length) {
      growUnique(id);
    }
    insertUnique(uniqueSlots, id, hash);
    return id;
  }
  /** The interned node with this level and these edges, or 0 when there is none. */
  function findUnique(level: number, edges: readonly number[], hash: number): number {
    const mask = uniqueSlots.length - 1;
    let slot = hash & mask;
    for (let id = uniqueSlots[slot]!; id !== 0; id = uniqueSlots[slot]!) {
      if (levelOf(id) === level && sameEdges(id, edges)) {
        return id;
      }
      slot = (slot + 1) & mask;
    }
    return 0;
  }
  function sameEdges(id: number, edges: readonly number[]): boolean {
    const start = nodeStarts.data[id - 2]!;
    for (let i = 0; i < edges.length; i++) {
      if (edgePool.data[start + i] !== edges[i]) {
        return false;
      }
    }
    return true;
  }
  /** Double the unique table and re-insert the nodes below `end`. */
  function growUnique(end: number): void {
    const grown = new Int32Array(uniqueSlots.length * 2);
    for (let other = 2; other < end; other++) {
      insertUnique(
        grown,
        other,
        nodeHash(levelOf(other), edgePool.data, nodeStarts.data[other - 2]!),
      );
    }
    uniqueSlots = grown;
  }
  const negated = new Map<number, number>([
    [0, 1],
    [1, 0],
  ]);
  /** Complement a diagram and memoize both directions. */
  function not(id: number): number {
    const old = negated.get(id);
    if (old !== undefined) {
      return old;
    }
    const level = levelOf(id);
    const edges: number[] = [];
    for (let i = 0; i < widths[level]!; i++) {
      edges.push(not(edgeOf(id, i)));
    }
    const result = node(level, edges);
    negated.set(id, result);
    negated.set(result, id);
    return result;
  }
  // Intersection memo: open addressing over (a, b) pairs with a < b (a = 0 marks an empty slot).
  let memoLeft = new Int32Array(1024);
  let memoRight = new Int32Array(1024);
  let memoResult = new Int32Array(1024);
  let memoCount = 0;
  const pairHash = (a: number, b: number): number => mix(mix(0x811c9dc5, a), b) >>> 0;
  function memoSlot(left: Int32Array, right: Int32Array, a: number, b: number): number {
    const mask = left.length - 1;
    let slot = pairHash(a, b) & mask;
    while (left[slot] !== 0 && (left[slot] !== a || right[slot] !== b)) {
      slot = (slot + 1) & mask;
    }
    return slot;
  }
  function remember(a: number, b: number, result: number): void {
    if ((memoCount + 1) * 4 > memoLeft.length * 3) {
      const size = memoLeft.length * 2;
      const left = new Int32Array(size);
      const right = new Int32Array(size);
      const results = new Int32Array(size);
      for (let i = 0; i < memoLeft.length; i++) {
        if (memoLeft[i] !== 0) {
          const slot = memoSlot(left, right, memoLeft[i]!, memoRight[i]!);
          left[slot] = memoLeft[i]!;
          right[slot] = memoRight[i]!;
          results[slot] = memoResult[i]!;
        }
      }
      memoLeft = left;
      memoRight = right;
      memoResult = results;
    }
    const slot = memoSlot(memoLeft, memoRight, a, b);
    memoLeft[slot] = a;
    memoRight[slot] = b;
    memoResult[slot] = result;
    memoCount++;
  }
  /** Intersect diagrams by their ordered variable levels. */
  function and(a: number, b: number): number {
    if (a === 0 || b === 0) {
      return 0;
    }
    if (a === 1 || a === b) {
      return b;
    }
    if (b === 1) {
      return a;
    }
    if (a > b) {
      return and(b, a);
    }
    const slot = memoSlot(memoLeft, memoRight, a, b);
    if (memoLeft[slot] === a) {
      return memoResult[slot]!;
    }
    const leftLevel = levelOf(a);
    const rightLevel = levelOf(b);
    const level = Math.min(leftLevel, rightLevel);
    const edges: number[] = [];
    for (let i = 0; i < widths[level]!; i++) {
      edges.push(
        and(leftLevel === level ? edgeOf(a, i) : a, rightLevel === level ? edgeOf(b, i) : b),
      );
    }
    const result = node(level, edges);
    remember(a, b, result);
    return result;
  }
  const or = (a: number, b: number) => not(and(not(a), not(b)));
  const all = (items: readonly number[]) => items.reduce(and, 1);
  const any = (items: readonly number[]) => items.reduce(or, 0);
  /** Enumerate only the finite fields read by one predicate. */
  function atom(p: Predicate): number {
    const inputs = [...new Set(predicateKeys(p))].sort();
    /** Expand predicate inputs until a concrete assignment can be evaluated. */
    function branch(index: number, state: Assignment): number {
      const key = inputs[index];
      return key === undefined
        ? Number(matches(p, state))
        : node(
            levels.get(key)!,
            domains[key]!.map((value) => branch(index + 1, { ...state, [key]: value })),
          );
    }
    return branch(0, {});
  }
  /** Compile one guarded rule using the same concrete violation semantics. */
  function compile(rule: Constraint): number {
    if (rule.guard) {
      return or(not(all(rule.guard.map(atom))), compile({ ...rule, guard: undefined }));
    }
    switch (rule.kind) {
      case 'range':
      case 'arity': {
        const unconditional = { ...rule, when: undefined };
        const cardinality = node(
          levels.get(rule.key)!,
          domains[rule.key]!.map((value) =>
            Number(violations([unconditional], { [rule.key]: value }).length === 0),
          ),
        );
        return rule.when ? or(not(all(conditions(rule.when).map(atom))), cardinality) : cardinality;
      }
      case 'required':
        return all(rule.required.map(atom));
      case 'requires':
        return or(not(atom(rule.when)), all(rule.required.map(atom)));
      case 'requiresAny':
        return or(not(atom(rule.when)), any(rule.choices.map(atom)));
      case 'conflicts':
        return not(and(atom(rule.when), any(rule.others.map(atom))));
      case 'forbid':
        return not(all(rule.when.map(atom)));
      case 'exclusive':
      case 'exclusiveGroups': {
        let none = 1;
        let atMostOne = 1;
        const groups =
          rule.kind === 'exclusive'
            ? [...rule.keys].sort().map((key) => atom({ key, test: 'active' }))
            : rule.groups.map((group) => any(group.map(atom)));
        for (const active of groups) {
          atMostOne = and(atMostOne, or(not(active), none));
          none = and(none, not(active));
        }
        return atMostOne;
      }
      case 'unsupported':
        return not(any(rule.keys.map((key) => atom({ key, test: 'present' }))));
      case 'eachScalar':
      case 'scalar':
      case 'value':
      case 'elements':
      case 'eachInteger':
      case 'integer':
        return node(
          levels.get(rule.key)!,
          domains[rule.key]!.map((value) =>
            Number(violations([rule], { [rule.key]: value }).length === 0),
          ),
        );
    }
  }
  const compiled = rules.map(compile);
  const prefixes = [1];
  for (const rule of compiled) {
    prefixes.push(and(prefixes.at(-1)!, rule));
  }
  const root = prefixes.at(-1)!;
  const products = Array<bigint>(keys.length + 1).fill(1n);
  for (let i = keys.length - 1; i >= 0; i--) {
    products[i] = products[i + 1]! * BigInt(domains[keys[i]!]!.length);
  }
  const counts = new Map<number, bigint>();
  /** Count accepted assignments, including variables skipped by reduction. */
  function count(id: number, level: number): bigint {
    if (id < 2) {
      return id === 0 ? 0n : products[level]!;
    }
    const ownLevel = levelOf(id);
    let own = counts.get(id);
    if (own === undefined) {
      own = 0n;
      for (let i = 0; i < widths[ownLevel]!; i++) {
        own += count(edgeOf(id, i), ownLevel + 1);
      }
      counts.set(id, own);
    }
    return (products[level]! / products[ownLevel]!) * own;
  }
  /** Choose a deterministic accepted assignment, or report no witness. */
  function witness(id: number): Assignment | undefined {
    if (id === 0) {
      return undefined;
    }
    const result: Record<string, unknown> = {};
    for (const [level, key] of keys.entries()) {
      let index = 0;
      if (id > 1 && levelOf(id) === level) {
        while (edgeOf(id, index) === 0) {
          index++;
        }
        id = edgeOf(id, index);
      }
      const value = domains[key]![index];
      if (value !== undefined) {
        result[key] = value;
      }
    }
    return result;
  }
  const unsatisfiable = new Set<string>();
  /** Searches may overrun this many times; later rules are intersected without a search. */
  const OVERRUNS = 8;
  let overruns = 0;
  /**
   * The lexicographically first assignment that every operand accepts, or undefined. The
   * depth-first search walks the operands side by side and never builds their intersection,
   * which keeps memory low; but overlapping operands can make it visit exponentially many
   * residual tuples while the intersection itself stays small. Past the step budget the
   * operands of that rule are intersected with `and`, whose first witness is the same
   * assignment. Each rule tries the search first, so one overrun does not make every later
   * rule intern its whole conjunction; after a few overruns the search is skipped, so wasted
   * steps stay bounded.
   */
  function conjunctionWitness(operandIds: readonly number[]): Assignment | undefined {
    if (overruns < OVERRUNS) {
      const found = searchWitness(operandIds);
      if (found !== 'budget') {
        return found;
      }
      overruns++;
    }
    let conjunction = 1;
    for (const id of operandIds) {
      conjunction = and(conjunction, id);
      if (conjunction === 0) {
        break;
      }
    }
    return witness(conjunction);
  }
  function searchWitness(operandIds: readonly number[]): Assignment | undefined | 'budget' {
    const chosen = new Map<number, number>();
    let steps = 0;
    function search(operands: readonly number[]): boolean {
      if (++steps > searchBudget) {
        return false;
      }
      if (operands.some((id) => id === 0)) {
        return false;
      }
      const open = [...new Set(operands.filter((id) => id > 1))].sort((x, y) => x - y);
      if (open.length === 0) {
        return true;
      }
      const signature = open.join(',');
      if (unsatisfiable.has(signature)) {
        return false;
      }
      const level = Math.min(...open.map(levelOf));
      for (let index = 0; index < widths[level]!; index++) {
        if (search(open.map((id) => (levelOf(id) === level ? edgeOf(id, index) : id)))) {
          chosen.set(level, index);
          return true;
        }
      }
      // An interrupted search proved nothing about this residual tuple.
      if (steps > searchBudget) {
        return false;
      }
      if (unsatisfiable.size >= 1 << 23) {
        unsatisfiable.clear();
      }
      unsatisfiable.add(signature);
      return false;
    }
    if (!search(operandIds)) {
      return steps > searchBudget ? 'budget' : undefined;
    }
    const result: Record<string, unknown> = {};
    for (const [level, key] of keys.entries()) {
      const value = domains[key]![chosen.get(level) ?? 0];
      if (value !== undefined) {
        result[key] = value;
      }
    }
    return result;
  }
  // The reported size is the diagram's own; a counterexample fallback adds nodes after it.
  const size = nodeLevels.length;
  const counterexamples = Object.fromEntries(
    rules.map((rule, i) => [
      rule.id,
      conjunctionWitness([prefixes[i]!, not(compiled[i]!), ...compiled.slice(i + 1)]),
    ]),
  );
  return {
    keys,
    size,
    root,
    total: products[0]!,
    accepted: count(root, 0),
    witness: witness(root),
    counterexamples,
  };
}
