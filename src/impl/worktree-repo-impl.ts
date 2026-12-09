/**
 * WorktreeRepo implementation - repository with working directory
 */

import type { ExclusiveQuery } from '../core/option-rules.js';
import type {
  // High-level API types
  AddOpts,
  BranchOperations,
  CheckIgnoreOpts,
  CheckoutBranchOpts,
  CheckoutPathOpts,
  // Medium priority types
  CherryPickOpts,
  CleanOpts,
  Commit,
  CommitOpts,
  CommitResult,
  ConfigOperations,
  DiffOpts,
  DiffResult,
  FetchOpts,
  HasDiffOpts,
  LfsExtraOperations,
  LfsOperations,
  LogOpts,
  LsTreeEntry,
  LsTreeOpts,
  MergeOpts,
  MergeResult,
  MvOpts,
  PullOpts,
  PushOpts,
  RebaseOpts,
  RemoteOperations,
  RepoLsRemoteOpts,
  RepoLsRemoteResult,
  ResetOpts,
  RestoreOpts,
  RevertOpts,
  RevParseAnyRefOpts,
  RevParseBooleanQuery,
  RevParseListQuery,
  RevParsePathOpts,
  RevParsePathQuery,
  RevParseQuietRefOpts,
  RevParseRefOpts,
  RmOpts,
  ShowOpts,
  StashOperations,
  StatusOpts,
  StatusPorcelain,
  SubmoduleOperations,
  SwitchOpts,
  TagOperations,
  WorktreeOperations,
  WorktreeRepo,
} from '../core/repo.js';
import type {
  ExecOpts,
  ExecutionContext,
  GitOpenOptions,
  LfsMode,
  RawExecOpts,
  RawResult,
} from '../core/types.js';
import { add } from '../functions/add.js';
import {
  branchCreate,
  branchCurrent,
  branchDelete,
  branchList,
  branchRename,
} from '../functions/branch.js';
import { checkIgnore } from '../functions/check-ignore.js';
import { checkout } from '../functions/checkout.js';
import { cherryPick } from '../functions/cherry-pick.js';
import { clean } from '../functions/clean.js';
import { commit as commitCommand } from '../functions/commit.js';
import {
  configAdd,
  configGet,
  configGetAll,
  configGetRaw,
  configList,
  configRemoveSection,
  configRenameSection,
  configSet,
  configSetRaw,
  configUnset,
  configUnsetRaw,
} from '../functions/config.js';
import { diff, hasDiff } from '../functions/diff.js';
import { fetch } from '../functions/fetch.js';
import {
  lfsCheckout,
  lfsEnv,
  lfsFetch,
  lfsInstall,
  lfsLock,
  lfsLocks,
  lfsLsFiles,
  lfsMigrateExport,
  lfsMigrateImport,
  lfsMigrateInfo,
  lfsPrune,
  lfsPull,
  lfsPush,
  lfsStatus,
  lfsTrack,
  lfsTrackList,
  lfsUninstall,
  lfsUnlock,
  lfsUntrack,
  lfsVersion,
  setLfsMode,
} from '../functions/lfs.js';
import { lfsPreDownload, lfsPreUpload } from '../functions/lfs-extra.js';
import { log } from '../functions/log.js';
import { lsRemote } from '../functions/ls-remote.js';
import { lsTree } from '../functions/ls-tree.js';
import { merge } from '../functions/merge.js';
import { isAncestor } from '../functions/merge-base.js';
import { mv } from '../functions/mv.js';
import { pull } from '../functions/pull.js';
import { push } from '../functions/push.js';
import { rebase } from '../functions/rebase.js';
import { refExists } from '../functions/ref-exists.js';
import {
  remoteAdd,
  remoteGetUrl,
  remoteList,
  remotePrune,
  remoteRemove,
  remoteRename,
  remoteSetBranches,
  remoteSetHead,
  remoteSetUrl,
  remoteShow,
  remoteUpdate,
} from '../functions/remote.js';
import { isBare, isWorktree, raw } from '../functions/repository.js';
import { reset } from '../functions/reset.js';
import { restore } from '../functions/restore.js';
import { revListCount } from '../functions/rev-list.js';
import { revParse } from '../functions/rev-parse.js';
import { revert } from '../functions/revert.js';
import { rm } from '../functions/rm.js';
import { show } from '../functions/show.js';
import {
  stashApply,
  stashClear,
  stashDrop,
  stashList,
  stashPop,
  stashPush,
} from '../functions/stash.js';
import { status } from '../functions/status.js';
import {
  submoduleAbsorbGitDirs,
  submoduleAdd,
  submoduleDeinit,
  submoduleForeach,
  submoduleInit,
  submoduleList,
  submoduleSetBranch,
  submoduleSetUrl,
  submoduleStatus,
  submoduleSummary,
  submoduleSync,
  submoduleUpdate,
} from '../functions/submodule.js';
import { switchBranch } from '../functions/switch.js';
import { symbolicRef } from '../functions/symbolic-ref.js';
import { tagCreate, tagDelete, tagList, tagShow } from '../functions/tag.js';
import {
  worktreeAdd,
  worktreeList,
  worktreeLock,
  worktreeMove,
  worktreePrune,
  worktreeRemove,
  worktreeRepair,
  worktreeUnlock,
} from '../functions/worktree.js';
import { registerCommandHost } from '../internal/command-host.js';
import { bindRepo, type RepoState, registerRepoState } from '../internal/repo-state.js';
import type { CliRunner } from '../runner/cli-runner.js';

