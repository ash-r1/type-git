import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { gitAtLeast } from '../../test/support/git-version.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';

// Found by comparing random option combinations with Git 2.56.1: an empty --trailer value
// reaches trailer.c:validate_trailer_args, which refuses it, and one that starts with '=', from
// Git 2.54.
const TRAILER_REFUSAL =
  /^error: (empty --trailer argument|invalid trailer '=[^']*': missing key before separator)\nfatal: unable to pass trailers to --trailers\n$/;

const CASES: { tokens: unknown[]; valid: boolean; delegated?: true }[] = [
  { tokens: [['--trailer', '']], valid: false },
  {
    tokens: [
      ['--trailer', 'Key: value'],
      ['--trailer', ''],
    ],
    valid: false,
  },
  { tokens: [['--no-trailer'], ['--trailer', '']], valid: false },
  { tokens: [['--trailer', ''], ['--short'], ['--no-short']], valid: false },
  { tokens: [['--trailer', '=value']], valid: false },
  { tokens: [['--trailer', '=']], valid: false },
  { tokens: [['--trailer', ''], ['-z'], ['--no-null']], valid: false },
  { tokens: [['--trailer', ''], ['--long'], ['--no-long']], valid: false },
  { tokens: [['--trailer', ''], ['--dry-run'], ['--no-dry-run']], valid: false },
  { tokens: [['--trailer', 'Key: value']], valid: true },
  // ':' is a separator only under the default trailer.separators (configuration can change
  // them), so it is left to Git, which refuses it with the default configuration used here.
  { tokens: [['--trailer', ':value']], valid: true, delegated: true },
  // --no-trailer clears the earlier values.
  { tokens: [['--trailer', ''], ['--no-trailer']], valid: true },
  // --dry-run and the status formats return before the trailers are read.
  { tokens: [['--trailer', ''], ['--dry-run']], valid: true },
  { tokens: [['--trailer', ''], ['--short']], valid: true },
  { tokens: [['--trailer', ''], ['--long']], valid: true },
  { tokens: [['--trailer', ''], ['-z']], valid: true },
  { tokens: [['--trailer', ''], ['--porcelain']], valid: true },
];

describe('commit --trailer values', () => {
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
    root = await mkdtemp(join(tmpdir(), 'type-git-commit-trailer-'));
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
    expect(native(['init', '-q']).status).toBe(0);
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('refuses an empty value, or one starting with =, that Git reads when it writes the commit', () => {
    for (const { tokens, valid } of CASES) {
      let accepted = true;
      try {
        commandArguments('commit', [...tokens, ['-m', 'message']], true);
      } catch (error) {
        if (!(error instanceof GitArgumentError)) {
          throw error;
        }
        expect(error.message).toContain('[cli.commit.trailer]');
        accepted = false;
      }
      expect({ tokens, accepted }).toEqual({ tokens, accepted: valid });
    }
  });

  it.skipIf(!gitAtLeast(2, 54))(
    'matches Git, with a change staged so the commit is written',
    async () => {
      for (const [index, { tokens, valid, delegated }] of CASES.entries()) {
        if (delegated) {
          continue;
        }
        await writeFile(join(root, 'file'), `${index}\n`);
        expect(native(['add', 'file']).status).toBe(0);
        const words = (tokens as string[][]).map((token) =>
          token.length === 2 ? `${token[0]}=${token[1]}` : (token[0] as string),
        );
        const result = native(['commit', ...words, '-m', 'message']);
        expect({ tokens, accepted: result.status === 0 }).toEqual({ tokens, accepted: valid });
        if (!valid) {
          expect(result.stderr).toMatch(TRAILER_REFUSAL);
        }
      }
    },
  );
});

describe('tag --trailer values', () => {
  // A trailer makes git tag create a tag object, which reads the values; list, delete and
  // verify modes refuse a trailer as a usage error.
  const TAG_CASES: { tokens: unknown[]; valid: boolean }[] = [
    { tokens: [['--trailer', ''], ['-m', 'message'], { operand: 'v1' }], valid: false },
    { tokens: [['--trailer', '=value'], ['-m', 'message'], { operand: 'v2' }], valid: false },
    { tokens: [['--trailer', ''], { operand: 'v3' }], valid: false },
    {
      tokens: [['--trailer', ''], ['--no-trailer'], ['-m', 'message'], { operand: 'v4' }],
      valid: true,
    },
    { tokens: [['--trailer', 'Key: value'], ['-m', 'message'], { operand: 'v5' }], valid: true },
  ];
  let root: string;
  let env: Record<string, string>;

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'type-git-tag-trailer-'));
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
    for (const args of [
      ['init', '-q'],
      ['commit', '-q', '--allow-empty', '-m', 'one'],
    ]) {
      expect(spawnSync('git', ['-C', root, ...args], { env }).status).toBe(0);
    }
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('refuses an empty value, or one starting with =, when a tag object is created', () => {
    for (const { tokens, valid } of TAG_CASES) {
      let accepted = true;
      try {
        commandArguments('tag', tokens, true);
      } catch (error) {
        if (!(error instanceof GitArgumentError)) {
          throw error;
        }
        expect(error.message).toContain('[cli.tag.trailer]');
        accepted = false;
      }
      expect({ tokens, accepted }).toEqual({ tokens, accepted: valid });
    }
  });

  it.skipIf(!gitAtLeast(2, 54))('matches Git', () => {
    for (const { tokens, valid } of TAG_CASES) {
      const words = tokens.map((token) =>
        Array.isArray(token)
          ? token.length === 2
            ? `${token[0]}${(token[0] as string).startsWith('--') ? '=' : ''}${token[1]}`
            : (token[0] as string)
          : (token as { operand: string }).operand,
      );
      const result = spawnSync('git', ['-C', root, 'tag', ...words], {
        env,
        input: '',
        encoding: 'utf8',
      });
      expect({ tokens, accepted: result.status === 0 }).toEqual({ tokens, accepted: valid });
      if (!valid) {
        expect(result.stderr).toMatch(TRAILER_REFUSAL);
      }
    }
  });
});
