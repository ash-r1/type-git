import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { processEnv } from '../../test/support/env.js';
import { gitAtLeast } from '../../test/support/git-version.js';
import { createContext } from '../adapters/node/index.js';
import type { GitScalarParser } from '../constraints/git-scalars.js';
import { parseGitScalar } from '../constraints/git-scalars.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';
import { COMMAND_SPECS } from './generated.js';
import type { CommandSpec } from './spec.js';
import type { GitCommandName } from './types.js';

const registry = JSON.parse(
  readFileSync(new URL('../../spec/git-numeric-callbacks.json', import.meta.url), 'utf8'),
) as { profiles: Record<string, { parser: GitScalarParser }> };
const samples = [
  '',
  ' ',
  '+',
  '-',
  '0',
  '-0',
  '+001',
  '010',
  '08',
  '\t2',
  '1 ',
  '1\n',
  '0x10',
  '0b10',
  '1k',
  '1.5',
  '1e2',
  '-1',
  '2147483647',
  '2147483648',
  '-2147483648',
  '-2147483649',
  '4294967295',
  '4294967296',
  '4294967297',
  '-4294967295',
  '9223372036854775807',
  '9223372036854775808',
  '-9223372036854775808',
  '-9223372036854775809',
];

describe('source-audited numeric callback stages', () => {
  let root: string;
  let env: Record<string, string>;
  let cLongBits: 32 | 64;
  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'type-git-numeric-cb-'));
    env = {
      ...processEnv(),
      HOME: root,
      XDG_CONFIG_HOME: root,
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_CONFIG_GLOBAL: join(root, 'config'),
      LC_ALL: 'C',
      GIT_AUTHOR_NAME: 'Fixture',
      GIT_AUTHOR_EMAIL: 'fixture@example.invalid',
      GIT_COMMITTER_NAME: 'Fixture',
      GIT_COMMITTER_EMAIL: 'fixture@example.invalid',
    };
    expect(spawnSync('git', ['init', root], { env }).status).toBe(0);
    const build = spawnSync('git', ['version', '--build-options'], { env, encoding: 'utf8' });
    const width = /^sizeof-long: ([48])\r?$/m.exec(build.stdout)?.[1];
    if (build.status === 0 && width) {
      cLongBits = width === '4' ? 32 : 64;
    } else {
      const probe = spawnSync('git', ['-C', root, 'cherry-pick', '--mainline=2147483648', '-h'], {
        env,
        encoding: 'utf8',
      });
      expect(probe.status).toBe(129);
      if (probe.stderr.includes('expects a number greater than zero')) {
        cLongBits = 64;
      } else {
        expect(probe.stdout + probe.stderr).toContain('usage:');
        cLongBits = 32;
      }
    }
  });
  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  const profiles = [
    { command: 'describe', flag: '--abbrev', profile: 'abbrev', tail: ['-h'] },
    { command: 'cherry-pick', flag: '--mainline', profile: 'mainline', tail: ['-h'] },
    { command: 'grep', flag: '--context', profile: 'grep-context', tail: ['-e', 'needle'] },
    { command: 'diff-files', flag: '--unified', profile: 'unified-context', tail: [] },
    { command: 'rev-list', flag: '--max-count', profile: 'revision-count', tail: ['--all'] },
    { command: 'apply', flag: '-p', profile: 'strip-count', tail: ['-h'] },
  ] as const;
  for (const profile of profiles) {
    // Older Git narrows unified context before validation, and uses atoi for revision/strip
    // counts. Those callbacks match the pinned 2.55.0 profile only from the release (observed on
    // every Git from 2.43 to 2.55) where the checked parser arrived.
    const since: Partial<Record<(typeof profiles)[number]['profile'], [number, number]>> = {
      'unified-context': [2, 55],
      'revision-count': [2, 44],
      'strip-count': [2, 54],
    };
    const required = since[profile.profile];
    it.skipIf(required !== undefined && !gitAtLeast(...required))(
      `compares decimal syntax, C narrowing and overflow in ${profile.command}`,
      () => {
        for (const value of samples) {
          const native = spawnSync(
            'git',
            [
              '-C',
              root,
              profile.command,
              ...(profile.flag.startsWith('--')
                ? [`${profile.flag}=${value}`]
                : [profile.flag, value]),
              ...profile.tail,
            ],
            { env, encoding: 'utf8', timeout: 5000 },
          );
          expect(native.error).toBeUndefined();
          const invalid = /expects|not an integer/.test(native.stderr);
          if (!invalid) {
            expect(profile.command === 'grep' ? [1] : [0, 129], native.stderr).toContain(
              native.status,
            );
          }
          const parser = registry.profiles[profile.profile]!.parser;
          expect(
            parseGitScalar(parser, value, undefined, cLongBits).valid,
            `${profile.command} ${JSON.stringify(value)}: ${native.stderr}`,
          ).toBe(!invalid);
          const args = [
            [profile.flag, value],
            ...(profile.command === 'grep'
              ? [['-e', 'needle']]
              : profile.tail.map((flag) => [flag])),
          ];
          if (invalid) {
            expect(() =>
              commandArguments(profile.command, args, true, { longBits: cLongBits, sizeTBits: 64 }),
            ).toThrow(GitArgumentError);
          } else {
            expect(() =>
              commandArguments(profile.command, args, true, { longBits: cLongBits, sizeTBits: 64 }),
            ).not.toThrow();
          }
        }
      },
      30000,
    );
  }

  it('normalizes values before final combination checks and serializes empty optional short values', () => {
    for (const value of [
      '0',
      ...(cLongBits === 64 ? ['4294967296', '-9223372036854775809'] : []),
    ]) {
      const native = spawnSync('git', ['-C', root, 'describe', '--long', `--abbrev=${value}`], {
        env,
        encoding: 'utf8',
      });
      expect(native.status).toBe(128);
      expect(native.stderr).toMatch(
        /--long.*--abbrev=0.*cannot be used together|--long is incompatible with --abbrev=0/,
      );
      expect(() =>
        commandArguments('describe', [['--long'], ['--abbrev', value]], true, {
          longBits: cLongBits,
          sizeTBits: 64,
        }),
      ).toThrow(GitArgumentError);
    }
    expect(commandArguments('diff-files', [['-U', '']], true)).toEqual([
      'diff-files',
      '--unified=',
    ]);
    expect(
      commandArguments(
        'grep',
        [
          ['--context', '-1'],
          ['-e', 'needle'],
        ],
        true,
      ),
    ).toContain('--context=-1');
    expect(commandArguments('grep', [['-9223372036854775808'], ['-e', 'needle']], true)).toContain(
      '-9223372036854775808',
    );
    expect(() => commandArguments('describe', [['--abbrev', true], ['-h']], true)).toThrow(
      GitArgumentError,
    );
    expect(() => commandArguments('grep', [['-1\n'], ['-h']], true)).toThrow(GitArgumentError);
    expect(parseGitScalar(registry.profiles['unified-context']!.parser, true, 17).value).toBe(17);
    expect(parseGitScalar(registry.profiles['grep-context']!.parser, '-1').value).toBe(4294967295);
    expect(
      parseGitScalar(registry.profiles.mainline!.parser, '-4294967295', undefined, cLongBits),
    ).toEqual(cLongBits === 64 ? { valid: true, value: 1 } : { valid: false });
    expect(
      parseGitScalar(registry.profiles.abbrev!.parser, '9223372036854775808', undefined, cLongBits)
        .value,
    ).toBe(cLongBits === 64 ? 4 : 2147483647);
  });

  it('checks reached numeric callback values before overwrites in every generated scope', () => {
    let total = 0;
    for (const [command, spec] of Object.entries(COMMAND_SPECS) as [
      GitCommandName,
      CommandSpec,
    ][]) {
      for (const [flag, option] of Object.entries(spec.options)) {
        if (
          typeof option.parser !== 'object' ||
          option.parser.kind !== 'decimal' ||
          option.value === 'flag'
        ) {
          continue;
        }
        const firstPass = spec.parserExit?.firstPassOptions;
        if (
          firstPass &&
          (!firstPass.includes(flag) ||
            spec.parserExit?.wrappers?.some((wrapper) => !wrapper.stopAtUnknown))
        ) {
          // A wrapper or earlier pass may reach help before this delegated
          // callback. Independent phased corpora cover those parser boundaries.
          continue;
        }
        total++;
        if (option.parser.conversion === 'prefix-cast') {
          // These manual callbacks accept a decimal prefix instead of requiring
          // full consumption. Verify the native acceptance before replacement.
          const tokens = [[flag, '4k'], [flag, 4], { operand: root }];
          expect(commandArguments(command, tokens, true)).toEqual([
            ...spec.argv,
            `${flag}4k`,
            `${flag}4`,
            root,
          ]);
          const native = spawnSync('git', [...spec.argv, `${flag}4k`, `${flag}4`, root], {
            env,
            input: '',
            encoding: 'utf8',
            timeout: 10000,
          });
          expect(native.error).toBeUndefined();
          expect(native.signal).toBeNull();
          expect(native.status, native.stderr).toBe(0);
          if (option.allowed) {
            // Mailsplit's filename width is range-checked after conversion and
            // cannot be repaired by a later valid width.
            const rejected = spawnSync('git', [...spec.argv, `${flag}2suffix`, `${flag}4`, root], {
              env,
              input: '',
              encoding: 'utf8',
              timeout: 10000,
            });
            expect(rejected.error).toBeUndefined();
            expect(rejected.signal).toBeNull();
            expect(rejected.status).toBe(129);
            expect(rejected.stderr).toContain('usage: git mailsplit');
            expect(() =>
              commandArguments(command, [[flag, '2suffix'], [flag, 4], { operand: root }], true),
            ).toThrow('unsupported option value 2');
          }
          continue;
        }
        const build = (): string[] =>
          commandArguments(
            command,
            [
              [flag, '1k'],
              [flag, 1],
            ],
            true,
          );
        if (spec.conditionalCommand) {
          // A missing ref exits before the delegated callback is reached.
          expect(build, `${command} ${flag}`).not.toThrow();
        } else {
          expect(build, `${command} ${flag}`).toThrow('invalid integer');
        }
      }
    }
    expect(total).toBeGreaterThan(100);
  });
  it('shares mainline conversion with convenience methods and preserves empty diff context', async () => {
    const directory = await mkdtemp(join(root, 'work-'));
    const run = (...args: string[]): string => {
      const result = spawnSync('git', ['-C', directory, ...args], { env, encoding: 'utf8' });
      expect(result.status, result.stderr).toBe(0);
      return result.stdout.trimEnd();
    };
    run('init');
    await writeFile(join(directory, 'file'), 'one\ntwo\nthree\n');
    run('add', 'file');
    run('commit', '-m', 'base');
    await writeFile(join(directory, 'file'), 'one\nchanged\nthree\n');
    const argv = commandArguments('diff-files', [['-U', '']], true);
    expect(run(...argv)).toBe(run('diff-files', '--unified='));
    expect(run(...argv)).not.toContain('\n one\n');
    run('add', 'file');
    run('commit', '-m', 'delta');
    const delta = run('rev-parse', 'HEAD');
    run('reset', '--hard', 'HEAD^');
    const git = createContext({ home: root, inheritEnv: false, env });
    const repo = await tg.openRepo(git, directory);
    // Git on a 64-bit long reads -4294967295 as mainline 1; the light API refuses a value whose
    // reading depends on the build instead of probing it.
    await expect(
      tg.cherryPick(repo, delta, { noCommit: true, mainline: -4294967295 }),
    ).rejects.toBeInstanceOf(GitArgumentError);
    await expect(
      tg.revert(repo, 'HEAD', { noCommit: true, mainline: -4294967295 }),
    ).rejects.toBeInstanceOf(GitArgumentError);
    await tg.cherryPick(repo, delta, { noCommit: true, mainline: 1 });
    expect(run('diff', '--cached', '--name-only')).toBe('file');
    run('reset', '--hard', delta);
    await tg.revert(repo, 'HEAD', { noCommit: true, mainline: 1 });
    expect(run('diff', '--cached', '--name-only')).toBe('file');
    await expect(tg.cherryPick(repo, delta, { mainline: 0 })).rejects.toBeInstanceOf(
      GitArgumentError,
    );
    await expect(tg.revert(repo, 'HEAD', { mainline: 0 })).rejects.toBeInstanceOf(GitArgumentError);
  });
});
