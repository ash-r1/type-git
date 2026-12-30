/** Parsers for `git fetch --porcelain` and `git push --porcelain` (stdout). */
import type { FetchRefUpdate, PushRefUpdate } from '../core/repo.js';
import { GitError } from '../core/types.js';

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

const OID = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/;

function malformed(command: string, line: string): GitError {
  return new GitError(
    'ParseError',
    `${command}: unexpected line in --porcelain output: ${JSON.stringify(line)}`,
    {},
  );
}

/**
 * `git fetch --porcelain` writes `<flag> <old-oid> <new-oid> <local-ref>` per ref
 * (builtin/fetch.c, DISPLAY_FORMAT_PORCELAIN). A ref name has no space, so the line splits on
 * the first three spaces; the flag itself can be a space (a fast-forward).
 */
export function parseFetchPorcelain(stdout: string): FetchRefUpdate[] {
  const updates: FetchRefUpdate[] = [];
  for (const raw of stdout.split('\n')) {
    const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
    if (line === '') {
      continue;
    }
    const status = FETCH_STATUS[line[0] ?? ''];
    const [oldOid, newOid, ref, ...rest] = line.slice(2).split(' ');
    if (
      status === undefined ||
      line[1] !== ' ' ||
      oldOid === undefined ||
      newOid === undefined ||
      !OID.test(oldOid) ||
      !OID.test(newOid) ||
      ref === undefined ||
      ref === '' ||
      rest.length > 0
    ) {
      throw malformed('fetch', line);
    }
    updates.push({ status, oldOid: oidOrNull(oldOid), newOid: oidOrNull(newOid), ref });
  }
  return updates;
}

/** One `<flag>\t<from>:<to>\t<summary>[ (<reason>)]` line, or undefined. */
function pushLine(line: string, url: string): PushRefUpdate | undefined {
  const fields = line.split('\t');
  if (fields.length !== 3) {
    return undefined;
  }
  const [flag, refs, rest] = fields as [string, string, string];
  const status = PUSH_STATUS[flag];
  // The source is a ref name, `(delete)` or empty, so the last colon separates it.
  const colon = refs.lastIndexOf(':');
  if (status === undefined || colon === -1) {
    return undefined;
  }
  const from = refs.slice(0, colon);
  const ref = refs.slice(colon + 1);
  // transport.c prints the summary, then ` (<reason>)` when there is one; a remote's reason
  // can hold anything, so only the first ` (` ends the summary.
  const open = rest.indexOf(' (');
  const summary = open === -1 ? rest : rest.slice(0, open);
  const reason = open !== -1 && rest.endsWith(')') ? rest.slice(open + 2, -1) : undefined;
  return {
    url,
    status,
    source: from === '' || from === '(delete)' ? null : from,
    ref,
    summary,
    ...(reason !== undefined ? { reason } : {}),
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
