/**
 * Every public function whose options take the common execution options (`ExecOpts`: `env`,
 * `signal`, ...) hands them to each Git process it starts.
 *
 * The functions are listed twice, so that a new function cannot be left out unnoticed:
 * - `CALLS` must have one entry per exported function that accepts `env` (a type error otherwise),
 *   and `NO_EXEC_OPTS` must list exactly the exported functions that do not (a type error when a
 *   function there gains `ExecOpts`, a test failure when an export is in neither list).
 * - Each call runs on a recording runtime, and every spawn it makes must carry the call's `env`
 *   and a signal that aborts with the call's signal.
 */

import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import { createNodeAdapters } from '../adapters/node/index.js';
import type { RuntimeAdapters, SpawnOptions, StreamHandler } from '../core/adapters.js';
import type { GitContext } from '../core/context.js';
import type { WorktreeRepo } from '../core/repo.js';
import type { ExecOpts } from '../core/types.js';
import { createWorktreeRepo } from '../internal/repo-state.js';
import { CliRunner } from '../runner/cli-runner.js';
import * as strict from '../strict/index.js';

type Api = typeof tg & { command: typeof strict.command };
const api: Api = { ...tg, command: strict.command };

/**
 * `true` when some parameter of `F` (the last signature of an overloaded function) is an object
 * type that names `env` and `signal`, as `ExecOpts` does; a record with any key does not count.
 */
type HasEnv<T> = T extends object
  ? string extends keyof T
    ? never
    : 'env' extends keyof T
      ? 'signal' extends keyof T
        ? true
        : never
      : never
  : never;
type AcceptsExec<F> = F extends (...args: infer P) => unknown
  ? true extends HasEnv<NonNullable<P[number]>>
    ? true
    : false
  : false;
// Constructors and classes are not command functions.
type FunctionNames = {
  [K in keyof Api]: Api[K] extends abstract new (
    ...args: never[]
  ) => unknown
    ? never
    : Api[K] extends (...args: never[]) => unknown
      ? K
      : never;
}[keyof Api];
type ExecNames = {
  [K in FunctionNames]: AcceptsExec<Api[K]> extends true ? K : never;
}[FunctionNames];
type OtherNames = Exclude<FunctionNames, ExecNames>;

type Target = {
  repo: WorktreeRepo;
  ctx: GitContext;
  o: ExecOpts;
  p: (name: string) => string;
  /** Forgets the processes recorded so far. */
  reset: () => void;
};
type Call = (t: Target) => Promise<unknown>;

const OID = 'a'.repeat(40);

