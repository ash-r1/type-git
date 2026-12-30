import { spawnSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { gitAtLeast } from '../../test/support/git-version.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';

const E = ['--end-of-options'];
const HEAD = { operand: 'HEAD' };

// rev-list and rev-parse take --end-of-options as log does: later words are revisions, a later
// raw "--" is still the separator, and an option word after the marker is refused. `git` is Git's
// answer where it differs from command(): an operand "--" would be read as the separator, and a
// dash word that could name a ref (refs/heads/--count) is left to Git, which refuses it here.
const CASES: {
  command: string;
  tokens: unknown[];
  valid: boolean;
  git?: boolean;
  since?: readonly [number, number];
}[] = [
  { command: 'rev-list', tokens: [E, HEAD], valid: true },
  { command: 'rev-list', tokens: [['--count'], E, HEAD], valid: true },
  { command: 'rev-list', tokens: [['--all'], E], valid: true },
  { command: 'rev-list', tokens: [E, { operand: '-x' }], valid: true },
  { command: 'rev-list', tokens: [E, HEAD, ['--'], { operand: 'f' }], valid: true },
  { command: 'rev-list', tokens: [E], valid: false },
  { command: 'rev-list', tokens: [E, ['--all']], valid: false },
  { command: 'rev-list', tokens: [E, HEAD, ['--count']], valid: false },
  { command: 'rev-list', tokens: [E, E, HEAD], valid: false },
  {
    command: 'rev-list',
    tokens: [E, HEAD, { operand: '--' }, { operand: 'f' }],
    valid: false,
    git: true,
  },
  { command: 'rev-list', tokens: [E, { operand: '--count' }], valid: true, git: false },
  // cmd_rev_list scans every word for these before setup_revisions, past the marker, so a
  // revision word of that spelling would switch the output or object handling.
  { command: 'rev-list', tokens: [E, HEAD, { operand: '-z' }], valid: false, git: true },
  {
    command: 'rev-list',
    tokens: [E, HEAD, { operand: '--exclude-promisor-objects' }],
    valid: false,
    git: true,
  },
  {
    command: 'rev-list',
    tokens: [E, HEAD, { operand: '--missing=print' }],
    valid: false,
    git: true,
  },
  { command: 'rev-parse', tokens: [E, HEAD], valid: true },
  { command: 'rev-parse', tokens: [E], valid: true },
  { command: 'rev-parse', tokens: [['--verify'], E, HEAD], valid: true },
  { command: 'rev-parse', tokens: [E, { operand: '-x' }], valid: true },
  { command: 'rev-parse', tokens: [E, HEAD, ['--'], { operand: 'f' }], valid: true },
  { command: 'rev-parse', tokens: [E, ['--verify']], valid: false },
  // Git before 2.30 reads the second marker as an argument and exits 0.
  { command: 'rev-parse', tokens: [E, E], valid: false, since: [2, 30] },
  // Git before 2.30 reads "-h" after the marker as an argument.
  { command: 'rev-parse', tokens: [E, ['-h']], valid: false, since: [2, 30] },
  { command: 'rev-parse', tokens: [E, HEAD, { operand: '--' }], valid: false, git: true },
  { command: 'rev-parse', tokens: [E, { operand: '--verify' }], valid: true, git: false },
];

describe('rev-list and rev-parse --end-of-options', () => {
  let root: string;
  let work: string;
  let env: Record<string, string>;
  const native = (args: string[]) => {
    const result = spawnSync('git', ['-C', work, ...args], { env, input: '', encoding: 'utf8' });
    expect(result.error).toBeUndefined();
    return result;
  };

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'type-git-rev-list-eoo-'));
    work = join(root, 'work');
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
    expect(spawnSync('git', ['init', '-q', work], { env }).status).toBe(0);
    expect(native(['commit', '-q', '--allow-empty', '-m', 'one']).status).toBe(0);
    // Refs whose names start with a dash, which the marker lets a revision word name.
    for (const name of ['-x', '-z', '--exclude-promisor-objects', '--missing=print']) {
      expect(native(['update-ref', `refs/heads/${name}`, 'HEAD']).status).toBe(0);
    }
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  const words = (command: string, tokens: unknown[]) => [
    command,
    ...tokens.flatMap((token) =>
      Array.isArray(token) ? (token as string[]) : [(token as { operand: string }).operand],
    ),
  ];

  it('accepts the marker and refuses what Git refuses', () => {
    for (const { command, tokens, valid } of CASES) {
      let accepted = true;
      try {
        expect(commandArguments(command as never, tokens as never, true)).toEqual(
          words(command, tokens),
        );
      } catch (error) {
        if (!(error instanceof GitArgumentError)) {
          throw error;
        }
        accepted = false;
      }
      expect({ command, tokens, accepted }).toEqual({ command, tokens, accepted: valid });
    }
  });

  it('matches Git', () => {
    for (const { command, tokens, valid, git, since } of CASES) {
      if (since && !gitAtLeast(...since)) {
        continue;
      }
      const result = native(words(command, tokens));
      expect({ command, tokens, accepted: result.status === 0 }).toEqual({
        command,
        tokens,
        accepted: git ?? valid,
      });
    }
  });
});
