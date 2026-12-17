import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { gitAtLeast } from '../../test/support/git-version.js';
import { GitArgumentError } from '../core/types.js';
import { commandArguments } from './build.js';
import type { GitCommandName } from './types.js';

const legacy = process.env.TYPE_GIT_USE_LEGACY_VERSION === 'true';
// Git 2.54 added the clone/fetch "auto" filter, which the reset sequences below are built around.
const autoFilter = gitAtLeast(2, 54);
const valid = [
  'blob:none',
  'blob:limit=0',
  'blob:limit=+10K',
  'blob:limit= 0x10m',
  'blob:limit=077',
  'blob:limit=0b10',
  'tree:0',
  'tree:+2g',
  'sparse:oid=',
  'sparse:oid=HEAD:path with spaces',
  'object:type=commit',
  'object:type=tree',
  'object:type=blob',
  'object:type=tag',
  'combine:+',
  'combine:++',
  'combine:blob:none+',
  'combine:+blob:none++tree:1',
  'combine:blob:limit=1k+tree:2',
  'combine:combine:blob:none%2Btree:1',
  'combine:sparse:oid=%00',
  'combine:sparse:oid=%xx',
  'combine:sparse:oid=%ff',
  'combine:sparse:oid=a%20b',
  'combine:sparse:oid=%2520',
];
const invalid = [
  '',
  'blob:None',
  'BLOB:none',
  'blob:limit=',
  'blob:limit=-1',
  'blob:limit=08',
  'blob:limit=1kb',
  'blob:limit=1 ',
  'blob:limit=1\n',
  'tree:1\r\n',
  'blob:limit=18446744073709551616',
  'blob:limit=17179869184g',
  'tree:',
  'tree:1.2',
  'tree:-0',
  'tree:0x',
  'object:type=',
  'object:type=delta',
  'object:type=Blob',
  'sparse:path=path',
  'combine:',
  'combine:auto',
  'combine:blob:none+auto',
  'combine:tree: 1',
  'combine:sparse:oid=a~b',
  'combine:combine:tree:1%2Bauto',
  'combine:unknown%xx',
];
/** Render corpus entries as typed options, using null for a filter reset. */
const tokens = (values: readonly (string | null)[]) =>
  values.map((value) => (value === null ? ['--no-filter'] : ['--filter', value]));

// Every direct parse-options table using opt_parse_list_objects_filter, plus the manual revision parser.
const scopes: GitCommandName[] = [
  'clone',
  'fetch',
  'cat-file',
  'pack-objects',
  'repack',
  'submodule--helper clone',
  'submodule--helper update',
  'rev-list',
  'fetch-pack',
];

/**
 * Older Git answers part of the lexical corpus differently. Each entry names the first release
 * observed to match it, measured on Git 2.30 and every release from 2.36 to 2.55 (a gate at 2.36
 * may hold earlier, since 2.31 to 2.35 were not run). Scopes: cat-file --filter arrived in 2.50,
 * repack --filter in 2.43, and the submodule--helper filters by 2.36. Values: object:type= by 2.36;
 * blob:limit=-1 and tree:-0, which older releases accepted, are refused from 2.39; the empty
 * combine:+ terms and the clone/fetch "auto" filter arrived in 2.54.
 */
const SCOPE_SINCE: Partial<Record<GitCommandName, readonly [number, number]>> = {
  'cat-file': [2, 50],
  repack: [2, 43],
  'submodule--helper clone': [2, 36],
  'submodule--helper update': [2, 36],
};
const VALUE_SINCE: Readonly<Record<string, readonly [number, number]>> = {
  'object:type=commit': [2, 36],
  'object:type=tree': [2, 36],
  'object:type=blob': [2, 36],
  'object:type=tag': [2, 36],
  'blob:limit=-1': [2, 39],
  'tree:-0': [2, 39],
  'combine:+': [2, 54],
  'combine:++': [2, 54],
  'combine:blob:none+': [2, 54],
  'combine:+blob:none++tree:1': [2, 54],
};
const since = (version: readonly [number, number] | undefined) =>
  version === undefined || gitAtLeast(...version);

const byteCorpus = JSON.parse(
  readFileSync(new URL('../../test/fixtures/object-filter-corpus.json', import.meta.url), 'utf8'),
) as { cases: { filter: string; valid: boolean }[] };

