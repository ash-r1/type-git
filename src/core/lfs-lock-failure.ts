/**
 * Recognition of the `git lfs lock` and `git lfs unlock` failures that are not a network or
 * authentication error, for `GitError.lfsLockFailure()`. The wording is git-lfs's own
 * (commands/command_lock.go, command_unlock.go and locking/locks.go in 3.x; `Lock failed:` and
 * `unable to get lock id: lfs: ...` in 2.x); what follows `failed:` is the lock server's message.
 */

import { commandIndex } from './redact.js';

/**
 * Why a lock or unlock failed:
 * - `lock-refused`: the server refused `git lfs lock` (the file is already locked, by anyone, or
 *   the user may not lock it). The server's own message, which says which, is in `message`.
 * - `unlock-refused`: the server refused `git lfs unlock` (the lock belongs to someone else and
 *   `force` was not set, the ID names no lock, or the user may not unlock).
 * - `no-matching-lock`: `git lfs unlock <path>` found no lock for the path.
 * - `uncommitted-changes`: `git lfs unlock` refused a file with uncommitted changes (`force` unlocks
 *   it anyway).
 */
export type LfsLockFailure =
  | 'lock-refused'
  | 'unlock-refused'
  | 'no-matching-lock'
  | 'uncommitted-changes';

const LOCK_REFUSED = /^(?:Locking .+ failed|Lock failed): /m;
const NO_MATCHING_LOCK = /^unable to get lock (?:ID|id): (?:lfs: )?no matching locks found\r?$/m;
const UNCOMMITTED = /^Cannot unlock file with uncommitted changes\r?$/m;
const UNLOCK_BY_ID_REFUSED = /^Unable to unlock .+: /m;
/**
 * A request that failed before the lock server answered: Go's url.Error (`Post "<url>": <cause>`,
 * or `Post <url>: <cause>` from git-lfs built with Go 1.13 or earlier), alone or after the lock
 * prefix, such as a TLS certificate failure. The server's refusal carries its own message instead.
 */
const REQUEST_FAILED =
  /^(?:(?:Locking .+ failed|Lock failed|Unable to unlock .+|unable to get lock (?:ID|id)): )?(?:Get|Post|Put|Delete) "?https?:\/\/[^"\s]*"?: /m;
/** git-lfs's own unlock failures that are not the server's refusal. */
const UNLOCK_OWN_FAILURE =
  /^(?:unable to get lock (?:ID|id): |Unable to determine path: |Exactly one of --id or a set of paths must be provided|warning: |fatal: |error: )/;

/**
 * The git-lfs subcommand of `argv` (`git [-C <dir>] [-c ...] lfs <subcommand> ...`), found after
 * Git's global options and their values, so a directory named `lfs` is not taken for the command.
 */
export function lfsSubcommand(argv: readonly string[]): 'lock' | 'unlock' | undefined {
  const command = commandIndex(argv);
  const subcommand = argv[command + 1];
  return command !== -1 &&
    argv[command] === 'lfs' &&
    (subcommand === 'lock' || subcommand === 'unlock')
    ? subcommand
    : undefined;
}

/**
 * The lock failure `stderr` reports for `argv`, or `undefined`. A network or authentication
 * error inside the same line is the caller's to rule out (by category).
 */
export function lfsLockFailure(
  argv: readonly string[],
  stderr: string,
): LfsLockFailure | undefined {
  const subcommand = lfsSubcommand(argv);
  if (subcommand !== undefined && REQUEST_FAILED.test(stderr)) {
    return undefined;
  }
  if (subcommand === 'lock') {
    return LOCK_REFUSED.test(stderr) ? 'lock-refused' : undefined;
  }
  if (subcommand !== 'unlock') {
    return undefined;
  }
  if (UNCOMMITTED.test(stderr)) {
    return 'uncommitted-changes';
  }
  if (NO_MATCHING_LOCK.test(stderr)) {
    return 'no-matching-lock';
  }
  if (UNLOCK_BY_ID_REFUSED.test(stderr)) {
    return 'unlock-refused';
  }
  // `git lfs unlock <path>` prints the server's refusal alone on its line (the cause of the
  // unlock error, command_unlock.go handleUnlockError), such as `lock is owned by <name>`.
  const lines = stderr.split(/\r?\n/).filter((line) => line.trim() !== '');
  return lines.length > 0 && lines.every((line) => !UNLOCK_OWN_FAILURE.test(line))
    ? 'unlock-refused'
    : undefined;
}