/** One call per function that accepts ExecOpts, with inputs that pass type-git's own checks. */
const CALLS: { [K in ExecNames]: Call } = {
  add: ({ repo, o }) => tg.add(repo, ['a'], o),
  blame: ({ repo, o }) => tg.blame(repo, 'a', o),
  branchCopy: ({ repo, o }) => tg.branchCopy(repo, 'a', 'b', o),
  branchCreate: ({ repo, o }) => tg.branchCreate(repo, 'b', o),
  branchCurrent: ({ repo, o }) => tg.branchCurrent(repo, o),
  branchDelete: ({ repo, o }) => tg.branchDelete(repo, 'b', o),
  branchDeleteEx: ({ repo, o }) => tg.branchDeleteEx(repo, 'b', o),
  branchList: ({ repo, o }) => tg.branchList(repo, o),
  branchRename: ({ repo, o }) => tg.branchRename(repo, 'a', 'b', o),
  branchSetUpstream: ({ repo, o }) => tg.branchSetUpstream(repo, 'a', 'origin/a', o),
  branchUnsetUpstream: ({ repo, o }) => tg.branchUnsetUpstream(repo, 'a', o),
  checkIgnore: ({ repo, o }) => tg.checkIgnore(repo, ['a'], o),
  checkVersion: ({ ctx, o }) => tg.checkVersion(ctx, o),
  checkout: ({ repo, o }) => tg.checkout(repo, 'main', o),
  cherry: ({ repo, o }) => tg.cherry(repo, 'main', o),
  cherryPick: ({ repo, o }) => tg.cherryPick(repo, 'main', o),
  clean: ({ repo, o }) => tg.clean(repo, { ...o, force: true }),
  clone: ({ ctx, o, p }) => tg.clone(ctx, p('origin.git'), p('clone'), o),
  command: ({ repo, o }) => strict.command(repo, 'status', [], o),
  commit: ({ repo, o }) => tg.commit(repo, { ...o, message: 'm' }),
  commitEx: ({ repo, o }) => tg.commitEx(repo, { ...o, message: 'm' }),
  commitDryRun: ({ repo, o }) => tg.commitDryRun(repo, o),
  configAdd: ({ repo, o }) => tg.configAdd(repo, 'user.name', 'n', o),
  configGet: ({ repo, o }) => tg.configGet(repo, 'user.name', o),
  configGetAll: ({ repo, o }) => tg.configGetAll(repo, 'user.name', o),
  configGetRaw: ({ repo, o }) => tg.configGetRaw(repo, 'x.y', o),
  configList: ({ repo, o }) => tg.configList(repo, o),
  configRemoveSection: ({ repo, o }) => tg.configRemoveSection(repo, 'x', o),
  configRenameSection: ({ repo, o }) => tg.configRenameSection(repo, 'x', 'y', o),
  configSet: ({ repo, o }) => tg.configSet(repo, 'user.name', 'n', o),
  configSetRaw: ({ repo, o }) => tg.configSetRaw(repo, 'x.y', 'v', o),
  configUnset: ({ repo, o }) => tg.configUnset(repo, 'user.name', o),
  configUnsetRaw: ({ repo, o }) => tg.configUnsetRaw(repo, 'x.y', o),
  describe: ({ repo, o }) => tg.describe(repo, undefined, o),
  diff: ({ repo, o }) => tg.diff(repo, undefined, o),
  diffEx: ({ repo, o }) => tg.diffEx(repo, undefined, o),
  diffNoIndex: ({ ctx, o, p }) => tg.diffNoIndex(ctx, p('repo/a'), p('repo/a.txt'), o),
  fetch: ({ repo, o }) => tg.fetch(repo, o),
  globalConfigAdd: ({ ctx, o }) => tg.globalConfigAdd(ctx, 'user.name', 'n', o),
  globalConfigGet: ({ ctx, o }) => tg.globalConfigGet(ctx, 'user.name', o),
  globalConfigGetAll: ({ ctx, o }) => tg.globalConfigGetAll(ctx, 'user.name', o),
  globalConfigGetRaw: ({ ctx, o }) => tg.globalConfigGetRaw(ctx, 'x.y', o),
  globalConfigList: ({ ctx, o }) => tg.globalConfigList(ctx, o),
  globalConfigSet: ({ ctx, o }) => tg.globalConfigSet(ctx, 'user.name', 'n', o),
  globalConfigSetRaw: ({ ctx, o }) => tg.globalConfigSetRaw(ctx, 'x.y', 'v', o),
  globalConfigUnset: ({ ctx, o }) => tg.globalConfigUnset(ctx, 'user.name', o),
  globalConfigUnsetRaw: ({ ctx, o }) => tg.globalConfigUnsetRaw(ctx, 'x.y', o),
  globalLfsInstall: ({ ctx, o }) => tg.globalLfsInstall(ctx, o),
  globalLfsUninstall: ({ ctx, o }) => tg.globalLfsUninstall(ctx, o),
  grep: ({ repo, o }) => tg.grep(repo, 'x', o),
  grepFiles: ({ repo, o }) => tg.grepFiles(repo, 'x', o),
  hasDiff: ({ repo, o }) => tg.hasDiff(repo, undefined, o),
  init: ({ ctx, o, p }) => tg.init(ctx, p('init'), o),
  isAncestor: ({ repo, o }) => tg.isAncestor(repo, 'main', 'HEAD', o),
  lfsCheckout: ({ repo, o }) => tg.lfsCheckout(repo, undefined, o),
  lfsEnv: ({ repo, o }) => tg.lfsEnv(repo, o),
  lfsFetch: ({ repo, o }) => tg.lfsFetch(repo, o),
  lfsInstall: ({ repo, o }) => tg.lfsInstall(repo, o),
  lfsLock: ({ repo, o }) => tg.lfsLock(repo, 'a.bin', o),
  lfsLocks: ({ repo, o }) => tg.lfsLocks(repo, o),
  lfsLsFiles: ({ repo, o }) => tg.lfsLsFiles(repo, o),
  lfsMigrateExport: ({ repo, o }) => tg.lfsMigrateExport(repo, { ...o, include: '*.bin' }),
  lfsMigrateImport: ({ repo, o }) => tg.lfsMigrateImport(repo, { ...o, include: '*.bin' }),
  lfsMigrateInfo: ({ repo, o }) => tg.lfsMigrateInfo(repo, o),
  lfsPreDownload: ({ repo, o }) => tg.lfsPreDownload(repo, { ...o, ref: 'main' }),
  lfsPreUpload: ({ repo, o }) => tg.lfsPreUpload(repo, o),
  lfsPreDownloadEx: ({ repo, o }) => tg.lfsPreDownloadEx(repo, { ...o, ref: 'main' }),
  lfsPreUploadEx: ({ repo, o }) => tg.lfsPreUploadEx(repo, o),
  lfsPrune: ({ repo, o }) => tg.lfsPrune(repo, o),
  lfsPull: ({ repo, o }) => tg.lfsPull(repo, o),
  lfsPush: ({ repo, o }) => tg.lfsPush(repo, { ...o, remote: 'origin', ref: 'main' }),
  lfsStatus: ({ repo, o }) => tg.lfsStatus(repo, o),
  lfsTrack: ({ repo, o }) => tg.lfsTrack(repo, '*.bin', o),
  lfsTrackList: ({ repo, o }) => tg.lfsTrackList(repo, o),
  lfsUninstall: ({ repo, o }) => tg.lfsUninstall(repo, o),
  lfsUnlock: ({ repo, o }) => tg.lfsUnlock(repo, 'a.bin', o),
  lfsUntrack: ({ repo, o }) => tg.lfsUntrack(repo, '*.bin', o),
  lfsVersion: ({ repo, o }) => tg.lfsVersion(repo, o),
  log: ({ repo, o }) => tg.log(repo, o),
  logFiles: ({ repo, o }) => tg.logFiles(repo, o),
  logLineRange: ({ repo, o }) => tg.logLineRange(repo, '1,1:a', o),
  lsFiles: ({ repo, o }) => tg.lsFiles(repo, o),
  lsRemote: ({ repo, o }) => tg.lsRemote(repo, 'origin', o),
  lsTree: ({ repo, o }) => tg.lsTree(repo, 'HEAD', o),
  merge: ({ repo, o }) => tg.merge(repo, 'main', o),
  mergeBase: ({ repo, o }) => tg.mergeBase(repo, ['main', 'HEAD'], o),
  mergeBaseForkPoint: ({ repo, o }) => tg.mergeBaseForkPoint(repo, 'main', undefined, o),
  mergeBaseIndependent: ({ repo, o }) => tg.mergeBaseIndependent(repo, ['main'], o),
  mergeBaseOctopus: ({ repo, o }) => tg.mergeBaseOctopus(repo, ['main'], o),
  mergeEx: ({ repo, o }) => tg.mergeEx(repo, 'main', o),
  mv: ({ repo, o }) => tg.mv(repo, 'a', 'b', o),
  nameRev: ({ repo, o }) => tg.nameRev(repo, 'HEAD', o),
  // `env` stays with the handle; `signal` applies only while opening (open-signal.test.ts).
  openAnyRepo: ({ ctx, o, p }) => tg.openAnyRepo(ctx, p('repo'), { env: o.env, signal: o.signal }),
  openBareRepo: ({ ctx, o, p }) =>
    tg.openBareRepo(ctx, p('origin.git'), { env: o.env, signal: o.signal }),
  openRepo: ({ ctx, o, p }) => tg.openRepo(ctx, p('repo'), { env: o.env, signal: o.signal }),
  openAnyRepoEx: ({ ctx, o, p }) =>
    tg.openAnyRepoEx(ctx, p('repo'), { env: o.env, signal: o.signal }),
  openUntrustedAnyRepo: ({ ctx, o, p }) =>
    tg.openUntrustedAnyRepo(ctx, p('repo'), { env: o.env, signal: o.signal }),
  openUntrustedBareRepo: ({ ctx, o, p }) =>
    tg.openUntrustedBareRepo(ctx, p('origin.git'), { env: o.env, signal: o.signal }),
  openUntrustedRepo: ({ ctx, o, p }) =>
    tg.openUntrustedRepo(ctx, p('repo'), { env: o.env, signal: o.signal }),
  pull: ({ repo, o }) => tg.pull(repo, o),
  push: ({ repo, o }) => tg.push(repo, o),
  raw: ({ repo, o }) => tg.raw(repo, ['status'], o),
  rebase: ({ repo, o }) => tg.rebase(repo, { ...o, upstream: 'main' }),
  refExists: ({ repo, o }) => tg.refExists(repo, 'refs/heads/main', o),
  remoteAdd: ({ repo, o, p }) => tg.remoteAdd(repo, 'r', p('origin.git'), o),
  remoteGetUrl: ({ repo, o }) => tg.remoteGetUrl(repo, 'origin', o),
  remoteList: ({ repo, o }) => tg.remoteList(repo, o),
  remotePrune: ({ repo, o }) => tg.remotePrune(repo, 'origin', o),
  remoteRemove: ({ repo, o }) => tg.remoteRemove(repo, 'origin', o),
  remoteRename: ({ repo, o }) => tg.remoteRename(repo, 'origin', 'r', o),
  remoteSetBranches: ({ repo, o }) => tg.remoteSetBranches(repo, 'origin', ['main'], o),
  remoteSetHead: ({ repo, o }) => tg.remoteSetHead(repo, 'origin', 'main', o),
  remoteSetUrl: ({ repo, o, p }) => tg.remoteSetUrl(repo, 'origin', p('origin.git'), o),
  remoteShow: ({ repo, o }) => tg.remoteShow(repo, 'origin', o),
  remoteUpdate: ({ repo, o }) => tg.remoteUpdate(repo, undefined, o),
  reset: ({ repo, o }) => tg.reset(repo, 'HEAD', o),
  restore: ({ repo, o }) => tg.restore(repo, ['a'], o),
  revListCount: ({ repo, o }) => tg.revListCount(repo, 'HEAD', o),
  revParse: ({ repo, o }) => tg.revParse(repo, 'HEAD', o),
  revert: ({ repo, o }) => tg.revert(repo, 'HEAD', o),
  rm: ({ repo, o }) => tg.rm(repo, ['a'], o),
  shortlog: ({ repo, o }) => tg.shortlog(repo, o),
  show: ({ repo, o }) => tg.show(repo, 'HEAD', o),
  showRef: ({ repo, o }) => tg.showRef(repo, o),
  stashApply: ({ repo, o }) => tg.stashApply(repo, o),
  stashBranch: ({ repo, o }) => tg.stashBranch(repo, 'b', o),
  stashClear: ({ repo, o }) => tg.stashClear(repo, o),
  stashCreate: ({ repo, o }) => tg.stashCreate(repo, o),
  stashDrop: ({ repo, o }) => tg.stashDrop(repo, undefined, o),
  stashList: ({ repo, o }) => tg.stashList(repo, o),
  stashPop: ({ repo, o }) => tg.stashPop(repo, o),
  stashPush: ({ repo, o }) => tg.stashPush(repo, o),
  stashShow: ({ repo, o }) => tg.stashShow(repo, o),
  stashStore: ({ repo, o }) => tg.stashStore(repo, OID, o),
  status: ({ repo, o }) => tg.status(repo, o),
  submoduleAbsorbGitDirs: ({ repo, o }) => tg.submoduleAbsorbGitDirs(repo, o),
  submoduleAdd: ({ repo, o, p }) => tg.submoduleAdd(repo, p('origin.git'), 's2', o),
  submoduleDeinit: ({ repo, o }) => tg.submoduleDeinit(repo, 's', o),
  submoduleForeach: ({ repo, o }) => tg.submoduleForeach(repo, 'true', o),
  submoduleInit: ({ repo, o }) => tg.submoduleInit(repo, undefined, o),
  submoduleList: ({ repo, o }) => tg.submoduleList(repo, o),
  submoduleSetBranch: ({ repo, o }) => tg.submoduleSetBranch(repo, 's', 'main', o),
  submoduleSetUrl: ({ repo, o, p }) => tg.submoduleSetUrl(repo, 's', p('origin.git'), o),
  submoduleStatus: ({ repo, o }) => tg.submoduleStatus(repo, undefined, o),
  submoduleSummary: ({ repo, o }) => tg.submoduleSummary(repo, o),
  submoduleSync: ({ repo, o }) => tg.submoduleSync(repo, undefined, o),
  submoduleUpdate: ({ repo, o }) => tg.submoduleUpdate(repo, o),
  switch: ({ repo, o }) => tg.switch(repo, 'main', o),
  symbolicRef: ({ repo, o }) => tg.symbolicRef(repo, 'HEAD', undefined, o),
  symbolicRefDelete: ({ repo, o }) => tg.symbolicRefDelete(repo, 'refs/heads/x', o),
  tagCreate: ({ repo, o }) => tg.tagCreate(repo, 'v1', o),
  tagDelete: ({ repo, o }) => tg.tagDelete(repo, 'v1', o),
  tagList: ({ repo, o }) => tg.tagList(repo, o),
  tagShow: ({ repo, o }) => tg.tagShow(repo, 'v1', o),
  version: ({ ctx, o }) => tg.version(ctx, o),
  worktreeAdd: ({ repo, o, p }) => tg.worktreeAdd(repo, p('wt-new'), { ...o, detach: true }),
  worktreeList: ({ repo, o }) => tg.worktreeList(repo, o),
  worktreeLock: ({ repo, o, p }) => tg.worktreeLock(repo, p('wt'), o),
  worktreeMove: ({ repo, o, p }) => tg.worktreeMove(repo, p('wt'), p('wt2'), o),
  worktreePrune: ({ repo, o }) => tg.worktreePrune(repo, o),
  worktreeRemove: ({ repo, o, p }) => tg.worktreeRemove(repo, p('wt'), o),
  worktreeRepair: ({ repo, o }) => tg.worktreeRepair(repo, undefined, o),
  worktreeUnlock: ({ repo, o, p }) => tg.worktreeUnlock(repo, p('wt'), o),
};

