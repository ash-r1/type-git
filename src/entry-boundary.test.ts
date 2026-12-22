/**
 * Entry-point boundary between the lightweight API and `type-git/strict`.
 *
 * The main and runtime entry points must not reach the command grammar catalogue, its
 * types, or the strict command runner, through value or type imports. Otherwise bundles and
 * type checks of applications that never call `command()` pay for them again.
 */

import { readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from '@typescript/typescript6';
import { describe, expect, it } from 'vitest';

const src = dirname(fileURLToPath(import.meta.url));
const SPECIFIER = /\b(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g;

/**
 * Collect the source files reachable from `entry` through relative value and type imports.
 * Specifiers are expected to name files with a `.js` extension, as everywhere in `src`.
 */
function reachable(entry: string): Set<string> {
  const seen = new Set<string>();
  const queue = [resolve(src, entry)];
  while (queue.length > 0) {
    const file = queue.pop() as string;
    if (seen.has(file)) {
      continue;
    }
    seen.add(file);
    let text: string;
    try {
      text = readFileSync(file, 'utf8');
    } catch (error) {
      throw new Error(
        `${relative(src, file)} is imported but could not be read; ` +
          'use a relative specifier that names the file with a .js extension',
        { cause: error },
      );
    }
    for (const match of text.matchAll(SPECIFIER)) {
      const target = resolve(dirname(file), (match[1] as string).replace(/\.js$/, '.ts'));
      queue.push(target);
    }
  }
  return new Set([...seen].map((file) => relative(src, file).split('\\').join('/')));
}

/**
 * Module specifiers a source file imports, requires or re-exports (namespace re-exports included),
 * read from TypeScript's syntax tree so comments (JSDoc usage examples) and string contents are
 * never mistaken for imports.
 */
function importedSpecifiers(text: string): string[] {
  const source = ts.createSourceFile('module.ts', text, ts.ScriptTarget.Latest, false);
  const specifiers: string[] = [];
  const visit = (node: ts.Node): void => {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier !== undefined &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      specifiers.push(node.moduleSpecifier.text);
    } else if (
      ts.isImportEqualsDeclaration(node) &&
      ts.isExternalModuleReference(node.moduleReference) &&
      ts.isStringLiteral(node.moduleReference.expression)
    ) {
      specifiers.push(node.moduleReference.expression.text);
    } else if (ts.isImportTypeNode(node)) {
      const argument = node.argument;
      if (ts.isLiteralTypeNode(argument) && ts.isStringLiteral(argument.literal)) {
        specifiers.push(argument.literal.text);
      }
    } else if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) && node.expression.text === 'require'))
    ) {
      const [first] = node.arguments;
      if (first !== undefined && ts.isStringLiteralLike(first)) {
        specifiers.push(first.text);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return specifiers;
}

const LIGHTWEIGHT_ENTRIES = [
  'index.ts',
  'lfs/index.ts',
  'plumbing/index.ts',
  'legacy/index.ts',
  'adapters/node/index.ts',
  'adapters/bun/index.ts',
  'adapters/deno/index.ts',
];

describe('entry-point boundary', () => {
  for (const entry of LIGHTWEIGHT_ENTRIES) {
    it(`${entry} does not reach the command grammar or the strict runner`, () => {
      const files = [...reachable(entry)];
      expect(
        files.filter((file) => file.startsWith('commands/') || file.startsWith('strict/')),
      ).toEqual([]);
      expect(files).toContain('runner/cli-runner.ts');
      // Package self-references would bypass the relative import walk above. Usage examples in
      // JSDoc import from 'type-git' as an application would, so only real imports count.
      const selfReferences = files.filter((file) =>
        importedSpecifiers(readFileSync(resolve(src, file), 'utf8')).some((specifier) =>
          /^type-git(?:\/|$)/.test(specifier),
        ),
      );
      expect(selfReferences).toEqual([]);
    });
  }

  it('reads module specifiers from code only', () => {
    const text = [
      "const include = '**/*';",
      "import { status } from 'a';",
      "const exclude = '**/node_modules/**';",
      "export * as b from 'b';",
      "export type * as c from 'c';",
      "import type { D } from 'd';",
      "type E = import('e').E;",
      "const f = require('f');",
      "const g = import('g');",
      "/** import { h } from 'h'; */",
      "// export * from 'i';",
      'const j = "from \'j\'";',
    ].join('\n');
    expect(importedSpecifiers(text)).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g']);
  });

  it('strict entry reaches the grammar catalogue and the strict runner', () => {
    const files = reachable('strict/index.ts');
    expect(files.has('commands/generated-data.ts')).toBe(true);
    expect(files.has('strict/command-runner.ts')).toBe(true);
  });

  it('package exports type-git/strict next to the runtime entry points', () => {
    const manifest = JSON.parse(readFileSync(join(src, '../package.json'), 'utf8')) as {
      exports: Record<string, unknown>;
    };
    expect(manifest.exports['./strict']).toEqual({
      import: { types: './dist/strict/index.d.ts', default: './dist/strict/index.js' },
      require: { types: './dist/strict/index.d.cts', default: './dist/strict/index.cjs' },
    });
  });
});
