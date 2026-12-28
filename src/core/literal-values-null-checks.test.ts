/**
 * The literal checks of the command functions without `strictNullChecks`.
 *
 * Without the setting `undefined` is assignable to `true`, so a flag left out (`undefined`) read
 * as set: `switch(repo, '-')` was checked as a new branch name and refused. An explicit
 * `undefined` is inferred as `any` there and is read as unset too.
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from '@typescript/typescript6';
import { describe, expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
// The compiler host sees paths with forward slashes, also on Windows.
const file = join(here, '__null_checks__.ts').replaceAll('\\', '/');

const text = [
  "import * as git from '../index.js';",
  'declare const repo: git.WorktreeRepo;',
  'export async function run() {',
  "  await git.switch(repo, '-');",
  "  await git.switch(repo, 'HEAD~1', { detach: true });",
  "  await git.switch(repo, 'origin/topic', { track: true });",
  "  await git.switch(repo, '-', { create: undefined });",
  "  await git.switch(repo, 'topic', { create: true });",
  "  await git.branchCreate(repo, 'topic');",
  "  await git.switch(repo, '-x', { create: true }); // refused",
  "  await git.switch(repo, ''); // refused",
  "  await git.branchCreate(repo, 'a..b'); // refused",
  '}',
].join('\n');

/** The lines of the probe file that have an error. */
function errorLines(strictNullChecks: boolean): number[] {
  const options: ts.CompilerOptions = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    lib: ['lib.es2022.d.ts'],
    strict: true,
    strictNullChecks,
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
  return program
    .getSemanticDiagnostics(source)
    .map((d) => source.getLineAndCharacterOfPosition(d.start ?? 0).line + 1);
}

describe('literal checks without strictNullChecks', () => {
  it('refuse the same calls as with the setting', () => {
    const refused = [10, 11, 12];
    expect(errorLines(true)).toEqual(refused);
    expect(errorLines(false)).toEqual(refused);
  }, 120_000);
});