/** The exported functions that take no ExecOpts: helpers, parsers and plain-value checks. */
const NO_EXEC_OPTS = [
  'cloneConfigArgs',
  'detectErrorCategory',
  'isBare',
  'isCloneConfigKey',
  'isNonEmpty',
  'isWorktree',
  'nonEmpty',
  'parseGitLog',
  'parseGitProgress',
  'parseJson',
  'parseKeyValue',
  'parseLfsProgress',
  'parseLines',
  'parseLsRemote',
  'parseLsTree',
  'parsePorcelainV2',
  'parseRecords',
  'parseWorktreeList',
  'resolveInheritedEnv',
  'setLfsMode',
] as const satisfies readonly OtherNames[];

// Every name that does not take ExecOpts is listed (a type error otherwise).
const AllOthers: Exclude<OtherNames, (typeof NO_EXEC_OPTS)[number]> extends never
  ? true
  : Exclude<OtherNames, (typeof NO_EXEC_OPTS)[number]> = true;
void AllOthers;

/**
 * Other forms of the functions above (control operations, query forms, fallbacks), which build
 * their own argv and so can drop an option the main form passes.
 */
const VARIANTS: Record<string, Call> = {
  'merge upstream': ({ repo, o }) => tg.merge(repo, o),
  'mergeEx upstream': ({ repo, o }) => tg.mergeEx(repo, o),
  'merge abort': ({ repo, o }) => tg.merge(repo, { ...o, abort: true }),
  'merge continue': ({ repo, o }) => tg.merge(repo, { ...o, continue: true }),
  'merge quit': ({ repo, o }) => tg.merge(repo, { ...o, quit: true }),
  'rebase abort': ({ repo, o }) => tg.rebase(repo, { ...o, abort: true }),
  'rebase continue': ({ repo, o }) => tg.rebase(repo, { ...o, continue: true }),
  'rebase skip': ({ repo, o }) => tg.rebase(repo, { ...o, skip: true }),
  'rebase quit': ({ repo, o }) => tg.rebase(repo, { ...o, quit: true }),
  'revParse quiet ref': ({ repo, o }) =>
    tg.revParse(repo, 'HEAD', { ...o, verify: true, quiet: true }),
  'revParse path query': ({ repo, o }) => tg.revParse(repo, { ...o, gitDir: true }),
  'revParse boolean query': ({ repo, o }) => tg.revParse(repo, { ...o, isInsideWorkTree: true }),
  'symbolicRef write': ({ repo, o }) => tg.symbolicRef(repo, 'HEAD', 'refs/heads/main', o),
  'remoteGetUrl allowMissing': ({ repo, o }) =>
    tg.remoteGetUrl(repo, 'missing', { ...o, allowMissing: true }),
  'commitEx allowEmpty': ({ repo, o }) =>
    tg.commitEx(repo, { ...o, message: 'm', allowEmpty: true }),
  'init initialBranch': ({ ctx, o, p }) =>
    tg.init(ctx, p('init'), { ...o, initialBranch: 'trunk' }),
  // Only the objects missing locally are fetched, with a Git LFS that reports progress.
  'lfsPreDownload missing objects': async ({ repo, o, p }) => {
    await rm(p('repo/.git/lfs/objects'), { recursive: true, force: true });
    return tg.lfsPreDownload(repo, { ...o, ref: 'main' });
  },
  // Opening the bare repository starts its own Git; only the deletion's processes are checked.
  'branchDelete bare': async ({ ctx, o, p, reset }) => {
    const bare = await tg.openBareRepo(ctx, p('origin.git'));
    reset();
    return tg.branchDelete(bare, 'a', o);
  },
  'branchDeleteEx bare': async ({ ctx, o, p, reset }) => {
    const bare = await tg.openBareRepo(ctx, p('origin.git'));
    reset();
    return tg.branchDeleteEx(bare, 'a', o);
  },
};

