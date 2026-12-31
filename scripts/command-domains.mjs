import { booleanDomain } from './boolean-domains.mjs';
import { literal } from './constraint-domains.mjs';
import { scalarRepresentatives } from './scalar-domains.mjs';

/** Fixed structural representatives of normalized CLI state; not all possible CLI strings. */
export function commandDomains(spec, referencedKeys) {
  const domains = {};
  const add = (key, value) => {
    domains[key] ??= [undefined];
    if (!domains[key].some((old) => literal(old) === literal(value))) domains[key].push(value);
  };
  for (const [key, value] of Object.entries(spec.initial ?? {})) add(key, value);
  for (const option of [...Object.values(spec.options), ...(spec.numericOption ? [spec.numericOption] : [])]) {
    if (option.parserErrorKey) add(option.parserErrorKey, true);
    if (option.ignore) continue;
    if (option.toggle) add(option.key, false);
    for (const effect of option.effects ?? []) add(effect.key, effect.set);
    if (option.clear) { add(option.key, option.repeat ? [] : undefined); continue; }
    const values = option.allowed ? [...option.allowed] : option.value === 'flag' ? [option.set ?? true]
      : booleanDomain(option.parser) ?? (option.value === 'boolean' ? [false, true]
      : option.value.endsWith('integer') ? [-2, -1, 0, 1, 2]
      : ['', 'value', '0b', '1kb']);
    if (option.caseInsensitive && option.preserveCase) values.push(...values.filter(value => typeof value === 'string').map(value => value.toUpperCase()));
    if (option.value.startsWith('optional-')) values.push(option.set ?? true);
    for (const value of values) {
      if (option.repeat) {
        add(option.key, []);
        if (value !== false && !(option.skipEmpty && value === '')) {
          add(option.key, [value]);
          add(option.key, [value, value]);
        }
      } else add(option.key, value);
    }
  }
  domains.operands = [[], ['value'], ['value', 'value'], ['value', 'value', 'value'], ['value', 'value', 'value', 'value']];
  // A rule that tests operands (or the operands before or paths after "--", which share the
  // operand domain) for a declared initial value (an empty pathspec) needs that value in the
  // operand domain, or exploration never reaches the rule.
  const operandKeys = ['operands', 'operandsBeforeSeparator', 'operandsBeforeLastOption', 'pathsAfterSeparator'];
  const operandIncludes = spec.rules.flatMap(rule => [rule.when, rule.guard].flat().filter(Boolean))
    .filter(predicate => operandKeys.includes(predicate.key) && predicate.test === 'includes' && predicate.valueKey in (spec.initial ?? {}));
  for (const { valueKey } of operandIncludes) {
    add('operands', [spec.initial[valueKey]]);
    add('operands', ['value', spec.initial[valueKey]]);
  }
  if (spec.parserExit?.remainingPartition) domains[spec.parserExit.remainingPartition.operandKey] = [...domains.operands, [''], ['', 'value']];
  domains.operand0 = spec.rules.some(rule => referencedKeys(rule).includes('operand0'))
    ? ['', undefined, 'value']
    : [undefined, 'value'];
  if (spec.rules.some(rule => referencedKeys(rule).includes('operand1'))) domains.operand1 = ['', undefined, 'value'];
  if (spec.rules.some(rule => referencedKeys(rule).includes('operandLast'))) domains.operandLast = ['', undefined, 'value'];
  domains.inRepository = [undefined, false, true];
  const equalKeys = [];
  function visit(value) {
    if (!value || typeof value !== 'object') return;
    if (value.test === 'equalsKey') equalKeys.push([value.key, value.valueKey]);
    if (value.key && ['equals', 'notEquals'].includes(value.test)) add(value.key, value.value);
    if (value.key && value.test === 'startsWith') { add(value.key, value.value); add(value.key, value.value + 'value'); }
    if (value.key && value.test === 'contains') { add(value.key, value.value); add(value.key, `value${value.value}value`); }
    if (value.key && value.test === 'includesOptionWord') { add(value.key, ['-x']); add(value.key, ['value', '-x']); add(value.key, ['value', '-']); }
    if (value.key && value.test === 'includesSeparator') { add(value.key, []); add(value.key, [{ operand: 'value' }]); add(value.key, [['--'], { operand: 'value' }]); }
    if (value.key && value.test === 'failsBeforeOptionWord') for (const words of [['~1', '-x'], ['HEAD^-0', '-x'], ['..', '-x'], ['-x', '~1'], ['~1', '-']]) add(value.key, words);
    if (value.key && value.test === 'includesUnresolvableDashWord') for (const words of [['-x.lock'], ['value', '-x y'], ['-x'], ['-x^{/a b}']]) add(value.key, words);
    if (value.key && value.test === 'repeated') { add(value.key, ['value']); add(value.key, ['value', 'value']); }
    if (value.key && value.test === 'countWithoutSuffix') for (const size of [Math.max(0, value.atLeast - 1), value.atLeast]) { add(value.key, Array(size).fill('value')); add(value.key, [...Array(size).fill('value'), 'value' + value.suffix]); add(value.key, [...Array(Math.max(0, size - 1)).fill('value'), value.suffix]); }
    if (value.key && value.test === 'noOperandAfterOddFlag') for (const tokens of [[], [{ operand: 'value' }], [[value.flag], { operand: 'value' }], [[value.flag], [value.flag], { operand: 'value' }], [{ operand: 'value' }, [value.flag]], [{ operand: 'value' }, ['--'], { operand: value.flag }, { operand: 'value' }]]) add(value.key, tokens);
    if (value.key && value.test === 'noneMarked') { add(value.key, ['value']); for (const mark of value.prefixes) add(value.key, [`${mark}value`]); for (const mark of value.infixes) add(value.key, [`value${mark}value`]); }
    if (value.key && value.test === 'lengthEquals') for (const size of [Math.max(0, value.value - 1), value.value, value.value + 1]) add(value.key, Array(size).fill('value'));
    if (value.key && value.test === 'optionValuesNonempty') {
      add(value.key, []);
      add(value.key, [[value.value, '']]);
      add(value.key, [[value.value, 'value']]);
      add(value.key, [[value.value, ''], [value.value, 'value']]);
    }
    if (value.kind === 'eachScalar') {
      add(value.key, []);
      for (const item of scalarRepresentatives(value.parser)) { add(value.key, [item]); add(value.key, ['1', item]); }
    }
    if (value.kind === 'scalar') {
      const kinds = new Set((domains[value.key] ?? []).filter(item => item !== undefined).map(item => typeof item));
      for (const item of scalarRepresentatives(value.parser)) if (kinds.has(typeof item)) add(value.key, item);
    }
    if (value.kind === 'eachInteger') for (const item of [value.min - 1, value.min, value.min + 1]) { add(value.key, []); add(value.key, [item]); add(value.key, [value.min, item]); }
    if (value.kind === 'elements') {
      add(value.key, []);
      let rejected = 'invalid';
      while (value.allowed.includes(rejected)) rejected += '-';
      add(value.key, [rejected]);
      if (value.maxOutside) add(value.key, [rejected, `${rejected}-`]);
      for (const allowed of value.allowed) { add(value.key, [allowed]); add(value.key, [allowed, allowed]); add(value.key, [allowed, rejected]); }
    }
    if (value.kind === 'value') for (const allowed of value.allowed) add(value.key, allowed);
    // Integer parser objects nested in scalar rules carry no key or min; only rules bound to a key
    // and a lower bound contribute boundary values.
    if ((value.kind === 'range' || value.kind === 'integer') && value.key && value.min !== undefined) for (const number of [value.min - 1, value.min, value.min + 1]) add(value.key, number);
    if ((value.kind === 'range' || value.kind === 'integer') && value.key && value.max !== undefined) for (const number of [value.max - 1, value.max, value.max + 1]) add(value.key, number);
    if (value.kind === 'arity') for (const size of [0, value.min, Math.max(0, value.min - 1), (value.max ?? value.min) + 1]) add(value.key, Array(size).fill('value'));
    for (const child of Object.values(value)) visit(child);
  }
  spec.rules.forEach(visit);
  // Equality needs a shared vocabulary, including defaults and rule literals.
  // Iterate to a fixed point so transitive relations do not depend on declaration order.
  let changed;
  do {
    changed = false;
    for (const [left, right] of equalKeys) {
      const size = (domains[left]?.length ?? 0) + (domains[right]?.length ?? 0);
      for (const value of [...(domains[left] ?? [undefined]), ...(domains[right] ?? [undefined])]) {
        add(left, value);
        add(right, value);
      }
      changed ||= domains[left].length + domains[right].length !== size;
    }
  } while (changed);
  // Counts intentionally range over normalized states, not option-token permutations.
  // operand0, operand1 and operands are correlated in actual argv; avoid reporting a false
  // reachability proof for this over-approximation.
  for (const rule of spec.rules) for (const key of referencedKeys(rule)) domains[key] ??= key === 'hasSeparator' ? [undefined, true] : key === 'argumentTokens' || key === 'pathsAfterSeparator' || key === 'operandsBeforeSeparator' || key === 'operandsBeforeLastOption' ? domains.operands : [undefined];
  // A separator array with its own domain (from a length test) still needs the tested value.
  for (const { key, valueKey } of operandIncludes) {
    if (domains[key] === domains.operands) continue;
    add(key, [spec.initial[valueKey]]);
    add(key, ['value', spec.initial[valueKey]]);
  }
  return domains;
}
