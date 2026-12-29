import { spawnSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { gitAtLeast } from '../../test/support/git-version.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';

// Found by comparing random option combinations with Git 2.56.1: pull passes the last spelling
// of these options on to a child that refuses it. `onBranch` is Git's answer in a clone whose
// branch has a commit, where it differs from command(): pull passes a --signoff value on to merge
// or rebase, which take none, but a pull into an unborn branch runs neither and accepts it, so
// command() leaves that to Git.
const CASES: { tokens: unknown[]; valid: boolean; onBranch?: boolean }[] = [
  { tokens: [['--no-ipv4']], valid: false },
  { tokens: [['--ipv6'], ['--no-ipv6']], valid: false },
  { tokens: [['--no-ipv6'], ['--ipv6']], valid: true },
  { tokens: [['-4']], valid: true },
  { tokens: [['--signoff', 'value']], valid: true, onBranch: false },
  { tokens: [['--signoff', '']], valid: true, onBranch: false },
  { tokens: [['--signoff', 'value'], ['--signoff']], valid: true },
  { tokens: [['--signoff', 'value'], ['--no-signoff']], valid: true },
  { tokens: [['--signoff']], valid: true },
  { tokens: [['--dry-run'], ['--signoff', 'value']], valid: true },
  { tokens: [['--dry-run'], ['--signoff', '']], valid: true },
];

describe('pull options passed on to fetch, merge and rebase', () => {
  let root: string;
  let work: string;
  let env: Record<string, string>;
  const native = (cwd: string, args: string[]) => {
    const result = spawnSync('git', ['-C', cwd, ...args], {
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
    root = await mkdtemp(join(tmpdir(), 'type-git-pull-passthrough-'));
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
      GIT_EDITOR: 'true',
      GIT_AUTHOR_NAME: 'Fixture',
      GIT_AUTHOR_EMAIL: 'fixture@example.invalid',
      GIT_COMMITTER_NAME: 'Fixture',
      GIT_COMMITTER_EMAIL: 'fixture@example.invalid',
    };
    expect(native(root, ['init', '-q', 'upstream']).status).toBe(0);
    expect(
      native(join(root, 'upstream'), ['commit', '-q', '--allow-empty', '-m', 'one']).status,
    ).toBe(0);
    expect(native(root, ['clone', '-q', join(root, 'upstream'), work]).status).toBe(0);
    expect(native(work, ['config', 'pull.rebase', 'false']).status).toBe(0);
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('refuses a final --no-ipv4/--no-ipv6', () => {
    for (const { tokens, valid } of CASES) {
      let accepted = true;
      try {
        commandArguments('pull', tokens, true);
      } catch (error) {
        if (!(error instanceof GitArgumentError)) {
          throw error;
        }
        accepted = false;
      }
      expect({ tokens, accepted }).toEqual({ tokens, accepted: valid });
    }
  });

  // Before Git 2.42 fetch also took --no-ipv4 and --no-ipv6.
  it.skipIf(!gitAtLeast(2, 42))('matches Git', () => {
    for (const { tokens, valid, onBranch } of CASES) {
      const words = (tokens as string[][]).map((token) =>
        token.length === 2 ? `${token[0]}=${token[1]}` : (token[0] as string),
      );
      const result = native(work, ['pull', ...words]);
      expect({ tokens, accepted: result.status === 0 }).toEqual({
        tokens,
        accepted: onBranch ?? valid,
      });
    }
  });

  it('matches Git on a pull into an unborn branch, which runs neither merge nor rebase', () => {
    const unborn = join(root, 'unborn');
    expect(native(root, ['init', '-q', unborn]).status).toBe(0);
    const result = native(unborn, ['pull', '-q', '--signoff=value', join(root, 'upstream')]);
    expect(result.status).toBe(0);
    expect(() => commandArguments('pull', [['--signoff', 'value']], true)).not.toThrow();
  });
});
