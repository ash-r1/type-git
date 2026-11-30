// The `type-git/strict` entry embeds the compact command catalogue (COMMAND_SPECS_DATA, about
// 1.5 MB of JSON text) in both its ESM and its CJS bundle. Move that one string literal into a
// single CommonJS module that both bundles load: the CJS bundle with require(), the ESM bundle
// with a default import (Node, Bun, Deno and bundlers all expose module.exports as the default
// export of a CommonJS module). The module holds only a string, so loading it from both module
// systems cannot create two copies of any class or state.
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const NAME = 'COMMAND_SPECS_DATA';
const DATA_FILE = 'command-data.cjs';
const DECLARATION = `var ${NAME} = `;

/** Return [start, end) of the string literal that begins at `start`. */
function literalEnd(text, start) {
  const quote = text[start];
  if (quote !== '`' && quote !== '"' && quote !== "'") {
    throw new Error(`${NAME} is not initialised with a string literal`);
  }
  for (let index = start + 1; index < text.length; index++) {
    const char = text[index];
    if (char === '\\') {
      index++;
    } else if (quote === '`' && char === '$' && text[index + 1] === '{') {
      throw new Error(`${NAME} is a template literal with substitutions`);
    } else if (char === quote) {
      return index + 1;
    }
  }
  throw new Error(`${NAME} literal is not terminated`);
}

/** Locate the single `var COMMAND_SPECS_DATA = <literal>;` statement in a bundle. */
function locate(text, file) {
  const first = text.indexOf(DECLARATION);
  if (first < 0 || text.indexOf(DECLARATION, first + 1) >= 0) {
    throw new Error(`${file}: expected exactly one ${NAME} declaration`);
  }
  if (first > 0 && text[first - 1] !== '\n') {
    throw new Error(`${file}: ${NAME} is not declared at the start of a line`);
  }
  const start = first + DECLARATION.length;
  const end = literalEnd(text, start);
  if (text[end] !== ';') throw new Error(`${file}: ${NAME} declaration is not a single literal`);
  // Any other mention (for example a renamed copy) means the bundler did not keep one binding.
  const rest = text.slice(0, first) + text.slice(end);
  if (!new RegExp(`\\b${NAME}\\b`).test(rest)) {
    throw new Error(`${file}: ${NAME} is declared but never used`);
  }
  return { first, start, end: end + 1, literal: text.slice(start, end) };
}

export async function shareStrictData(root, outDir = 'dist') {
  const dir = resolve(root, outDir, 'strict');
  const esmFile = join(dir, 'index.js');
  const cjsFile = join(dir, 'index.cjs');
  const [esm, cjs] = await Promise.all([readFile(esmFile, 'utf8'), readFile(cjsFile, 'utf8')]);
  const esmData = locate(esm, esmFile);
  const cjsData = locate(cjs, cjsFile);
  if (esmData.literal !== cjsData.literal) {
    throw new Error(`${NAME} differs between the ESM and CJS strict bundles`);
  }
  await writeFile(
    join(dir, DATA_FILE),
    `'use strict';\n// Compact command catalogue shared by index.js and index.cjs.\nmodule.exports = ${esmData.literal};\n`,
  );
  await writeFile(
    esmFile,
    `${esm.slice(0, esmData.first)}import ${NAME} from './${DATA_FILE}';${esm.slice(esmData.end)}`,
  );
  await writeFile(
    cjsFile,
    `${cjs.slice(0, cjsData.first)}var ${NAME} = require('./${DATA_FILE}');${cjs.slice(cjsData.end)}`,
  );
  return join(outDir, 'strict', DATA_FILE);
}
