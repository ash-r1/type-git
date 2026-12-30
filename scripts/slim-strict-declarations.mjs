// The command catalogue of `type-git/strict` is declared as one literal type per command. Each of
// its constraints carries its audit trail as string literals: `source` (where in Git's source the
// rule comes from), and `reason` and `id`, which name the rule in error messages. The types read
// `reason` and `id` only from a command's final `rules` (for the refusal message and the parser
// exit's `firstPassRules`), and never read `source`. Widening the literals the types never read to
// `string` keeps every type check and message while dropping about a twelfth of the strict
// declarations. The runtime catalogue keeps every value.
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const require = createRequire(import.meta.url);
const ts = require('@typescript/typescript6');

/** Catalogue declarations: one per command, and the options several commands share. */
const CATALOGUE = /^(commandSpec|sharedOption)\d+$/;
/** Properties under which `reason` and `id` are read by the types. */
const READ_UNDER = new Set(['rules', 'parserExit']);

function propertyName(node, file) {
  const name = node.name;
  return ts.isIdentifier(name) || ts.isStringLiteral(name) ? name.text : name.getText(file);
}

/** Return `text` with the unread audit literals of the catalogue widened to `string`. */
export function slimStrictDeclaration(fileName, text) {
  const file = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true);
  const edits = [];
  const visit = (node, catalogue, readUnder) => {
    if (ts.isVariableDeclaration(node) || ts.isTypeAliasDeclaration(node)) {
      catalogue = CATALOGUE.test(node.name.getText(file));
    }
    if (ts.isPropertySignature(node)) {
      const name = propertyName(node, file);
      if (
        catalogue &&
        node.type &&
        ts.isLiteralTypeNode(node.type) &&
        ts.isStringLiteral(node.type.literal) &&
        (name === 'source' || (!readUnder && (name === 'reason' || name === 'id')))
      ) {
        edits.push([node.type.getStart(file), node.type.end]);
      }
      if (READ_UNDER.has(name)) readUnder = true;
    }
    node.forEachChild((child) => visit(child, catalogue, readUnder));
  };
  visit(file, false, false);
  let result = '';
  let at = 0;
  for (const [start, end] of edits) {
    result += `${text.slice(at, start)}string`;
    at = end;
  }
  return result + text.slice(at);
}

export async function slimStrictDeclarations(root, outDir = 'dist/strict') {
  let before = 0;
  let after = 0;
  const dir = resolve(root, outDir);
  for (const name of await readdir(dir)) {
    if (!/\.d\.c?ts$/.test(name)) continue;
    const path = join(dir, name);
    const text = await readFile(path, 'utf8');
    const slim = slimStrictDeclaration(path, text);
    before += Buffer.byteLength(text);
    after += Buffer.byteLength(slim);
    if (slim !== text) await writeFile(path, slim);
  }
  return { before, after };
}
