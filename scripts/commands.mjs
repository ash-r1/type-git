import ts from '@typescript/typescript6';
import { sharedOptions } from './shared-options.mjs';
import { renderCommandDataModule } from './command-data.mjs';
import { scalarRepresentatives } from './scalar-domains.mjs';
import { commandDomains } from './command-domains.mjs';
import { commandModes } from './command-modes.mjs';
import { literal } from './constraint-domains.mjs';
import { gitOptions } from './git-options.mjs';
import { writeCommandConstraintModules } from './constraint-command-modules.mjs';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
const require = createRequire(import.meta.url);
import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const root = new URL('../', import.meta.url);
const upstream = JSON.parse(await readFile(new URL('spec/upstream/lfs-options.json', root), 'utf8'));
const additional = JSON.parse(await readFile(new URL('spec/lfs-command-rules.json', root), 'utf8'));
const temp = await mkdtemp(join(tmpdir(), 'type-git-cli-spec-'));
try {
  await writeFile(join(temp, 'package.json'), '{"type":"module"}');
  for (const name of ['blame-line-range', 'log-line-range', 'revision-base', 'fast-import-unsigned', 'commands', 'inputs', 'model', 'scalars', 'git-scalars', 'string-callback', 'string-callbacks.generated', 'ascii', 'git-boolean', 'boolean-callbacks.generated', 'git-integer', 'git-decimal', 'help-probe', 'git-timestamp', 'compound-decimal', 'compound-decimals.generated', 'numeric-callbacks.generated', 'c-abi', 'object-filter', 'refname', 'reflog', 'update-index', 'notes', 'archive', 'sparse-checkout', 'apply-directory', 'symbolic-ref', 'ref-format', 'cat-file', 'diff-tree', 'shared-permission', 'commit-ident', 'push-refspecs', 'config-parameters', 'config-values', 'decision-diagram', 'submodule']) {
    const source = await readFile(new URL(`src/constraints/${name}.ts`, root), 'utf8');
    await writeFile(join(temp, `${name}.js`), ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText);
  }
  await writeCommandConstraintModules(root, temp);
  const { COMMAND_CONSTRAINTS } = await import(pathToFileURL(join(temp, 'commands.js')));
  const { INPUT_CONSTRAINTS } = await import(pathToFileURL(join(temp, 'inputs.js')));
  const { parseGitScalar } = await import(pathToFileURL(join(temp, 'git-scalars.js')));
  const { solve } = await import(pathToFileURL(join(temp, 'decision-diagram.js')));
  const { referencedKeys } = await import(pathToFileURL(join(temp, 'model.js')));
  const mappings = { 'lfs checkout': 'lfsCheckout', 'lfs locks': 'lfsLocks', 'lfs migrate info': 'lfsMigrateInfo', 'lfs migrate import': 'lfsMigrateImport', 'lfs migrate export': 'lfsMigrateExport' };
  const renameKey = (key) => ['patterns', 'refs', 'files'].includes(key) ? 'operands' : key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
  /** Translate nested wrapper constraint keys into CLI option and operand names. */
  function rename(value) {
    if (Array.isArray(value)) return value.map(rename);
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, child]) => [key,
      key === 'key' ? renameKey(child) : key === 'keys' ? child.map(renameKey) : rename(child),
    ]));
    return value;
  }
  const native = JSON.parse(await readFile(new URL('spec/upstream/git-option-tables.json', root), 'utf8'));
  const scopes = JSON.parse(await readFile(new URL('spec/git-command-scopes.json', root), 'utf8'));
  const nativeRules = JSON.parse(await readFile(new URL('spec/git-command-rules.json', root), 'utf8'));
  const groups = JSON.parse(await readFile(new URL('spec/git-option-groups.json', root), 'utf8'));
  for (const frontend of ['p4', 'svn']) {
    const snapshot = JSON.parse(await readFile(new URL(`spec/upstream/${frontend}-options.json`, root), 'utf8'));
    for (const [name, entry] of Object.entries(snapshot.commands)) {
      if (!scopes[name]) throw new Error(`Missing scope for extracted ${frontend} operation ${name}`);
      scopes[name] = { ...scopes[name], options: { ...entry.options, ...scopes[name].options } };
    }
  }
  const catalog = gitOptions(native, scopes, nativeRules, groups, JSON.parse(await readFile(new URL('spec/upstream/git-numeric-options.json', root), 'utf8')), JSON.parse(await readFile(new URL('spec/git-numeric-callbacks.json', root), 'utf8')), JSON.parse(await readFile(new URL('spec/upstream/git-revision-options.json', root), 'utf8')));
  for (const [name, entry] of Object.entries(upstream.commands)) {
    const inherited = mappings[name] ? COMMAND_CONSTRAINTS[mappings[name]].filter((r) => r.origin === 'git' && r.kind !== 'unsupported').map(rename) : [];
    if (name === 'lfs checkout') inherited.push(...INPUT_CONSTRAINTS.lfsCheckout.map(rename));
    const rules = [...inherited, ...(additional[name] ?? [])];
    if (entry.minimumOperands !== undefined) rules.push({ id: `cli.${name.replaceAll(' ', '.')}.operands`, kind: 'arity', key: 'operands', min: entry.minimumOperands, origin: 'git', reason: 'The completion helper requires at least one literal argument, including an empty fragment.', source: entry.source });
    const keys = new Set(['argumentTokens', 'operands', 'operand0', 'operand1', 'operandLast', 'inRepository', 'hasSeparator', 'operandsBeforeSeparator', 'operandsBeforeLastOption', 'pathsAfterSeparator', ...Object.keys(entry.initial ?? {}), ...[...Object.values(entry.options), ...(entry.numericOption ? [entry.numericOption] : [])].flatMap((opt) => [opt.key, ...(opt.effects ?? []).map(effect => effect.key)])]);
    for (const rule of rules) for (const key of referencedKeys(rule)) if (!keys.has(key)) throw new Error(`${name}: rule ${rule.id} refers to unknown input ${key}`);
    const { minimumOperands: _minimumOperands, ...entrySpec } = entry;
    catalog[name] = { ...entrySpec, options: Object.fromEntries(Object.entries(entry.options).map(([flag, opt]) => [flag, opt.repeat ? { ...opt, skipEmpty: true } : opt])), rules };
  }
  for (const name of Object.keys(additional)) if (!catalog[name]) throw new Error(`Rules for unknown command ${name}`);
  for (const [name, entry] of Object.entries(catalog)) {
    const keys = new Set(['argumentTokens', 'operands', 'operand0', 'operand1', 'operandLast', 'inRepository', 'hasSeparator', 'operandsBeforeSeparator', 'operandsBeforeLastOption', 'pathsAfterSeparator', ...Object.keys(entry.initial ?? {}), ...[...Object.values(entry.options), ...(entry.numericOption ? [entry.numericOption] : [])].flatMap((opt) => [opt.key, ...(opt.effects ?? []).map(effect => effect.key)])]);
    if (entry.parserExit?.remainingPartition) keys.add(entry.parserExit.remainingPartition.operandKey);
    for (const rule of entry.rules) for (const key of referencedKeys(rule)) if (!keys.has(key)) throw new Error(`${name}: rule ${rule.id} refers to unknown input ${key}`);
    for (const id of entry.parserExit?.firstPassRules ?? []) {
      const rule = entry.rules.find((candidate) => candidate.id === id);
      const firstPass = new Set(entry.parserExit.firstPassOptions ?? []);
      const firstPassKeys = new Set(Object.entries(entry.options).filter(([flag]) => firstPass.has(flag)).flatMap(([, opt]) => [opt.key, ...(opt.effects ?? []).map(effect => effect.key)]));
      if (!rule || referencedKeys(rule).some((key) => !firstPassKeys.has(key))) throw new Error(`${name}: first-pass rule ${id} must exist and read only first-pass option keys`);
    }
    for (const option of [...Object.values(entry.options), ...(entry.numericOption ? [entry.numericOption] : [])]) for (const rule of option.checks ?? []) for (const key of referencedKeys(rule)) if (key !== '$value' && key !== '$remaining' && key !== '$tail' && !keys.has(key)) throw new Error(`${name}: transition ${rule.id} refers to unknown input ${key}`);
  }
  for (const [name, entry] of Object.entries(catalog)) {
    for (const [flag, option] of Object.entries(entry.options)) if (option.rejectedWhenReached) {
      const evidence = option.rejectedWhenReached;
      if (evidence.origin !== 'git' || typeof evidence.reason !== 'string' || !evidence.reason || typeof evidence.source !== 'string' || !evidence.source || option.before !== undefined) throw new Error(`${name} ${flag}: invalid reached-option rejection evidence`);
    }
    if (entry.conditionalCommand) {
      const branch = entry.conditionalCommand;
      if (!entry.parserExit?.firstPassOptions || entry.rules.length || entry.parserExit.firstPassOptions.some(flag => !entry.parserExit.flags.includes(flag))) throw new Error(`${name}: conditional invocation requires an empty first parser and no unconditional child rules`);
      if (!catalog[branch.invoke.command] || branch.otherwise.exitCode !== 0 || !branch.when.refExists || !Array.isArray(branch.invoke.prepend) || !Array.isArray(branch.invoke.append) || !['boolean', 'preserve'].includes(branch.invoke.exitStatus)) throw new Error(`${name}: invalid conditional invocation`);
      for (const word of [...branch.invoke.prepend, ...branch.invoke.append]) if (typeof word !== 'string' || word.includes('\0')) throw new Error(`${name}: invalid injected argv word`);
    }
    if (entry.parserExit?.firstPassOptions) {
      if (entry.optionParsing) throw new Error(`${name}: phased exits require interleaved option parsing`);
      if (!entry.parserExit.flags.some(flag => !entry.parserExit.exceptFirst?.includes(flag))) throw new Error(`${name}: native parser requires an internal help spelling`);
      for (const flag of entry.parserExit.firstPassOptions) if (!entry.options[flag] || entry.options[flag].consumesRest || entry.options[flag].before !== undefined) throw new Error(`${name} ${flag}: unsupported first-pass option`);
      for (const flag of entry.parserExit.flags) if (!entry.parserExit.firstPassOptions.includes(flag)) throw new Error(`${name}: exit missing from first pass`);
    }
    if (entry.parserExit?.firstWordExits) {
      if (entry.parserExit.firstPassOptions || entry.optionParsing !== 'none') throw new Error(`${name}: first-word exits require a handwritten parser`);
      for (const flag of entry.parserExit.firstWordExits) {
        const option = entry.options[flag];
        if (!option || option.value !== 'flag' || !option.firstOnly || option.key === 'help') throw new Error(`${name} ${flag}: first-word exit must be a distinct first-only flag`);
      }
    }
    for (const flag of entry.parserExit?.exceptFirst ?? []) if (!entry.parserExit.flags.includes(flag)) throw new Error(`${name} ${flag}: excluded first token must be a parser exit`);
    if (entry.usageExit && (entry.parserExit || (entry.optionParsing && entry.optionParsing !== 'stop-at-operand'))) throw new Error(`${name}: usage exits require a single option parser`);
    for (const flag of entry.usageExit?.exceptFirst ?? []) if (!entry.usageExit.flags.includes(flag)) throw new Error(`${name} ${flag}: excluded first usage token must be an exit flag`);
    if (entry.usageExit && !entry.usageExit.flags.some(flag => !entry.usageExit.exceptFirst?.includes(flag))) throw new Error(`${name}: usage exits require an internal help spelling`);
    for (const flag of [...(entry.parserExit?.flags ?? []), ...(entry.usageExit?.flags ?? [])]) {
      const option = entry.options[flag];
      if (!option || option.key !== 'help' || option.value !== 'flag' || option.before !== undefined || option.parser || option.rejectedWhenReached || option.checks?.length || option.effects?.length || option.modeGroup) throw new Error(`${name} ${flag}: parser exit must be a plain help flag`);
    }
    for (const [flag, option] of Object.entries(entry.options)) if (option.emptyValueFlag) {
      const target = entry.options[option.emptyValueFlag];
      if (flag.startsWith('--') || !option.emptyValueFlag.startsWith('--') || !option.value.startsWith('optional-') || !target || target.key !== option.key || target.value !== option.value) throw new Error(`${name} ${flag}: invalid empty-value alias`);
    }
    // Operands read so far are also live state: an effect may test the words that precede its option.
    // The retained pass of a two-pass parser and the numeric option carry effects too.
    const effectOwners = [...Object.entries(entry.options), ...Object.entries(entry.parserExit?.remainingOptions ?? {}), ...(entry.numericOption ? [['-<digits>', entry.numericOption]] : [])];
    const keys = new Set(['operandsBeforeSeparator', ...Object.keys(entry.initial ?? {}), ...effectOwners.flatMap(([, option]) => [option.key, ...(option.effects ?? []).map(effect => effect.key)])]);
    for (const [flag, option] of effectOwners) for (const effect of option.effects ?? []) for (const predicate of effect.when?.all ?? []) {
      if (predicate.test === 'someFails' && !['revision-base', 'revision-base-separated', 'revision-exclude-parent', 'revision-exclude-parent-separated'].includes(predicate.parser)) throw new Error(`${name} ${flag}: ${predicate.test} needs a revision-base parser`);
      for (const key of [predicate.key, ...(predicate.valueKey ? [predicate.valueKey] : [])]) if (!keys.has(key)) throw new Error(`${name} ${flag}: effect refers to unknown input ${key}`);
    }
  }
  for (const [name, spec] of Object.entries(catalog)) for (const [word, target] of Object.entries(spec.dispatch ?? {})) {
    if (!catalog[target] || target !== `${name} ${word}` || catalog[target].executable !== spec.executable) throw new Error(`${name}: invalid dispatch target ${word}: ${target}`);
    for (const flag of spec.dispatchOptions ?? []) {
      if (!spec.options[flag] || catalog[target].options[flag]?.before !== spec.argv.length) throw new Error(`${name}: invalid dispatch prefix ${flag}: ${target}`);
    }
  }
  // Keep each inferred literal type below TypeScript's declaration serialization
  // limit. The registry references these types instead of expanding every schema.
  const entries = Object.entries(catalog).map(([name, spec], index) => ({ name, spec, identifier: `commandSpec${index}` }));
  // Reuse identical phase dictionaries. Distinct literal copies multiply the
  // compiler's structural comparison and state-walk instantiation graphs.
  const remainingProfiles = new Map();
  for (const { spec } of entries) if (spec.parserExit?.remainingOptions) {
    const json = JSON.stringify(spec.parserExit.remainingOptions);
    if (!remainingProfiles.has(json)) remainingProfiles.set(json, `remainingOptions${remainingProfiles.size}`);
  }
  // Intern repeated effect tuples so identical immutable callback metadata has one
  // inferred type instead of retaining a separate readonly-array comparison graph.
  const effectCounts = new Map();
  JSON.stringify(catalog, (key, value) => {
    if (key === 'effects' && Array.isArray(value)) {
      const json = JSON.stringify(value);
      effectCounts.set(json, (effectCounts.get(json) ?? 0) + 1);
    }
    return value;
  });
  const effectProfiles = new Map([...effectCounts].filter(([, count]) => count > 1).map(([json], index) => [json, `sharedEffects${index}`]));
  // Repeated predicate tuples otherwise retain separate readonly-array graphs
  // across command rules and callback guards. Share only identical immutable data.
  const predicateKeys = new Set(['all', 'when', 'required', 'guard', 'choices', 'others']);
  const predicateCounts = new Map();
  JSON.stringify(catalog, (key, value) => {
    if (predicateKeys.has(key) && Array.isArray(value)) {
      const json = JSON.stringify(value);
      predicateCounts.set(json, (predicateCounts.get(json) ?? 0) + 1);
    }
    return value;
  });
  const predicateProfiles = new Map([...predicateCounts].filter(([, count]) => count > 1).map(([json], index) => [json, `sharedPredicates${index}`]));
  // Identical readonly scalar parsers otherwise infer separate object graphs for
  // hundreds of options. Share only exact source-recorded conversion metadata.
  const scalarParserCounts = new Map();
  const scalarParserNames = new Set();
  JSON.stringify(catalog, (key, value) => {
    if (key === 'parser' && typeof value === 'string') scalarParserNames.add(value);
    if (key === 'parser' && value && typeof value === 'object' && ['integer', 'decimal', 'timestamp'].includes(value.kind)) {
      const json = JSON.stringify(value);
      scalarParserCounts.set(json, (scalarParserCounts.get(json) ?? 0) + 1);
    }
    return value;
  });
  let scalarParserIndex = 0;
  const scalarParserProfiles = new Map([...scalarParserCounts].filter(([, count]) => count > 1).map(([json]) => {
    let id;
    do { id = `sharedScalarParser${scalarParserIndex++}`; } while (scalarParserNames.has(id));
    return [json, id];
  }));
  const scalarParserIdentifiers = new Set(scalarParserProfiles.values());
  const optionInterner = sharedOptions(catalog);
  // Every reference is written as `id as typeof id`. The type is unchanged, but declaration
  // emit then prints `typeof id` instead of inlining the shared literal at every use, which
  // otherwise multiplies the published `type-git/strict` declarations several times over.
  /** Render metadata references, including independently emitted phase dictionaries. */
  function renderSpec(value, rootKey = '') {
    const text = JSON.stringify(optionInterner.replace(rootKey, value), (key, child) => {
      if (key === 'effects' && Array.isArray(child) && effectProfiles.has(JSON.stringify(child))) return effectProfiles.get(JSON.stringify(child));
      if (predicateKeys.has(key) && Array.isArray(child) && predicateProfiles.has(JSON.stringify(child))) return predicateProfiles.get(JSON.stringify(child));
      if (key === 'parser' && child && typeof child === 'object' && scalarParserProfiles.has(JSON.stringify(child))) return scalarParserProfiles.get(JSON.stringify(child));
      return optionInterner.replace(key, child);
    }, 2)
      .replace(/"effects": "(sharedEffects[0-9]+)"/g, '"effects": $1 as typeof $1')
      .replace(/"(all|when|required|guard|choices|others)": "(sharedPredicates[0-9]+)"/g, '"$1": $2 as typeof $2')
      .replace(/"parser": "(sharedScalarParser[0-9]+)"/g, (text, id) => scalarParserIdentifiers.has(id) ? `"parser": ${id} as typeof ${id}` : text);
    return optionInterner.unquote(text, (id) => `${id} as typeof ${id}`);
  }
  const predicateDeclarations = [...predicateProfiles].map(([json, id]) => `const ${id} = ${JSON.stringify(JSON.parse(json), null, 2)} as const;`).join('\n');
  const scalarParserDeclarations = [...scalarParserProfiles].map(([json, id]) => `const ${id} = ${JSON.stringify(JSON.parse(json), null, 2)} as const;`).join('\n');
  const effectDeclarations = [...effectProfiles].map(([json, id]) => `const ${id} = ${renderSpec(JSON.parse(json))} as const;`).join('\n');
  const optionDeclarations = [...optionInterner.profiles].map(([json, id]) => `const ${id} = ${renderSpec(JSON.parse(json))} as const;`).join('\n');
  const phaseDeclarations = [...remainingProfiles].map(([json, id]) => `const ${id} = ${renderSpec(JSON.parse(json), 'remainingOptions')} as const;\ntype ${id[0].toUpperCase() + id.slice(1)}Type = typeof ${id};`).join('\n');
  const declarations = predicateDeclarations + '\n' + scalarParserDeclarations + '\n' + effectDeclarations + '\n' + optionDeclarations + '\n' + phaseDeclarations + '\n' + entries.map(({ spec, identifier }) => {
    let text = renderSpec(spec);
    if (spec.parserExit?.remainingOptions) {
      const id = remainingProfiles.get(JSON.stringify(spec.parserExit.remainingOptions));
      text = renderSpec({ ...spec, parserExit: { ...spec.parserExit, remainingOptions: id } }).replace(`"remainingOptions": "${id}"`, `"remainingOptions": ${id} as ${id[0].toUpperCase() + id.slice(1)}Type`);
    }
    return `const ${identifier} = ${text} as const satisfies CommandSpec;`;
  }).join('\n');
  const registryType = entries.map(({ name, identifier }) => `readonly ${JSON.stringify(name)}: typeof ${identifier};`).join('\n');
  const registryValues = entries.map(({ name, identifier }) => `${JSON.stringify(name)}: ${identifier},`).join('\n');
  const unformatted = `// Generated by pnpm commands:generate. Do not edit.\nimport type { CommandSpec } from './spec.js';\n\n${declarations}\nexport const COMMAND_SPECS: {\n${registryType}\n} = {\n${registryValues}\n};\n`;
  const formatted = spawnSync(process.execPath, [require.resolve('@biomejs/biome/bin/biome'), 'format', '--files-max-size=16777216', '--stdin-file-path=src/commands/generated.ts'], { input: unformatted, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  if (formatted.status !== 0) throw new Error(formatted.stderr);
  const content = formatted.stdout;
  if (!content.includes('export const COMMAND_SPECS:')) throw new Error(`Formatter produced no command catalogue: ${formatted.stderr}`);
  // Format without requiring the compiler in runtime packages.
  const target = new URL('src/commands/generated.ts', root);
  if (process.argv.includes('--check')) {
    if (await readFile(target, 'utf8').catch(() => '') !== content) throw new Error('Command specs are stale; run pnpm commands:generate');
  } else await writeFile(target, content);
  // Runtime code decodes this compact copy lazily; generated.ts stays type-only there.
  const dataTarget = new URL('src/commands/generated-data.ts', root);
  const dataContent = renderCommandDataModule(catalog);
  if (process.argv.includes('--check')) {
    const current = await readFile(dataTarget, 'utf8').catch(() => '');
    if (current !== dataContent) throw new Error('Command data is stale; run pnpm commands:generate');
  } else await writeFile(dataTarget, dataContent);
  const numericProfiles = new Map();
  const numericScopes = [];
  for (const [command, spec] of Object.entries(catalog)) {
    const options = [];
    for (const [flag, option] of [...Object.entries(spec.options), ...(spec.numericOption ? [['-<digits>', spec.numericOption]] : [])]) {
      if (typeof option.parser !== 'object') continue;
      const id = option.parser.kind === 'decimal' || option.parser.kind === 'timestamp' ? `${option.parser.kind}:${JSON.stringify(option.parser)}` : `${option.parser.signed ? 'signed' : 'unsigned'}-${option.parser.bits}${option.parser.nativeWidth ? `-${option.parser.nativeWidth}` : ''}`;
      if (!numericProfiles.has(id)) numericProfiles.set(id, {
        parser: option.parser,
        cases: scalarRepresentatives(option.parser).map(value => {
          const result = parseGitScalar(option.parser, value, undefined, 64, 64);
          return { input: literal(value), valid: result.valid, ...(result.valid ? { normalized: literal(result.value) } : {}) };
        }),
      });
      options.push({ flag, key: option.key, profile: id, ...(option.set !== undefined ? { default: option.set } : {}) });
    }
    if (options.length) numericScopes.push({ command, options, ...(spec.conditionalCommand ? { conditionalCommand: spec.conditionalCommand } : {}) });
  }
  const numericReport = JSON.stringify({
    scope: 'Deterministic boundary representatives for compiler-recorded native integer parsers, not exhaustive command semantics.',
    source: 'https://github.com/git/git/blob/v2.55.0/parse-options.c',
    snapshot: 'spec/upstream/git-numeric-options.json',
    callbacks: 'spec/git-numeric-callbacks.json',
    profiles: Object.fromEntries(numericProfiles), commands: numericScopes,
  }, null, 2) + '\n';
  const numericTarget = new URL('docs/design/native-integer-exploration.json', root);
  if (process.argv.includes('--check')) {
    if (await readFile(numericTarget, 'utf8').catch(() => '') !== numericReport) throw new Error('Integer parser exploration is stale; run pnpm commands:generate');
  } else await writeFile(numericTarget, numericReport);
  const exploration = Object.entries(catalog).map(([command, spec]) => {
    const domains = commandDomains(spec, referencedKeys);
    const result = solve(spec.rules, domains);
    const transitions = [...Object.entries(spec.options), ...(spec.numericOption ? [['-<digits>', spec.numericOption]] : [])].filter(([, option]) => option.checks?.length).map(([flag, option]) => {
      const transition = { ...spec, options: { ...spec.options, $incoming: { ...option, key: '$value', repeat: false, effects: [] } }, rules: option.checks };
      const referenced = new Set(option.checks.flatMap(referencedKeys));
      const domains = Object.fromEntries(Object.entries(commandDomains(transition, referencedKeys)).filter(([key]) => referenced.has(key)));
      const result = solve(option.checks, domains);
      return { flag, rules: option.checks.map(rule => rule.id), domains: Object.fromEntries(Object.entries(domains).map(([key, values]) => [key, values.map(literal)])), total: String(result.total), accepted: String(result.accepted), isolatedRuleWitnesses: Object.fromEntries(Object.entries(result.counterexamples).map(([id, witness]) => [id, witness === undefined ? null : literal(witness)])) };
    });
    const rejectedOptions = Object.fromEntries(Object.entries(spec.options).filter(([, option]) => option.rejectedWhenReached).map(([flag, option]) => [flag, option.rejectedWhenReached]));
    const modes = commandModes(spec);
    return { command, ...(Object.keys(rejectedOptions).length ? { rejectedOptions } : {}), ...(spec.conditionalCommand ? { conditionalCommand: spec.conditionalCommand } : {}), ...(spec.parserExit ? { parserExit: spec.parserExit } : {}), ...(spec.usageExit ? { usageExit: spec.usageExit } : {}), ...(spec.executable ? { executable: spec.executable } : {}), ...(spec.dispatch ? { dispatch: spec.dispatch } : {}), ...(spec.dispatchOptions ? { dispatchOptions: spec.dispatchOptions } : {}), ...(modes.length ? { modes } : {}), ...(transitions.length ? { transitions } : {}), rules: spec.rules.length, domains: Object.fromEntries(Object.entries(domains).map(([key, values]) => [key, values.map(literal)])), total: String(result.total), accepted: String(result.accepted), nodes: result.nodes.length, isolatedRuleWitnesses: Object.fromEntries(Object.entries(result.counterexamples).map(([id, witness]) => [id, witness === undefined ? null : literal(witness)])) };
  });
  const report = JSON.stringify({ scope: 'Exact finite normalized-state counts. Domains over-approximate argv-reachable states; counts do not prove upstream completeness or reachability. No random sampling.', commands: exploration }, null, 2) + '\n';
  const reportPath = new URL('docs/design/command-exploration.json', root);
  if (process.argv.includes('--check')) {
    if (await readFile(reportPath, 'utf8').catch(() => '') !== report) throw new Error('Command exploration is stale; run pnpm commands:generate');
  } else await writeFile(reportPath, report);
  console.log(`Generated/checked ${Object.keys(catalog).length} typed command specifications.`);
} finally { await rm(temp, { recursive: true, force: true }); }
