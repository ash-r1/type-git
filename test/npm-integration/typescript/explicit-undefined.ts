/**
 * Explicit `undefined` under `exactOptionalPropertyTypes` (tsconfig.exact-optional.json)
 *
 * At run time every optional option given as `undefined` is an option not given, so the option
 * types accept it too: `{ author: maybeAuthor }` compiles in a project with the setting, picks the
 * same overload as leaving the key out, and keys that exclude each other still refuse a value.
 * This file is only type-checked (tsc --noEmit), not executed.
 *
 * The adapter-facing `SpawnOptions` and `TailOptions` are left out: type-git builds those
 * objects for an adapter, and an adapter may tell a key left out from one set to `undefined`.
 */
import type {
  AddOpts,
  BlameOpts,
  BranchCopyOpts,
  BranchCreateOpts,
  BranchDeleteOpts,
  BranchOpts,
  BranchRenameOpts,
  CheckIgnoreOpts,
  CheckVersionOpts,
  CheckoutBranchOpts,
  CheckoutOpts,
  CheckoutPathOpts,
  CherryPickOpts,
  CleanOpts,
  CliRunnerOptions,
  CloneOpts,
  CommandExecOpts,
  CommitDryRunOpts,
  CommitOpts,
  ConfigGetOpts,
  ConfigListOpts,
  ConfigReadLocationOpts,
  ConfigSetOpts,
  ConfigWriteLocationOpts,
  DescribeOpts,
  DiffExOpts,
  DiffNoIndexOpts,
  DiffOpts,
  ExecOpts,
  FetchOpts,
  ForceWithLeaseOpts,
  GitOpenOptions,
  GlobalConfigListOpts,
  GlobalLfsInstallOpts,
  GlobalLfsUninstallOpts,
  GrepFilesOpts,
  GrepLinesOpts,
  GrepOpts,
  HasDiffOpts,
  InitOpts,
  LfsCheckoutOpts,
  LfsFetchOpts,
  LfsLockOpts,
  LfsLocksOpts,
  LfsLsFilesOpts,
  LfsMigrateExportOpts,
  LfsMigrateImportOpts,
  LfsMigrateInfoOpts,
  LfsPreDownloadOpts,
  LfsPreUploadOpts,
  LfsPruneOpts,
  LfsPullOpts,
  LfsPushOpts,
  LfsStatusOpts,
  LfsTrackOpts,
  LfsUnlockOpts,
  LogFilesOpts,
  LogLineRangeOpts,
  LogOpts,
  LsRemoteOpts,
  LsFilesOpts,
  LsTreeOpts,
  MergeBaseOpts,
  MergeControlOpts,
  MergeOpts,
  MvOpts,
  NameRevOpts,
  PathspecStdinOpts,
  PullOpts,
  PushOpts,
  RawExecOpts,
  RebaseOpts,
  RemoteAddOpts,
  RemoteGetUrlOpts,
  RemotePruneOpts,
  RemoteSetBranchesOpts,
  RemoteSetHeadOpts,
  RemoteShowOpts,
  RemoteUpdateOpts,
  RemoteUrlOpts,
  RepoLfsInstallOpts,
  RepoLfsUninstallOpts,
  RepoLsRemoteOpts,
  ResetOpts,
  RestoreOpts,
  RevParseAnyRefOpts,
  RevParseListOpts,
  RevParsePathOpts,
  RevParseQuietRefOpts,
  RevParseRefBaseOpts,
  RevParseRefOpts,
  RevertOpts,
  RmOpts,
  SequencerControlOpts,
  ShortlogOpts,
  ShowOpts,
  ShowRefOpts,
  StashApplyLabelOpts,
  StashApplyOpts,
  StashBranchOpts,
  StashCreateOpts,
  StashPushOpts,
  StashShowOpts,
  StashStoreOpts,
  StatusOpts,
  SubmoduleAbsorbGitDirsOpts,
  SubmoduleAddOpts,
  SubmoduleDeinitOpts,
  SubmoduleForeachOpts,
  SubmoduleOpts,
  SubmoduleSetBranchOpts,
  SubmoduleStatusOpts,
  SubmoduleSummaryOpts,
  SubmoduleSyncOpts,
  SwitchOpts,
  SymbolicRefReadOpts,
  SymbolicRefSetOpts,
  TagCreateOpts,
  TagListOpts,
  WorktreeAddOpts,
  WorktreeLockOpts,
  WorktreeMoveOpts,
  WorktreePruneOpts,
  WorktreeRemoveOpts,
  WorktreeRepairOpts,
  WorktreeListOpts,
} from 'type-git';
import type {
  BunAdaptersOptions,
  BunContextOptions,
  BunExecAdapterOptions,
} from 'type-git/bun';
import type {
  NodeAdaptersOptions,
  NodeContextOptions,
  NodeExecAdapterOptions,
} from 'type-git/node';
import type { DenoContextOptions } from 'type-git/deno';
import * as git from 'type-git';
import * as lfs from 'type-git/lfs';
import * as plumbing from 'type-git/plumbing';

