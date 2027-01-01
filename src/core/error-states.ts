/**
 * Recognition of the Git messages behind `GitError.isUnresolvedConflict()`,
 * `GitError.wouldOverwriteLocalChanges()`, `GitError.isNotRepository()` and
 * `GitError.isRevisionNotFound()`.
 *
 * Each check reads only Git's own lines of `stderr` (a remote's `remote: ...` lines and `hint:`
 * lines do not count), in the English wording that Git 2.30 to 2.98 use. A line may follow a
 * progress update that ends with a bare `\r`, so `\r` ends a line too.
 */

const LINE_BREAK = /\r\n|\r|\n/;

function someLine(stderr: string, patterns: readonly RegExp[]): boolean {
  for (const line of stderr.split(LINE_BREAK)) {
    if (patterns.some((pattern) => pattern.test(line))) {
      return true;
    }
  }
  return false;
}

/**
 * advice.c `error_resolve_conflict()` (`Committing`, `Merging`, `Pulling`, `Cherry-picking`,
 * `Reverting` and, from Git 2.42, `Rebasing`; Git before 2.42 words any other command as
 * `It is not possible to <cmd> because ...`), its `die_resolve_conflict()` follow-up, and
 * checkout.c's refusal to switch branches.
 */
const UNRESOLVED_CONFLICT: readonly RegExp[] = [
  /^error: (?:Committing|Merging|Pulling|Cherry-picking|Reverting|Rebasing) is not possible because you have unmerged files\.$/,
  /^error: It is not possible to \S+ because you have unmerged files\.$/,
  /^fatal: Exiting because of an unresolved conflict\.$/,
  /^error: you need to resolve your current index first$/,
];

/**
 * `git rebase --continue` with paths still unmerged prints this (after `<path>: needs merge`) on
 * standard output, not on `stderr`, and exits 1.
 */
export const REBASE_UNRESOLVED = /^You must edit all merge conflicts and then\r?$/m;

/**
 * Git prints the same refusal for unstaged changes with nothing unmerged; unmerged paths come
 * with a `<path>: needs merge` line before it.
 */
const NEEDS_MERGE = /: needs merge\r?$/m;

/** Whether `stdout` holds `rebase --continue`'s refusal over unmerged paths. */
export function rebaseUnresolved(stdout: string): boolean {
  return REBASE_UNRESOLVED.test(stdout) && NEEDS_MERGE.test(stdout);
}

/** Whether Git refused because the index still holds unmerged paths. */
export function hasUnresolvedConflict(stderr: string, stdout = ''): boolean {
  return someLine(stderr, UNRESOLVED_CONFLICT) || rebaseUnresolved(stdout);
}

/** The `error:` line of {@link UNRESOLVED_CONFLICT} that says which command was refused. */
export function unresolvedConflictReason(lines: readonly string[]): string | undefined {
  const line = lines.find(
    (candidate) =>
      candidate.startsWith('error: ') && UNRESOLVED_CONFLICT.some((p) => p.test(candidate)),
  );
  return line?.slice('error: '.length);
}

/**
 * unpack-trees.c (the porcelain messages that name the command, and the plain ones that name an
 * entry), merge.c / merge-ort-wrappers.c before a merge strategy runs (a staged change in the
 * way), and sequencer.c.
 */
const LOCAL_CHANGES: readonly RegExp[] = [
  /^error: Your local changes to the following files would be overwritten by .+:$/,
  // merge-ort-wrappers.c of Git 2.34 to 2.37 prints merge's own check without `error: `.
  /^Your local changes to the following files would be overwritten by merge:$/,
  /^error: The following untracked working tree files would be (?:overwritten|removed) by .+:$/,
  /^error: Updating the following directories would lose untracked files in them:$/,
  /^error: your local changes would be overwritten by .+\.$/,
];

/**
 * The per-entry forms quote the path as it is, so a path with a line feed spreads the message
 * over several lines. Each form is a line that begins with the opening text and a later line that
 * ends with the closing text; the two are found separately so that the check stays linear in the
 * size of `stderr`.
 */
const LOCAL_CHANGES_ENTRY: readonly (readonly [opening: RegExp, closing: RegExp])[] = [
  [/^error: Updating '/m, /' would lose untracked files in it$/m],
  [/^error: Entry '/m, /' (?:not uptodate|would be overwritten by merge)\. Cannot merge\.$/m],
  [/^error: Untracked working tree file '/m, /' would be (?:overwritten|removed) by merge\.$/m],
];