/**
 * The calls that start more than one Git process, with the runtime that gets them there: `real`
 * runs Git on the fixture repository, `old` answers like Git before 2.28 and Git LFS before 3.2.
 * Each must reach a second process, so the later processes are checked too.
 */
const MULTI: Record<string, 'real' | 'old'> = {
  diffEx: 'real',
  mergeEx: 'real',
  lfsPreDownload: 'real',
  lfsPreUpload: 'real',
  lfsPreDownloadEx: 'real',
  lfsPreUploadEx: 'real',
  'commitEx allowEmpty': 'real',
  'branchDeleteEx bare': 'real',
  'init initialBranch': 'old',
  lfsLsFiles: 'old',
  lfsTrackList: 'old',
  'remoteGetUrl allowMissing': 'old',
};

/**
 * The calls whose Git or Git LFS reports progress, with the callbacks each must call. Every
 * function but the open functions (which take `env` and `signal` only) takes `onProgress` and
 * `onLfsProgress` with the other common options, but the others
 * start no Git that reports any. Git LFS reports none while it smudges files in a checkout.
 */
const REPORTS_PROGRESS: Record<string, readonly Callback[]> = {
  clone: ['onProgress', 'onLfsProgress'],
  fetch: ['onProgress'],
  pull: ['onProgress', 'onLfsProgress'],
  push: ['onProgress', 'onLfsProgress'],
  restore: ['onProgress', 'onLfsProgress'],
  switch: ['onProgress', 'onLfsProgress'],
  checkout: ['onProgress', 'onLfsProgress'],
  merge: ['onProgress', 'onLfsProgress'],
  mergeEx: ['onProgress', 'onLfsProgress'],
  submoduleAdd: ['onProgress'],
  submoduleUpdate: ['onProgress'],
  worktreeAdd: ['onProgress'],
  lfsCheckout: ['onProgress', 'onLfsProgress'],
  lfsFetch: ['onProgress', 'onLfsProgress'],
  lfsPull: ['onProgress', 'onLfsProgress'],
  lfsPush: ['onProgress', 'onLfsProgress'],
  lfsPreUpload: ['onProgress', 'onLfsProgress'],
  lfsPreUploadEx: ['onProgress', 'onLfsProgress'],
  'lfsPreDownload missing objects': ['onProgress', 'onLfsProgress'],
  lfsMigrateExport: ['onProgress'],
  lfsMigrateImport: ['onProgress'],
  lfsPrune: ['onProgress'],
};