/**
 * WorktreeRepo implementation
 */
export class WorktreeRepoImpl implements WorktreeRepo {
  public readonly kind = 'worktree' as const;
  public readonly workdir: string;
  private readonly runner: CliRunner;
  private readonly state: RepoState;

  public readonly lfs: LfsOperations;
  public readonly lfsExtra: LfsExtraOperations;
  public readonly worktree: WorktreeOperations;
  public readonly branch: BranchOperations;
  public readonly stash: StashOperations;
  public readonly tag: TagOperations;
  public readonly submodule: SubmoduleOperations;
  public readonly remote: RemoteOperations;
  public readonly config: ConfigOperations;

  public constructor(runner: CliRunner, workdir: string, options?: GitOpenOptions) {
    this.runner = runner;
    this.workdir = workdir;
    registerCommandHost(this, () => ({
      runner: this.runner,
      context: this.context,
      inRepository: true,
    }));

    this.state = {
      runner,
      context: { type: 'worktree', workdir },
      lfsMode: options?.lfs ? options.lfs : 'enabled',
    };
    registerRepoState(this, this.state);

    // Initialize LFS operations
    this.lfs = {
      pull: bindRepo(lfsPull, this),
      push: bindRepo(lfsPush, this),
      status: bindRepo(lfsStatus, this),
      prune: bindRepo(lfsPrune, this),
      fetch: bindRepo(lfsFetch, this),
      install: bindRepo(lfsInstall, this),
      uninstall: bindRepo(lfsUninstall, this),
      lsFiles: bindRepo(lfsLsFiles, this),
      track: bindRepo(lfsTrack, this),
      trackList: bindRepo(lfsTrackList, this),
      untrack: bindRepo(lfsUntrack, this),
      lock: bindRepo(lfsLock, this),
      unlock: bindRepo(lfsUnlock, this),
      locks: bindRepo(lfsLocks, this),
      checkout: bindRepo(lfsCheckout, this) as LfsOperations['checkout'],
      migrateInfo: bindRepo(lfsMigrateInfo, this),
      migrateImport: bindRepo(lfsMigrateImport, this),
      migrateExport: bindRepo(lfsMigrateExport, this),
      env: bindRepo(lfsEnv, this),
      version: bindRepo(lfsVersion, this),
    };

    // Initialize LFS extra operations
    this.lfsExtra = {
      preUpload: bindRepo(lfsPreUpload, this),
      preDownload: bindRepo(lfsPreDownload, this),
    };

    // Initialize worktree operations
    this.worktree = {
      list: bindRepo(worktreeList, this),
      add: bindRepo(worktreeAdd, this),
      remove: bindRepo(worktreeRemove, this),
      prune: bindRepo(worktreePrune, this),
      lock: bindRepo(worktreeLock, this),
      unlock: bindRepo(worktreeUnlock, this),
      move: bindRepo(worktreeMove, this),
      repair: bindRepo(worktreeRepair, this),
    };

    // Initialize branch operations
    this.branch = {
      list: bindRepo(branchList, this),
      current: bindRepo(branchCurrent, this),
      create: bindRepo(branchCreate, this),
      delete: bindRepo(branchDelete, this),
      rename: bindRepo(branchRename, this),
    };

    // Initialize stash operations
    this.stash = {
      list: bindRepo(stashList, this),
      push: bindRepo(stashPush, this),
      pop: bindRepo(stashPop, this),
      apply: bindRepo(stashApply, this),
      drop: bindRepo(stashDrop, this),
      clear: bindRepo(stashClear, this),
    };

    // Initialize tag operations
    this.tag = {
      list: bindRepo(tagList, this),
      create: bindRepo(tagCreate, this),
      delete: bindRepo(tagDelete, this),
      show: bindRepo(tagShow, this),
    };

    // Initialize submodule operations
    this.submodule = {
      list: bindRepo(submoduleList, this),
      init: bindRepo(submoduleInit, this),
      update: bindRepo(submoduleUpdate, this),
      add: bindRepo(submoduleAdd, this),
      deinit: bindRepo(submoduleDeinit, this),
      status: bindRepo(submoduleStatus, this),
      summary: bindRepo(submoduleSummary, this),
      foreach: bindRepo(submoduleForeach, this),
      sync: bindRepo(submoduleSync, this),
      absorbGitDirs: bindRepo(submoduleAbsorbGitDirs, this),
      setBranch: bindRepo(submoduleSetBranch, this),
      setUrl: bindRepo(submoduleSetUrl, this),
    };

    // Initialize remote operations
    this.remote = {
      list: bindRepo(remoteList, this),
      add: bindRepo(remoteAdd, this),
      remove: bindRepo(remoteRemove, this),
      rename: bindRepo(remoteRename, this),
      getUrl: bindRepo(remoteGetUrl, this) as RemoteOperations['getUrl'],
      setUrl: bindRepo(remoteSetUrl, this),
      setHead: bindRepo(remoteSetHead, this),
      show: bindRepo(remoteShow, this),
      prune: bindRepo(remotePrune, this),
      update: bindRepo(remoteUpdate, this),
      setBranches: bindRepo(remoteSetBranches, this),
    };

    // Initialize config operations (repository-level)
    this.config = {
      get: bindRepo(configGet, this),
      getAll: bindRepo(configGetAll, this),
      set: bindRepo(configSet, this),
      add: bindRepo(configAdd, this),
      unset: bindRepo(configUnset, this),
      getRaw: bindRepo(configGetRaw, this) as ConfigOperations['getRaw'],
      setRaw: bindRepo(configSetRaw, this),
      unsetRaw: bindRepo(configUnsetRaw, this),
      list: bindRepo(configList, this),
      renameSection: bindRepo(configRenameSection, this),
      removeSection: bindRepo(configRemoveSection, this),
    };
  }