/**
 * A line that ends the paths a refusal lists: Git's advice after them (`Please commit ...`,
 * `Please move or remove ...`, or an empty line when the advice is off), `Aborting`, merge's
 * `Merge with strategy <name> failed.`, or another message. Paths are printed as they are, so a
 * path with a line feed continues on a line of its own.
 */
const LIST_END = /^(?:Please |Aborting$|Merge with strategy |(?:error|fatal|warning|hint): |$)/;

/**
 * The refusal as Git words it, with the paths it lists: each header line of
 * {@link LOCAL_CHANGES} that ends with `:` (without `error: `) together with the path lines that
 * follow it up to {@link LIST_END} (a tab before each path; merge's own check before a strategy
 * runs prints one line of space-separated paths after two spaces), and each one-line per-entry
 * form, once; several refusals are joined by
 * line feeds. `undefined` when `lines` (Git's message lines, without line ends) hold no refusal
 * that lists paths.
 */
export function localChangesMessage(lines: readonly string[]): string | undefined {
  const blocks: string[] = [];
  const entries: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] as string;
    if (line.endsWith(':') && LOCAL_CHANGES.some((pattern) => pattern.test(line))) {
      const paths: string[] = [];
      while (i + 1 < lines.length && !LIST_END.test(lines[i + 1] as string)) {
        i += 1;
        paths.push(lines[i] as string);
      }
      if (paths.length > 0) {
        blocks.push([line.replace(/^error: /, ''), ...limitedList(paths)].join('\n'));
      }
    } else if (
      LOCAL_CHANGES_ENTRY.some(([opening, closing]) => opening.test(line) && closing.test(line))
    ) {
      entries.push(line.replace(/^error: /, ''));
    }
  }
  // Git 2.25's `merge -s resolve` prints a per-entry refusal twice.
  const parts = [...new Set(blocks), ...limitedList([...new Set(entries)])];
  return parts.length > 0 ? parts.join('\n') : undefined;
}

/**
 * The most lines a `GitError` message carries after the line it starts with: the paths a refusal
 * lists, the per-entry refusals, the lines that carry a message on. Past it, the rest is counted.
 */
export const MESSAGE_LIST_LIMIT = 20;

/**
 * `lines` as a message shows them: all of them up to {@link MESSAGE_LIST_LIMIT}, or that many and
 * a last line that counts the rest (`... and 30 more lines`).
 */
export function limitedList(lines: readonly string[]): string[] {
  if (lines.length <= MESSAGE_LIST_LIMIT) {
    return [...lines];
  }
  const rest = lines.length - MESSAGE_LIST_LIMIT;
  return [
    ...lines.slice(0, MESSAGE_LIST_LIMIT),
    `... and ${rest} more line${rest === 1 ? '' : 's'}`,
  ];
}

/** Whether Git refused because the command would overwrite or remove local changes. */
export function hasLocalChangesRefusal(stderr: string): boolean {
  if (someLine(stderr, LOCAL_CHANGES)) {
    return true;
  }
  return LOCAL_CHANGES_ENTRY.some(([opening, closing]) => {
    const found = opening.exec(stderr);
    if (found === null) {
      return false;
    }
    // The first opening line is the best start: look for a closing text after it.
    const after = new RegExp(closing.source, 'gm');
    after.lastIndex = found.index + found[0].length;
    return after.test(stderr);
  });
}

/**
 * setup.c: discovery that finds no repository (`(or any of the parent directories): .git`, or
 * `(or any parent up to mount point <dir>)` at a file system boundary), a `GIT_DIR` that is not
 * a repository (`not a git repository: '<dir>'`; Git 2.55 and earlier also word a `.git` file
 * that points to none this way, with `(null)` for the directory in 2.54 and 2.55).
 */
const NOT_REPOSITORY: readonly RegExp[] = [
  /^fatal: not a git repository \(or any of the parent directories\): /,
  /^fatal: not a git repository \(or any parent up to mount point .*\)$/,
  /^fatal: not a git repository: /,
];

/** Whether Git found no repository to run in. */
export function hasNotRepository(stderr: string): boolean {
  return someLine(stderr, NOT_REPOSITORY);
}

