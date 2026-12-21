import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { processEnv } from '../../test/support/env.js';
import { createContext } from '../adapters/node/index.js';
import { nativeCLongBits, nativeSizeTBits } from '../constraints/c-abi.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError } from '../core/types.js';
import { command as strictCommand } from '../strict/index.js';
import { commandArguments } from './build.js';
import type { GitCommandName } from './types.js';

// Native comparisons target the pinned Git 2.55 grammar. A pre-2.55
// installation still exercises shared behavior without claiming that profile.
const installedGit = spawnSync('git', ['--version'], { encoding: 'utf8', timeout: 10000 });
const gitVersion = /^git version (\d+)\.(\d+)(?:\.|$)/.exec(installedGit.stdout ?? '');
if (installedGit.error || installedGit.status !== 0 || !gitVersion) {
  throw new Error('Cannot determine the installed Git version for native submodule/sparse tests');
}
const supportsPinnedGit =
  Number(gitVersion[1]) > 2 || (Number(gitVersion[1]) === 2 && Number(gitVersion[2]) >= 55);
const legacy = process.env.TYPE_GIT_USE_LEGACY_VERSION === 'true' || !supportsPinnedGit;
describe('submodule frontends, helpers and sparse checkout grammars', () => {
  let root: string;
  let repo: WorktreeRepo;
  let env: Record<string, string>;
  let submoduleInitAlias: boolean;
  const direct = (args: string[], input = '') =>
    spawnSync('git', ['-C', repo.workdir, ...args], {
      env,
      input,
      encoding: 'utf8',
      timeout: 10000,
    });
  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'type-git-submodule-sparse-'));
    env = {
      ...processEnv(),
      LC_ALL: 'C',
      HOME: root,
      XDG_CONFIG_HOME: root,
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_CONFIG_GLOBAL: join(root, 'global'),
      GIT_AUTHOR_NAME: 'Test',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'Test',
      GIT_COMMITTER_EMAIL: 'test@example.com',
      GIT_EDITOR: 'true',
      GIT_ALLOW_PROTOCOL: 'file',
    };
    await writeFile(join(root, 'global'), '');
    repo = await tg.init(createContext({ home: root, inheritEnv: false, env }), join(root, 'repo'));
    await writeFile(join(repo.workdir, 'tracked'), 'one\n');
    await writeFile(join(repo.workdir, 'second'), 'two\n');
    await tg.add(repo, '.');
    await tg.commit(repo, { message: 'initial' });
    await writeFile(join(repo.workdir, 'tracked'), 'changed\n');
    await tg.add(repo, '.');
    await tg.commit(repo, { message: 'second' });
    const alias = direct(['submodule--helper', 'update', '-i', '-h']);
    expect(alias.error).toBeUndefined();
    submoduleInitAlias =
      [0, 129].includes(alias.status!) && (alias.stdout + alias.stderr).startsWith('usage:');
    if (!(submoduleInitAlias || legacy)) {
      expect(alias.stderr).toContain("unknown switch `i'");
    }
  });
  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });
  const compare = (
    command: GitCommandName,
    args: readonly unknown[],
    argv: string[],
    valid: boolean,
    input = '',
  ) => {
    const actual = direct([...command.split(' '), ...argv], input);
    const label = `${command} ${argv.join(' ')}: ${actual.stderr}`;
    expect(actual.signal, label).toBe(null);
    expect(actual.error, label).toBeUndefined();
    expect(actual.status === 0, label).toBe(valid);
    const build = () =>
      commandArguments(command, args, true, {
        longBits: nativeCLongBits(process.platform, process.arch),
        sizeTBits: nativeSizeTBits(process.arch),
        submoduleInitAlias,
      });
    if (valid) {
      expect(build()).toEqual([...command.split(' '), ...argv]);
    } else {
      expect(build, label).toThrow(GitArgumentError);
    }
  };

  it('accepts empty-submodule operations and native root dispatch', () => {
    compare('submodule', [], [], true);
    compare('submodule', [['--cached']], ['--cached'], true);
    for (const commandRoot of legacy ? ['submodule'] : ['submodule', 'submodule--helper']) {
      for (const op of [
        'init',
        'status',
        'sync',
        'summary',
        'foreach',
        'absorbgitdirs',
        'update',
      ]) {
        compare(`${commandRoot} ${op}` as GitCommandName, [], [], true);
      }
    }
    compare('submodule', [['--cached'], { operand: 'update' }], ['--cached', 'update'], false);
    compare('submodule', [{ operand: 'unknown' }], ['unknown'], false);
    compare('submodule--helper', [], [], false);
    compare('submodule--helper', [{ operand: 'unknown' }], ['unknown'], false);
    compare('sparse-checkout', [], [], false);
  });
  it('matches arities and tracking/deinit choices before repository effects', () => {
    for (const commandRoot of legacy ? ['submodule'] : ['submodule', 'submodule--helper']) {
      compare(`${commandRoot} deinit` as GitCommandName, [], [], false);
      compare(`${commandRoot} deinit` as GitCommandName, [['--all']], ['--all'], true);
      compare(
        `${commandRoot} deinit` as GitCommandName,
        [['--all'], { operand: 'missing' }],
        ['--all', 'missing'],
        false,
      );
      compare(`${commandRoot} add` as GitCommandName, [], [], false);
      compare(
        `${commandRoot} set-url` as GitCommandName,
        [{ operand: 'missing' }],
        ['missing'],
        false,
      );
      compare(
        `${commandRoot} set-branch` as GitCommandName,
        [{ operand: 'missing' }],
        ['missing'],
        false,
      );
      compare(
        `${commandRoot} set-branch` as GitCommandName,
        [['--branch', ''], ['--default'], { operand: 'missing' }],
        ['--branch=', '--default', 'missing'],
        false,
      );
    }
    if (!legacy) {
      compare('submodule--helper clone', [], [], false);
      compare(
        'submodule--helper clone',
        [
          ['--url', '.'],
          ['--path', ''],
        ],
        ['--url=.', '--path='],
        false,
      );
      compare('submodule--helper create-branch', [], [], false);
      compare('submodule--helper get-default-remote', [], [], false);
      compare('submodule--helper gitdir', [], [], false);
      compare('submodule--helper push-check', [], [], false);
    }
  });
  it.skipIf(legacy)(
    'matches filter prerequisites, frontend spellings and fixed strategy forwarding',
    () => {
      for (const commandRoot of legacy ? ['submodule'] : ['submodule', 'submodule--helper']) {
        compare(
          `${commandRoot} update` as GitCommandName,
          [['--filter', 'blob:none']],
          ['--filter=blob:none'],
          false,
        );
        compare(
          `${commandRoot} update` as GitCommandName,
          [['--filter', 'blob:none'], ['--init']],
          ['--filter=blob:none', '--init'],
          true,
        );
        compare(
          `${commandRoot} update` as GitCommandName,
          [['--filter', 'blob:none'], ['--require-init']],
          ['--filter=blob:none', '--require-init'],
          true,
        );
        compare(
          `${commandRoot} update` as GitCommandName,
          [['--checkout'], ['--merge'], ['--rebase']],
          ['--checkout', '--merge', '--rebase'],
          true,
        );
        compare(
          `${commandRoot} update` as GitCommandName,
          [['--ref-format', 'unknown']],
          ['--ref-format=unknown'],
          false,
        );
        compare(
          `${commandRoot} update` as GitCommandName,
          [
            ['--ref-format', 'unknown'],
            ['--ref-format', 'files'],
          ],
          ['--ref-format=unknown', '--ref-format=files'],
          true,
        );
      }
      compare(
        'submodule--helper update',
        [['--require-init'], ['--no-init'], ['--filter', 'blob:none']],
        ['--require-init', '--no-init', '--filter=blob:none'],
        true,
      );
      compare('submodule update', [['--no-init']], ['--no-init'], false);
      compare(
        'submodule update',
        [['--init'], ['--quiet'], ['--verbose']],
        ['--init', '--quiet', '--verbose'],
        true,
      );
      compare('submodule update', [['-i']], ['-i'], submoduleInitAlias);
      compare('submodule update', [['-i'], ['--init']], ['-i', '--init'], true);
      compare('submodule update', [['--init'], ['-i']], ['--init', '-i'], submoduleInitAlias);
      compare('submodule foreach', [['--'], { operand: 'true' }], ['--', 'true'], false);
      compare('submodule--helper foreach', [['--'], { operand: 'true' }], ['--', 'true'], true);
    },
  );
  it('preserves summary early return and parent-level quiet options', () => {
    for (const commandRoot of legacy ? ['submodule'] : ['submodule', 'submodule--helper']) {
      compare(
        `${commandRoot} summary` as GitCommandName,
        [['--cached'], ['--files']],
        ['--cached', '--files'],
        false,
      );
      compare(
        `${commandRoot} summary` as GitCommandName,
        [['--cached'], ['--files'], ['--summary-limit', 0]],
        ['--cached', '--files', '--summary-limit=0'],
        true,
      );
    }
    const argv = commandArguments('submodule summary', [['--quiet'], ['--summary-limit', 0]], true);
    expect(argv).toEqual(['submodule', '--quiet', 'summary', '--summary-limit=0']);
    expect(direct(argv).status).toBe(0);
  });
  it.skipIf(legacy)(
    'preserves sparse-checkout ignored operands, stdin precedence and configuration',
    () => {
      compare(
        'sparse-checkout init',
        [['--cone'], { operand: 'ignored' }],
        ['--cone', 'ignored'],
        true,
      );
      compare('sparse-checkout list', [{ operand: 'ignored' }], ['ignored'], true);
      compare(
        'sparse-checkout set',
        [['--skip-checks'], ['--stdin'], { operand: 'unused' }],
        ['--skip-checks', '--stdin', 'unused'],
        true,
        'source\n',
      );
      compare(
        'sparse-checkout add',
        [['--skip-checks'], ['--stdin'], { operand: 'unused' }],
        ['--skip-checks', '--stdin', 'unused'],
        true,
        'other\n',
      );
      compare('sparse-checkout reapply', [{ operand: 'ignored' }], ['ignored'], true);
      compare(
        'sparse-checkout check-rules',
        [['--cone'], { operand: 'ignored' }],
        ['--cone', 'ignored'],
        true,
        'source/file\n',
      );
      compare(
        'sparse-checkout clean',
        [['--dry-run'], { operand: 'ignored' }],
        ['--dry-run', 'ignored'],
        true,
      );
      expect(direct(['config', 'clean.requireForce', 'false']).status).toBe(0);
      compare('sparse-checkout clean', [], [], true);
      compare('sparse-checkout disable', [{ operand: 'ignored' }], ['ignored'], true);
      compare(
        'sparse-checkout set',
        [['--no-cone'], ['--sparse-index']],
        ['--no-cone', '--sparse-index'],
        true,
      );
      compare('sparse-checkout disable', [], [], true);
    },
  );
  it('executes public submodule operations against a local fixture', async () => {
    const child = await tg.init(
      createContext({ home: root, inheritEnv: false, env }),
      join(root, 'child'),
    );
    await writeFile(join(child.workdir, 'content'), 'child\n');
    await tg.add(child, '.');
    await tg.commit(child, { message: 'child' });
    const addArgs = [{ operand: child.workdir }, { operand: 'module' }] as const;
    expect(commandArguments('submodule add', addArgs, true)).toEqual([
      'submodule',
      'add',
      child.workdir,
      'module',
    ]);
    const added = await strictCommand(repo, 'submodule add', addArgs);
    expect(added.exitCode).toBe(0);
    expect(added.aborted).toBe(false);
    expect(await readFile(join(repo.workdir, 'module', 'content'), 'utf8')).toBe('child\n');
    expect(
      direct(['config', '-f', '.gitmodules', '--get', 'submodule.module.path']).stdout.trim(),
    ).toBe('module');
    if (!legacy) {
      // The old shell frontend rejects an empty equals-form branch value.
      compare(
        'submodule set-branch',
        [['--branch', ''], { operand: 'module' }],
        ['--branch=', 'module'],
        true,
      );
    }
    compare(
      'submodule set-branch',
      [['-b', ''], { operand: 'module' }],
      ['-b', '', 'module'],
      false,
    );
    compare(
      'submodule set-branch',
      [['-b', 'main'], { operand: 'module' }],
      ['-b', 'main', 'module'],
      true,
    );
    compare(
      'submodule set-branch',
      [['--default'], { operand: 'module' }],
      ['--default', 'module'],
      true,
    );
    compare(
      'submodule set-url',
      [{ operand: 'module' }, { operand: child.workdir }],
      ['module', child.workdir],
      true,
    );
    compare('submodule foreach', [{ operand: 'true' }], ['true'], true);
    if (!legacy) {
      compare('submodule--helper gitdir', [{ operand: 'module' }], ['module'], true);
      compare('submodule--helper get-default-remote', [{ operand: 'module' }], ['module'], true);
      const oid = direct(['rev-parse', 'HEAD']).stdout.trim();
      compare(
        'submodule--helper create-branch',
        [['--dry-run'], { operand: 'preview' }, { operand: oid }, { operand: 'HEAD' }],
        ['--dry-run', 'preview', oid, 'HEAD'],
        true,
      );
      expect(direct(['remote', 'add', 'origin', child.workdir]).status).toBe(0);
      compare(
        'submodule--helper push-check',
        [{ operand: 'HEAD' }, { operand: 'origin' }],
        ['HEAD', 'origin'],
        true,
      );
      compare(
        'submodule--helper migrate-gitdir-configs',
        [{ operand: 'ignored' }],
        ['ignored'],
        true,
      );
    }
  });
});