  private get context(): ExecutionContext {
    return this.state.context;
  }

  /** Execute a raw Git command without typed argument validation. */
  public raw(argv: string[], opts?: RawExecOpts): Promise<RawResult> {
    return raw(this, argv, opts);
  }

  /**
   * Check if this repository is a worktree repository (has working directory)
   *
   * For WorktreeRepoImpl, this returns the actual state from git.
   */
  public isWorktree(): Promise<boolean> {
    return isWorktree(this);
  }

  /**
   * Check if this repository is a bare repository (no working directory)
   *
   * For WorktreeRepoImpl, this queries git and returns the actual state.
   */
  public isBare(): Promise<boolean> {
    return isBare(this);
  }

  /**
   * List references in a remote repository
   */
  public lsRemote(remote: string, opts?: RepoLsRemoteOpts & ExecOpts): Promise<RepoLsRemoteResult> {
    return lsRemote(this, remote, opts);
  }

  /**
   * List contents of a tree object
   */
  public lsTree(
    treeish: string,
    opts: LsTreeOpts & ({ nameOnly: true } | { objectOnly: true }) & ExecOpts,
  ): Promise<string[]>;
  public lsTree(
    treeish: string,
    opts?: LsTreeOpts & { nameOnly?: false; objectOnly?: false } & ExecOpts,
  ): Promise<LsTreeEntry[]>;
  public lsTree(treeish: string, opts?: LsTreeOpts & ExecOpts): Promise<LsTreeEntry[] | string[]>;
  public lsTree(treeish: string, opts?: LsTreeOpts & ExecOpts): Promise<LsTreeEntry[] | string[]> {
    return (lsTree as unknown as (...args: unknown[]) => Promise<LsTreeEntry[] | string[]>)(
      this,
      treeish,
      opts,
    );
  }

  /**
   * Get repository status
   */
  public status(opts?: StatusOpts & ExecOpts): Promise<StatusPorcelain> {
    return status(this, opts);
  }

  /**
   * Get commit log
   */
  public log(opts?: LogOpts & ExecOpts): Promise<Commit[]> {
    return log(this, opts);
  }

  /**
   * Fetch from remote
   */
  public fetch(opts?: FetchOpts & ExecOpts): Promise<void> {
    return fetch(this, opts);
  }

  /**
   * Push to remote
   */
  public push(opts?: PushOpts & ExecOpts): Promise<void> {
    return push(this, opts);
  }

  /**
   * Configure LFS mode for this repository
   */
  public setLfsMode(mode: LfsMode): void {
    setLfsMode(this, mode);
  }

