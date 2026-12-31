/** Parsers for `git fetch --porcelain` and `git push --porcelain` (stdout). */
import { redactText } from './redact.js';

/**
 * One ref that `fetch(repo, { porcelain: true })` reports, from a line of `git fetch --porcelain`.
 */
export type FetchRefUpdate = {
  /**
   * What Git did: `'fast-forward'`, `'forced'` (a forced update), `'new'` (a new ref),
   * `'tag-updated'`, `'pruned'` (deleted with `prune` or `pruneTags`), `'up-to-date'` (listed
   * only with `verbose`) or `'rejected'`. A rejected ref makes Git exit 1, so `fetch()` rejects
   * instead and this status is not returned; Git then prints the `!` line on stdout only, so the
   * error's `stderr` does not hold the reason.
   */
  status: 'fast-forward' | 'forced' | 'new' | 'tag-updated' | 'pruned' | 'up-to-date' | 'rejected';
  /** Object ID before the update; `null` for a new ref. */
  oldOid: string | null;
  /** Object ID after the update; `null` for a pruned ref. */
  newOid: string | null;
  /** The local ref, in full (`refs/remotes/origin/main`, `refs/tags/v1`), or `FETCH_HEAD`. */
  ref: string;
};

/** One ref that `push(repo, { porcelain: true })` reports, from a line of `git push --porcelain`. */
export type PushRefUpdate = {
  /** The push URL the line belongs to, as Git prints it after `To `. */
  url: string;
  /**
   * What happened: `'fast-forward'`, `'forced'` (a forced update), `'new'` (a new ref),
   * `'deleted'`, `'up-to-date'` or `'rejected'` (Git then exits 1 and `push()` rejects).
   */
  status: 'fast-forward' | 'forced' | 'new' | 'deleted' | 'up-to-date' | 'rejected';
  /**
   * The local side as Git prints it: a branch or tag in full (`refs/heads/main`), other
   * revisions as given (`HEAD@{1 minute ago}`, `:/fix`); `null` for a deletion (a deletion with a
   * lease prints `(delete)`, which is also `null`).
   */
  source: string | null;
  /** The remote ref in full (`refs/heads/main`, `refs/tags/v1`). */
  ref: string;
  /**
   * Git's summary: `[new branch]`, `[new tag]`, `[deleted]`, `[up to date]`, `[rejected]`,
   * `[remote rejected]`, or the abbreviated range (`1a2b3c4..5d6e7f8`, `...` when forced).
   */
  summary: string;
  /** Git's reason in parentheses (`non-fast-forward`, `forced update`, ...), when it gives one. */
  reason?: string;
};

const FETCH_STATUS: Record<string, FetchRefUpdate['status']> = {
  ' ': 'fast-forward',
  '+': 'forced',
  '*': 'new',
  t: 'tag-updated',
  '-': 'pruned',
  '=': 'up-to-date',
  '!': 'rejected',
};

const PUSH_STATUS: Record<string, PushRefUpdate['status']> = {
  ' ': 'fast-forward',
  '+': 'forced',
  '*': 'new',
  '-': 'deleted',
  '=': 'up-to-date',
  '!': 'rejected',
};

const ZERO_OID = /^0+$/;

/** An object ID, or `null` for Git's all-zero ID (no object). */
function oidOrNull(oid: string): string | null {
  return ZERO_OID.test(oid) ? null : oid;
}

// `<flag> <old-oid> <new-oid> <local-ref>` (builtin/fetch.c, display_ref_update with
// DISPLAY_FORMAT_PORCELAIN); the flag itself can be a space. A ref name has no ASCII space or
// control character (refs.c, check_refname_component), but other Unicode spaces are allowed.
const FETCH_LINE =
  // biome-ignore lint/suspicious/noControlCharactersInRegex: check_refname_format refuses them.
  /^([ +*t=!-]) ([0-9a-f]{40}(?:[0-9a-f]{24})?) ([0-9a-f]{40}(?:[0-9a-f]{24})?) ([^\x00-\x20\x7f]+)$/;

