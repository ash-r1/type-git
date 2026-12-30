// The declaration files are about 60% of the published package, and about a sixth of their bytes
// is indentation (most of it in the generated command catalogue of `type-git/strict`, about
// 95,000 lines). Strip the leading whitespace of the lines of each declaration file under
// `dist`, except where it carries meaning:
// - lines that begin inside a string or template literal (a multi-line template literal type);
// - the lines of a JSDoc comment that has text on its `/**` line or a line without a leading
//   `*`. TypeScript measures the margin of such a comment from the indentation of its first
//   text, so stripping it would shift the indentation of code examples. In a comment that opens
//   with a bare `/**` and starts every line with `*`, the text is read from the `*` on.
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const require = createRequire(import.meta.url);
const ts = require('@typescript/typescript6');

const LITERALS = new Set([
  ts.SyntaxKind.StringLiteral,
  ts.SyntaxKind.NoSubstitutionTemplateLiteral,
  ts.SyntaxKind.TemplateHead,
  ts.SyntaxKind.TemplateMiddle,
  ts.SyntaxKind.TemplateTail,
]);

async function walk(dir) {
  const files = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(path)));
    else files.push(path);
  }
  return files;
}

/** Offsets of the lines that begin inside a string or template literal. */
function linesInsideLiterals(file, text) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, false);
  const kept = new Set();
  const visit = (node) => {
    if (LITERALS.has(node.kind)) {
      const end = node.end;
      for (let at = text.indexOf('\n', node.getStart(source)); at !== -1 && at < end; ) {
        kept.add(at + 1);
        at = text.indexOf('\n', at + 1);
      }
    }
    node.forEachChild(visit);
  };
  source.forEachChild(visit);
  for (const comment of text.matchAll(/\/\*\*[\s\S]*?\*\//g)) {
    const lines = comment[0].split('\n');
    const bare = /^\/\*\*[ \t\r]*$/.test(lines[0]);
    const starred = lines.slice(1).every((line) => /^[ \t]*\*/.test(line));
    if (bare && starred) continue;
    for (let at = text.indexOf('\n', comment.index); at !== -1; ) {
      if (at >= comment.index + comment[0].length) break;
      kept.add(at + 1);
      at = text.indexOf('\n', at + 1);
    }
  }
  return kept;
}

/** Return `text` without the indentation of the lines outside literals. */
export function compactDeclaration(file, text) {
  const kept = linesInsideLiterals(file, text);
  const lines = [];
  for (let start = 0; start <= text.length; ) {
    const newline = text.indexOf('\n', start);
    const end = newline === -1 ? text.length : newline;
    const line = text.slice(start, end);
    lines.push(kept.has(start) ? line : line.replace(/^[ \t]+/, ''));
    if (newline === -1) break;
    start = newline + 1;
  }
  return lines.join('\n');
}

export async function compactDeclarations(root, outDir = 'dist') {
  let before = 0;
  let after = 0;
  for (const file of await walk(resolve(root, outDir))) {
    if (!/\.d\.c?ts$/.test(file)) continue;
    const text = await readFile(file, 'utf8');
    const compact = compactDeclaration(file, text);
    before += Buffer.byteLength(text);
    after += Buffer.byteLength(compact);
    if (compact !== text) await writeFile(file, compact);
  }
  return { before, after };
}
