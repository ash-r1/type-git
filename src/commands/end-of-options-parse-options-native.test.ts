import { spawnSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { gitAtLeast } from '../../test/support/git-version.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';

// parse_options stops at --end-of-options in every command that uses it
// (parse-options.c:parse_options_step), and the later words are operands even when they start
// with a dash. Commands with their own argument loop, such as the submodule script, mailsplit or
// stash store, read the marker as an ordinary word, so strict still refuses it there.
const E = ['--end-of-options'];
// Before Git 2.38, remote remove counted its raw words without parse_options. Before Git 2.44,
// parse_options kept the marker as a word in a PARSE_OPT_KEEP_DASHDASH command (check-attr,
// hook run), which then read it as an operand.
const CASES: {
  command: string;
  tokens: unknown[];
  valid: boolean;
  since?: readonly [number, number];
}[] = [
  { command: 'show-ref', tokens: [E], valid: true },
  { command: 'show-ref', tokens: [E, { operand: '-x' }], valid: true },
  { command: 'remote remove', tokens: [E, { operand: '-x' }], valid: true, since: [2, 38] },
  { command: 'ls-tree', tokens: [E, { operand: 'HEAD' }], valid: true },
  { command: 'for-each-ref', tokens: [E], valid: true },
  { command: 'check-ignore', tokens: [E, { operand: '-x' }], valid: true },
  { command: 'name-rev', tokens: [E, { operand: 'HEAD' }], valid: true },
  { command: 'merge-base', tokens: [E, { operand: 'HEAD' }, { operand: 'HEAD' }], valid: true },
  { command: 'cat-file', tokens: [['-t'], E, { operand: 'HEAD' }], valid: true },
  { command: 'symbolic-ref', tokens: [E, { operand: 'HEAD' }], valid: true },
  {
    command: 'check-attr',
    tokens: [E, { operand: 'diff' }, ['--'], { operand: 'f' }],
    valid: true,
    since: [2, 44],
  },
  {
    command: 'hook run',
    tokens: [['--ignore-missing'], E, { operand: 'pre-commit' }, ['--'], { operand: 'a' }],
    valid: true,
    since: [2, 44],
  },
  // bundle create hands the words after its file to setup_revisions, which reads one more marker
  {
    command: 'bundle create',
    tokens: [{ operand: 'a.bundle' }, E, { operand: 'HEAD' }],
    valid: true,
  },
  {
    command: 'bundle create',
    tokens: [E, { operand: 'b.bundle' }, E, { operand: 'HEAD' }],
    valid: true,
  },
  {
    command: 'bundle create',
    tokens: [{ operand: 'c.bundle' }, { operand: 'HEAD' }, E, ['--']],
    valid: true,
  },
  {
    command: 'bundle create',
    tokens: [
      { operand: 'f.bundle' },
      { operand: 'HEAD' },
      { operand: 'HEAD~0' },
      E,
      { operand: 'HEAD^{}' },
    ],
    valid: true,
  },
  // submodule absorbgitdirs reads its options with parse_options (git-submodule.sh passes them on)
  { command: 'submodule absorbgitdirs', tokens: [E], valid: true },
  { command: 'submodule absorbgitdirs', tokens: [E, { operand: '-x' }], valid: true },
  // bundle create reads its file first, so a -- right after the marker names the file.
  { command: 'bundle create', tokens: [E, { operand: '--' }, { operand: 'HEAD' }], valid: true },
  { command: 'mailsplit', tokens: [E], valid: false },
  // A parent that requires a subcommand does not dispatch one after the marker.
  {
    command: 'bundle',
    tokens: [E, { operand: 'list-heads' }, { operand: 'x' }],
    valid: false,
    since: [2, 44],
  },
  {
    command: 'hook',
    tokens: [E, { operand: 'list' }, { operand: 'pre-commit' }],
    valid: false,
    since: [2, 44],
  },
  { command: 'submodule status', tokens: [E], valid: false },
];

describe('--end-of-options in parse-options commands', () => {
  let root: string;
  let work: string;
  let env: Record<string, string>;

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'type-git-eoo-parse-options-'));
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
    const commit = ['-C', work, '-c', 'user.name=t', '-c', 'user.email=t@example.com'];
    expect(
      spawnSync('git', [...commit, 'commit', '-q', '--allow-empty', '-m', 'x'], { env }).status,
    ).toBe(0);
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

  it('accepts the marker where parse_options reads it', () => {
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

  it('refuses the words Git refuses after the revision marker of bundle create', () => {
    for (const tokens of [
      [{ operand: 'd.bundle' }, E, E, { operand: 'HEAD' }],
      [{ operand: 'e.bundle' }, ['--'], E, { operand: 'HEAD' }],
      // The revision parser still takes the first -- as its separator, spelled ["--"]
      [{ operand: 'g.bundle' }, E, { operand: 'HEAD' }, { operand: '--' }],
      // A marker without the file is bundle create's own, and the file is then missing
      [E],
    ]) {
      expect(() => commandArguments('bundle create', tokens as never, true)).toThrow(
        GitArgumentError,
      );
    }
    // Git reads the second marker as a revision word and refuses it
    const result = spawnSync(
      'git',
      ['-C', work, ...words('bundle create', [{ operand: 'd.bundle' }, E, E, { operand: 'HEAD' }])],
      {
        env,
        encoding: 'utf8',
      },
    );
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain(
      "option '--end-of-options' must come before non-option arguments",
    );
    // After the marker a -- word is a pathspec word of absorbgitdirs, spelled as an operand
    expect(() =>
      commandArguments('submodule absorbgitdirs', [E, ['--'], { operand: 'x' }] as never, true),
    ).toThrow(GitArgumentError);
    const absorb = spawnSync(
      'git',
      ['-C', work, 'submodule', 'absorbgitdirs', '--end-of-options', '--', 'x'],
      {
        env,
        encoding: 'utf8',
      },
    );
    expect(absorb.stderr).toContain("pathspec '--' did not match");
  });

  it('matches Git', () => {
    for (const { command, tokens, valid, since } of CASES) {
      if (since && !gitAtLeast(...since)) {
        continue;
      }
      const result = spawnSync('git', ['-C', work, ...words(command, tokens)], {
        env,
        input: '',
        encoding: 'utf8',
      });
      expect(result.error).toBeUndefined();
      // Git reports a marker it does not read as an unknown option or with the command's usage.
      const refused = /unknown (option|switch)|^usage:/m.test(result.stderr);
      expect({ command, tokens, accepted: !refused }).toEqual({ command, tokens, accepted: valid });
      if (valid && command === 'bundle create') {
        // A revision word Git refuses fails without a usage message, so check the exit too
        expect({ command, tokens, status: result.status }).toEqual({ command, tokens, status: 0 });
      }
    }
  });
});
