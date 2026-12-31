/**
 * Core module exports
 */

export * from './adapters.js';
export * from './clone-config.js';
export * from './env.js';
export * from './git.js';
export type { LfsLockFailure } from './lfs-lock-failure.js';
export type {
  CommitAuthor,
  CommitDate,
  CommitFixup,
  CommitLiterals,
  NewBranchName,
  RefSortKey,
  RefusedLiteral,
  SwitchTarget,
} from './literal-values.js';
export type { GitPushRejection } from './push-rejection.js';
export * from './repo.js';
export * from './types.js';
