/**
 * Details Git prints beside the line a `GitError` message is read from, which the message would
 * lose: every conflicted path of a merge (Git prints one `CONFLICT (...)` line per path, on
 * standard output, and a path with a line feed in it as it is, so its line stops there), the paths behind a rebase, cherry-pick or revert that `could not apply` a
 * commit, that `stash pop` kept the entry after a conflict, and that Git refused a commit for want
 * of an identity (`Author identity unknown` before `fatal: unable to auto-detect email address`),
 * and the settings a `pull` of divergent branches asks for (the `git config pull.rebase false`,
 * `pull.rebase true` and `pull.ff only` lines of its hint).
 */

import { limitedList } from '../core/error-states.js';

const CONFLICT_LINE = /^CONFLICT \(.*$/gm;
// `could not apply <sha>... <subject>` (rebase, cherry-pick), `could not revert ...` (revert), and
// Git 2.25's am-based rebase, which says only `Failed to merge in the changes.`.
const STOPPED_ON_COMMIT = /^(?:could not (?:apply|revert) |Failed to merge in the changes\.)/i;
const STASH_KEPT = /^The stash entry is kept in case you need it again\.\r?$/m;
const IDENTITY_UNKNOWN = /^((?:Author|Committer) identity unknown)\r?$/m;
const IDENTITY_REFUSAL =
  /^(?:unable to auto-detect email address|empty ident name|no email was given)/i;
// Git 2.27 and later: `hint:   git config pull.rebase false  # merge` (the comment translated).
const DIVERGENT_PULL = /^Need to specify how to reconcile divergent branches\.\r?$/m;
const PULL_SETTING = /^hint:\s+(git config pull\.(?:rebase|ff) \S+.*?)\r?$/gm;

/** `message` with the details of `stdout` and `stderr` that it leaves out. */
export function withMessageDetails(message: string, stdout: unknown, stderr: string): string {
  let result = message;
  if (typeof stdout === 'string') {
    const conflicts = [...stdout.matchAll(CONFLICT_LINE)].map(([line]) => line.trimEnd());
    if (conflicts.length > 0) {
      if (result.startsWith('CONFLICT (') || result.startsWith('hint: ')) {
        // The message is the first of them, or the hint ort prints beside a submodule's conflict
        // (`Recursive merging with submodules currently only supports trivial cases.`): name
        // every path.
        result = limitedList(conflicts).join('\n');
      } else if (STOPPED_ON_COMMIT.test(result) && !result.includes('\nCONFLICT (')) {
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
  // Only for Git's refusal of a pull of divergent branches (Git 2.33 and later), whose hint they
  // are: a hook can print such lines too.
  const settings = DIVERGENT_PULL.test(result)
    ? [...stderr.matchAll(PULL_SETTING)].map(([, line]) => (line as string).trimEnd())
    : [];
  if (settings.length > 0 && !result.includes('\ngit config pull.')) {
    result = [result, ...settings].join('\n');
  }
  return result;
}