/** Of those, the ones whose Git reports progress to a pipe only with `--progress`. */
const ASKS_FOR_PROGRESS = new Set([
  'clone',
  'fetch',
  'pull',
  'push',
  'restore',
  'switch',
  'checkout',
  'merge',
  'mergeEx',
  'submoduleAdd',
  'submoduleUpdate',
]);

/**
 * Answers of Git before 2.28 (no --initial-branch), Git before 2.30 (`remote get-url` exits 128 for
 * a missing remote) and Git LFS before 3.2 (no --json).
 */
function oldAnswer(argv: string[]): { exitCode: number; stderr: string } | undefined {
  if (argv.includes('--initial-branch')) {
    return { exitCode: 129, stderr: "error: unknown option `initial-branch'\n" };
  }
  if (argv.includes('get-url')) {
    return { exitCode: 128, stderr: "fatal: No such remote 'missing'\n" };
  }
  if (argv.includes('lfs') && argv.includes('--json')) {
    return { exitCode: 1, stderr: 'Error: unknown flag: --json\n' };
  }
  return undefined;
}

/** Classes exported next to the functions; they are not commands. */
const CLASSES = new Set(['CliRunner', 'GitArgumentError', 'GitError']);

type Spawned = {
  argv: string[];
  env: Record<string, string> | undefined;
  signal: AbortSignal | undefined;
};

