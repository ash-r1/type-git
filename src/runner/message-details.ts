/**
 * Details Git prints beside the line a `GitError` message is read from, which the message would
 * lose: every conflicted path of a merge (Git prints one `CONFLICT (...)` line per path, on
 * standard output), the paths behind a rebase, cherry-pick or revert that `could not apply` a
 * commit, that `stash pop` kept the entry after a conflict, and that Git refused a commit for want
 * of an identity (`Author identity unknown` before `fatal: unable to auto-detect email address`).
 */

import { limitedList } from '../core/error-states.js';

const CONFLICT_LINE = /^CONFLICT \(.*$/gm;
const COULD_NOT_APPLY = /^could not apply /i;
const STASH_KEPT = /^The stash entry is kept in case you need it again\.\r?$/m;
const IDENTITY_UNKNOWN = /^((?:Author|Committer) identity unknown)\r?$/m;
const IDENTITY_REFUSAL =
  /^(?:unable to auto-detect email address|empty ident name|no email was given)/i;

/** `message` with the details of `stdout` and `stderr` that it leaves out. */
export function withMessageDetails(message: string, stdout: unknown, stderr: string): string {
  let result = message;
  if (typeof stdout === 'string') {
    const conflicts = [...stdout.matchAll(CONFLICT_LINE)].map(([line]) => line.trimEnd());
    if (conflicts.length > 0) {
      if (result.startsWith('CONFLICT (')) {
        // The message is the first of them; name every path.
        result = limitedList(conflicts).join('\n');
      } else if (COULD_NOT_APPLY.test(result) && !result.includes('\nCONFLICT (')) {
        result = [result, ...limitedList(conflicts)].join('\n');
      }
    }
    const kept = STASH_KEPT.exec(stdout)?.[0]?.trimEnd();
    if (kept !== undefined && !result.includes(kept)) {
      result = `${result}\n${kept}`;
    }
  }
  const identity = IDENTITY_UNKNOWN.exec(stderr)?.[1];
  if (identity !== undefined && IDENTITY_REFUSAL.test(result)) {
    result = `${identity}: ${result}`;
  }
  return result;
}