/**
 * A revision, object, branch, remote ref or stash entry that a command names and that does not
 * exist, as Git 2.25 to 2.98 word it (Git before 2.43 starts some with a capital letter and ends
 * them with a period):
 * - revision.c and setup.c: `ambiguous argument '<x>': unknown revision or path not in the working
 *   tree.` (log, diff, show, reset and others without `--`), `bad revision '<x>'` (with `--`, and
 *   cherry-pick and revert; not for `<rev>:<path>`, which a missing path gives too), `bad object <full id>`, `invalid object name '<x>'` (`<x>:<path>`);
 * - checkout.c: `invalid reference: <x>` (switch), `'<x>' is not a commit and a branch '<y>'
 *   cannot be created from it`, `reference is not a tree: <x>`;
 * - merge.c `<x> - not something we can merge`; rebase.c `invalid upstream '<x>'` and
 *   `Does not point to a valid commit '<x>'` (`--onto`); reset.c `Could not parse object '<x>'.`;
 * - branch.c / builtin/branch.c: `not a valid object name: '<x>'`, `not a valid branch point:
 *   '<x>'`, `branch '<x>' not found` (delete), `no branch named '<x>'` (rename and copy; Git
 *   before 2.38 `refname refs/heads/<x> not found`), `the requested upstream branch '<x>' does
 *   not exist`;
 * - `Not a valid object name <x>` (merge-base, describe, cat-file), `Not a valid commit name <x>`
 *   (merge-base with a full ID), refs.c `trying to write ref '<ref>' with nonexistent object <x>`
 *   (tag with a full ID), reset.c and tag.c `Failed to resolve
 *   '<x>' as a valid revision.` / `... ref.`, restore's `could not resolve <x>`, stash's `<x> is not a valid
 *   reference`, refs.c `log for '<x>' only has <n> entries` (`@{<n>}`);
 * - transport: fetch's `couldn't find remote ref <x>`, push's `src refspec <x> does not match
 *   any` and `unable to delete '<x>': remote ref does not exist`.
 */
const REVISION_NOT_FOUND: readonly RegExp[] = [
  /^fatal: ambiguous argument '.*': unknown revision or path not in the working tree\.$/,
  // `<rev>:<path>` after which `--` follows gives this for a missing path as well.
  /^fatal: bad revision '[^:]*'$/,
  /^fatal: bad object (?:[0-9a-f]{40}|[0-9a-f]{64})$/,
  /^fatal: [Ii]nvalid object name '/,
  /^fatal: invalid reference: /,
  /^fatal: '.*' is not a commit and a branch '.*' cannot be created from it$/,
  /^fatal: reference is not a tree: /,
  /^merge: .* - not something we can merge$/,
  /^fatal: invalid upstream '/,
  /^fatal: Does not point to a valid commit '/,
  /^fatal: Could not parse object '/,
  /^fatal: [Nn]ot a valid object name: '/,
  /^fatal: [Nn]ot a valid branch point: '/,
  /^error: branch '.*' not found\.?$/,
  /^fatal: no branch named '/,
  /^error: refname refs\/heads\/.* not found$/,
  /^(?:fatal|error): the requested upstream branch '.*' does not exist$/,
  /^fatal: Not a valid object name /,
  /^fatal: Not a valid commit name /,
  /^fatal: (?:cannot update ref '.*': )?trying to write ref '.*' with nonexistent object /,
  /^fatal: Failed to resolve '.*' as a valid (?:ref|revision)\.$/,
  /^fatal: could not resolve /,
  /^error: .* is not a valid reference$/,
  /^fatal: [Ll]og for '.*' only has \d+ entries\.?$/,
  /^fatal: couldn't find remote ref /,
  /^error: src refspec .* does not match any$/,
  /^error: unable to delete '.*': remote ref does not exist$/,
];

/**
 * An object that Git found damaged or that a ref, tree or commit of the repository names but that
 * is gone: Git may then end with one of the messages above, about the name it was given.
 */
const DAMAGED_OBJECT: readonly RegExp[] = [
  /^error: object file .* is empty$/,
  /^(?:error|fatal): loose object .* is corrupt$/,
  /^error: (?:unable to unpack [0-9a-f]+ header|header for [0-9a-f]+ too long, exceeds \d+ bytes)$/,
  /^error: (?:inflate|unable to unpack contents of|corrupt loose object|hash mismatch) /,
  /^(?:fatal|error): unable to read (?:[0-9a-f]+$|sha1 file of )/,
  /^fatal: missing (?:blob|tree|commit|tag) object '/,
  /^error: .*: invalid sha1 pointer /,
];

/**
 * Whether a command named a revision, object, branch or ref that does not exist (and Git did not
 * report a damaged object).
 */
export function hasRevisionNotFound(stderr: string): boolean {
  return someLine(stderr, REVISION_NOT_FOUND) && !someLine(stderr, DAMAGED_OBJECT);
}