const PROGRESS_LINES = [
  'Receiving objects:  50% (1/2)\r',
  'Downloading LFS objects:  50% (1/2), 1.5 MB | 500 KB/s\r',
];

/**
 * A runtime that records each spawn. Without `real` it answers every spawn with empty output
 * (and `git version` with a version), feeding a Git and a Git LFS progress line to a stderr
 * handler when there is one; with `real` it records and then runs Git.
 */
/** Feeds the progress lines to a stderr handler, which the runner passes when it wants progress. */
function feedProgress(handlers?: Pick<StreamHandler, 'onStderr'>): void {
  for (const line of PROGRESS_LINES) {
    handlers?.onStderr?.(line);
  }
}

function recording(
  spawned: Spawned[],
  real?: RuntimeAdapters,
  answer?: typeof oldAnswer,
): RuntimeAdapters {
  const record = (options: SpawnOptions): void => {
    spawned.push({ argv: [...options.argv], env: options.env, signal: options.signal });
  };
  if (real) {
    const exec = real.exec;
    return {
      ...real,
      exec: {
        ...exec,
        getCapabilities: () => exec.getCapabilities(),
        spawn: (options: SpawnOptions, handlers?: StreamHandler) => {
          record(options);
          feedProgress(handlers);
          return exec.spawn(options, handlers);
        },
        ...(exec.spawnBytes && {
          spawnBytes: (options: SpawnOptions, handlers?: Pick<StreamHandler, 'onStderr'>) => {
            record(options);
            feedProgress(handlers);
            // biome-ignore lint/style/noNonNullAssertion: checked by the spread condition
            return exec.spawnBytes!(options, handlers);
          },
        }),
        ...(exec.spawnStreaming && {
          spawnStreaming: (options: SpawnOptions) => {
            record(options);
            // biome-ignore lint/style/noNonNullAssertion: checked by the spread condition
            return exec.spawnStreaming!(options);
          },
        }),
      },
    } as RuntimeAdapters;
  }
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
      spawn: async (options: SpawnOptions, handlers?: StreamHandler) => {
        record(options);
        feedProgress(handlers);
        const answered = answer?.(options.argv);
        if (answered) {
          return { stdout: '', ...answered, aborted: false };
        }
        // `git version` must parse for the calls that read it, and opening a bare repository needs
        // `true`; other output may be refused.
        const stdout = options.argv.includes('version')
          ? 'git version 2.56.1\n'
          : options.argv.includes('--is-bare-repository')
            ? 'true\n'
            : '';
        return { stdout, stderr: '', exitCode: 0, aborted: false };
      },
    },
    fs: {
      createTempFile: async () => '/tmp/type-git-exec-opts/temp',
      tail: async () => undefined,
      deleteFile: async () => undefined,
      deleteDirectory: async () => undefined,
      exists: async () => true,
      writeFile: async () => undefined,
      readFile: async () => '',
    },
  } as RuntimeAdapters;
}

