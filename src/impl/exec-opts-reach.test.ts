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

import { describe, expect, it } from 'vitest';
import * as tg from '../../test/support/api.js';
import type { RuntimeAdapters, SpawnOptions } from '../core/adapters.js';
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

type Target = { repo: WorktreeRepo; ctx: GitContext; o: ExecOpts };
type Call = (t: Target) => Promise<unknown>;

const OID = 'a'.repeat(40);

/** One call per function that accepts ExecOpts, with inputs that pass type-git's own checks. */
const CALLS: { [K in ExecNames]: Call } = {
  add: ({ repo, o }) => tg.add(repo, ['a'], o),
  blame: ({ repo, o }) => tg.blame(repo, 'a', o),
  branchCreate: ({ repo, o }) => tg.branchCreate(repo, 'b', o),
  branchCurrent: ({ repo, o }) => tg.branchCurrent(repo, o),
  branchDelete: ({ repo, o }) => tg.branchDelete(repo, 'b', o),
  branchList: ({ repo, o }) => tg.branchList(repo, o),
  branchRename: ({ repo, o }) => tg.branchRename(repo, 'a', 'b', o),
  branchSetUpstream: ({ repo, o }) => tg.branchSetUpstream(repo, 'a', 'origin/a', o),
  checkIgnore: ({ repo, o }) => tg.checkIgnore(repo, ['a'], o),
  checkVersion: ({ ctx, o }) => tg.checkVersion(ctx, o),
  checkout: ({ repo, o }) => tg.checkout(repo, 'main', o),
  cherry: ({ repo, o }) => tg.cherry(repo, 'main', o),
  cherryPick: ({ repo, o }) => tg.cherryPick(repo, 'main', o),
  clean: ({ repo, o }) => tg.clean(repo, { ...o, force: true }),
  clone: ({ ctx, o }) => tg.clone(ctx, 'https://example.com/r.git', '/tmp/clone', o),
  command: ({ repo, o }) => strict.command(repo, 'status', [], o),
  commit: ({ repo, o }) => tg.commit(repo, { ...o, message: 'm' }),
  commitEx: ({ repo, o }) => tg.commitEx(repo, { ...o, message: 'm' }),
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
  diffNoIndex: ({ ctx, o }) => tg.diffNoIndex(ctx, '/tmp/a', '/tmp/b', o),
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
  init: ({ ctx, o }) => tg.init(ctx, '/tmp/init', o),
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
  pull: ({ repo, o }) => tg.pull(repo, o),
  push: ({ repo, o }) => tg.push(repo, o),
  raw: ({ repo, o }) => tg.raw(repo, ['status'], o),
  rebase: ({ repo, o }) => tg.rebase(repo, { ...o, upstream: 'main' }),
  refExists: ({ repo, o }) => tg.refExists(repo, 'refs/heads/main', o),
  remoteAdd: ({ repo, o }) => tg.remoteAdd(repo, 'r', 'https://example.com/r.git', o),
  remoteGetUrl: ({ repo, o }) => tg.remoteGetUrl(repo, 'origin', o),
  remoteList: ({ repo, o }) => tg.remoteList(repo, o),
  remotePrune: ({ repo, o }) => tg.remotePrune(repo, 'origin', o),
  remoteRemove: ({ repo, o }) => tg.remoteRemove(repo, 'origin', o),
  remoteRename: ({ repo, o }) => tg.remoteRename(repo, 'origin', 'r', o),
  remoteSetBranches: ({ repo, o }) => tg.remoteSetBranches(repo, 'origin', ['main'], o),
  remoteSetHead: ({ repo, o }) => tg.remoteSetHead(repo, 'origin', 'main', o),
  remoteSetUrl: ({ repo, o }) => tg.remoteSetUrl(repo, 'origin', 'https://example.com/r.git', o),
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
  submoduleAdd: ({ repo, o }) => tg.submoduleAdd(repo, 'https://example.com/s.git', 's', o),
  submoduleDeinit: ({ repo, o }) => tg.submoduleDeinit(repo, 's', o),
  submoduleForeach: ({ repo, o }) => tg.submoduleForeach(repo, 'true', o),
  submoduleInit: ({ repo, o }) => tg.submoduleInit(repo, undefined, o),
  submoduleList: ({ repo, o }) => tg.submoduleList(repo, o),
  submoduleSetBranch: ({ repo, o }) => tg.submoduleSetBranch(repo, 's', 'main', o),
  submoduleSetUrl: ({ repo, o }) => tg.submoduleSetUrl(repo, 's', 'https://example.com/s.git', o),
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
  worktreeAdd: ({ repo, o }) => tg.worktreeAdd(repo, '/tmp/wt', { ...o, detach: true }),
  worktreeList: ({ repo, o }) => tg.worktreeList(repo, o),
  worktreeLock: ({ repo, o }) => tg.worktreeLock(repo, '/tmp/wt', o),
  worktreeMove: ({ repo, o }) => tg.worktreeMove(repo, '/tmp/wt', '/tmp/wt2', o),
  worktreePrune: ({ repo, o }) => tg.worktreePrune(repo, o),
  worktreeRemove: ({ repo, o }) => tg.worktreeRemove(repo, '/tmp/wt', o),
  worktreeRepair: ({ repo, o }) => tg.worktreeRepair(repo, undefined, o),
  worktreeUnlock: ({ repo, o }) => tg.worktreeUnlock(repo, '/tmp/wt', o),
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
  // Their `env` is the handle's open-time env (kept for later calls), and they take no signal.
  'openAnyRepo',
  'openBareRepo',
  'openRepo',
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

/** Classes exported next to the functions; they are not commands. */
const CLASSES = new Set(['CliRunner', 'GitArgumentError', 'GitError']);

type Spawned = { argv: string[]; env: Record<string, string> | undefined; signal?: AbortSignal };

function recording(spawned: Spawned[]): RuntimeAdapters {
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
      spawn: async (options: SpawnOptions) => {
        spawned.push({ argv: [...options.argv], env: options.env, signal: options.signal });
        // `git version` must parse for the calls that read it; other output may be refused.
        const stdout = options.argv.includes('version') ? 'git version 2.56.1\n' : '';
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

describe('common execution options reach Git', () => {
  it('every exported function is listed as taking ExecOpts or not', () => {
    const exported = Object.entries(api)
      .filter(([name, value]) => typeof value === 'function' && !CLASSES.has(name))
      .map(([name]) => name)
      .sort();
    const listed = [...Object.keys(CALLS), ...NO_EXEC_OPTS].sort();
    expect(exported).toEqual(listed);
  });

  for (const [name, call] of Object.entries(CALLS) as [string, Call][]) {
    it(`${name} passes env and signal to each Git process`, async () => {
      const spawned: Spawned[] = [];
      const runtime = recording(spawned);
      const controller = new AbortController();
      const o: ExecOpts = { env: { TYPE_GIT_CALL_PROBE: name }, signal: controller.signal };
      const repo = createWorktreeRepo(new CliRunner(runtime), '/tmp/repo');
      const ctx: GitContext = { runtime };
      // The recorded output is empty, so a parser may refuse it: only the spawns matter.
      await call({ repo, ctx, o }).catch(() => undefined);
      expect(spawned.length, 'no Git process was started').toBeGreaterThan(0);
      for (const spawn of spawned) {
        expect(spawn.env?.TYPE_GIT_CALL_PROBE, spawn.argv.join(' ')).toBe(name);
      }
      controller.abort();
      for (const spawn of spawned) {
        expect(spawn.signal?.aborted, `signal of ${spawn.argv.join(' ')}`).toBe(true);
      }
    });
  }
});
