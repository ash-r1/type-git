/**
 * BareRepo implementation - repository without working directory
 */

import type { ExclusiveQuery } from '../core/option-rules.js';
import type {
  BareRepo,
  ConfigOperations,
  FetchOpts,
  LsTreeEntry,
  LsTreeOpts,
  PushOpts,
  RemoteOperations,
  RepoLsRemoteOpts,
  RepoLsRemoteResult,
  RevParseAnyRefOpts,
  RevParseBooleanQuery,
  RevParseListQuery,
  RevParsePathOpts,
  RevParsePathQuery,
  RevParseQuietRefOpts,
  RevParseRefOpts,
} from '../core/repo.js';
import type { ExecOpts, ExecutionContext, RawExecOpts, RawResult } from '../core/types.js';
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
import { fetch } from '../functions/fetch.js';
import { lsRemote } from '../functions/ls-remote.js';
import { lsTree } from '../functions/ls-tree.js';
import { push } from '../functions/push.js';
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
import { revParse } from '../functions/rev-parse.js';
import { registerCommandHost } from '../internal/command-host.js';
import { bindRepo, type RepoState, registerRepoState } from '../internal/repo-state.js';
import type { CliRunner } from '../runner/cli-runner.js';

/**
 * BareRepo implementation
 */
export class BareRepoImpl implements BareRepo {
  public readonly kind = 'bare' as const;
  public readonly gitDir: string;
  private readonly runner: CliRunner;
  private readonly state: RepoState;
  public readonly remote: RemoteOperations;
  public readonly config: ConfigOperations;

  public constructor(runner: CliRunner, gitDir: string, _options?: unknown) {
    this.runner = runner;
    this.gitDir = gitDir;
    this.state = { runner, context: { type: 'bare', gitDir }, lfsMode: 'enabled' };
    registerRepoState(this, this.state);
    registerCommandHost(this, () => ({
      runner: this.runner,
      context: this.context,
      inRepository: true,
    }));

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
   * For BareRepoImpl, this queries git and returns the actual state.
   */
  public isWorktree(): Promise<boolean> {
    return isWorktree(this);
  }

  /**
   * Check if this repository is a bare repository (no working directory)
   *
   * For BareRepoImpl, this returns the actual state from git.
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
   * Parse revision specification and return information about the repository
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
}