/**
 * The ref lines of `git fetch --porcelain`, in order. Other lines are skipped: Git also prints
 * a `remote.<name>.followRemoteHEAD=warn` notice (`'HEAD' at 'origin' is ...`) on stdout, and a
 * fetch of several remotes in parallel (`jobs`, `fetch.parallel`) sends the ref lines of each
 * remote to stderr, so the caller passes both streams.
 */
export function parseFetchPorcelain(...outputs: string[]): FetchRefUpdate[] {
  const updates: FetchRefUpdate[] = [];
  for (const output of outputs) {
    for (const raw of output.split('\n')) {
      const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
      const match = FETCH_LINE.exec(line);
      const status = match ? FETCH_STATUS[match[1] as string] : undefined;
      if (!match || status === undefined) {
        continue;
      }
      updates.push({
        status,
        oldOid: oidOrNull(match[2] as string),
        newOid: oidOrNull(match[3] as string),
        ref: match[4] as string,
      });
    }
  }
  return updates;
}

// `<flag>\t<from>:<to>\t<rest>` (transport.c, print_ref_status). Git writes the source as the
// caller spelled it, so it can hold a tab or a colon (`:/<text>` names a commit by its message);
// the destination is a full ref name (`refs/...`), which holds neither. The rest (summary and
// reason) can hold a tab too, so the source ends at the first `:refs/...` that a tab and a summary
// follow: a bracketed word (`[new branch]`, `[rejected]`, ...) or `<old>..<new>` /
// `<old>...<new>`. A source that itself holds such a sequence cannot be told apart.
const PUSH_LINE = /^(.)\t(.*?):(refs\/[^\t:]*)\t((?:\[|[0-9a-f]+\.\.).*)$/s;

/** The fields of one `git push --porcelain` status line, or undefined for any other line. */
export function splitPushPorcelainLine(
  line: string,
): { flag: string; source: string; ref: string; rest: string } | undefined {
  const match = PUSH_LINE.exec(line);
  return match
    ? {
        flag: match[1] as string,
        source: match[2] as string,
        ref: match[3] as string,
        rest: match[4] as string,
      }
    : undefined;
}

/** One `<flag>\t<from>:<to>\t<summary>[ (<reason>)]` line, or undefined. */
function pushLine(line: string, url: string): PushRefUpdate | undefined {
  const fields = splitPushPorcelainLine(line);
  const status = fields ? PUSH_STATUS[fields.flag] : undefined;
  if (!fields || status === undefined) {
    return undefined;
  }
  const { source: from, ref, rest } = fields;
  // transport.c prints the summary, then ` (<reason>)` when there is one; a remote's reason
  // can hold anything, so only the first ` (` ends the summary.
  const open = rest.indexOf(' (');
  const summary = open === -1 ? rest : rest.slice(0, open);
  const reason = open !== -1 && rest.endsWith(')') ? rest.slice(open + 2, -1) : undefined;
  return {
    // Git hides user information in the `To` line already; redacted like a GitError's text too
    url: redactText(url),
    status,
    source: from === '' || from === '(delete)' ? null : from,
    ref,
    summary,
    ...(reason !== undefined ? { reason: redactText(reason) } : {}),
  };
}

/**
 * `git push --porcelain` writes `To <url>`, one line per ref and `Done` for each push URL
 * (transport.c, print_ref_status with TRANSPORT_PUSH_PORCELAIN). Git 2.25 leaves `Done` out when
 * the remote rejected an update. Other lines (a remote helper's own output) are skipped.
 */
export function parsePushPorcelain(stdout: string): PushRefUpdate[] {
  const updates: PushRefUpdate[] = [];
  let url: string | undefined;
  for (const raw of stdout.split('\n')) {
    const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
    if (line.startsWith('To ')) {
      url = line.slice(3);
      continue;
    }
    if (url === undefined || line === 'Done' || line === '') {
      continue;
    }
    const update = pushLine(line, url);
    if (update) {
      updates.push(update);
    }
  }
  return updates;
}