  // ==========================================================================
  // High-level API - add
  // ==========================================================================

  public add(paths: [], opts: AddOpts & { pathspecFromFile: string } & ExecOpts): Promise<void>;
  public add(
    paths: string | string[],
    opts?: AddOpts & { pathspecFromFile?: never } & ExecOpts,
  ): Promise<void>;
  public add(paths: string | string[], opts?: AddOpts & ExecOpts): Promise<void> {
    return (add as unknown as (...args: unknown[]) => Promise<void>)(this, paths, opts);
  }

  // ==========================================================================
  // High-level API - checkout
  // ==========================================================================

  // Overload: branch switching mode
  public async checkout(target: string, opts?: CheckoutBranchOpts & ExecOpts): Promise<void>;
  // Overload: pathspec mode
  public checkout(
    paths: [],
    opts: CheckoutPathOpts & { pathspecFromFile: string } & ExecOpts,
  ): Promise<void>;
  public checkout(
    paths: string[],
    opts?: CheckoutPathOpts & { pathspecFromFile?: never } & ExecOpts,
  ): Promise<void>;
  // Implementation
  public checkout(
    targetOrPaths: string | string[],
    opts?: (CheckoutBranchOpts | CheckoutPathOpts) & ExecOpts,
  ): Promise<void> {
    return (checkout as unknown as (...args: unknown[]) => Promise<void>)(
      this,
      targetOrPaths,
      opts,
    );
  }

  // ==========================================================================
  // High-level API - commit
  // ==========================================================================

  public commit(opts?: CommitOpts & ExecOpts): Promise<CommitResult> {
    return commitCommand(this, opts);
  }

  // ==========================================================================
  // High-level API - diff
  // ==========================================================================

  public diff(
    target: string | undefined,
    opts: DiffOpts & { nameOnly: true } & ExecOpts,
  ): Promise<string[]>;
  public diff(
    target?: string,
    opts?: DiffOpts & { nameOnly?: false } & ExecOpts,
  ): Promise<DiffResult>;
  public diff(target?: string, opts?: DiffOpts & ExecOpts): Promise<DiffResult | string[]>;
  public diff(target?: string, opts?: DiffOpts & ExecOpts): Promise<DiffResult | string[]> {
    return (diff as unknown as (...args: unknown[]) => Promise<DiffResult | string[]>)(
      this,
      target,
      opts,
    );
  }

  // ==========================================================================
  // High-level API - merge
  // ==========================================================================

  public merge(branch: string, opts?: MergeOpts & ExecOpts): Promise<MergeResult> {
    return merge(this, branch, opts);
  }

  // ==========================================================================
  // High-level API - pull
  // ==========================================================================

  public pull(opts?: PullOpts & ExecOpts): Promise<void> {
    return pull(this, opts);
  }

  // ==========================================================================
  // High-level API - reset
  // ==========================================================================

  public reset(target?: string, opts?: ResetOpts & ExecOpts): Promise<void> {
    return reset(this, target, opts);
  }

  // ==========================================================================
  // High-level API - rm
  // ==========================================================================

  public rm(paths: [], opts: RmOpts & { pathspecFromFile: string } & ExecOpts): Promise<void>;
  public rm(
    paths: string | string[],
    opts?: RmOpts & { pathspecFromFile?: never } & ExecOpts,
  ): Promise<void>;
  public rm(paths: string | string[], opts?: RmOpts & ExecOpts): Promise<void> {
    return (rm as unknown as (...args: unknown[]) => Promise<void>)(this, paths, opts);
  }

  // ==========================================================================
  // High-level API - switch
  // ==========================================================================

  public switch(branch: string, opts?: SwitchOpts & ExecOpts): Promise<void> {
    return switchBranch(this, branch, opts);
  }

  // ==========================================================================
  // Medium Priority - cherry-pick
  // ==========================================================================

  public cherryPick(commits: string | string[], opts?: CherryPickOpts & ExecOpts): Promise<void> {
    return cherryPick(this, commits, opts);
  }

  // ==========================================================================
  // Medium Priority - clean
  // ==========================================================================

  public clean(opts?: CleanOpts & ExecOpts): Promise<string[]> {
    return clean(this, opts);
  }

  // ==========================================================================
  // Medium Priority - mv
  // ==========================================================================

  public mv(source: string, destination: string, opts?: MvOpts & ExecOpts): Promise<void> {
    return mv(this, source, destination, opts);
  }

  // ==========================================================================
  // Medium Priority - rebase
  // ==========================================================================

  public rebase(opts?: RebaseOpts & ExecOpts): Promise<void> {
    return rebase(this, opts);
  }

