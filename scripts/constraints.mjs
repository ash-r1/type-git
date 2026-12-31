import ts from '@typescript/typescript6';
import { optionDomains, literal, compilerRules } from './constraint-domains.mjs';
import { writeCommandConstraintModules } from './constraint-command-modules.mjs';
import { declarationRules } from './declaration-rules.mjs';
import { mkdtemp, readFile, writeFile, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

// Build tooling only. Runtime consumers never load the compiler or the explorer.
const root = fileURLToPath(new URL('../', import.meta.url));
const scratch = await mkdtemp(join(tmpdir(), 'type-git-constraints-'));
try {
  await writeFile(join(scratch, 'package.json'), '{"type":"module"}');
  for (const name of ['blame-line-range', 'log-line-range', 'revision-base', 'fast-import-unsigned', 'model', 'commands', 'explore', 'clone-domains', 'decision-diagram', 'scalars', 'git-scalars', 'string-callback', 'string-callbacks.generated', 'ascii', 'git-boolean', 'boolean-callbacks.generated', 'git-integer', 'git-decimal', 'help-probe', 'git-timestamp', 'compound-decimal', 'compound-decimals.generated', 'numeric-callbacks.generated', 'c-abi', 'object-filter', 'refname', 'reflog', 'update-index', 'notes', 'archive', 'sparse-checkout', 'apply-directory', 'symbolic-ref', 'ref-format', 'cat-file', 'diff-tree', 'shared-permission', 'commit-ident', 'push-refspecs', 'config-parameters', 'config-values', 'inputs', 'submodule']) {
    const source = await readFile(join(root, `src/constraints/${name}.ts`), 'utf8');
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
    });
    await writeFile(join(scratch, `${name}.js`), outputText);
  }
  await writeCommandConstraintModules(root, scratch);
  const { COMMAND_CONSTRAINTS } = await import(pathToFileURL(join(scratch, 'commands.js')));
  const { CLONE_DOMAINS } = await import(pathToFileURL(join(scratch, 'clone-domains.js')));
  const { explore } = await import(pathToFileURL(join(scratch, 'explore.js')));
  const { violations, referencedKeys } = await import(pathToFileURL(join(scratch, 'model.js')));
  // Every rule key must name an actual option. Never silently drop misspelled keys
  // when projecting the schema onto TypeScript types.
  const { solve } = await import(pathToFileURL(join(scratch, 'decision-diagram.js')));
  const checkedCommands = new Set();
  const aliases = new Map();
  const declarations = [];
  const sources = [];
  for (const file of ['src/core/git.ts', 'src/core/repo.ts']) {
    const source = ts.createSourceFile(file, await readFile(join(root, file), 'utf8'), ts.ScriptTarget.Latest, true);
    sources.push({ file, source });
    for (const declaration of source.statements) {
      if (ts.isTypeAliasDeclaration(declaration)) aliases.set(declaration.name.text, declaration.type);
    }
  }

  for (const { file, source } of sources) {
    for (const declaration of source.statements) {
      if (!ts.isTypeAliasDeclaration(declaration)) continue;
      // `CheckedOptions<...> & States` (in either order): an option type that also writes out some
      // of its rules (typedByOptionType) is checked as a whole. A CheckedOptions anywhere else in
      // the declaration (a union, a nested type, two of them) is refused rather than skipped.
      const isChecked = (node) =>
        ts.isTypeReferenceNode(node) && node.typeName.getText(source) === 'CheckedOptions';
      const found = [];
      const visit = (node) => {
        if (isChecked(node)) found.push(node);
        ts.forEachChild(node, visit);
      };
      visit(declaration.type);
      if (found.length === 0) continue;
      const top = ts.isIntersectionTypeNode(declaration.type) ? declaration.type.types : [declaration.type];
      const checked = top.find(isChecked);
      if (found.length !== 1 || checked === undefined) {
        throw new Error(`Unrecognized CheckedOptions declaration: ${declaration.name.text}`);
      }
      const [declared, name] = checked.typeArguments;
      // The options are a type literal, or an intersection of type literals and aliases of them,
      // or `Omit<options, 'key' | ...>` of those.
      const literals = (node) =>
        ts.isTypeLiteralNode(node)
          ? [node]
          : ts.isIntersectionTypeNode(node)
            ? node.types.flatMap(literals)
            : ts.isTypeReferenceNode(node) && node.typeName.getText(source) === 'Omit'
              ? omitted(node)
              : ts.isTypeReferenceNode(node) && aliases.has(node.typeName.getText(source))
                ? literals(aliases.get(node.typeName.getText(source)))
                : [undefined];
      // Keys the declaration drops with Omit: a rule that only fires on one of them stays out.
      const dropped = new Set();
      const omitted = (node) => {
        const [base, keys] = node.typeArguments ?? [];
        const names = keys && (ts.isUnionTypeNode(keys) ? keys.types : [keys]);
        const removed = new Set(
          names?.map((key) =>
            ts.isLiteralTypeNode(key) && ts.isStringLiteral(key.literal) ? key.literal.text : undefined,
          ),
        );
        if (!base || removed.has(undefined)) return [undefined];
        for (const key of removed) dropped.add(key);
        return literals(base).map((part) =>
          part &&
          ts.factory.updateTypeLiteralNode(
            part,
            ts.factory.createNodeArray(part.members.filter((member) => !removed.has(member.name?.getText(source)))),
          ),
        );
      };
      const parts = literals(declared);
      if (parts.includes(undefined) || !ts.isLiteralTypeNode(name) || !ts.isStringLiteral(name.literal)) {
        throw new Error(`Unrecognized CheckedOptions declaration: ${declaration.name.text}`);
      }
      const command = name.literal.text;
      const options =
        parts.length === 1 ? parts[0] : ts.factory.createTypeLiteralNode(parts.flatMap((part) => [...part.members]));
      const keys = new Set(options.members.map((member) => member.name?.getText(source)));
      if (!(command in COMMAND_CONSTRAINTS)) throw new Error(`Missing command schema: ${command}`);
      const rules = declarationRules(COMMAND_CONSTRAINTS[command], {
        name: declaration.name.text,
        keys,
        dropped,
        referencedKeys,
      });
      checkedCommands.add(command);
      declarations.push({ command, rules, name: declaration.name.text, file, domains: optionDomains(options, aliases, rules) });
    }
  }
  for (const command of Object.keys(COMMAND_CONSTRAINTS)) {
    if (!checkedCommands.has(command)) throw new Error(`No public option type for ${command}`);
  }
  const groups = explore(COMMAND_CONSTRAINTS.clone, CLONE_DOMAINS);
  const output = [
    '// Generated by pnpm constraints:generate. Do not edit.',
    "import type { CloneOpts } from '../../src/core/git.js';",
    '',
  ];
  let index = 0;
  for (const group of groups) {
    output.push(`// Component: ${group.keys.join(', ')}`);
    for (const { options } of group.cases) {
      const errors = violations(compilerRules(COMMAND_CONSTRAINTS.clone), options);
      if (errors.length) output.push(`// @ts-expect-error ${errors.map((r) => r.id).join(', ')}`);
      output.push(`export const case${index++}: CloneOpts = ${JSON.stringify(options)};`);
    }
  }
  const report = ['# Option constraint inventory', '',
    'Generated by `pnpm constraints:generate`. Sources identify the reviewed baseline; they do not prove completeness across Git versions.', '',
    `Clone: ${groups.length} independent components, ${index} exhaustively enumerated representative assignments. Numeric ranges and scalar grammars in non-generic option objects are runtime checks.`, '',
    '| Command | Rule | Origin | Condition | Reason / source |',
    '| --- | --- | --- | --- | --- |'];
  for (const [command, rules] of Object.entries(COMMAND_CONSTRAINTS)) {
    for (const { id, origin, reason, source, typedByOptionType: _typed, ...condition } of rules) {
      const target = source.startsWith('http') ? source : './option-constraints.md';
      report.push(`| ${command} | ${id} | ${origin} | \`${JSON.stringify(condition).replaceAll('|', '\\|')}\` | [${reason}](${target}) |`);
    }
  }
  const { INPUT_CONSTRAINTS, INPUT_DOMAINS } = await import(pathToFileURL(join(scratch, 'inputs.js')));
  const symbolic = Object.entries(INPUT_CONSTRAINTS).map(([command, rules]) => {
    const result = solve(rules, INPUT_DOMAINS[command]);
    return { command, scope: 'operands', total: String(result.total), accepted: String(result.accepted), nodes: result.size };
  });
  const compilerCases = ['// Generated by pnpm constraints:generate. Do not edit.'];
  let compilerIndex = 0;
  for (const { command, rules, name, file, domains } of declarations) {
    compilerCases.push(`import type { ${name} } from '../../${file.replace(/\.ts$/, '.js')}';`);
    const result = solve(rules, domains);
    symbolic.push({ command, type: name, domains: Object.fromEntries(Object.entries(domains).map(([key, values]) => [key, values.map(literal)])),
      total: String(result.total), accepted: String(result.accepted), nodes: result.size,
      isolatedRuleWitnesses: Object.fromEntries(Object.entries(result.counterexamples).map(([id, witness]) => [id, witness === undefined ? null : literal(witness)])),
    });
    if (result.accepted === 0n) throw new Error(`Unsatisfiable schema: ${name}`);
    const projected = solve(compilerRules(rules), domains);
    compilerCases.push(`export const witness${compilerIndex++}: ${name} = ${literal(projected.witness)};`);
    for (const [id, witness] of Object.entries(projected.counterexamples)) {
      if (witness === undefined) continue;
      compilerCases.push(`// @ts-expect-error ${id}`, `export const witness${compilerIndex++}: ${name} = ${literal(witness)};`);
    }
  }
  report.splice(4, 0, `All ${checkedCommands.size} modelled families also have exact finite-domain decision-diagram counts and isolated-rule witnesses in [constraint-exploration.json](./constraint-exploration.json). This is bounded model coverage, not upstream command coverage.`, '');
  const artifacts = [
    ['test/types/generated-command-constraints.ts', compilerCases.join('\n') + '\n'],
    ['docs/design/constraint-exploration.json', JSON.stringify(symbolic, null, 2) + '\n'],
    ['test/types/generated-clone-constraints.ts', output.join('\n') + '\n'],
    ['docs/design/option-constraint-inventory.md', report.join('\n') + '\n'],
  ];
  for (const [name, content] of artifacts) {
    const path = join(root, name);
    if (process.argv.includes('--check')) {
      if (await readFile(path, 'utf8').catch(() => '') !== content) {
        throw new Error(`${name} is stale; run pnpm constraints:generate`);
      }
    } else {
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, content);
    }
  }
  console.log(`Constraint artifacts verified: ${groups.length} clone components, ${index} cases.`);
} finally {
  await rm(scratch, { recursive: true, force: true });
}
