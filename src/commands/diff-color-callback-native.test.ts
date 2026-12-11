import { spawnSync } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { createContext } from '../adapters/node/index.js';
import type { WorktreeRepo } from '../core/repo.js';
import { command as strictCommand } from '../strict/index.js';
import { commandArguments } from './build.js';

const cleanEnvironment = Object.fromEntries(
  Object.entries(process.env).filter(
    (entry): entry is [string, string] =>
      entry[1] !== undefined && !entry[0].toUpperCase().startsWith('GIT_'),
  ),
);
const builtinList = spawnSync('git', ['--list-cmds=builtins'], {
  env: cleanEnvironment,
  encoding: 'utf8',
  input: '',
  timeout: 30_000,
});
if (builtinList.error || builtinList.status !== 0) {
  throw builtinList.error ?? new Error(`Cannot enumerate native builtins: ${builtinList.stderr}`);
}
const builtins = new Set(builtinList.stdout.split(/\s+/));
const continuing = ['diff', 'diff-files', 'diff-index', 'diff-tree', 'rev-list'] as const;
const streaming = ['diff --no-index', 'range-diff', 'diff-pairs'] as const;
const deferred = ['backfill', 'last-modified', 'replay'] as const;

describe('native diff color callback order', () => {
  let root: string;
  let repo: WorktreeRepo;
  let env: Record<string, string>;
  let diffFullHelpExitCode: 129 | 255;
  const native = (words: string[]) => {
    const result = spawnSync('git', ['-C', root, ...words], {
      env,
      encoding: 'utf8',
      input: '',
      timeout: 30_000,
    });
    expect(result.error).toBeUndefined();
    expect(result.signal).toBeNull();
    return result;
  };
  const snapshot = () =>
    Promise.all([
      readdir(root).then((entries) => entries.sort()),
      ...['file', '.git/index', '.git/HEAD', '.git/config'].map((path) =>
        readFile(join(root, path)),
      ),
    ]);
  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'type-git-diff-color-'));
    env = {
      ...cleanEnvironment,
      HOME: root,
      XDG_CONFIG_HOME: root,
      GIT_CONFIG_NOSYSTEM: '1',
      LC_ALL: 'C',
      GIT_PAGER: 'fixture-pager',
      GIT_EDITOR: 'fixture-editor',
      GIT_AUTHOR_DATE: '2020-01-01T00:00:00Z',
      GIT_COMMITTER_DATE: '2020-01-01T00:00:00Z',
    };
    for (const words of [
      ['init', '-q'],
      ['config', 'user.name', 'Fixture'],
      ['config', 'user.email', 'fixture@example.invalid'],
    ]) {
      expect(native(words).status).toBe(0);
    }
    await writeFile(join(root, 'file'), 'base\n');
    expect(native(['add', 'file']).status).toBe(0);
    expect(native(['commit', '-qm', 'base']).status).toBe(0);
    repo = await tg.openRepo(createContext({ home: root, inheritEnv: false, env }), root);
    // Git 2.39 and 2.43 use different malformed-option exits. Probe the selected
    // implementation rather than guessing a version threshold or backport.
    const before = await snapshot();
    const unknownOption = '--type-git-invalid-diff-usage-profile';
    const probe = native(['diff', unknownOption]);
    expect(probe.stderr).toContain(`error: invalid option: ${unknownOption}`);
    if (probe.status !== 129 && probe.status !== 255) {
      throw new Error(`Unsupported diff usage exit: ${probe.status}`);
    }
    diffFullHelpExitCode = probe.status;
    expect(await snapshot()).toEqual(before);
  }, 120_000);
  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  }, 120_000);

  for (const command of [...continuing, ...streaming, ...deferred]) {
    it.skipIf(!builtins.has(command.split(' ')[0] ?? ''))(
      `${command}: callback and help placement`,
      async () => {
        const before = await snapshot();
        for (const help of ['-h', '--help-all']) {
          for (const value of ['always', 'AuTo', 'invalid']) {
            for (const colorFirst of [true, false]) {
              const args = colorFirst ? [['--color', value], [help]] : [[help], ['--color', value]];
              const words = colorFirst ? [`--color=${value}`, help] : [help, `--color=${value}`];
              const expected = native([...command.split(' '), ...words]);
              const rejects =
                ((continuing as readonly string[]).includes(command) && help === '--help-all') ||
                (value === 'invalid' &&
                  ((continuing as readonly string[]).includes(command) ||
                    ((streaming as readonly string[]).includes(command) && colorFirst)));
              if (rejects) {
                if (value === 'invalid') {
                  expect(expected.status).toBe(129);
                  expect(expected.stderr).toContain(
                    'option `color\' expects "always", "auto", or "never"',
                  );
                } else {
                  expect(help).toBe('--help-all');
                  expect(expected.status).toBe(command === 'diff' ? diffFullHelpExitCode : 129);
                  if (command === 'diff') {
                    expect(expected.stderr).toContain('error: invalid option: --help-all');
                  } else {
                    expect(expected.stderr).toContain(`usage: git ${command} `);
                  }
                }
                expect(() => commandArguments(command, args)).toThrow();
              } else {
                const actual = await strictCommand(repo, command, args as never, { stdin: '' });
                expect(actual.exitCode).toBe(expected.status);
                expect(actual.stdout).toBe(expected.stdout);
                expect(actual.stderr).toBe(expected.stderr);
              }
              expect(await snapshot()).toEqual(before);
            }
          }
        }
      },
      120_000,
    );
  }
});
