/**
 * Rule requirements under `exactOptionalPropertyTypes`.
 *
 * An option that was not given is `undefined` in the checked state, and every optional key of a
 * requirement accepts `undefined` where it is written (`?: X | undefined`), as it does without the
 * setting. So each rule kind and each predicate accepts and refuses the same states with the
 * setting as without it. Without `| undefined` a key such as `{ key?: never }` refuses an option
 * not given under the setting, which made every strict `command()` call a type error once.
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from '@typescript/typescript6';
import { describe, expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
// The compiler host sees paths with forward slashes, also on Windows.
const file = join(here, '__exact_optional__.ts').replaceAll('\\', '/');

const predicates = [
  "{ key: 'k'; test: 'gitEnabled' }",
  "{ key: 'k'; test: 'gitDisabled' }",
  "{ key: 'k'; test: 'active' }",
  "{ key: 'k'; test: 'inactive' }",
  "{ key: 'k'; test: 'present' }",
  "{ key: 'k'; test: 'nonzero' }",
  "{ key: 'k'; test: 'nonblank' }",
  "{ key: 'k'; test: 'nonempty' }",
  "{ key: 'k'; test: 'sent' }",
  "{ key: 'k'; test: 'positive' }",
  "{ key: 'k'; test: 'bytesPositive' }",
  "{ key: 'k'; test: 'timestampNotDefault' }",
  "{ key: 'k'; test: 'repeated' }",
  "{ key: 'k'; test: 'includesOptionWord' }",
  "{ key: 'k'; test: 'includesSeparator' }",
  "{ key: 'k'; test: 'tailIncludesNonObjectId' }",
  "{ key: 'k'; test: 'includesUnresolvableDashWord' }",
  "{ key: 'k'; test: 'equals'; value: 'x' }",
  "{ key: 'k'; test: 'equals'; value: true }",
  "{ key: 'k'; test: 'equals'; value: 0 }",
  "{ key: 'k'; test: 'notEquals'; value: 'x' }",
  "{ key: 'k'; test: 'startsWith'; value: 'x' }",
  "{ key: 'k'; test: 'contains'; value: 'x' }",
  "{ key: 'k'; test: 'optionValuesNonempty'; value: 'x' }",
  "{ key: 'k'; test: 'includes'; valueKey: 'v' }",
  "{ key: 'v'; test: 'includes'; valueKey: 'k' }",
  "{ key: 'k'; test: 'equalsKey'; valueKey: 'v' }",
  "{ key: 'v'; test: 'equalsKey'; valueKey: 'k' }",
  "{ key: 'k'; test: 'lengthEquals'; value: 1 }",
  "{ key: 'k'; test: 'countWithoutSuffix'; suffix: 'x'; atLeast: 1 }",
  "{ key: 'k'; test: 'noOperandAfterOddFlag'; flag: 'x' }",
  "{ key: 'k'; test: 'noneMarked'; prefixes: readonly ['x']; infixes: readonly ['y'] }",
  "{ key: 'k'; test: 'someFails'; parser: 'revision-base' }",
  "{ key: 'k'; test: 'failsBeforeOptionWord'; parser: 'revision-base' }",
];
const other = "{ key: 'o'; test: 'active' }";
const rules = [
  ...predicates.flatMap((p) => [
    `{ kind: 'required'; required: readonly [${p}] }`,
    `{ kind: 'forbid'; when: readonly [${p}] }`,
    `{ kind: 'requires'; when: ${other}; required: readonly [${p}] }`,
    `{ kind: 'requires'; when: ${p}; required: readonly [${other}] }`,
    `{ kind: 'conflicts'; when: ${other}; others: readonly [${p}] }`,
    `{ kind: 'conflicts'; when: ${p}; others: readonly [${other}] }`,
    `{ kind: 'requiresAny'; when: ${other}; choices: readonly [${p}] }`,
    `{ kind: 'exclusiveGroups'; groups: readonly [readonly [${p}], readonly [${other}]] }`,
    `{ kind: 'arity'; key: 'k'; min: 1; max: 2; when: ${p} }`,
    `{ kind: 'range'; key: 'k'; min: 1; max: 2; when: ${p} }`,
    `{ kind: 'eachScalar'; key: 'k'; parser: 'ref-format'; guard: readonly [${p}] }`,
  ]),
  "{ kind: 'arity'; key: 'k'; min: 1 }",
  "{ kind: 'exclusive'; keys: readonly ['k', 'v'] }",
  "{ kind: 'unsupported'; keys: readonly ['k'] }",
  "{ kind: 'value'; key: 'k'; allowed: readonly ['x', 1, true] }",
  "{ kind: 'elements'; key: 'k'; allowed: readonly ['x'] }",
  "{ kind: 'scalar'; key: 'k'; parser: 'ref-format' }",
  "{ kind: 'scalar'; key: 'k'; parser: 'branch-name' }",
  "{ kind: 'eachScalar'; key: 'k'; parser: 'ref-sort-key' }",
  "{ kind: 'range'; key: 'k'; min: 1 }",
  "{ kind: 'eachInteger'; key: 'k'; min: 1 }",
  "{ kind: 'integer'; key: 'k'; min: 1 }",
  "{ kind: 'integer'; key: 'k'; min: 1; allowBoolean: true }",
];
// The options not given are undefined; the others hold ordinary values.
const states = [
  '{ k?: undefined; v?: undefined; o?: undefined }',
  '{ k: undefined; v: undefined; o: undefined }',
  '{ k: true; v: undefined; o: undefined }',
  '{ k: 3; v: undefined; o: true }',
  "{ k: undefined; v: 'x'; o: true }",
  "{ k: 'x'; v: undefined; o: undefined }",
  "{ k: readonly ['x']; v: undefined; o: true }",
];

const text = [
  "import type { Constraint } from './model.js';",
  "import type { ConstraintRequirement } from './types.js';",
  "type Rule<R> = R & { id: 'r'; origin: 'git'; reason: 'r'; source: 'r' };",
  'type Verdict<S, R> =',
  "  Rule<R> extends Constraint ? ([S] extends [ConstraintRequirement<S, Rule<R>>] ? 1 : 0) : 'x';",
  ...rules.map(
    (rule, i) =>
      `export declare const r${i}: [${states.map((s) => `Verdict<${s}, ${rule}>`).join(', ')}];`,
  ),
].join('\n');

/** Each rule's verdicts for the states, as the type checker prints them. */
function verdicts(exactOptionalPropertyTypes: boolean): string[] {
  const options: ts.CompilerOptions = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    lib: ['lib.es2022.d.ts'],
    strict: true,
    exactOptionalPropertyTypes,
    skipLibCheck: true,
    noEmit: true,
    types: [],
  };
  const host = ts.createCompilerHost(options);
  const getSourceFile = host.getSourceFile.bind(host);
  host.getSourceFile = (name, version) =>
    name === file
      ? ts.createSourceFile(name, text, version)
      : getSourceFile(name, version, undefined, false);
  host.fileExists = (name) => name === file || ts.sys.fileExists(name);
  host.readFile = (name) => (name === file ? text : readFileSync(name, 'utf8'));
  const program = ts.createProgram([file], options, host);
  const source = program.getSourceFile(file);
  if (!source) {
    throw new Error('the probe file was not loaded');
  }
  expect(program.getSemanticDiagnostics(source).map((d) => d.messageText)).toEqual([]);
  const checker = program.getTypeChecker();
  const exported = checker.getExportsOfModule(checker.getSymbolAtLocation(source) as ts.Symbol);
  return rules.map((rule, i) => {
    const symbol = exported.find((s) => s.name === `r${i}`) as ts.Symbol;
    return `${rule} ${checker.typeToString(checker.getTypeOfSymbol(symbol))}`;
  });
}

describe('rule requirements under exactOptionalPropertyTypes', () => {
  it('accept and refuse the same states as without the setting', () => {
    const plain = verdicts(false);
    // Sanity: the states are not all accepted or all refused.
    expect(plain.some((line) => /\[1(, 1)*\]$/.test(line))).toBe(true);
    expect(plain.some((line) => /\[[^[\]]*0[^[\]]*\]$/.test(line))).toBe(true);
    expect(plain.some((line) => /\[0(, 0)*\]$/.test(line))).toBe(true);
    expect(plain.filter((line) => line.includes('"x"'))).toEqual([]);
    expect(verdicts(true)).toEqual(plain);
  }, 120_000);
});
