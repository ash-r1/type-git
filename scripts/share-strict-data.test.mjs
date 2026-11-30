import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { shareStrictData } from './share-strict-data.mjs';

const DATA = '`[["a\\`b",{"\\\\":"\\${x}"}]]`';
const dirs = [];

async function fixture(esmData = DATA, cjsData = DATA) {
  const root = await mkdtemp(join(tmpdir(), 'type-git-share-'));
  dirs.push(root);
  const dir = join(root, 'dist', 'strict');
  await mkdir(dir, { recursive: true });
  await writeFile(join(root, 'package.json'), '{"type":"module"}');
  await writeFile(
    join(dir, 'index.js'),
    `// head\n\n// src/commands/generated-data.ts\nvar COMMAND_SPECS_DATA = ${esmData};\n\nexport const data = () => COMMAND_SPECS_DATA;\n`,
  );
  await writeFile(
    join(dir, 'index.cjs'),
    `"use strict";\n\n// src/commands/generated-data.ts\nvar COMMAND_SPECS_DATA = ${cjsData};\n\nexports.data = () => COMMAND_SPECS_DATA;\n`,
  );
  return { root, dir };
}

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('shareStrictData', () => {
  it('moves the catalogue literal into one CommonJS module loaded by both bundles', async () => {
    const { root, dir } = await fixture();
    await shareStrictData(root);
    const esm = await readFile(join(dir, 'index.js'), 'utf8');
    const cjs = await readFile(join(dir, 'index.cjs'), 'utf8');
    expect(esm).toContain("import COMMAND_SPECS_DATA from './command-data.cjs';");
    expect(cjs).toContain("var COMMAND_SPECS_DATA = require('./command-data.cjs');");
    expect(esm).not.toContain('a\\`b');
    expect(cjs).not.toContain('a\\`b');
    expect(await readFile(join(dir, 'command-data.cjs'), 'utf8')).toContain(`module.exports = ${DATA};`);
    const expected = '[["a`b",{"\\":"${x}"}]]';
    const fromEsm = await import(pathToFileURL(join(dir, 'index.js')).href);
    expect(fromEsm.data()).toBe(expected);
    expect(createRequire(import.meta.url)(join(dir, 'index.cjs')).data()).toBe(expected);
  });

  it('refuses bundles whose catalogue literals differ', async () => {
    const { root } = await fixture(DATA, '"other"');
    await expect(shareStrictData(root)).rejects.toThrow(/differs/);
  });

  it('refuses a catalogue that is not a single plain string literal', async () => {
    const { root } = await fixture('`a${b}`');
    await expect(shareStrictData(root)).rejects.toThrow(/substitutions/);
    const other = await fixture('"a" + b');
    await expect(shareStrictData(other.root)).rejects.toThrow(/single literal/);
  });
});
