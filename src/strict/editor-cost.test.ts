/**
 * The editor cost of a strict `command()` call: the type instantiations TypeScript spends on one
 * call, the option words an editor completes inside an unfinished argument list, and the rule
 * that the error of a refused call names.
 *
 * A check written inline in a `command()` parameter was evaluated against every command name
 * while TypeScript inferred the call (about 1.4 million instantiations for a file with one call),
 * and the first overload, for usage-only commands, left an editor nothing to complete.
 * The bounds below are several times the current counts, so they catch such a change without
 * tracking ordinary growth of the grammar.
 */

import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from '@typescript/typescript6';
import { describe, expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
// The language service names files with forward slashes, also on Windows.
const file = join(here, '__editor_cost__.ts').replaceAll('\\', '/');

/** A language service over the source tree with one in-memory file. */
function service(text: string, extra: ts.CompilerOptions = {}): ts.LanguageService {
  const options: ts.CompilerOptions = {
    ...extra,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    lib: ['lib.es2022.d.ts'],
    strict: true,
    skipLibCheck: true,
    noEmit: true,
    types: [],
  };
  const host: ts.LanguageServiceHost = {
    getCompilationSettings: () => options,
    getScriptFileNames: () => [file],
    getScriptVersion: () => '1',
    getScriptSnapshot: (name) => {
      if (name === file) {
        return ts.ScriptSnapshot.fromString(text);
      }
      try {
        return ts.ScriptSnapshot.fromString(readFileSync(name, 'utf8'));
      } catch {
        return undefined;
      }
    },
    getCurrentDirectory: () => here,
    getDefaultLibFileName: (o) => ts.getDefaultLibFilePath(o),
    fileExists: (name) => name === file || ts.sys.fileExists(name),
    readFile: (name) => (name === file ? text : ts.sys.readFile(name)),
    readDirectory: ts.sys.readDirectory,
    directoryExists: ts.sys.directoryExists,
    getDirectories: ts.sys.getDirectories,
  };
  return ts.createLanguageService(host);
}

const header = [
  "import type { GitCommandTarget } from './index.js';",
  "import { command } from './index.js';",
  'declare const repo: GitCommandTarget;',
].join('\n');

describe('strict command() editor cost', () => {
  it('spends a bounded number of type instantiations on one call', () => {
    const text = `${header}\nexport const run = command(repo, 'status', [['--porcelain'], ['-z']]);\n`;
    const languageService = service(text);
    expect(languageService.getSemanticDiagnostics(file).map((d) => d.messageText)).toEqual([]);
    const program = languageService.getProgram() as ts.Program & {
      getInstantiationCount(): number;
    };
    // About 0.17 million with the check deferred to the inferred call; 1.4 million inline.
    expect(program.getInstantiationCount()).toBeLessThan(600_000);
  });

  it('costs the same per call with and without exactOptionalPropertyTypes', () => {
    // Each distinct argument list is checked anew. Walking every rule requirement again to make
    // its optional keys accept undefined added about 50% to each call; the keys now say so where
    // they are written.
    const perCall = (exactOptionalPropertyTypes: boolean): number => {
      const count = (calls: number): number => {
        const lines = Array.from(
          { length: calls },
          (_, i) => `export const run${i} = command(repo, 'commit', [['-m', 'message ${i}']]);`,
        );
        const languageService = service(`${header}\n${lines.join('\n')}\n`, {
          exactOptionalPropertyTypes,
        });
        expect(languageService.getSemanticDiagnostics(file).map((d) => d.messageText)).toEqual([]);
        const program = languageService.getProgram() as ts.Program & {
          getInstantiationCount(): number;
        };
        return program.getInstantiationCount();
      };
      return (count(3) - count(1)) / 2;
    };
    const plain = perCall(false);
    const exact = perCall(true);
    // About 15 thousand each; the walk made it about 23 thousand.
    expect(exact).toBeLessThan(plain * 1.1);
  }, 120_000);

  it('names the broken rule in the TypeScript 7 error of a refused call', () => {
    // TypeScript 7 prints only the error of the last overload, so that one must carry the reason.
    const dir = mkdtempSync(join(tmpdir(), 'type-git-editor-cost-'));
    try {
      const source = join(dir, 'refused.ts');
      const index = JSON.stringify(join(here, 'index.js'));
      writeFileSync(
        source,
        [
          `import type { GitCommandTarget } from ${index};`,
          `import { command } from ${index};`,
          'declare const repo: GitCommandTarget;',
          "export const run = command(repo, 'switch', [['-c', 'a'], ['-C', 'b']]);",
          "export const words = command(repo, 'log', [['-n5']]);",
          "export const value = command(repo, 'switch', [['-c'], { operand: 'b' }]);",
          "export const long = command(repo, 'log', [['--bogus']]);",
          "export const flag = command(repo, 'log', [['--oneline=1']]);",
          "export const cluster = command(repo, 'status', [['-sb']]);",
          "export const empty = command(repo, 'log', [['']]);",
          '',
        ].join('\n'),
      );
      // TypeScript 7's `exports` hides `bin/tsc`, so resolve the compiler from the package's `bin`.
      const require = createRequire(import.meta.url);
      const typescriptPackage = require.resolve('typescript/package.json');
      const tsc = join(dirname(typescriptPackage), require(typescriptPackage).bin.tsc);
      const result = spawnSync(
        process.execPath,
        [
          tsc,
          '--ignoreConfig',
          '--noEmit',
          '--strict',
          '--target',
          'es2022',
          '--module',
          'esnext',
          '--moduleResolution',
          'bundler',
          '--skipLibCheck',
          '--types',
          'node',
          '--pretty',
          'false',
          source,
        ],
        { encoding: 'utf8' },
      );
      expect(result.stdout).toContain('No overload matches this call.');
      expect(result.stdout).toContain('Only one branch creation mode is accepted.');
      // A word outside the command's words is named, with the tuples to write instead.
      expect(result.stdout).toContain('unknown option -n5 (write it as [\\"-n\\", \\"5\\"])');
      expect(result.stdout).toContain('-c takes a value; give it in the same tuple');
      // No hint where none applies: an unknown long option, and a flag given a value with =.
      expect(result.stdout).toContain('"unknown option --bogus">');
      expect(result.stdout).toContain('unknown option \\"\\" (an empty word)');
      expect(result.stdout).toContain('"unknown option --oneline=1">');
      expect(result.stdout).toContain(
        'unknown option -sb (write each short option in its own tuple)',
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('completes the option words of the named command', () => {
    const text = `${header}\nexport const run = command(repo, 'status', [['--porcelain'], ['']]);\n`;
    const languageService = service(text);
    const position = text.lastIndexOf("['']") + 2;
    const names = (languageService.getCompletionsAtPosition(file, position, {})?.entries ?? []).map(
      (entry) => entry.name,
    );
    expect(names).toContain('--short');
    expect(names).toContain('--untracked-files');
    // The editor resolves the call with the word being completed typed any. Such a list is refused
    // before the grammar runs: the full check and its refusal reason took about 0.19 million
    // instantiations (about half a second) for each completion, against about 35 thousand now.
    const program = languageService.getProgram() as ts.Program & {
      getInstantiationCount(): number;
    };
    expect(program.getInstantiationCount()).toBeLessThan(100_000);
  });

  it('completes the command name without checking the arguments against every command', () => {
    // The editor resolves the call with the name left out, so the command is every name there.
    // Checking the arguments against each of them took several seconds for each completion; the
    // check is skipped for the whole union. Counted against checking one named call.
    const types = (source: string, position?: number): number => {
      const languageService = service(source);
      if (position === undefined) {
        languageService.getSemanticDiagnostics(file);
      } else {
        const names = (
          languageService.getCompletionsAtPosition(file, position, {})?.entries ?? []
        ).map((entry) => entry.name);
        expect(names).toContain('status');
        expect(names).toContain('commit');
      }
      return (
        languageService.getProgram() as ts.Program & { getTypeCount(): number }
      ).getTypeCount();
    };
    const named = types(
      `${header}\nexport const run = command(repo, 'status', [['--porcelain']]);\n`,
    );
    const text = `${header}\nexport const run = command(repo, '', [['--porcelain']]);\n`;
    const completed = types(text, text.indexOf("''") + 1);
    // About 92 thousand against 83 thousand; checking every command made it about 167 thousand.
    expect(completed).toBeLessThan(named * 1.5);
  }, 120_000);
});