describe.skipIf(legacy)('Git 2.55 object-filter callbacks', () => {
  let root: string;
  let env: NodeJS.ProcessEnv;
  let abi: { longBits: 32 | 64; sizeTBits: 32 | 64; binaryIntegers: boolean };
  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'type-git-filters-'));
    env = {
      ...process.env,
      HOME: root,
      XDG_CONFIG_HOME: root,
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_CONFIG_GLOBAL: join(root, 'config'),
      GIT_TERMINAL_PROMPT: '0',
    };
    expect(spawnSync('git', ['init', root], { env }).status).toBe(0);
    const widths = spawnSync('git', ['version', '--build-options'], { env, encoding: 'utf8' });
    expect(widths.error).toBeUndefined();
    expect(widths.signal).toBeNull();
    expect(widths.status).toBe(0);
    const long = /^sizeof-long: ([48])\r?$/m.exec(widths.stdout)?.[1];
    const size = /^sizeof-size_t: ([48])\r?$/m.exec(widths.stdout)?.[1];
    expect(long).toBeDefined();
    expect(size).toBeDefined();
    const binary = spawnSync('git', ['clone', '--filter=blob:limit=0b1', '-h'], {
      env,
      encoding: 'utf8',
    });
    expect(binary.error).toBeUndefined();
    expect(binary.signal).toBeNull();
    const diagnostic = binary.stdout + binary.stderr;
    const supported =
      (binary.status === 0 || binary.status === 129) && diagnostic.includes('usage:');
    expect(supported || (binary.status === 128 && diagnostic.includes('invalid filter-spec'))).toBe(
      true,
    );
    abi = {
      longBits: long === '4' ? 32 : 64,
      sizeTBits: size === '4' ? 32 : 64,
      binaryIntegers: supported,
    };
  });
  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  /** Compare native callback-before-help results with validation under its reported ABI. */
  function compare(
    command: GitCommandName,
    values: readonly (string | null)[],
    accepted?: boolean,
  ) {
    const prefix = command === 'rev-list' ? ['--objects'] : [];
    const args = [
      ...command.split(' '),
      ...prefix,
      ...values.map((value) => (value === null ? '--no-filter' : `--filter=${value}`)),
      '-h',
    ];
    const native = spawnSync('git', ['-C', root, ...args], {
      env,
      encoding: 'utf8',
      timeout: 5000,
    });
    expect(native.error, JSON.stringify(args)).toBeUndefined();
    expect(native.signal, JSON.stringify(args)).toBeNull();
    expect(native.status).not.toBeNull();
    const diagnostic = native.stderr + native.stdout;
    const actual = (native.status === 0 || native.status === 129) && diagnostic.includes('usage:');
    if (accepted !== undefined) {
      expect(actual, `${args.join(' ')}\n${diagnostic}`).toBe(accepted);
    }
    if (!actual) {
      expect(native.status, diagnostic).toBe(128);
      expect(diagnostic).toContain('fatal:');
    }
    const build = () =>
      commandArguments(
        command,
        [...prefix.map((flag) => [flag]), ...tokens(values), ['-h']],
        true,
        abi,
      );
    if (actual) {
      expect(build, args.join(' ')).not.toThrow();
    } else {
      expect(build, args.join(' ')).toThrow(GitArgumentError);
    }
  }

  it('matches every byte and numeric boundary in the independent Git corpus', () => {
    for (const entry of byteCorpus.cases) {
      const build = () =>
        commandArguments('cat-file', [['--filter', entry.filter], ['-h']], true, {
          longBits: 64,
          sizeTBits: 64,
          unsignedChar: true,
        });
      if (entry.valid) {
        expect(build, entry.filter).not.toThrow();
      } else {
        expect(build, entry.filter).toThrow(GitArgumentError);
      }
    }
  });

  it.each(scopes)('matches the independent lexical corpus in %s', (command) => {
    if (!since(SCOPE_SINCE[command])) {
      return;
    }
    const maximum = (1n << BigInt(abi.longBits)) - 1n;
    compare(command, [`blob:limit=${maximum}`], true);
    compare(command, [`blob:limit=${maximum + 1n}`], false);
    for (const value of valid.filter((v) => since(VALUE_SINCE[v]))) {
      compare(command, [value], value === 'blob:limit=0b10' ? abi.binaryIntegers : true);
    }
    for (const value of invalid.filter((v) => since(VALUE_SINCE[v]))) {
      compare(command, [value], false);
    }
    if (autoFilter || (command !== 'clone' && command !== 'fetch')) {
      compare(command, ['auto'], command === 'clone' || command === 'fetch');
    }
    // A later overwrite or reset cannot rescue a callback failure.
    compare(command, ['BAD', null, 'blob:none'], false);
  });

  it.skipIf(!autoFilter).each(['clone', 'fetch'] as const)(
    'exhausts all filter/reset sequences of length up to four in %s',
    (command) => {
      const alphabet = ['blob:none', 'combine:blob:none+tree:1', 'auto', null];
      let frontier: (string | null)[][] = [[]];
      for (let depth = 0; depth < 4; depth++) {
        frontier = frontier.flatMap((prefix) => alphabet.map((value) => [...prefix, value]));
        for (const sequence of frontier) {
          compare(command, sequence);
        }
      }
      compare(command, ['blob:none', 'tree:1', null, 'auto'], false);
      compare(command, ['combine:blob:none', 'tree:1', null, 'auto'], true);
      compare(command, ['blob:none', null, 'tree:1', null, 'auto'], true);
    },
    30000,
  );
});