function expectReached(name: string, spawned: Spawned[], controller: AbortController): void {
  expect(spawned.length, 'no Git process was started').toBeGreaterThan(0);
  for (const spawn of spawned) {
    expect(spawn.env?.TYPE_GIT_CALL_PROBE, spawn.argv.join(' ')).toBe(name);
  }
  controller.abort();
  for (const spawn of spawned) {
    expect(spawn.signal?.aborted, `signal of ${spawn.argv.join(' ')}`).toBe(true);
  }
}

const ENTRIES = [...Object.entries(CALLS), ...Object.entries(VARIANTS)] as [string, Call][];
const CALL_OF = Object.fromEntries(ENTRIES) as Record<string, Call>;

const HAS_GIT_LFS = (() => {
  try {
    execFileSync('git', ['lfs', 'version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

type Run = { spawned: Spawned[]; controller: AbortController; called: Set<Callback> };

type Callback = 'onProgress' | 'onLfsProgress';

function probe(name: string): { o: ExecOpts; controller: AbortController; called: Set<Callback> } {
  const controller = new AbortController();
  const called = new Set<Callback>();
  const o: ExecOpts = {
    env: { TYPE_GIT_CALL_PROBE: name },
    signal: controller.signal,
    onProgress: () => called.add('onProgress'),
    onLfsProgress: () => called.add('onLfsProgress'),
  };
  return { o, controller, called };
}

/** Runs a call on the recording runtime; a parser may refuse the recorded output. */
async function recordedRun(name: string, call: Call, answer?: typeof oldAnswer): Promise<Run> {
  const spawned: Spawned[] = [];
  const runtime = recording(spawned, undefined, answer);
  const { o, controller, called } = probe(name);
  const repo = createWorktreeRepo(new CliRunner(runtime), '/tmp/type-git-exec-opts/repo');
  const p = (path: string): string => join('/tmp/type-git-exec-opts', path);
  await call({
    repo,
    ctx: { runtime },
    o,
    p,
    reset: () => {
      spawned.length = 0;
    },
  }).catch(() => undefined);
  return { spawned, controller, called };
}

describe('common execution options reach Git', () => {
  /**
   * The functions that read a first Git's output before they start another one only get that far
   * with real output, so every call also runs against a real repository: a clone of a local bare
   * repository with two branches, an annotated tag, a submodule, an LFS object and a linked
   * worktree.
   */
  let base: string;
  let template: string;
  let counter = 0;
  const home = (): string => join(base, 'home');
  const gitEnv = (): Record<string, string> => ({
    HOME: home(),
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_TERMINAL_PROMPT: '0',
    GIT_CONFIG_PARAMETERS: "'protocol.file.allow=always'",
  });
  const sh = (cwd: string, ...argv: string[]): void => {
    execFileSync('git', argv, { cwd, stdio: 'ignore', env: { ...process.env, ...gitEnv() } });
  };

  beforeAll(async () => {
    base = await mkdtemp(join(tmpdir(), 'type-git-exec-opts-'));
    template = join(base, 'template');
    await mkdir(home(), { recursive: true });
    await mkdir(template, { recursive: true });
    sh(home(), 'config', '--global', 'user.name', 'Test');
    sh(home(), 'config', '--global', 'user.email', 'test@example.com');
    sh(home(), 'config', '--global', 'init.defaultBranch', 'main');
    sh(template, 'init', '-q', '--bare', 'origin.git');
    sh(template, 'init', '-q', 'repo');
    const repo = join(template, 'repo');
    // Git before 2.28 ignores init.defaultBranch.
    sh(join(template, 'origin.git'), 'symbolic-ref', 'HEAD', 'refs/heads/main');
    sh(repo, 'symbolic-ref', 'HEAD', 'refs/heads/main');
    await writeFile(join(repo, 'a.txt'), '1\n2\n3\n4\n5\n');
    await writeFile(join(repo, 'a'), 'a\n');
    sh(repo, 'add', '.');
    sh(repo, 'commit', '-q', '-m', 'one');
    sh(repo, 'branch', 'a');
    if (HAS_GIT_LFS) {
      sh(repo, 'lfs', 'install', '--local');
      sh(repo, 'lfs', 'track', '*.bin');
      await writeFile(join(repo, 'x.bin'), 'large\n');
      sh(repo, 'add', '.gitattributes', 'x.bin');
    }
    sh(repo, 'commit', '-q', '--allow-empty', '-m', 'two');
    sh(repo, 'tag', '-a', '-m', 'tag', 'v1');
    sh(repo, 'remote', 'add', 'origin', '../origin.git');
    sh(repo, 'push', '-q', '--no-verify', 'origin', 'main', 'a', 'v1');
    sh(repo, 'fetch', '-q', 'origin');
    sh(repo, 'submodule', '-q', 'add', '../origin.git', 's');
    sh(repo, 'commit', '-q', '-m', 'submodule');
  }, 60_000);

  // Each case removes its copy when it ends, so this removes the template and any copy whose
  // removal failed (Windows refuses a file a process still holds); removal is slow there.
  afterAll(async () => {
    await rm(base, { recursive: true, force: true, maxRetries: 3 });
  }, 120_000);

  async function realRun(name: string, call: Call): Promise<Run> {
    counter += 1;
    const dir = join(base, `case-${counter}`);
    await cp(template, dir, { recursive: true });
    // Made per case: a linked worktree records absolute paths.
    sh(join(dir, 'repo'), 'worktree', 'add', '-q', '--detach', join(dir, 'wt'));
    const spawned: Spawned[] = [];
    const ctx: GitContext = { runtime: recording(spawned, createNodeAdapters()), env: gitEnv() };
    const repo = await tg.openRepo(ctx, join(dir, 'repo'));
    spawned.length = 0;
    const { o, controller, called } = probe(name);
    const p = (path: string): string => join(dir, path);
    await call({
      repo,
      ctx,
      o,
      p,
      reset: () => {
        spawned.length = 0;
      },
    }).catch(() => undefined);
    // Removed here rather than all at the end: afterAll would remove hundreds of copies at once.
    await rm(dir, { recursive: true, force: true, maxRetries: 3 }).catch(() => undefined);
    return { spawned, controller, called };
  }

  it('every exported function is listed as taking ExecOpts or not', () => {
    const exported = Object.entries(api)
      .filter(([name, value]) => typeof value === 'function' && !CLASSES.has(name))
      .map(([name]) => name)
      .sort();
    const listed = [...Object.keys(CALLS), ...NO_EXEC_OPTS].sort();
    expect(exported).toEqual(listed);
  });

  describe('on a recording runtime', () => {
    for (const [name, call] of ENTRIES) {
      it(`${name} passes env and signal to each Git process`, async () => {
        const { spawned, controller } = await recordedRun(name, call);
        expectReached(name, spawned, controller);
      });
    }

    for (const [name, mode] of Object.entries(MULTI)) {
      if (mode !== 'old') {
        continue;
      }
      it(`${name} passes them to its later Git processes too (older Git or Git LFS)`, async () => {
        const call = CALL_OF[name];
        if (call === undefined) {
          throw new Error(`no call named ${name}`);
        }
        const { spawned, controller } = await recordedRun(name, call, oldAnswer);
        expect(spawned.length).toBeGreaterThan(1);
        expectReached(name, spawned, controller);
      });
    }
  });

  describe('progress callbacks', () => {
    for (const [name, callbacks] of Object.entries(REPORTS_PROGRESS)) {
      // Pre-upload and pre-download get to the transfer only with real output.
      const real = name.startsWith('lfsPre');
      it.skipIf(real && !HAS_GIT_LFS)(`${name} calls ${callbacks.join(' and ')}`, async () => {
        const call = CALL_OF[name];
        if (call === undefined) {
          throw new Error(`no call named ${name}`);
        }
        const { spawned, called } = real
          ? await realRun(name, call)
          : await recordedRun(name, call);
        expect([...called].sort()).toEqual([...callbacks].sort());
        if (ASKS_FOR_PROGRESS.has(name)) {
          expect(spawned.some(({ argv }) => argv.includes('--progress'))).toBe(true);
        }
      });
    }
  });

  describe('against real Git', () => {
    for (const [name, call] of ENTRIES) {
      it(`${name} passes env and signal to each Git process`, async () => {
        const { spawned, controller } = await realRun(name, call);
        expectReached(name, spawned, controller);
      });
    }

    for (const [name, mode] of Object.entries(MULTI)) {
      if (mode !== 'real') {
        continue;
      }
      it.skipIf(name.startsWith('lfsPre') && !HAS_GIT_LFS)(
        `${name} passes them to its later Git processes too`,
        async () => {
          const call = CALL_OF[name];
          if (call === undefined) {
            throw new Error(`no call named ${name}`);
          }
          const { spawned, controller } = await realRun(name, call);
          expect(spawned.length).toBeGreaterThan(1);
          expectReached(name, spawned, controller);
        },
      );
    }
  });
});
