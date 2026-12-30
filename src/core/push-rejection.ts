/** Recognition of the refs a push reports as rejected, for `GitError.pushRejections()`. */

/** One ref that `git push` reports as rejected. */
export type GitPushRejection = {
  /**
   * The ref on the remote side as Git prints it, shortened: `main` for `refs/heads/main` and `v1`
   * (in full, `refs/heads/main`, when read from the lines of `push(repo, { porcelain: true })`)
   * for `refs/tags/v1`, so a branch and a tag of the same name look alike.
   */
  ref: string;
  /**
   * The local side as it was given (`main`, `HEAD@{1 day ago}`) when Git prints one
   * (`main -> main`). Absent for most deletions; a deletion with a lease prints `(delete)`.
   * For a ref the remote rejected, a source that itself holds ` -> <word> (` is cut at its own
   * arrow, since the remote's reason may hold ` -> ` as well.
   */
  source?: string;
  /**
   * Git's reason in parentheses: `fetch first` (the remote has commits that were not fetched),
   * `non-fast-forward`, `stale info`, `already exists`, `pre-receive hook declined`,
   * `atomic push failed`, ... Empty when Git prints none, as for a remote helper that gives no
   * message.
   */
  reason: string;
  /**
   * `true` when the remote refused the update or failed to report it (`[remote rejected]`,
   * `[remote failure]`), `false` when Git refused it (`[rejected]`).
   */
  remote: boolean;
};

// transport.c prints ` ! [rejected]        <src> -> <dst> (<reason>)` or, for a deletion,
// ` ! [remote rejected] <dst> (<reason>)`, padded to a column after the status only; the reason
// is left out when Git has none. The source is printed as given and can contain spaces
// (`HEAD@{1 day ago}`); the destination is a ref name, which has no ASCII space. A remote's
// reason can contain anything, ` -> ` included. fetch pads its ref columns and puts two spaces
// before the reason (`v1         -> v1  (would clobber existing tag)`), which never reads as one
// of these lines. The line is read by position, without a backtracking pattern, because a
// remote controls part of it.
const STATUS = /^ ! \[(rejected|remote rejected|remote failure)\] +/;
// color.transport=always colours the status; SGR sequences are removed before matching.
// biome-ignore lint/suspicious/noControlCharactersInRegex: matching terminal escape sequences
const SGR = /\u001b\[[0-9;]*m/g;

/**
 * `<ref>` or `<ref> (<reason>)` from `start` to the end of `text`, or undefined. Reads by index
 * so that trying each ` -> ` of a line stays linear.
 */
function refAndReason(text: string, start: number): { ref: string; reason: string } | undefined {
  const space = text.indexOf(' ', start);
  if (space === start || start >= text.length) {
    return undefined;
  }
  if (space === -1) {
    return { ref: text.slice(start), reason: '' };
  }
  if (text[space + 1] === '(' && text.endsWith(')') && space + 1 < text.length - 1) {
    return { ref: text.slice(start, space), reason: text.slice(space + 2, -1) };
  }
  return undefined;
}

// A revision expression that can hold a space (`@{1 day ago}`, `^{/fix (bug)}`, `:/fix (bug)`,
// `rev:path`) has one of these before its first space; a ref name has none of them.
const NOT_IN_REF_NAME = /[\^:~?*[\\]|@\{/;

/** One status line, or undefined when it is not a rejection that push prints. */
function rejectionOf(line: string): GitPushRejection | undefined {
  const status = STATUS.exec(line);
  if (!status) {
    return undefined;
  }
  const remote = status[1] !== 'rejected';
  const rest = line.slice(status[0].length);
  // A deletion prints a ref name, whose reason may hold ` -> `; a source that is a revision
  // expression with a space never reads as one.
  const deletion = refAndReason(rest, 0);
  if (deletion && !NOT_IN_REF_NAME.test(deletion.ref)) {
    return { ...deletion, remote };
  }
  // The source may hold ` -> ` too. Git's own reasons (`[rejected]`) never do, so there the
  // last arrow that leaves `<ref>[ (<reason>)]` is the separator. A remote's reason can hold
  // ` -> `, so for `[remote rejected]` and `[remote failure]` the first such arrow is; a source
  // that holds ` -> <word> (` is then misread, which needs an unusual revision expression
  // (`:/a -> b (c)`).
  const next = remote
    ? (from: number) => rest.indexOf(' -> ', from + 1)
    : (from: number) => (from <= 0 ? -1 : rest.lastIndexOf(' -> ', from - 1));
  for (
    let arrow = remote ? rest.indexOf(' -> ') : rest.lastIndexOf(' -> ');
    arrow !== -1;
    arrow = next(arrow)
  ) {
    if (arrow === 0 || rest[arrow - 1] === ' ') {
      continue;
    }
    const update = refAndReason(rest, arrow + 4);
    if (update) {
      return { ref: update.ref, source: rest.slice(0, arrow), reason: update.reason, remote };
    }
  }
  return undefined;
}

/**
 * The refs that a `git push` reports as rejected on `stderr`, in the order Git prints them.
 * Git does not translate these lines (transport.c prints them without gettext), so they read the
 * same with `localizedMessages: true`. A remote's message is copied into these lines
 * as it sent it, so a remote can also make up entries: treat them as data the remote controls.
 */
export function parsePushRejections(stderr: string): GitPushRejection[] {
  const rejections: GitPushRejection[] = [];
  for (const line of stderr.replace(SGR, '').split(/\r\n|\r|\n/)) {
    const rejection = rejectionOf(line);
    if (rejection) {
      rejections.push(rejection);
    }
  }
  return rejections;
}

// `git push --porcelain` writes the status lines to stdout instead: `!\t<src>:<dst>\t[rejected]
// (<reason>)`, with full ref names and `(delete)` or nothing as the source of a deletion
// (transport.c, print_ref_status). The source is a ref name or `(delete)`, so the last colon
// before the second tab separates it.
const LINE_BREAK = /\r\n|\n/;
const PORCELAIN_STATUS = /^\[(rejected|remote rejected|remote failure)\](?: \((.*)\))?$/s;

/** The refs that a `git push --porcelain` reports as rejected on `stdout`, in Git's order. */
export function parsePorcelainPushRejections(stdout: string): GitPushRejection[] {
  const rejections: GitPushRejection[] = [];
  for (const line of stdout.split(LINE_BREAK)) {
    // A remote's reason can hold a tab, so only the first two tabs separate fields.
    const [flag, refs, ...tail] = line.split('\t');
    if (flag !== '!' || refs === undefined || tail.length === 0) {
      continue;
    }
    const colon = refs.lastIndexOf(':');
    const status = PORCELAIN_STATUS.exec(tail.join('\t'));
    if (colon === -1 || !status) {
      continue;
    }
    const source = refs.slice(0, colon);
    rejections.push({
      ref: refs.slice(colon + 1),
      ...(source !== '' ? { source } : {}),
      reason: status[2] ?? '',
      remote: status[1] !== 'rejected',
    });
  }
  return rejections;
}
