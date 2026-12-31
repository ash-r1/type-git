import { spawnSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';

// parse_options exits at a reached -h or --help (parse-options.c:parse_options_step), so Git never
// reads a later word: an unknown option there is not refused. Words before the exit still are.
// A first-word --help of a single-word command goes to git help, whose own parser is checked
// in global-help-dispatch.test.ts.
const CASES: { command: string; tokens: unknown[]; valid: boolean }[] = [
  { command: 'remote remove', tokens: [['--help'], ['--bogus']], valid: true },
  { command: 'remote remove', tokens: [['--help'], ['--end-of-options']], valid: true },
  { command: 'remote remove', tokens: [['-h'], ['-x']], valid: true },
  { command: 'stash store', tokens: [['--help'], ['--bogus']], valid: true },
  { command: 'notes list', tokens: [['-h'], ['-x']], valid: true },
  { command: 'worktree add', tokens: [['--help'], ['--bogus'], { operand: 'x' }], valid: true },
  { command: 'commit', tokens: [['-h'], ['--bogus']], valid: true },
  { command: 'branch', tokens: [['-h'], ['--end-of-options']], valid: true },
  { command: 'worktree add', tokens: [['--bogus'], ['--help']], valid: false },
  { command: 'commit', tokens: [['--bogus'], ['-h']], valid: false },
];

describe('unknown options after a reached help exit', () => {
  let root: string;
  let work: string;
  let env: Record<string, string>;

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'type-git-help-tail-'));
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
    };
    expect(spawnSync('git', ['init', '-q', work], { env }).status).toBe(0);
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  const words = (command: string, tokens: unknown[]) => [
    ...command.split(' '),
    ...tokens.flatMap((token) =>
      Array.isArray(token) ? (token as string[]) : [(token as { operand: string }).operand],
    ),
  ];

  it('passes them through and still refuses an unknown option before the exit', () => {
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
    for (const { command, tokens, valid } of CASES) {
      const result = spawnSync('git', ['-C', work, ...words(command, tokens)], {
        env,
        input: '',
        encoding: 'utf8',
      });
      expect(result.error).toBeUndefined();
      // Git prints usage after -h or --help (exit 0, or 129 before Git 2.42); an unknown option
      // it reads is reported as such.
      const refused = /unknown (option|switch)/.test(result.stderr);
      expect({ command, tokens, accepted: !refused }).toEqual({ command, tokens, accepted: valid });
      if (valid) {
        // The help exit, not some later failure: usage and its exit status, no signal.
        expect({ command, tokens, signal: result.signal }).toEqual({
          command,
          tokens,
          signal: null,
        });
        expect([0, 129]).toContain(result.status);
        expect(`${result.stdout}${result.stderr}`).toMatch(/^usage: git /m);
      }
    }
  });
});
