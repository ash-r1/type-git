// Which rules of a command's schema apply to one CheckedOptions declaration.

/**
 * The rules of `schema` that apply to the option type `name`, which declares `keys` and drops
 * `dropped` from its base with `Omit` (an empty set when it drops none).
 *
 * - A `removed` unsupported rule names keys the type no longer declares; it stays, and throws when
 *   the type still declares one of them.
 * - A rule whose `when` names a dropped key can never fire for this type (the caller cannot set
 *   that key), so it is left out, even when it also names other dropped keys.
 * - Any other rule must name only declared keys, or this throws.
 *
 * `referencedKeys` is the model's `referencedKeys(rule)`.
 */
export function declarationRules(schema, { name, keys, dropped, referencedKeys }) {
  const rules = [];
  for (const rule of schema) {
    // A key removed from the option type is still refused at run time: its unsupported rule
    // says so with `removed`, and names no key the type still declares.
    if (rule.kind === 'unsupported' && rule.removed) {
      for (const key of rule.keys) {
        if (keys.has(key)) throw new Error(`${rule.id}: removed ${name} key ${key} is still declared`);
      }
      rules.push(rule);
      continue;
    }
    if (rule.when !== undefined && whenKeys(rule, referencedKeys).some((key) => dropped.has(key))) {
      continue;
    }
    for (const key of referencedKeys(rule)) {
      if (!keys.has(key)) throw new Error(`${rule.id}: unknown ${name} key ${key}`);
    }
    rules.push(rule);
  }
  return rules;
}

/** The keys the `when` condition (one predicate or a list) of `rule` names. */
function whenKeys(rule, referencedKeys) {
  return referencedKeys({ kind: 'forbid', when: [rule.when].flat() });
}
