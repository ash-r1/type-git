import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { gitAtLeast } from '../../test/support/git-version.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';

type Case = { command: string; tokens: unknown[]; valid: boolean };

// Found by comparing random option combinations with Git 2.56.1: with --walk-reflogs a negative
// revision dies in reflog-walk.c:add_reflog_for_walk.
const CASES: Case[] = [
  { command: 'log', tokens: [['-g'], { operand: '^side' }], valid: false },
  { command: 'log', tokens: [['-g'], { operand: 'side..main' }], valid: false },
  { command: 'log', tokens: [['-g'], { operand: 'side...main' }], valid: false },
  {
    command: 'log',
    tokens: [['--walk-reflogs'], ['--not'], { operand: 'side' }, ['--']],
    valid: false,
  },
  { command: 'log', tokens: [['-g'], ['--end-of-options'], { operand: '^side' }], valid: false },
  { command: 'show', tokens: [['-g'], { operand: '^side' }], valid: false },
  {
    command: 'rev-list',
    tokens: [['-g'], { operand: 'main' }, { operand: '^side' }],
    valid: false,
  },
  { command: 'reflog show', tokens: [{ operand: '^side' }], valid: false },
  {
    command: 'cherry-pick',
    tokens: [['-g'], { operand: '^side' }, { operand: 'main' }],
    valid: false,
  },
  { command: 'log', tokens: [{ operand: '^side' }, ['-g'], { operand: 'main' }], valid: true },
  { command: 'log', tokens: [['-g'], ['--not'], { operand: '^side' }], valid: true },
  { command: 'log', tokens: [['-g'], ['--'], { operand: '^side' }], valid: true },
  { command: 'log', tokens: [['-g'], { operand: 'main' }], valid: true },
  { command: 'reflog show', tokens: [{ operand: 'main' }], valid: true },
];

const accepted = ({ command, tokens }: Case): boolean => {
  try {
    commandArguments(command as never, tokens, true);
    return true;
  } catch (error) {
    if (!(error instanceof GitArgumentError)) {
      throw error;
    }
    return false;
  }
};

const words = (tokens: unknown[]): string[] =>
  tokens.map((token) =>
    Array.isArray(token)
      ? token.length === 2
        ? `${token[0]}=${token[1]}`
        : String(token[0])
      : (token as { operand: string }).operand,
  );

describe('--walk-reflogs with a negative revision', () => {
  let root: string;
  let env: Record<string, string>;
  const native = (args: string[]) => {
    const result = spawnSync('git', ['-C', root, ...args], {
      env,
      input: '',
      encoding: 'utf8',
      timeout: 30_000,
    });
    expect(result.error).toBeUndefined();
    expect(result.signal).toBeNull();
    return result;
  };

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'type-git-mid-gaps-'));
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
      GIT_AUTHOR_NAME: 'Fixture',
      GIT_AUTHOR_EMAIL: 'fixture@example.invalid',
      GIT_COMMITTER_NAME: 'Fixture',
      GIT_COMMITTER_EMAIL: 'fixture@example.invalid',
    };
    expect(native(['init', '-q', '-b', 'main']).status).toBe(0);
    await writeFile(join(root, 'a'), 'one\n');
    expect(native(['add', 'a']).status).toBe(0);
    expect(native(['commit', '-q', '-m', 'one']).status).toBe(0);
    expect(native(['branch', 'side']).status).toBe(0);
    await writeFile(join(root, 'a'), 'two\n');
    expect(native(['commit', '-q', '-am', 'two']).status).toBe(0);
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('refuses what Git refuses before reading the repository', () => {
    for (const row of CASES) {
      expect({ row, accepted: accepted(row) }).toEqual({ row, accepted: row.valid });
    }
  });

  // Every row uses options that Git 2.30 already has.
  it.skipIf(!gitAtLeast(2, 30))('matches Git', () => {
    for (const row of CASES) {
      const args = [...row.command.split(' '), ...words(row.tokens)];
      const result = native(args);
      expect({ row, accepted: result.status === 0 }).toEqual({ row, accepted: row.valid });
    }
  });
});
