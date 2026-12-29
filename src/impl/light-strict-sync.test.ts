/**
 * The lightweight option types are written by hand; the strict grammar is generated from Git.
 * This test keeps them in step.
 *
 * `test/support/light-option-samples.ts` holds one sample for every option key of the light
 * option types of the priority commands, and its `satisfies` checks fail `pnpm typecheck` when a
 * key is added without a sample. Here every sample is passed to the light API on a recording
 * adapter, and the argv it builds is checked against the generated strict grammar of the same
 * Git command (`commandArguments`), which applies Git's own option table and constraints:
 *
 * - the option must change the argv (a sample that changes nothing is an option the light API
 *   silently drops);
 * - the argv must be accepted by the strict grammar (an option the light API spells or combines
 *   differently from Git is reported);
 * - a key declared `?: never` must be refused before Git runs.
 *
 * Mismatches already known are listed in KNOWN_GAPS with the reason, so that a new mismatch fails
 * and a fixed one is noticed (a listed gap that no longer occurs also fails).
 */

import { describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import {
  ADD,
  BRANCH,
  BRANCH_COPY,
  BRANCH_CREATE,
  BRANCH_DELETE,
  BRANCH_RENAME,
  CLONE,
  COMMIT,
  DIFF,
  FETCH,
  FORBIDDEN,
  LOG,
  LOG_LINE_RANGE,
  LS_FILES,
  MERGE,
  PULL,
  PUSH,
  REBASE,
  RESET,
  RESTORE,
  SHOW,
  type Skip,
  STASH_APPLY,
  STASH_APPLY_WITH_LABELS,
  STASH_BRANCH,
  STASH_CREATE,
  STASH_PUSH,
  STASH_SHOW,
  STASH_STORE,
  STATUS,
  SWITCH,
  type WithOptions,
} from '../../test/support/light-option-samples.js';
import { commandArguments } from '../commands/build.js';
import { commandSpecs } from '../commands/catalogue.js';
import type { GitCommandName } from '../commands/types.js';
import type { RuntimeAdapters } from '../core/adapters.js';
import type { GitContext } from '../core/context.js';
import type { WorktreeRepo } from '../core/repo.js';
import { GitArgumentError } from '../core/types.js';
import { checkout } from '../functions/checkout.js';
import { createWorktreeRepo } from '../internal/repo-state.js';
import { CliRunner } from '../runner/cli-runner.js';

type Options = Record<string, unknown>;
type Case = {
  /** Light API method, for messages. */
  method: string;
  /** Generated strict command whose grammar the argv must satisfy. */
  command: GitCommandName;
  samples: Record<string, unknown>;
  /** Options every call needs (for example a commit message so no editor starts). */
  base?: Options;
  call: (target: { repo: WorktreeRepo; git: GitContext }, options: Options) => Promise<unknown>;
};

const CASES: Case[] = [
  {
    method: 'status',
    command: 'status',
    samples: STATUS,
    call: ({ repo }, o) => tg.status(repo, o),
  },
  { method: 'log', command: 'log', samples: LOG, call: ({ repo }, o) => tg.log(repo, o) },
  {
    method: 'logLineRange',
    command: 'log',
    samples: LOG_LINE_RANGE,
    call: ({ repo }, o) => tg.logLineRange(repo, '1,2:file.txt', o),
  },
  {
    method: 'lsFiles',
    command: 'ls-files',
    samples: LS_FILES,
    call: ({ repo }, o) => tg.lsFiles(repo, o as never),
  },
  {
    method: 'diff',
    command: 'diff',
    samples: DIFF,
    // Git accepts --merge-base only with a revision; every other option is checked without one.
    call: ({ repo }, o) =>
      tg.diff(repo, o.mergeBase !== undefined ? 'HEAD' : undefined, o as never),
  },
  {
    method: 'show',
    command: 'show',
    samples: SHOW,
    call: ({ repo }, o) => tg.show(repo, 'HEAD', o),
  },
  {
    method: 'add',
    command: 'add',
    samples: ADD,
    call: ({ repo }, o) =>
      o.pathspecFromFile === undefined
        ? tg.add(repo, 'file.txt', o as never)
        : tg.add(repo, [], o as never),
  },
  {
    method: 'commit',
    command: 'commit',
    samples: COMMIT,
    base: { message: 'message' },
    call: ({ repo }, o) => tg.commit(repo, o as never),
  },
  {
    method: 'switch',
    command: 'switch',
    samples: SWITCH,
    call: ({ repo }, o) => tg.switch(repo, 'topic', o),
  },
  {
    method: 'restore',
    command: 'restore',
    samples: RESTORE,
    call: ({ repo }, o) =>
      o.pathspecFromFile === undefined
        ? tg.restore(repo, 'file.txt', o as never)
        : tg.restore(repo, [], o as never),
  },
  {
    method: 'branchList',
    command: 'branch',
    samples: BRANCH,
    call: ({ repo }, o) => tg.branchList(repo, o),
  },
  {
    method: 'branchCreate',
    command: 'branch',
    samples: BRANCH_CREATE,
    call: ({ repo }, o) => tg.branchCreate(repo, 'topic', o),
  },
  {
    method: 'branchDelete',
    command: 'branch',
    samples: BRANCH_DELETE,
    call: ({ repo }, o) => tg.branchDelete(repo, 'topic', o),
  },
  {
    method: 'branchRename',
    command: 'branch',
    samples: BRANCH_RENAME,
    call: ({ repo }, o) => tg.branchRename(repo, 'topic', 'renamed', o),
  },
  {
    method: 'branchCopy',
    command: 'branch',
    samples: BRANCH_COPY,
    call: ({ repo }, o) => tg.branchCopy(repo, 'topic', 'copied', o),
  },
  {
    method: 'clone',
    command: 'clone',
    samples: CLONE,
    call: ({ git }, o) => tg.clone(git, 'https://example.com/repo.git', '/tmp/clone', o as never),
  },
  { method: 'fetch', command: 'fetch', samples: FETCH, call: ({ repo }, o) => tg.fetch(repo, o) },
  { method: 'pull', command: 'pull', samples: PULL, call: ({ repo }, o) => tg.pull(repo, o) },
  { method: 'push', command: 'push', samples: PUSH, call: ({ repo }, o) => tg.push(repo, o) },
  {
    method: 'merge',
    command: 'merge',
    samples: MERGE,
    call: ({ repo }, o) => tg.merge(repo, 'topic', o),
  },
  {
    method: 'rebase',
    command: 'rebase',
    samples: REBASE,
    call: ({ repo }, o) => tg.rebase(repo, o),
  },
  {
    method: 'reset',
    command: 'reset',
    samples: RESET,
    call: ({ repo }, o) =>
      o.pathspecFromFile === undefined
        ? tg.reset(repo, 'HEAD', o as never)
        : tg.reset(repo, undefined, o),
  },
  {
    method: 'stashPush',
    command: 'stash push',
    samples: STASH_PUSH,
    call: ({ repo }, o) => tg.stashPush(repo, o),
  },
  {
    method: 'stashApply',
    command: 'stash apply',
    samples: STASH_APPLY_WITH_LABELS,
    call: ({ repo }, o) => tg.stashApply(repo, o),
  },
  {
    method: 'stashShow',
    command: 'stash show',
    samples: STASH_SHOW,
    call: ({ repo }, o) => tg.stashShow(repo, o),
  },
  {
    method: 'stashBranch',
    command: 'stash branch',
    samples: STASH_BRANCH,
    call: ({ repo }, o) => tg.stashBranch(repo, 'topic', o),
  },
  {
    method: 'stashCreate',
    command: 'stash create',
    samples: STASH_CREATE,
    call: ({ repo }, o) => tg.stashCreate(repo, o),
  },
  {
    method: 'stashStore',
    command: 'stash store',
    samples: STASH_STORE,
    call: ({ repo }, o) => tg.stashStore(repo, 'abc123', o),
  },
  {
    method: 'stashPop',
    command: 'stash pop',
    samples: STASH_APPLY,
    call: ({ repo }, o) => tg.stashPop(repo, o),
  },
];

/** `method.key` → why the light API and the strict grammar differ today. */
const KNOWN_GAPS: Record<string, string> = {};

const REPO = '/repo';

/** Record every argv the light API spawns; Git itself never runs. */
function recordingAdapters(calls: string[][]): RuntimeAdapters {
  const result = { stdout: '', stderr: '', exitCode: 0, aborted: false };
  return {
    exec: {
      getCapabilities: () => ({
        canSpawnProcess: true,
        canReadEnv: true,
        canWriteTemp: true,
        supportsAbortSignal: true,
        supportsKillSignal: true,
        runtime: 'node' as const,
      }),
      spawn: async (options) => {
        calls.push([...options.argv]);
        return result;
      },
    },
    fs: {
      createTempFile: async () => '/tmp/type-git-sync/temp',
      tail: async () => undefined,
      deleteFile: async () => undefined,
      deleteDirectory: async () => undefined,
      exists: async () => true,
      writeFile: async () => undefined,
    },
  } as RuntimeAdapters;
}

/** Drop `git`, `-c key=value` pairs and the `-C <dir>` repository context. */
function gitArgs(argv: string[]): string[] {
  const args = argv.slice(1);
  while (args[0] === '-c' || args[0] === '-C' || args[0] === '--git-dir') {
    args.splice(0, 2);
  }
  return args;
}

type Spec = { argv: readonly string[]; options: Record<string, { value: string }> };

/** Turn argv words back into the structured arguments of the strict API. */
function structured(spec: Spec, words: string[]): unknown[] {
  const result: unknown[] = [];
  for (let i = 0; i < words.length; i++) {
    const word = words[i] as string;
    if (word === '--') {
      result.push(['--'], ...words.slice(i + 1).map((operand) => ({ operand })));
      break;
    }
    const equals = word.startsWith('--') ? word.indexOf('=') : -1;
    if (equals > 0) {
      result.push([word.slice(0, equals), word.slice(equals + 1)]);
      continue;
    }
    const short = /^-[^-]./.test(word) ? spec.options[word.slice(0, 2)] : undefined;
    if (!spec.options[word] && short && short.value !== 'flag' && short.value !== 'boolean') {
      // `-n1`, `-uall`: a short option with its value attached.
      result.push([word.slice(0, 2), word.slice(2)]);
      continue;
    }
    const option = spec.options[word];
    if (option) {
      const takesNext = option.value === 'string' || option.value === 'integer';
      if (takesNext && i + 1 < words.length) {
        result.push([word, words[++i]]);
      } else {
        result.push([word]);
      }
      continue;
    }
    // Unknown dash words are passed as options so that the grammar reports them.
    result.push(word.startsWith('-') && word !== '-' ? [word] : { operand: word });
  }
  return result;
}

function isSkip(sample: unknown): sample is Skip {
  return typeof sample === 'object' && sample !== null && 'skip' in sample;
}
function isWith(sample: unknown): sample is WithOptions {
  return typeof sample === 'object' && sample !== null && 'with' in sample && 'value' in sample;
}

async function argvFor(
  c: Case,
  options: Options,
): Promise<{ calls: string[][]; all: string[][]; error: unknown }> {
  const calls: string[][] = [];
  const adapters = recordingAdapters(calls);
  const runner = new CliRunner(adapters);
  const repo = createWorktreeRepo(runner, REPO);
  const git = { runtime: adapters };
  let error: unknown;
  try {
    await c.call({ repo, git }, { ...c.base, ...options });
  } catch (caught) {
    // Parsers reject the empty recorded output; the argv is what matters here.
    error = caught;
  }
  const words = commandSpecs()[c.command].argv as readonly string[];
  const matching = calls
    .map(gitArgs)
    .filter((args) => words.every((word, index) => args[index] === word))
    .map((args) => args.slice(words.length));
  return { calls: matching, all: calls, error };
}

async function problemsFor(c: Case): Promise<Map<string, string>> {
  const problems = new Map<string, string>();
  const spec = commandSpecs()[c.command] as unknown as Spec;
  const baselineFor = async (options: Options): Promise<string[]> =>
    (await argvFor(c, options)).calls.map((args) => args.join('\0'));
  const baseline = await baselineFor({});
  for (const [key, sample] of Object.entries(c.samples)) {
    if (isSkip(sample)) {
      continue;
    }
    const id = `${c.method}.${key}`;
    if (sample === FORBIDDEN) {
      const refusal = await argvFor(c, { [key]: true });
      // A `never` key must be refused before any Git process starts.
      if (!(refusal.error instanceof GitArgumentError) || refusal.all.length > 0) {
        problems.set(id, 'a key declared `never` was not refused');
      }
      continue;
    }
    const options = isWith(sample) ? { ...sample.with, [key]: sample.value } : { [key]: sample };
    // A sample that needs other options is compared with those options alone, so the key itself
    // must change the argv.
    const before = isWith(sample) ? await baselineFor(sample.with) : baseline;
    const { calls, error } = await argvFor(c, options);
    const changed = calls.filter((args) => !before.includes(args.join('\0')));
    if (changed.length === 0) {
      const refused = error instanceof GitArgumentError ? ` (refused: ${error.message})` : '';
      problems.set(id, `the option changed no \`git ${spec.argv.join(' ')}\` argv${refused}`);
      continue;
    }
    for (const args of changed) {
      try {
        commandArguments(c.command, structured(spec, args), true);
      } catch (rejection) {
        problems.set(id, `${JSON.stringify(args)}: ${(rejection as Error).message}`);
      }
    }
  }
  return problems;
}

describe('light option types stay in step with the strict grammar', () => {
  it.each(CASES.map((c) => [c.method, c] as const))('%s', async (_method, c) => {
    const problems = await problemsFor(c);
    if (process.env.SYNC_DUMP) {
      console.log('SYNC', JSON.stringify(Object.fromEntries(problems)));
    }
    const unexpected = [...problems].filter(([id]) => KNOWN_GAPS[id] === undefined);
    const fixed = Object.keys(KNOWN_GAPS).filter(
      (id) => id.startsWith(`${c.method}.`) && !problems.has(id),
    );
    expect(Object.fromEntries(unexpected)).toEqual({});
    expect(fixed).toEqual([]);
  });
});

/**
 * `'no'` values: options whose default Git's configuration can turn on take `'no'` for their
 * `--no-` form, and `progress: false` passes `--no-progress`. Each must build a `--no-` word that
 * the strict grammar accepts.
 */
const NO_VALUES: Record<string, Record<string, unknown>> = {
  status: { showStash: 'no' },
  show: { useMailmap: 'no' },
  add: { ignoreErrors: 'no' },
  commit: { verbose: 'no', gpgSign: 'no' },
  switch: {
    track: { with: { create: true }, value: 'no' },
    recurseSubmodules: 'no',
    progress: false,
  },
  restore: { progress: false },
  clone: { progress: false, local: 'no' },
  branchCreate: { track: 'no' },
  fetch: { prune: 'no', pruneTags: 'no', writeCommitGraph: 'no', progress: false },
  pull: {
    rebase: 'no',
    prune: 'no',
    autostash: 'no',
    verifySignatures: 'no',
    log: 'no',
    gpgSign: 'no',
    progress: false,
  },
  push: { followTags: 'no', forceIfIncludes: 'no', signed: 'no', progress: false },
  merge: { autostash: 'no', verifySignatures: 'no', log: 'no', gpgSign: 'no', progress: false },
  rebase: { rebaseMerges: 'no', gpgSign: 'no' },
  reset: { recurseSubmodules: 'no' },
  cherryPick: { gpgSign: 'no' },
  revert: { gpgSign: 'no' },
  checkout: {
    track: { with: { createBranch: true, startPoint: 'main' }, value: 'no' },
    progress: false,
  },
  worktreeAdd: { track: { with: { branch: 'tracked', commitish: 'main' }, value: 'no' } },
};

/** Commands whose only light/strict check here is their `'no'` values. */
const NO_VALUE_CASES: Case[] = [
  {
    method: 'cherryPick',
    command: 'cherry-pick',
    samples: {},
    call: ({ repo }, o) => tg.cherryPick(repo, 'topic', o),
  },
  {
    method: 'revert',
    command: 'revert',
    samples: {},
    call: ({ repo }, o) => tg.revert(repo, 'HEAD', o),
  },
  {
    method: 'checkout',
    command: 'checkout',
    samples: {},
    call: ({ repo }, o) => checkout(repo, 'new-branch', o),
  },
  {
    method: 'worktreeAdd',
    command: 'worktree add',
    samples: {},
    call: ({ repo }, o) => tg.worktreeAdd(repo, '../light-strict-worktree', o),
  },
];

describe("an option's 'no' value builds a --no- form the strict grammar accepts", () => {
  it.each(Object.entries(NO_VALUES))('%s', async (method, samples) => {
    const c = [...CASES, ...NO_VALUE_CASES].find((candidate) => candidate.method === method);
    if (c === undefined) {
      throw new Error(`no case for ${method}`);
    }
    expect(Object.fromEntries(await problemsFor({ ...c, samples }))).toEqual({});
    for (const [key, sample] of Object.entries(samples)) {
      const base = isWith(sample) ? sample.with : {};
      const options = { ...base, [key]: isWith(sample) ? sample.value : sample };
      // The 'no' value must add a --no- word that the call without the option lacks (show, for
      // example, always passes --no-color).
      const without = new Set((await argvFor(c, base)).calls.flat());
      const words = (await argvFor(c, options)).calls.flat();
      expect(
        words.filter((word) => word.startsWith('--no-') && !without.has(word)),
        `${method}.${key}`,
      ).not.toEqual([]);
    }
  });
});

/**
 * Every option key given as `undefined` builds the same commands, and fails the same way, as the
 * key left out: the option types accept an explicit `undefined` (`?: T | undefined`) for callers
 * that use `exactOptionalPropertyTypes`.
 */
describe('an option given as undefined is an option not given', () => {
  const describeRun = (run: { all: string[][]; error: unknown }): unknown => ({
    calls: run.all,
    error: run.error === undefined ? undefined : String(run.error),
  });
  it.each(CASES.map((c) => [c.method, c] as const))('%s', async (_method, c) => {
    const differences: string[] = [];
    for (const [key, sample] of Object.entries(c.samples)) {
      const extra = isWith(sample) ? sample.with : {};
      // A key the base options set is left out of the base for both calls.
      const { [key]: _omitted, ...base } = c.base ?? {};
      const withoutKey = { ...c, base };
      const absent = describeRun(await argvFor(withoutKey, extra));
      const undefinedValue = describeRun(await argvFor(withoutKey, { ...extra, [key]: undefined }));
      if (JSON.stringify(absent) !== JSON.stringify(undefinedValue)) {
        differences.push(`${c.method}.${key}`);
      }
    }
    expect(differences).toEqual([]);
  });
});

describe('the sync check itself', () => {
  it('reports an option Git does not know, a dropped option and an unrefused never key', async () => {
    const problems = await problemsFor({
      method: 'fake',
      command: 'status',
      samples: { misspelled: true, dropped: true, forbidden: FORBIDDEN, late: FORBIDDEN },
      call: async ({ repo }, o) => {
        if (o.late) {
          // Refused only after Git already ran.
          await tg.raw(repo, ['status']);
          throw new GitArgumentError('late refusal');
        }
        return o.misspelled ? tg.raw(repo, ['status', '--porcelain=v3']) : tg.raw(repo, ['status']);
      },
    });
    expect([...problems.keys()].sort()).toEqual([
      'fake.dropped',
      'fake.forbidden',
      'fake.late',
      'fake.misspelled',
    ]);
    expect(problems.get('fake.misspelled')).toMatch(/porcelain/);
  });
});
