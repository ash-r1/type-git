import { addConstraints } from './commands/add.js';
import { checkoutBranchConstraints } from './commands/checkout-branch.js';
import { checkoutPathConstraints } from './commands/checkout-path.js';
import { cherryPickConstraints } from './commands/cherry-pick.js';
import { cleanConstraints } from './commands/clean.js';
import { cloneConstraints } from './commands/clone.js';
import { commitConstraints, commitDryRunConstraints } from './commands/commit.js';
import { configGetConstraints } from './commands/config-get.js';
import { configListConstraints } from './commands/config-list.js';
import { describeConstraints } from './commands/describe.js';
import { diffConstraints } from './commands/diff.js';
import { fetchConstraints } from './commands/fetch.js';
import { grepConstraints, grepFilesConstraints } from './commands/grep.js';
import { initConstraints } from './commands/init.js';
import { lfsCheckoutConstraints } from './commands/lfs-checkout.js';
import { lfsFetchConstraints } from './commands/lfs-fetch.js';
import { lfsLocksConstraints } from './commands/lfs-locks.js';
import { lfsLsFilesConstraints } from './commands/lfs-ls-files.js';
import { lfsMigrateExportConstraints } from './commands/lfs-migrate-export.js';
import { lfsMigrateImportConstraints } from './commands/lfs-migrate-import.js';
import { lfsMigrateInfoConstraints } from './commands/lfs-migrate-info.js';
import { lfsPruneConstraints } from './commands/lfs-prune.js';
import { lfsPullConstraints } from './commands/lfs-pull.js';
import { lfsPushConstraints } from './commands/lfs-push.js';
import { lfsStatusConstraints } from './commands/lfs-status.js';
import { logConstraints } from './commands/log.js';
import { lsFilesConstraints } from './commands/ls-files.js';
import { lsRemoteConstraints } from './commands/ls-remote.js';
import { lsTreeConstraints } from './commands/ls-tree.js';
import { mergeConstraints } from './commands/merge.js';
import { pullConstraints } from './commands/pull.js';
import { pushConstraints } from './commands/push.js';
import { rebaseConstraints } from './commands/rebase.js';
import { remoteAddConstraints } from './commands/remote-add.js';
import { remoteSetHeadConstraints } from './commands/remote-set-head.js';
import { resetConstraints } from './commands/reset.js';
import { restoreConstraints } from './commands/restore.js';
import { revertConstraints } from './commands/revert.js';
import { rmConstraints } from './commands/rm.js';
import { showConstraints } from './commands/show.js';
import { stashPushConstraints } from './commands/stash-push.js';
import { stashShowConstraints } from './commands/stash-show.js';
import { statusConstraints } from './commands/status.js';
import { submoduleSummaryConstraints } from './commands/submodule-summary.js';
import { submoduleUpdateConstraints } from './commands/submodule-update.js';
import { switchConstraints } from './commands/switch.js';
import { tagCreateConstraints } from './commands/tag-create.js';
import { worktreeAddConstraints } from './commands/worktree-add.js';
import type { Constraint } from './model.js';

/** Version-pinned evidence records a reviewed baseline, not a claim about every Git version. */
export const COMMAND_CONSTRAINTS = {
  lfsMigrateInfo: lfsMigrateInfoConstraints,
  lfsMigrateImport: lfsMigrateImportConstraints,
  lfsMigrateExport: lfsMigrateExportConstraints,
  reset: resetConstraints,
  rm: rmConstraints,
  stashPush: stashPushConstraints,
  tagCreate: tagCreateConstraints,
  submoduleUpdate: submoduleUpdateConstraints,
  remoteAdd: remoteAddConstraints,
  lfsCheckout: lfsCheckoutConstraints,
  lfsLocks: lfsLocksConstraints,
  clone: cloneConstraints,
  init: initConstraints,
  lsRemote: lsRemoteConstraints,
  lsFiles: lsFilesConstraints,
  lsTree: lsTreeConstraints,
  status: statusConstraints,
  log: logConstraints,
  show: showConstraints,
  fetch: fetchConstraints,
  push: pushConstraints,
  add: addConstraints,
  checkoutBranch: checkoutBranchConstraints,
  checkoutPath: checkoutPathConstraints,
  commit: commitConstraints,
  commitDryRun: commitDryRunConstraints,
  diff: diffConstraints,
  merge: mergeConstraints,
  pull: pullConstraints,
  switch: switchConstraints,
  cherryPick: cherryPickConstraints,
  revert: revertConstraints,
  rebase: rebaseConstraints,
  restore: restoreConstraints,
  clean: cleanConstraints,
  worktreeAdd: worktreeAddConstraints,
  remoteSetHead: remoteSetHeadConstraints,
  configGet: configGetConstraints,
  configList: configListConstraints,
  lfsPull: lfsPullConstraints,
  lfsPush: lfsPushConstraints,
  lfsFetch: lfsFetchConstraints,
  lfsPrune: lfsPruneConstraints,
  lfsStatus: lfsStatusConstraints,
  lfsLsFiles: lfsLsFilesConstraints,
  grep: grepConstraints,
  grepFiles: grepFilesConstraints,
  describe: describeConstraints,
  stashShow: stashShowConstraints,
  submoduleSummary: submoduleSummaryConstraints,
} as const satisfies Record<string, readonly Constraint[]>;

export type CommandName = keyof typeof COMMAND_CONSTRAINTS;