  // ==========================================================================
  // Medium Priority - restore
  // ==========================================================================

  public restore(
    paths: [],
    opts: RestoreOpts & { pathspecFromFile: string } & ExecOpts,
  ): Promise<void>;
  public restore(
    paths: string | string[],
    opts?: RestoreOpts & { pathspecFromFile?: never } & ExecOpts,
  ): Promise<void>;
  public restore(paths: string | string[], opts?: RestoreOpts & ExecOpts): Promise<void> {
    return (restore as unknown as (...args: unknown[]) => Promise<void>)(this, paths, opts);
  }

  // ==========================================================================
  // Medium Priority - revert
  // ==========================================================================

  public revert(commits: string | string[], opts?: RevertOpts & ExecOpts): Promise<void> {
    return revert(this, commits, opts);
  }

  // ==========================================================================
  // Medium Priority - show
  // ==========================================================================

  public show(object: string, opts?: ShowOpts & ExecOpts): Promise<string> {
    return show(this, object, opts);
  }

  // ==========================================================================
  // Plumbing Operations
  // ==========================================================================

  /**
   * Parse revision specification and return information about the repository
   *
   * Overloaded implementation handling all rev-parse variants.
   */
  public revParse(ref: string, opts: RevParseQuietRefOpts & ExecOpts): Promise<string | undefined>;
  public revParse(ref: string, opts?: RevParseRefOpts & ExecOpts): Promise<string>;
  public revParse(ref: string, opts?: RevParseAnyRefOpts & ExecOpts): Promise<string | undefined>;
  public revParse(opts: RevParsePathQuery & RevParsePathOpts & ExecOpts): Promise<string>;
  public revParse(opts: RevParseBooleanQuery & ExecOpts): Promise<boolean>;
  public revParse(opts: RevParseListQuery & ExecOpts): Promise<string[]>;
  public revParse(
    opts: ExclusiveQuery<{ showObjectFormat: true | 'storage' | 'input' | 'output' }> & ExecOpts,
  ): Promise<string>;
  public revParse(opts: ExclusiveQuery<{ showRefFormat: true }> & ExecOpts): Promise<string>;
  public revParse(opts: ExclusiveQuery<{ localEnvVars: true }> & ExecOpts): Promise<string[]>;
  public revParse(
    refOrOpts:
      | string
      | (RevParsePathQuery & RevParsePathOpts & ExecOpts)
      | (RevParseBooleanQuery & ExecOpts)
      | (RevParseListQuery & ExecOpts)
      | (ExclusiveQuery<{ showObjectFormat: true | 'storage' | 'input' | 'output' }> & ExecOpts)
      | (ExclusiveQuery<{ showRefFormat: true }> & ExecOpts)
      | (ExclusiveQuery<{ localEnvVars: true }> & ExecOpts),
    opts?: RevParseAnyRefOpts & ExecOpts,
  ): Promise<string | boolean | string[] | undefined> {
    return (
      revParse as unknown as (
        ...args: unknown[]
      ) => Promise<string | boolean | string[] | undefined>
    )(this, refOrOpts, opts);
  }

  public isAncestor(ancestor: string, descendant: string, opts?: ExecOpts): Promise<boolean> {
    return isAncestor(this, ancestor, descendant, opts);
  }

  public refExists(ref: string, opts?: ExecOpts): Promise<boolean> {
    return refExists(this, ref, opts);
  }

  public checkIgnore(
    paths: readonly string[],
    opts?: CheckIgnoreOpts & ExecOpts,
  ): Promise<string[]> {
    return checkIgnore(this, paths, opts);
  }

  public hasDiff(target?: string, opts?: HasDiffOpts & ExecOpts): Promise<boolean> {
    return hasDiff(this, target, opts);
  }

  /**
   * Count the number of commits reachable from a ref
   */
  public revListCount(ref?: string, opts?: ExecOpts): Promise<number> {
    return revListCount(this, ref, opts);
  }

  /**
   * Read or modify symbolic refs
   */
  public symbolicRef(
    name: string,
    newRef?: undefined,
    opts?: ExecOpts,
  ): Promise<string | undefined>;
  public symbolicRef(name: string, newRef: string, opts?: ExecOpts): Promise<undefined>;
  public symbolicRef(name: string, newRef?: string, opts?: ExecOpts): Promise<string | undefined>;
  public symbolicRef(name: string, newRef?: string, opts?: ExecOpts): Promise<string | undefined> {
    return (symbolicRef as unknown as (...args: unknown[]) => Promise<string | undefined>)(
      this,
      name,
      newRef,
      opts,
    );
  }
}