declare const repo: git.WorktreeRepo;
declare const bareRepo: git.BareRepo;
declare const ctx: git.GitContext;
declare const maybe: string | undefined;

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
  ? true
  : false;
function expectType<T>(_value: T): void {}

/** The optional keys of `O` (of any union member) that refuse an explicit `undefined`. */
type RefusesUndefined<O> = O extends unknown
  ? {
      [K in keyof O]-?: {} extends Pick<O, K>
        ? undefined extends Required<O>[K]
          ? never
          : K
        : never;
    }[keyof O]
  : never;
type NoneRefuse<O> = [RefusesUndefined<O>] extends [never] ? true : RefusesUndefined<O>;

expectType<true>(true as NoneRefuse<DenoContextOptions>);
expectType<true>(true as NoneRefuse<WorktreeListOpts>);
expectType<true>(true as NoneRefuse<AddOpts>);
expectType<true>(true as NoneRefuse<BlameOpts>);
expectType<true>(true as NoneRefuse<BranchCopyOpts>);
expectType<true>(true as NoneRefuse<BranchCreateOpts>);
expectType<true>(true as NoneRefuse<BranchDeleteOpts>);
expectType<true>(true as NoneRefuse<BranchOpts>);
expectType<true>(true as NoneRefuse<BranchRenameOpts>);
expectType<true>(true as NoneRefuse<CheckIgnoreOpts>);
expectType<true>(true as NoneRefuse<CheckVersionOpts>);
expectType<true>(true as NoneRefuse<CheckoutBranchOpts>);
expectType<true>(true as NoneRefuse<CheckoutOpts>);
expectType<true>(true as NoneRefuse<CheckoutPathOpts>);
expectType<true>(true as NoneRefuse<CherryPickOpts>);
expectType<true>(true as NoneRefuse<CleanOpts>);
expectType<true>(true as NoneRefuse<CliRunnerOptions>);
expectType<true>(true as NoneRefuse<CloneOpts>);
expectType<true>(true as NoneRefuse<CommandExecOpts>);
expectType<true>(true as NoneRefuse<CommitDryRunOpts>);
expectType<true>(true as NoneRefuse<CommitOpts>);
expectType<true>(true as NoneRefuse<ConfigGetOpts>);
expectType<true>(true as NoneRefuse<ConfigListOpts>);
expectType<true>(true as NoneRefuse<ConfigReadLocationOpts>);
expectType<true>(true as NoneRefuse<ConfigSetOpts>);
expectType<true>(true as NoneRefuse<ConfigWriteLocationOpts>);
expectType<true>(true as NoneRefuse<DescribeOpts>);
expectType<true>(true as NoneRefuse<DiffExOpts>);
expectType<true>(true as NoneRefuse<DiffNoIndexOpts>);
expectType<true>(true as NoneRefuse<DiffOpts>);
expectType<true>(true as NoneRefuse<ExecOpts>);
expectType<true>(true as NoneRefuse<FetchOpts>);
expectType<true>(true as NoneRefuse<ForceWithLeaseOpts>);
expectType<true>(true as NoneRefuse<GitOpenOptions>);
expectType<true>(true as NoneRefuse<GlobalConfigListOpts>);
expectType<true>(true as NoneRefuse<GlobalLfsInstallOpts>);
expectType<true>(true as NoneRefuse<GlobalLfsUninstallOpts>);
expectType<true>(true as NoneRefuse<GrepFilesOpts>);
expectType<true>(true as NoneRefuse<GrepLinesOpts>);
expectType<true>(true as NoneRefuse<GrepOpts>);
expectType<true>(true as NoneRefuse<HasDiffOpts>);
expectType<true>(true as NoneRefuse<InitOpts>);
expectType<true>(true as NoneRefuse<LfsCheckoutOpts>);
expectType<true>(true as NoneRefuse<LfsFetchOpts>);
expectType<true>(true as NoneRefuse<LfsLockOpts>);
expectType<true>(true as NoneRefuse<LfsLocksOpts>);
expectType<true>(true as NoneRefuse<LfsLsFilesOpts>);
expectType<true>(true as NoneRefuse<LfsMigrateExportOpts>);
expectType<true>(true as NoneRefuse<LfsMigrateImportOpts>);
expectType<true>(true as NoneRefuse<LfsMigrateInfoOpts>);
expectType<true>(true as NoneRefuse<LfsPreDownloadOpts>);
expectType<true>(true as NoneRefuse<LfsPreUploadOpts>);
expectType<true>(true as NoneRefuse<LfsPruneOpts>);
expectType<true>(true as NoneRefuse<LfsPullOpts>);
expectType<true>(true as NoneRefuse<LfsPushOpts>);
expectType<true>(true as NoneRefuse<LfsStatusOpts>);
expectType<true>(true as NoneRefuse<LfsTrackOpts>);
expectType<true>(true as NoneRefuse<LfsUnlockOpts>);
expectType<true>(true as NoneRefuse<LogFilesOpts>);
expectType<true>(true as NoneRefuse<LogLineRangeOpts>);
expectType<true>(true as NoneRefuse<LogOpts>);
expectType<true>(true as NoneRefuse<LsRemoteOpts>);
expectType<true>(true as NoneRefuse<LsFilesOpts>);
expectType<true>(true as NoneRefuse<LsTreeOpts>);
expectType<true>(true as NoneRefuse<MergeBaseOpts>);
expectType<true>(true as NoneRefuse<MergeControlOpts>);
expectType<true>(true as NoneRefuse<MergeOpts>);
expectType<true>(true as NoneRefuse<MvOpts>);
expectType<true>(true as NoneRefuse<NameRevOpts>);
expectType<true>(true as NoneRefuse<PathspecStdinOpts>);
expectType<true>(true as NoneRefuse<PullOpts>);
expectType<true>(true as NoneRefuse<PushOpts>);
expectType<true>(true as NoneRefuse<RawExecOpts>);
expectType<true>(true as NoneRefuse<RebaseOpts>);
expectType<true>(true as NoneRefuse<RemoteAddOpts>);
expectType<true>(true as NoneRefuse<RemoteGetUrlOpts>);
expectType<true>(true as NoneRefuse<RemotePruneOpts>);
expectType<true>(true as NoneRefuse<RemoteSetBranchesOpts>);
expectType<true>(true as NoneRefuse<RemoteSetHeadOpts>);
expectType<true>(true as NoneRefuse<RemoteShowOpts>);
expectType<true>(true as NoneRefuse<RemoteUpdateOpts>);
expectType<true>(true as NoneRefuse<RemoteUrlOpts>);
expectType<true>(true as NoneRefuse<RepoLfsInstallOpts>);
expectType<true>(true as NoneRefuse<RepoLfsUninstallOpts>);
expectType<true>(true as NoneRefuse<RepoLsRemoteOpts>);
expectType<true>(true as NoneRefuse<ResetOpts>);
expectType<true>(true as NoneRefuse<RestoreOpts>);
expectType<true>(true as NoneRefuse<RevParseAnyRefOpts>);
expectType<true>(true as NoneRefuse<RevParseListOpts>);
expectType<true>(true as NoneRefuse<RevParsePathOpts>);
expectType<true>(true as NoneRefuse<RevParseQuietRefOpts>);
expectType<true>(true as NoneRefuse<RevParseRefBaseOpts>);
expectType<true>(true as NoneRefuse<RevParseRefOpts>);
expectType<true>(true as NoneRefuse<RevertOpts>);
expectType<true>(true as NoneRefuse<RmOpts>);
expectType<true>(true as NoneRefuse<SequencerControlOpts>);
expectType<true>(true as NoneRefuse<ShortlogOpts>);
expectType<true>(true as NoneRefuse<ShowOpts>);
expectType<true>(true as NoneRefuse<ShowRefOpts>);
expectType<true>(true as NoneRefuse<StashApplyLabelOpts>);
expectType<true>(true as NoneRefuse<StashApplyOpts>);
expectType<true>(true as NoneRefuse<StashBranchOpts>);
expectType<true>(true as NoneRefuse<StashCreateOpts>);
expectType<true>(true as NoneRefuse<StashPushOpts>);
expectType<true>(true as NoneRefuse<StashShowOpts>);
expectType<true>(true as NoneRefuse<StashStoreOpts>);
expectType<true>(true as NoneRefuse<StatusOpts>);
expectType<true>(true as NoneRefuse<SubmoduleAbsorbGitDirsOpts>);
expectType<true>(true as NoneRefuse<SubmoduleAddOpts>);
expectType<true>(true as NoneRefuse<SubmoduleDeinitOpts>);
expectType<true>(true as NoneRefuse<SubmoduleForeachOpts>);
expectType<true>(true as NoneRefuse<SubmoduleOpts>);
expectType<true>(true as NoneRefuse<SubmoduleSetBranchOpts>);
expectType<true>(true as NoneRefuse<SubmoduleStatusOpts>);
expectType<true>(true as NoneRefuse<SubmoduleSummaryOpts>);
expectType<true>(true as NoneRefuse<SubmoduleSyncOpts>);
expectType<true>(true as NoneRefuse<SwitchOpts>);
expectType<true>(true as NoneRefuse<SymbolicRefReadOpts>);
expectType<true>(true as NoneRefuse<SymbolicRefSetOpts>);
expectType<true>(true as NoneRefuse<TagCreateOpts>);
expectType<true>(true as NoneRefuse<TagListOpts>);
expectType<true>(true as NoneRefuse<WorktreeAddOpts>);
expectType<true>(true as NoneRefuse<WorktreeLockOpts>);
expectType<true>(true as NoneRefuse<WorktreeMoveOpts>);
expectType<true>(true as NoneRefuse<WorktreePruneOpts>);
expectType<true>(true as NoneRefuse<WorktreeRemoveOpts>);
expectType<true>(true as NoneRefuse<WorktreeRepairOpts>);
expectType<true>(true as NoneRefuse<BunAdaptersOptions>);
expectType<true>(true as NoneRefuse<BunContextOptions>);
expectType<true>(true as NoneRefuse<BunExecAdapterOptions>);
expectType<true>(true as NoneRefuse<NodeAdaptersOptions>);
expectType<true>(true as NoneRefuse<NodeContextOptions>);
expectType<true>(true as NoneRefuse<NodeExecAdapterOptions>);

