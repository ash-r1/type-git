/**
 * type-git - Type-safe Git wrapper library with LFS support.
 *
 * Every Git operation is a function that takes a repository (or, before a repository exists,
 * a context) as its first argument. Import the namespace and let your bundler drop what you do
 * not call:
 *
 * ```typescript
 * import * as git from 'type-git';
 * import { createContext } from 'type-git/node';
 *
 * const ctx = createContext();
 * const repo = await git.openRepo(ctx, '/path/to/repo');
 * const status = await git.status(repo);
 * ```
 *
 * Git LFS lives in `type-git/lfs`, plumbing queries (`revParse`, `lsTree`, ...) in
 * `type-git/plumbing`, `checkout` in `type-git/legacy`, and grammar-checked `command()` in
 * `type-git/strict`.
 */

// Types
export type { GitContext } from './core/context.js';
export * from './core/index.js';
// Repository commands
export { add } from './functions/add.js';
export { blame } from './functions/blame.js';
export {
  branchCopy,
  branchCreate,
  branchCurrent,
  branchDelete,
  branchList,
  branchRename,
  branchSetUpstream,
  branchUnsetUpstream,
} from './functions/branch.js';
export { cherry } from './functions/cherry.js';
export { cherryPick } from './functions/cherry-pick.js';
export { clean } from './functions/clean.js';
export { commit } from './functions/commit.js';
export { commitDryRun } from './functions/commit-dry-run.js';
export {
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
} from './functions/config.js';
export { describe } from './functions/describe.js';
export { diff, hasDiff } from './functions/diff.js';
export {
  branchDeleteEx,
  commitEx,
  type DiffExEntry,
  type DiffExOpts,
  type DiffExResult,
  diffEx,
  mergeEx,
  openAnyRepoEx,
  openUntrustedAnyRepo,
  openUntrustedBareRepo,
  openUntrustedRepo,
} from './functions/extended/index.js';
export { fetch } from './functions/fetch.js';
// Context-level commands (no repository yet, or none needed)
export {
  type CheckVersionOpts,
  checkVersion,
  LEGACY_GIT_VERSION,
  MIN_GIT_VERSION,
} from './functions/git/check-version.js';
export { clone } from './functions/git/clone.js';
export {
  globalConfigAdd,
  globalConfigGet,
  globalConfigGetAll,
  globalConfigGetRaw,
  globalConfigList,
  globalConfigSet,
  globalConfigSetRaw,
  globalConfigUnset,
  globalConfigUnsetRaw,
} from './functions/git/config.js';
export { diffNoIndex } from './functions/git/diff-no-index.js';
export { init } from './functions/git/init.js';
export { openAnyRepo, openBareRepo, openRepo } from './functions/git/open.js';
export { version } from './functions/git/version.js';
export { grep, grepFiles } from './functions/grep.js';
export { setLfsMode } from './functions/lfs.js';
export type { LineRange } from './functions/log.js';
export { log, logLineRange } from './functions/log.js';
export { logFiles } from './functions/log-files.js';
export { lsRemote } from './functions/ls-remote.js';
export { merge } from './functions/merge.js';
export { mv } from './functions/mv.js';
export { nameRev } from './functions/name-rev.js';
export { pull } from './functions/pull.js';
export { push } from './functions/push.js';
export { rebase } from './functions/rebase.js';
export {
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
} from './functions/remote.js';
export { isBare, isWorktree, raw } from './functions/repository.js';
export { reset } from './functions/reset.js';
export { restore } from './functions/restore.js';
export { revert } from './functions/revert.js';
export { rm } from './functions/rm.js';
export { shortlog } from './functions/shortlog.js';
export { show } from './functions/show.js';
export {
  stashApply,
  stashBranch,
  stashClear,
  stashCreate,
  stashDrop,
  stashList,
  stashPop,
  stashPush,
  stashShow,
  stashStore,
} from './functions/stash.js';
export { status } from './functions/status.js';
export {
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
} from './functions/submodule.js';
// `switch` is a reserved word: use it as `git.switch(repo, ...)`, or import it under another
// name (`import { switch as switchBranch } from 'type-git'`).
export { switchBranch as switch } from './functions/switch.js';
export { tagCreate, tagDelete, tagList, tagShow } from './functions/tag.js';
export {
  worktreeAdd,
  worktreeList,
  worktreeLock,
  worktreeMove,
  worktreePrune,
  worktreeRemove,
  worktreeRepair,
  worktreeUnlock,
} from './functions/worktree.js';

// Parsers (for advanced usage)
export {
  detectErrorCategory,
  GIT_LOG_FORMAT,
  type GitProgressInfo,
  type LfsProgressInfo,
  type LsRemoteRef,
  type LsTreeObjectType,
  type ParsedCommit,
  type ParsedLsTreeEntry,
  type ParsedWorktree,
  type PorcelainV2Entry,
  parseGitLog,
  parseGitProgress,
  parseJson,
  parseKeyValue,
  parseLfsProgress,
  parseLines,
  parseLsRemote,
  parseLsTree,
  parsePorcelainV2,
  parseRecords,
  parseWorktreeList,
} from './parsers/index.js';
// Runner
export { CliRunner, type CliRunnerOptions } from './runner/index.js';
