import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { processEnv } from '../../test/support/env.js';
import { lacksGitFeatureInTest } from '../../test/support/git-features.js';
import { createContext } from '../adapters/node/index.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';

describe('foreign VCS frontend parsing', () => {
  let root: string;
  let repo: WorktreeRepo;
  let env: Record<string, string>;
  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'type-git-foreign-'));
    env = {
      ...processEnv(),
      HOME: root,
      XDG_CONFIG_HOME: root,
      GIT_CONFIG_GLOBAL: join(root, 'global'),
      GIT_CONFIG_NOSYSTEM: '1',
      LC_ALL: 'C',
    };
    await writeFile(join(root, 'global'), '');
    repo = await tg.init(createContext({ home: root, inheritEnv: false, env }), join(root, 'repo'));
  });
  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });
  const direct = (args: string[]) => {
    const result = spawnSync('git', ['-C', repo.workdir, ...args], {
      env,
      input: '',
      encoding: 'utf8',
      timeout: 10000,
    });
    expect(result.error).toBeUndefined();
    expect(result.signal).toBeNull();
    expect(result.status).not.toBeNull();
    return result;
  };
  const frontendMissing = (command: string): boolean => {
    if (lacksGitFeatureInTest({ program: command }, `native ${command} checks`)) {
      return true;
    }
    const result = direct([command, command === 'cvsserver' ? '--version' : '-h']);
    const diagnostic = result.stdout + result.stderr;
    if (diagnostic.includes(`git: '${command}' is not a git command`)) {
      expect(result.status).toBe(1);
      console.warn(
        `Skipping native ${command} checks: selected Git does not install this frontend.`,
      );
      return true;
    }
    const module = /Can't locate ([\w/]+\.pm) in @INC/.exec(diagnostic)?.[1];
    if (module) {
      expect(result.status).not.toBe(0);
      console.warn(
        `Skipping native ${command} checks: required Perl module ${module} is unavailable.`,
      );
      return true;
    }
    if (command === 'cvsserver') {
      expect(result.status, diagnostic).toBe(0);
      expect(result.stdout).toMatch(/^git-cvsserver version /);
    } else {
      expect(result.status, diagnostic).toBe(1);
      expect(diagnostic).toContain(
        `usage: git ${command}`.replace(
          'git cvsexportcommit',
          'GIT_DIR=/path/to/.git git cvsexportcommit',
        ),
      );
    }
    return false;
  };
  it('uses Arch implemented options rather than the advertised but unsupported -o', ({ skip }) => {
    if (frontendMissing('archimport')) {
      skip();
      return;
    }
    const missing = direct(['archimport']);
    expect(missing.error).toBeUndefined();
    expect(missing.status).toBe(1);
    expect(missing.stderr).toContain('usage: git archimport');
    expect(() => commandArguments('archimport', [], true)).toThrow(GitArgumentError);
    const unsupported = direct(['archimport', '-o', 'branch']);
    expect(unsupported.status).toBe(1);
    expect(unsupported.stderr).toContain('Unknown option: o');
    expect(() => commandArguments('archimport', [['-o']], true)).toThrow(GitArgumentError);
    const argv = commandArguments('archimport', [['-D', 'not-an-integer'], ['-h']], true);
    expect(argv).toEqual(['archimport', '-D', 'not-an-integer', '-h']);
    const help = direct(argv);
    expect(help.status).toBe(1);
    expect(help.stderr).toContain('usage: git archimport');
  });
  it('keeps CVS import values as strings and enforces the one-module limit before transport', ({
    skip,
  }) => {
    if (frontendMissing('cvsimport')) {
      skip();
      return;
    }
    const result = direct(['cvsimport', 'one', 'two']);
    expect(result.error).toBeUndefined();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('more than one CVS module');
    expect(() =>
      commandArguments('cvsimport', [{ operand: 'one' }, { operand: 'two' }], true),
    ).toThrow(GitArgumentError);
    const argv = commandArguments(
      'cvsimport',
      [['-M', 'one'], ['-M', 'two'], ['-z', 'nonnumeric'], ['-h']],
      true,
    );
    expect(argv).toEqual(['cvsimport', '-M', 'one', '-M', 'two', '-z', 'nonnumeric', '-h']);
    const help = direct(argv);
    expect(help.status).toBe(1);
    expect(help.stderr).toContain('usage: git cvsimport');
  });
  it('does not impose a two-commit maximum on CVS export before its checkout validation', ({
    skip,
  }) => {
    if (frontendMissing('cvsexportcommit')) {
      skip();
      return;
    }
    const missing = direct(['cvsexportcommit']);
    expect(missing.status).not.toBe(0);
    expect(missing.stderr).toContain('Need at least one commit identifier');
    expect(() => commandArguments('cvsexportcommit', [], true)).toThrow(GitArgumentError);
    for (const words of [['commit'], ['parent', 'commit'], ['ignored', 'parent', 'commit']]) {
      const argv = commandArguments(
        'cvsexportcommit',
        [['-w', root], ...words.map((operand) => ({ operand }))],
        true,
      );
      const result = direct(argv);
      expect(result.error).toBeUndefined();
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain('is not a CVS checkout');
      expect(argv).toEqual(['cvsexportcommit', '-w', root, ...words]);
    }
  });
  it('serializes CVS server options before the method under require_order', () => {
    for (const command of ['cvsserver server', 'cvsserver pserver'] as const) {
      expect(
        commandArguments(
          command,
          [['--export-all'], ['--base-path', root], { operand: root }],
          true,
        ),
      ).toEqual(['cvsserver', '--export-all', `--base-path=${root}`, command.split(' ')[1], root]);
    }
  });
  it('requires explicit export roots and honors version before root checks', ({ skip }) => {
    if (frontendMissing('cvsserver')) {
      skip();
      return;
    }
    for (const words of [[], ['server'], ['pserver']]) {
      const result = direct(['cvsserver', '--export-all', ...words]);
      expect(result.error).toBeUndefined();
      expect(result.status).toBe(255);
      expect(result.stderr).toContain('--export-all can only be used');
      expect(() =>
        commandArguments(
          'cvsserver',
          [['--export-all'], ...words.map((operand) => ({ operand }))],
          true,
        ),
      ).toThrow(GitArgumentError);
    }
    const fallback = spawnSync('git', ['-C', repo.workdir, 'cvsserver', '--export-all'], {
      env: { ...env, GIT_CVSSERVER_ROOT: root },
      input: '',
      encoding: 'utf8',
      timeout: 10000,
    });
    expect(fallback.error).toBeUndefined();
    expect(fallback.signal).toBeNull();
    expect(fallback.status).toBe(255);
    expect(fallback.stderr).toContain('--export-all can only be used');
    const argv = commandArguments('cvsserver', [['--export-all'], ['--version']], true);
    expect(direct(argv).status).toBe(0);
    const server = commandArguments(
      'cvsserver server',
      [['--export-all'], { operand: root }],
      true,
    );
    expect(direct(server).status).toBe(0);
  });
});