export async function calls(): Promise<void> {
  // Options whose literal values are checked, and options with constraint rules
  await git.commit(repo, { message: 'm', author: maybe, date: maybe, fixup: undefined });
  await git.branchList(repo, { sort: undefined });
  await git.status(repo, { aheadBehind: undefined, untracked: undefined, signal: undefined });
  await git.log(repo, { decorate: undefined, source: undefined, maxCount: undefined });
  await git.fetch(repo, { refmap: undefined });
  await git.switch(repo, 'x', { create: undefined, guess: undefined });
  await git.openRepo(ctx, '/x', {
    home: undefined,
    lfs: { skipSmudge: undefined },
    credential: { helper: undefined },
  });
  const plain: git.GitContext = {
    runtime: ctx.runtime,
    companionBinaries: { scalar: undefined },
    env: undefined,
  };
  expectType<git.GitContext>(plain);

  // An explicit undefined picks the same overload as a key left out
  const diffResult = await git.diff(repo, undefined, { nameOnly: undefined });
  const diffBase = await git.diff(repo, undefined, {});
  expectType<true>(true as Equal<typeof diffResult, typeof diffBase>);
  const cloned = await git.clone(ctx, 'u', '/p', { bare: undefined });
  expectType<git.WorktreeRepo>(cloned);
  const initialized = await git.init(ctx, '/p', { bare: undefined });
  expectType<git.WorktreeRepo>(initialized);
  const value = await git.configGetRaw(repo, 'user.name', { all: undefined });
  expectType<true>(true as Equal<typeof value, string | undefined>);
  const url = await git.remoteGetUrl(repo, 'origin', { allowMissing: undefined });
  expectType<true>(true as Equal<typeof url, string>);
  const head = await plumbing.revParse(repo, 'HEAD', { quiet: undefined });
  expectType<true>(true as Equal<typeof head, string>);
  const entries = await plumbing.lsTree(bareRepo, 'HEAD', { nameOnly: undefined });
  const entriesBase = await plumbing.lsTree(bareRepo, 'HEAD');
  expectType<true>(true as Equal<typeof entries, typeof entriesBase>);
  await lfs.lfsCheckout(repo, 'x', { to: undefined });
  const worktrees = await git.worktreeList(repo, { includeBare: undefined });
  const worktreesBase = await git.worktreeList(repo);
  expectType<true>(true as Equal<typeof worktrees, typeof worktreesBase>);

  // Keys that exclude each other still refuse a value
  // @ts-expect-error message and file exclude each other
  await git.commit(repo, { message: 'm', file: 'f' });
  // @ts-expect-error rev-parse takes exactly one query
  await plumbing.revParse(repo, { gitDir: true, showToplevel: true });
  // @ts-expect-error a repository config call reads one location
  await git.configGetRaw(repo, 'user.name', { location: 'local', file: '/f' });
  // @ts-expect-error status no longer takes porcelain
  await git.status(repo, { porcelain: 3 });
}
