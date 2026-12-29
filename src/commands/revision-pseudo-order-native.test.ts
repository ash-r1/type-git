import { spawnSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { gitAtLeast } from '../../test/support/git-version.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';

type Case = { command: 'log' | 'show' | 'rev-list'; tokens: unknown[]; valid: boolean };

// Found by comparing random option combinations with Git 2.56.1.
const EXCLUDE_HIDDEN: Case[] = [
  {
    command: 'log',
    tokens: [['--exclude-hidden', 'fetch'], ['--exclude-hidden', 'fetch'], ['--all']],
    valid: false,
  },
  {
    command: 'rev-list',
    tokens: [['--exclude-hidden', 'fetch'], ['--exclude-hidden', 'receive'], ['--all']],
    valid: false,
  },
  { command: 'log', tokens: [['--exclude-hidden', 'fetch'], ['--branches']], valid: false },
  {
    command: 'log',
    tokens: [
      ['--exclude-hidden', 'fetch'],
      ['--tags', 'v*'],
    ],
    valid: false,
  },
  { command: 'show', tokens: [['--exclude-hidden', 'fetch'], ['--remotes']], valid: false },
  {
    command: 'log',
    tokens: [['--exclude-hidden', 'fetch'], ['--glob', 'refs/*'], ['--branches']],
    valid: true,
  },
  {
    command: 'log',
    tokens: [['--exclude-hidden', 'fetch'], ['--all'], ['--exclude-hidden', 'fetch'], ['--all']],
    valid: true,
  },
  {
    command: 'log',
    tokens: [['--branches'], ['--exclude-hidden', 'fetch'], ['--all']],
    valid: true,
  },
  { command: 'log', tokens: [['--exclude-hidden', 'fetch']], valid: true },
  { command: 'rev-list', tokens: [['--exclude-hidden', 'uploadpack'], ['--all']], valid: true },
];

const REFLOG_GRAPH: Case[] = [
  { command: 'show', tokens: [['--reflog'], ['--graph']], valid: false },
  { command: 'show', tokens: [['--graph'], ['--reflog'], { operand: 'HEAD' }], valid: false },
  { command: 'log', tokens: [['--no-walk'], ['--reflog'], ['--graph']], valid: false },
  // After --not the reflog entries are uninteresting and clear no_walk.
  { command: 'show', tokens: [['--not'], ['--reflog'], ['--graph']], valid: true },
  { command: 'show', tokens: [['--reflog'], ['--graph'], ['-n', '1']], valid: true },
  { command: 'show', tokens: [['--reflog'], ['--graph'], { operand: '^HEAD' }], valid: true },
  { command: 'log', tokens: [['--reflog'], ['--graph']], valid: true },
];

const accepted = ({ command, tokens }: Case): boolean => {
  try {
    commandArguments(command, tokens, true);
    return true;
  } catch (error) {
    if (error instanceof GitArgumentError) {
      return false;
    }
    throw error;
  }
};

const words = (tokens: unknown[]): string[] =>
  tokens.map((token) =>
    Array.isArray(token)
      ? token.length === 2
        ? `${token[0]}${(token[0] as string).startsWith('--') ? '=' : ''}${token[1]}`
        : (token[0] as string)
      : (token as { operand: string }).operand,
  );

describe('revision pseudo-options read in order', () => {
  let root: string;
  let env: Record<string, string>;
  const native = (args: string[], input = '') => {
    const result = spawnSync('git', ['-C', root, ...args], {
      env,
      input,
      encoding: 'utf8',
      timeout: 30_000,
    });
    expect(result.error).toBeUndefined();
    expect(result.signal).toBeNull();
    return result;
  };

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'type-git-revision-order-'));
    env = {
      ...Object.fromEntries(
        Object.entries(process.env).filter(
          (entry): entry is [string, string] =>
            entry[1] !== undefined && !entry[0].toUpperCase().startsWith('GIT_'),
        ),
      ),
      HOME: root,
      XDG_CONFIG_HOME: root,
      GIT_CONFIG_NOSYSTEM: '1',
      LC_ALL: 'C',
      GIT_PAGER: 'cat',
      GIT_AUTHOR_NAME: 'Fixture',
      GIT_AUTHOR_EMAIL: 'fixture@example.invalid',
      GIT_COMMITTER_NAME: 'Fixture',
      GIT_COMMITTER_EMAIL: 'fixture@example.invalid',
    };
    for (const args of [
      ['init', '-q'],
      ['commit', '-q', '--allow-empty', '-m', 'one'],
      ['commit', '-q', '--allow-empty', '-m', 'two'],
      ['tag', 'v1'],
    ]) {
      expect(native(args).status).toBe(0);
    }
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('refuses --exclude-hidden given again, or followed by --branches, --tags or --remotes', () => {
    for (const row of EXCLUDE_HIDDEN) {
      expect({ row, accepted: accepted(row) }).toEqual({ row, accepted: row.valid });
    }
  });

  it('refuses --reflog with --graph while --no-walk holds and no --not appears anywhere', () => {
    for (const row of REFLOG_GRAPH) {
      expect({ row, accepted: accepted(row) }).toEqual({ row, accepted: row.valid });
    }
  });

  // --exclude-hidden=fetch arrived in Git 2.41.
  it.skipIf(!gitAtLeast(2, 41))('matches Git', () => {
    for (const row of [...EXCLUDE_HIDDEN, ...REFLOG_GRAPH]) {
      const result = native([row.command, ...words(row.tokens)]);
      expect({
        row,
        accepted: result.status === 0,
        stderr: row.valid ? result.stderr : '',
      }).toEqual({
        row,
        accepted: row.valid,
        stderr: '',
      });
    }
  });

  // Lines read by --stdin can consume a pending --exclude-hidden (Git 2.42 and later), so the
  // check leaves everything after --stdin to Git.
  it.skipIf(!gitAtLeast(2, 42))('leaves the order after --stdin to Git', () => {
    const tokens = [['--exclude-hidden', 'fetch'], ['--stdin'], ['--branches']];
    expect(accepted({ command: 'log', tokens, valid: true })).toBe(true);
    const result = native(['log', ...words(tokens)], '--all\n');
    expect({ status: result.status, stderr: result.stderr }).toEqual({ status: 0, stderr: '' });
  });
});
