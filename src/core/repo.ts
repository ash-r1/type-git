import type { CheckedOptions, ExclusiveQuery } from './option-rules.js';
/**
 * Repository interfaces - operations that require a repository context
 */

import type { LsRemoteRef } from '../parsers/index.js';
import type { ExecOpts, GitProgress, NonEmptyOperand } from './types.js';

/**
 * Options for repository-scoped git ls-remote
 */
export type RepoLsRemoteOpts = CheckedOptions<
  {
    /** Limit to refs/heads (branches) */
    heads?: boolean;
    /** Limit to refs/tags */
    tags?: boolean;
    /** Show only actual refs (not peeled tags) */
    refsOnly?: boolean;
    /** Sort refs by the given key (e.g., 'version:refname') */
    sort?: string;
    /** Specific refs to query (branch names, tag names, or full ref paths) */
    refs?: string[];
  },
  'lsRemote'
>;

/**
 * Result from repository-scoped git ls-remote
 */
export type RepoLsRemoteResult = {
  refs: LsRemoteRef[];
};

/**
 * Object type in a tree
 */
export type LsTreeObjectType = 'blob' | 'tree' | 'commit';

/**
 * Entry from git ls-tree output
 */
export type LsTreeEntry = {
  /** File mode (e.g., '100644' for regular file, '040000' for directory) */
  mode: string;
  /** Object type: blob (file), tree (directory), or commit (submodule) */
  type: LsTreeObjectType;
  /** Object hash (SHA-1 or SHA-256) */
  hash: string;
  /** File path relative to repository root */
  path: string;
  /** Object size in bytes (only for blobs when using --long option) */
  size?: number;
};

/**
 * Options for `showRef`
 */
export type ShowRefOpts = {
  /** List branches (`refs/heads/`). Combined with `tags`, lists both. (`--heads`) */
  branches?: boolean | undefined;
  /** List tags (`refs/tags/`). Combined with `branches`, lists both. (`--tags`) */
  tags?: boolean | undefined;
  /** Also list `HEAD`, whatever the patterns, unless it is unborn (`--head`) */
  head?: boolean | undefined;
  /** Also read the object each annotated tag points to into `peeled` (`--dereference`) */
  dereference?: boolean | undefined;
  /**
   * Only list refs whose name ends with one of these patterns at a `/` boundary: `main`
   * matches `refs/heads/main` and `refs/remotes/origin/main`, but not `refs/heads/domain`.
   * `HEAD` also matches `refs/remotes/origin/HEAD`.
   */
  patterns?: string[] | undefined;
};

/**
 * A ref listed by `showRef`
 */
export type ShowRefEntry = {
  /** Full ref name, such as `refs/heads/main` or `HEAD` */
  name: string;
  /** Object name the ref points to; for a symbolic ref, the object its target points to */
  hash: string;
  /** With `dereference`, the object an annotated tag points to */
  peeled?: string;
};

/**
 * Options for reading a symbolic ref with `symbolicRef(repo, name)`
 */
export type SymbolicRefReadOpts = {
  /** Shorten the result to the shortest unambiguous name, such as `main` (`--short`) */
  short?: boolean | undefined;
  /**
   * Follow a chain of symbolic refs to the last one (the default), or stop after one level with
   * `false` (`--no-recurse`, Git 2.39+).
   */
  recurse?: boolean | undefined;
};

/**
 * Options for setting a symbolic ref with `symbolicRef(repo, name, newRef)`
 */
export type SymbolicRefSetOpts = {
  /** Reflog message for the update (`-m`). Git refuses an empty message. */
  reason?: string | undefined;
};

/**
 * Options for `mergeBase` and `mergeBaseOctopus`
 */
export type MergeBaseOpts = {
  /** Return every best common ancestor instead of one (`--all`) */
  all?: boolean | undefined;
};

/**
 * Options for git ls-tree
 */
export type LsTreeOpts = CheckedOptions<
  {
    /** Recurse into sub-trees (-r) */
    recursive?: boolean;
    /** Show only the named tree entry itself, not its children (-d) */
    treeOnly?: boolean;
    /** Show tree entries even when recursing (-t) */
    showTrees?: boolean;
    /** Show object size of blob entries (--long / -l) */
    long?: boolean;
    /** List only filenames (--name-only) */
    nameOnly?: boolean;
    /** List only object names/hashes (--object-only) */
    objectOnly?: boolean;
    /** Show full path names (--full-name) */
    fullName?: boolean;
    /** Do not limit listing to current working directory (--full-tree) */
    fullTree?: boolean;
    /** Abbreviate object names to at least n hexdigits (--abbrev) */
    abbrev?: number | boolean;
    /** Paths to filter (optional patterns to match) */
    paths?: string[];
  },
  'lsTree'
>;

/**
 * Options for `lsFiles` (`git ls-files -z`). The selectors `cached`, `deleted`, `modified`,
 * `others` and `killed` add up; with none, Git lists the cached files. `stage` also lists every
 * index entry, `unmerged` limits the index listing to unmerged entries, and `ignored` keeps only
 * the entries the exclude patterns match.
 *
 * The types refuse the combinations Git refuses and those that would mix entries without index
 * fields into a `stage` listing. Options that would change nothing in the combination given
 * (exclude patterns without `others`, `ignored` or `killed`, `directory` without `others` or
 * `killed`, `noEmptyDirectory` without `directory`, `errorUnmatch` without `paths`, `deduplicate`
 * with `tags`, `stage` or `unmerged`) are refused at runtime only, to keep the option type small.
 */
export type LsFilesOpts = CheckedOptions<
  {
    /** List the files in the index; the default when no other selector is given (`--cached`). */
    cached?: boolean;
    /** List the files deleted from the working tree (`--deleted`). */
    deleted?: boolean;
    /** List the files modified in the working tree, deleted ones included (`--modified`). */
    modified?: boolean;
    /** List untracked files (`--others`). Not with `stage` or `unmerged`. */
    others?: boolean;
    /**
     * List only ignored files (`--ignored`), with `others` (untracked ones) or `cached` (tracked
     * ones), and an exclude pattern such as `excludeStandard`.
     */
    ignored?: boolean;
    /**
     * List untracked files that block a checkout of the index, such as a file where a directory
     * goes (`--killed`). Not with `stage` or `unmerged`.
     */
    killed?: boolean;
    /**
     * List unmerged entries, one per stage, with their mode, object and stage (`--unmerged`). It
     * limits the index listing (`cached`, `stage`) to unmerged entries instead of adding to it.
     */
    unmerged?: boolean;
    /**
     * Return the mode, object name and stage of each entry (`--stage`). Git then also lists every
     * index entry, so with `deleted` or `modified` such a path appears twice.
     */
    stage?: boolean;
    /** Return the status tag of each entry, such as `H` (cached) or `?` (untracked) (`-t`). */
    tags?: boolean;
    /**
     * Return the line endings in the index and the working tree, and the `text`/`eol` attributes
     * (`--eol`).
     */
    eol?: boolean;
    /**
     * List an untracked directory once, by its name with a trailing `/` (`--directory`). Git
     * reads it only with `others` or `killed`.
     */
    directory?: boolean;
    /**
     * Leave out untracked directories that hold no files (`--no-empty-directory`). Git reads it
     * only with `directory`.
     */
    noEmptyDirectory?: boolean;
    /**
     * Exclude patterns, each passed as `--exclude=<pattern>`. They filter only `others`, `ignored`
     * and `killed`; for tracked files they matter only with `ignored` and `cached`.
     * An empty pattern is passed on; it excludes nothing, as Git reads it.
     */
    exclude?: string[];
    /**
     * A file of exclude patterns (`--exclude-from`). It filters only `others`, `ignored` and
     * `killed`. Git reads a relative path from the top of the working tree, also when the handle
     * was opened at a subdirectory (unlike `paths`).
     */
    excludeFrom?: string;
    /**
     * Apply `.gitignore`, `.git/info/exclude` and `core.excludesFile` (`--exclude-standard`). It
     * filters only `others`, `ignored` and `killed`.
     */
    excludeStandard?: boolean;
    /**
     * Fail with a `GitError` when a path in `paths` matches no listed file (`--error-unmatch`).
     * Without `paths` there is nothing to check.
     */
    errorUnmatch?: boolean;
    /**
     * Also list the paths of this tree-ish that the index no longer has, and treat them as
     * tracked, so `others` leaves them out (`--with-tree`). Not with `stage` or `unmerged`.
     */
    withTree?: string;
    /**
     * List the files of active submodules too, with their path under the submodule's path
     * (`--recurse-submodules`). Only for cached and staged files. With `stage`, needs Git 2.36
     * or later (earlier releases refuse the pair).
     */
    recurseSubmodules?: boolean;
    /**
     * List an index path once when several of `cached`, `modified` and `deleted` match it
     * (`--deduplicate`). Git still lists a path once for `others` and once for `killed` when both
     * match it. Git turns it off with `tags`, `stage` or `unmerged`. Needs Git 2.31 or later.
     */
    deduplicate?: boolean;
    /**
     * List a sparse directory of a sparse index as one entry instead of expanding it (`--sparse`).
     * Needs Git 2.35 or later.
     */
    sparse?: boolean;
    /** Pathspecs that limit the listing, read from `repo.workdir`. Git refuses an empty one. */
    paths?: string[];
  },
  'lsFiles'
>;

/** Status tag of an `lsFiles` entry (`-t`). */
export type LsFilesTag =
  /** Cached */
  | 'H'
  /** Skip-worktree */
  | 'S'
  /** Unmerged */
  | 'M'
  /** Removed (deleted) */
  | 'R'
  /** Modified */
  | 'C'
  /** To be killed */
  | 'K'
  /** Untracked */
  | '?';

/**
 * Line endings of an `lsFiles` entry (`--eol`). `index` and `worktree` are what Git found in the
 * content: `lf`, `crlf`, `mixed`, `none` (no line ending), `-text` (binary), or an empty string
 * when there is no regular file there. `attr` is the `text`/`eol` attribute as Git prints it, such as
 * `text=auto eol=lf`, or an empty string.
 */
export type LsFilesEol = { index: string; worktree: string; attr: string };

/** Mode, object name and stage of an index entry (`--stage`). */
export type LsFilesStage = {
  /**
   * File mode, such as `100644`, `100755`, `120000` (symbolic link), `160000` (submodule), or
   * `040000` for a sparse directory of a sparse index (with `sparse`; its path ends with `/`)
   */
  mode: string;
  /** Object name of the blob (a commit for a submodule, a tree for a sparse directory) */
  object: string;
  /** 0 for a merged entry; 1 (base), 2 (ours) and 3 (theirs) for an unmerged one */
  stage: 0 | 1 | 2 | 3;
};

type LsFilesPart<Flag, Part> = [Flag] extends [true]
  ? Part
  : [Flag] extends [false | undefined]
    ? unknown
    : Partial<Part>;

/**
 * One entry of `lsFiles`. `path` is relative to `repo.workdir`. The other fields are there
 * when the option that asks for them is given: `tag` with `tags`, `mode`/`object`/`stage` with
 * `stage` or `unmerged`, `eol` with `eol`. The type parameters are those options' values; with a
 * `boolean`, the fields are optional.
 */
export type LsFilesEntry<
  Tags extends boolean | undefined = boolean,
  Stage extends boolean | undefined = boolean,
  Eol extends boolean | undefined = boolean,
> = { path: string } & LsFilesPart<Tags, { tag: LsFilesTag }> &
  LsFilesPart<Stage, LsFilesStage> &
  LsFilesPart<Eol, { eol: LsFilesEol }>;

/**
 * One side of a status entry, as Git's porcelain v2 writes it: `.` unchanged, `M` modified, `T`
 * type changed, `A` added, `D` deleted, `R` renamed, `C` copied, `U` unmerged, `?` untracked
 * and `!` ignored (both sides).
 */
export type StatusCode = '.' | 'M' | 'T' | 'A' | 'D' | 'R' | 'C' | 'U' | '?' | '!';

/**
 * Status file entry. Paths are relative to the top of the working tree, while paths passed to
 * `add()` and the other functions are read from `repo.workdir`, which can be a subdirectory.
 * Prefix a path with Git's `:(top,literal)` pathspec magic to pass it as it is:
 * `add(repo, paths.map((p) => `:(top,literal)${p}`))`.
 */
export type StatusEntry = {
  path: string;
  /** State in the index (the X of Git's porcelain v2 XY); `?` untracked, `!` ignored */
  index: StatusCode;
  /** State in the working tree (the Y of Git's porcelain v2 XY); `?` untracked, `!` ignored */
  workdir: StatusCode;
  originalPath?: string;
};

/**
 * Result from git status --porcelain
 */
export type StatusPorcelain = {
  entries: StatusEntry[];
  /**
   * The branch HEAD is on, also before its first commit, or `'(detached)'` when HEAD is
   * detached (Git's `# branch.head` line)
   */
  branch: string;
  /** The upstream branch, such as `origin/main`, when one is configured */
  upstream?: string;
  /**
   * Commits ahead of the upstream. Absent with no upstream and when the upstream branch does
   * not exist (gone). With `aheadBehind: false` (or `status.aheadBehind=false`), 0 when the
   * branch and its upstream point at the same commit, and absent when they differ.
   */
  ahead?: number;
  /** Commits behind the upstream; absent in the same cases as `ahead` */
  behind?: number;
  /**
   * `true` when Git did not count the commits (`aheadBehind: false`) and the branch and its
   * upstream point at different commits (Git's `# branch.ab +? -?`); absent otherwise.
   */
  aheadBehindUnknown?: true;
  /** Number of stashed entries, when requested (Git 2.35+). */
  stash?: number;
};

/**
 * Options for git status
 */
export type StatusOpts = CheckedOptions<
  {
    /** How to show untracked files */
    untracked?: 'no' | 'normal' | 'all';

    // New options
    /**
     * Show stash information. `'no'` passes `--no-show-stash`, overriding `status.showStash`;
     * `false` passes nothing and leaves the default to that configuration.
     */
    showStash?: boolean | 'no';
    /** Compute ahead/behind counts for the branch */
    aheadBehind?: boolean;
    /** How to show ignored files */
    ignored?: 'traditional' | 'no' | 'matching';
    /** How to handle submodules */
    ignoreSubmodules?: 'none' | 'untracked' | 'dirty' | 'all';
    /** Do not detect renames */
    noRenames?: boolean;
    /**
     * Detect renames. A number is the similarity threshold as a whole percentage from 1 to
     * 100 (`50` means 50%), emitted as `--find-renames=<n>%`.
     */
    findRenames?: boolean | number;
  },
  'status'
>;

/**
 * Commit information
 */
export type Commit = {
  hash: string;
  abbrevHash: string;
  /**
   * Parent commits as Git lists them (`%P`): empty for a root commit, and also for the boundary
   * commit of a shallow clone, whose parents were not fetched (its `decorations` then include
   * `{ kind: 'grafted' }`)
   */
  parents: string[];
  author: {
    name: string;
    email: string;
    timestamp: number;
  };
  committer: {
    name: string;
    email: string;
    timestamp: number;
  };
  /**
   * The first paragraph of the message (Git's `%s`), its lines joined with spaces
   */
  subject: string;
  /**
   * The message after the subject paragraph (Git's `%b`), as Git stores it: it ends with a
   * newline (`'Body\n'`), and is `''` when the message has only a subject
   */
  body: string;
  /**
   * Refs that decorate this commit, in Git's order. Present only when `log()` ran with
   * `decorate: true`.
   */
  decorations?: CommitDecoration[];
  /**
   * The ref given on the command line by which `log()` reached this commit (Git's `%S`), such
   * as `HEAD`, `main` or `refs/heads/main` under `all`. Present only with `source: true`.
   */
  source?: string;
};

/**
 * One decoration of a commit, parsed from `git log --decorate=full` (`%D`).
 *
 * - `head`: `HEAD` points at this commit. `target` is the full ref name HEAD is attached to
 *   (`HEAD -> refs/heads/main`), and is then also listed as its own `ref` entry. Git names the
 *   target only when that branch is itself decorated, so `target` is absent both while HEAD is
 *   detached and when a filter (`decorateRefs`, `decorateRefsExclude`, `log.excludeDecoration`)
 *   drops the branch. Use `revParse`/`symbolic-ref` to tell those apart.
 * - `ref`: a full ref name such as `refs/heads/main`, `refs/remotes/origin/main`,
 *   `refs/tags/v1.0.0` or `refs/stash`.
 * - `grafted`: the commit is a shallow boundary (its parents are cut off).
 * - `replaced`: the commit is replaced by `git replace`.
 */
export type CommitDecoration =
  | { kind: 'head'; target?: string }
  | { kind: 'ref'; ref: string }
  | { kind: 'grafted' }
  | { kind: 'replaced' };

/** The option fields of `log` and `logLineRange`. */
type LogOptionFields = {
  // Existing options
  /** Limit the number of commits to output */
  maxCount?: number;
  /** Skip number of commits before starting to show the output */
  skip?: number;
  /** Show commits more recent than a specific date */
  since?: string | Date;
  /** Show commits older than a specific date */
  until?: string | Date;
  /** Limit commits to those by a specific author */
  author?: string;
  /**
   * Limit commits to those whose message matches the pattern (`--grep`, repeatable). With
   * several patterns a commit matching any of them is shown, or all of them with `allMatch`.
   * An empty pattern is passed to Git, where it matches every message.
   */
  grep?: string | string[];
  /** Limit commits to those whose committer matches the pattern (`--committer`) */
  committer?: string;
  /**
   * Match `grep`, `author`, `committer`, `pickaxe` and `pickaxeGrep` case-insensitively
   * (`--regexp-ignore-case`): it applies to all of them together. Without any of them Git
   * ignores it.
   */
  ignoreCase?: boolean;
  /**
   * Show only commits whose message matches every `grep` pattern (`--all-match`). Without
   * `grep` Git ignores it.
   */
  allMatch?: boolean;
  /**
   * Show only commits whose message does not match `grep` (`--invert-grep`). Without `grep`
   * Git ignores it; Git 2.31 and older instead invert `author` and `committer`, so then no
   * commit by that author is shown.
   */
  invertGrep?: boolean;
  /**
   * Show only commits that change the number of occurrences of this string (`-S`, pickaxe).
   * Refused with `pickaxeGrep` (Git refuses `-S` with `-G`) and when empty (Git 2.31 and older
   * return nothing, Git 2.42 stops with an internal error, newer Git refuses it).
   */
  pickaxe?: string;
  /**
   * Show only commits whose patch adds or removes a line matching this regular expression
   * (`-G`). Refused with `pickaxe` (Git refuses the pair) and when empty (Git 2.31 and older
   * return nothing, Git 2.42 stops with an internal error, newer Git refuses it).
   */
  pickaxeGrep?: string;
  /**
   * Read `pickaxe` as an extended regular expression (`--pickaxe-regex`). Git ignores it
   * without `pickaxe`. With `pickaxeGrep`, Git 2.33 and later refuse it; older Git
   * ignores it there.
   */
  pickaxeRegex?: boolean;
  /**
   * Keep every changed file of a commit that `pickaxe` or `pickaxeGrep` selects, instead of
   * only the files with the match, before `diffFilter` is applied (`--pickaxe-all`). The
   * commits returned change only together with `diffFilter`; without `pickaxe` or
   * `pickaxeGrep` Git ignores it.
   */
  pickaxeAll?: boolean;
  /**
   * Show only commits that change files of these kinds (`--diff-filter`): the letters `A`
   * (added), `C` (copied), `D` (deleted), `M` (modified), `R` (renamed), `T` (type changed),
   * `U` (unmerged), `X` (unknown), `B` (pairing broken) and `*` (all or none). A lowercase
   * letter excludes that kind; Git versions differ on a lowercase letter combined with `*`. Git
   * refuses any other character. An empty string is passed to Git, which then filters nothing.
   */
  diffFilter?: string;
  /**
   * Follow the history of one file across renames (`--follow`). Requires exactly one path in
   * `paths`, as Git does.
   */
  follow?: boolean;
  /** Pretend as if all refs are listed on the command line */
  all?: boolean;
  /**
   * Start from every branch (`--branches`), or from the branches matching a glob
   * (`--branches=<pattern>`).
   */
  branches?: boolean | string;
  /** Start from every tag (`--tags`), or from the tags matching a glob (`--tags=<pattern>`) */
  tags?: boolean | string;
  /**
   * Start from every remote-tracking branch (`--remotes`), or from those matching a glob
   * (`--remotes=<pattern>`).
   */
  remotes?: boolean | string;
  /**
   * Start from the refs matching these globs (`--glob=<pattern>`, repeatable). Git prefixes a
   * pattern that does not start with `refs/` with `refs/`.
   */
  glob?: string | string[];
  /**
   * Leave out the refs matching these globs (`--exclude=<pattern>`, repeatable) from `all`,
   * `branches`, `tags`, `remotes` and `glob`. Git reads the pattern without `refs/heads/`,
   * `refs/tags/` or `refs/remotes/` for `branches`, `tags` and `remotes` (`'wip/*'`), and as a
   * full ref name for `all` and `glob` (`'refs/heads/wip/*'`), so with selectors of both forms
   * a pattern matches in only one of them. Without a selector Git ignores the patterns (they
   * are still passed).
   * type-git repeats the patterns before each selector, since Git clears them after the next
   * one.
   */
  exclude?: string | string[];
  /**
   * Commit order: `'topo'` (`--topo-order`), `'date'` (`--date-order`) or `'author-date'`
   * (`--author-date-order`). Without it Git shows commits in reverse chronological order.
   */
  order?: 'topo' | 'date' | 'author-date';
  /** Follow only the first parent commit upon seeing a merge commit */
  firstParent?: boolean;

  // New options
  /**
   * Fill `Commit.source` with the ref given on the command line by which each commit was
   * reached (`--source`, `%S`). Without `ref` or `all` this is `HEAD`.
   */
  source?: boolean;
  /** Use mailmap file to map author names */
  useMailmap?: boolean;
  /**
   * Only decorate with refs matching these patterns (`--decorate-refs=<pattern>`, repeatable).
   * It changes `Commit.decorations`, so it does nothing without `decorate: true`. A pattern is a
   * ref prefix or a glob, and Git prefixes a pattern that does not start with `refs/` with
   * `refs/` (`tags/` means `refs/tags/`). When any
   * pattern is given, `HEAD` and the `replaced` marker are kept only if a pattern matches them
   * (`refs/replace/` for `replaced`); `grafted` is never filtered. An empty pattern is passed
   * to Git, which reads it as `refs/`: every ref matches, but `HEAD` does not.
   */
  decorateRefs?: string | string[];
  /**
   * Do not decorate with refs matching these patterns (`--decorate-refs-exclude=<pattern>`,
   * repeatable). It does nothing without `decorate: true`. An empty pattern is passed to Git,
   * which reads it as `refs/` and so excludes every ref (`HEAD` stays). Without `decorateRefs`,
   * any exclude pattern also turns off Git's default set (Git 2.38+), so every other ref under
   * `refs/` is decorated, including `refs/notes/`, `refs/bisect/` and refs a host adds (such as
   * `refs/pull/`). Pass `decorateRefs` as well to keep the set narrow.
   */
  decorateRefsExclude?: string | string[];
  /**
   * Fill `Commit.decorations` with the refs that point at each commit. type-git always asks Git
   * for full ref names (`--decorate=full`) so a branch named like `grafted` cannot be confused
   * with a decoration marker. Git 2.38+ decorates with `HEAD`, `refs/heads/`, `refs/remotes/`,
   * `refs/tags/` and `refs/stash` by default (`log.initialDecorationSet=all` widens that). The
   * `log.excludeDecoration` config also turns that default off, and Git ignores it when
   * `decorateRefs` is given.
   */
  decorate?: boolean;
  /** Show only merge commits */
  merges?: boolean;
  /** Do not show merge commits */
  noMerges?: boolean;
  /** Only display commits that are ancestors of the specified commit */
  ancestryPath?: boolean;
  /** Output commits in reverse order */
  reverse?: boolean;
  /** Alias for since */
  after?: string | Date;
  /** Alias for until */
  before?: string | Date;
  /** Revision or revision range to show (e.g., 'main', 'HEAD~5..HEAD', 'v1.0.0') */
  ref?: string;
  /**
   * Show only commits that change these paths (pathspecs after `--`). Git reads a relative
   * pathspec from `repo.workdir`, the directory the repository was opened at.
   */
  paths?: string[];
};

/**
 * Options for git log
 */
export type LogOpts = CheckedOptions<LogOptionFields, 'log'>;

/**
 * Options for git log -L (`logLineRange`). Git digs the line ranges from one commit: `ref`, a
 * range whose one positive end is it, or what the ref selectors (`all`, `branches`, `tags`,
 * `remotes`, `glob`, narrowed by `exclude`) name. They are passed to Git, which fails with "More
 * than one commit to dig from: <a> and <b>?" when it is given two starting points or more; it
 * counts them, not the commits, so `all` (which gives `HEAD` and the branch it is on) fails in
 * nearly every repository, and so does a tag given both as `ref` and through `tags`. A selector
 * that matches nothing leaves no starting point, and Git fails with "No commit specified?" rather
 * than falling back to `HEAD`. Git's reason is the message of the `GitError`. Without a selector
 * Git ignores `exclude`. `paths` is left out: Git 2.30 and later refuse a pathspec next
 * to -L (older Git limits the output to it). `follow` is left out too: Git refuses it without
 * exactly one pathspec. Git 2.54 and older do not filter -L output by `diffFilter`, `pickaxe` or
 * `pickaxeGrep` (Git 2.55 and later do).
 */
export type LogLineRangeOpts = CheckedOptions<Omit<LogOptionFields, 'paths' | 'follow'>, 'log'>;

/**
 * Options of `logFiles()`: those of `log()`, and how renames are found.
 */
export type LogFilesOpts = LogOpts & {
  /**
   * Detect renames (`-M`, optionally with a threshold like '50%'). `'no'` passes `--no-renames`;
   * `false` or leaving it out passes nothing and leaves it to `diff.renames` (on by default), as
   * in `diff()`. An empty string is refused.
   */
  detectRenames?: boolean | string | undefined;
};

/** A commit from `logFiles()` with the files it changed. */
export type LogFilesEntry = Commit & {
  /**
   * The paths the commit changed, from the top of the working tree. Empty for a merge commit
   * unless `firstParent` is given, and for a commit that changes no file.
   */
  files: DiffEntry[];
};

export type { FetchRefUpdate, PushRefUpdate } from './transfer-porcelain.js';

/**
 * Options for git fetch
 */
export type FetchOpts = CheckedOptions<
  {
    // Existing options
    /**
     * Remote name to fetch from, or a remote group (`remotes.<group>`), which Git fetches like
     * `remotes` and refuses together with `refspec`. An empty name is refused: Git fetches nothing
     * and still exits 0, so the call would look like a successful fetch.
     */
    remote?: string;
    /**
     * Fetch from these remotes or remote groups (`remotes.<group>`) in one `git fetch --multiple`.
     * Git fetches each one in its own child `git fetch`, in parallel with `jobs`, and passes on
     * only some options: `dryRun`, `prune`, `pruneTags`, `updateHeadOk`, `force`, `keep`,
     * `recurseSubmodules` (`false`/`'no'` from Git 2.41), `tags`, `noTags`, `verbose`, `quiet`
     * and `porcelain`, plus `ipv4`/`ipv6` from Git 2.29, `writeFetchHead: false` from 2.41 and
     * `serverOption` from 2.48. The parent still applies `append`, `writeCommitGraph`,
     * `autoMaintenance` and `jobs`, and still checks `depth`, `deepen` and `unshallow` (Git
     * refuses `unshallow` in a complete repository), but the child fetches get none of the
     * shallow options, `refetch`, `setUpstream`, `prefetch`, `negotiationTip` or
     * `showForcedUpdates`, so those have no effect. The same holds with `all` or a group in
     * `remote`, and with a single remote in `remotes`. A remote named twice (also through a
     * group) is fetched twice.
     *
     * Git refuses `atomic` and `filter` here, and reads every word as a remote, so `remote`, `all`
     * and `refspec` cannot be combined with it. An empty list is refused, as `git fetch
     * --multiple` alone fetches the default remote, and so is an empty name. A name that is
     * neither a remote nor a group makes Git exit with "no such remote or remote group".
     */
    remotes?: string[];
    /** Refspec(s) to fetch */
    refspec?: string | string[];
    /**
     * Remove remote-tracking refs that no longer exist on the remote. `'no'` passes `--no-prune`,
     * overriding `fetch.prune` and `remote.<name>.prune`; `false` passes nothing and leaves the
     * default to that configuration.
     */
    prune?: boolean | 'no';
    /** Fetch all tags from the remote */
    tags?: boolean;
    /** Limit fetching to the specified number of commits */
    depth?: number;

    // New options
    /** Be more verbose */
    verbose?: boolean;
    /**
     * Operate quietly (`--quiet`). With `progress: true` Git still reports the remote's progress
     * ("remote: Counting objects"), but not receiving objects.
     */
    quiet?: boolean;
    /**
     * Report transfer progress (`--progress`); `false` passes `--no-progress`. Git reports it to a
     * pipe only with `--progress` (see `quiet`). Left out, `--progress` is passed when
     * `onProgress` is given.
     */
    progress?: boolean;
    /** Fetch from all remotes */
    all?: boolean;
    /**
     * Set the upstream of the current branch to the fetched branch (`--set-upstream`), as
     * `git pull` without arguments then uses. It does not change the fetched branches.
     */
    setUpstream?: boolean;
    /** Append ref names and object names of fetched refs to .git/FETCH_HEAD */
    append?: boolean;
    /** Use atomic transaction to update refs. Needs Git 2.31 or later. */
    atomic?: boolean;
    /** Force update of local branches */
    force?: boolean;
    /** Do not fetch any tags */
    noTags?: boolean;
    /**
     * Number of parallel children for fetching submodules
     *
     * `0` lets Git choose the number. Git 2.39 aborts with `BUG()` on `0` (fixed in 2.40) unless
     * it fetches one remote with submodule fetching off (`recurseSubmodules: false` or `'no'`),
     * so pass a positive number when the installed Git can be 2.39.
     */
    jobs?: number;
    /**
     * Modify the configured refspec to place all refs into refs/prefetch/. Needs Git 2.32 or later.
     */
    prefetch?: boolean;
    /**
     * Also prune tags that are no longer on the remote. `'no'` passes `--no-prune-tags`, overriding
     * `fetch.pruneTags` and `remote.<name>.pruneTags`; `false` passes nothing and leaves the
     * default to that configuration.
     */
    pruneTags?: boolean | 'no';
    /** Fetch submodules recursively */
    recurseSubmodules?: boolean | 'yes' | 'on-demand' | 'no';
    /** Dry run - show what would be done without making changes */
    dryRun?: boolean;
    /**
     * Return the ref updates as a list (`--porcelain`): `fetch()` then resolves with one
     * {@link FetchRefUpdate} per ref Git updated, in Git's order. Needs Git 2.41 or later; older
     * Git exits with "unknown option `porcelain'". Git lists unchanged refs only with `verbose`
     * and nothing with `quiet`, and refuses it with submodule fetching on (`recurseSubmodules`
     * `true`, `'yes'` or `'on-demand'`).
     */
    porcelain?: boolean;
    /** Allow updating FETCH_HEAD. `false` (`--no-write-fetch-head`) needs Git 2.29 or later. */
    writeFetchHead?: boolean;
    /** Keep downloaded pack */
    keep?: boolean;
    /** Allow updating the current branch head */
    updateHeadOk?: boolean;
    /**
     * Deepen a shallow repository by date (`--shallow-since`).
     * Git's server (upload-pack) refuses it together with `depth`, a nonzero `deepen` or
     * `unshallow`, so that combination is refused before Git runs.
     */
    shallowSince?: string | Date;
    /**
     * Deepen a shallow repository excluding specified revision (`--shallow-exclude`).
     * Git's server (upload-pack) refuses it together with `depth`, a nonzero `deepen` or
     * `unshallow`, so that combination is refused before Git runs.
     */
    shallowExclude?: string | string[];
    /** Deepen a shallow repository by specified number of commits */
    deepen?: number;
    /** Convert a shallow repository to a complete one */
    unshallow?: boolean;
    /** Re-fetch all objects even if we already have them. Needs Git 2.36 or later. */
    refetch?: boolean;
    /** Update shallow boundary if new refs need it */
    updateShallow?: boolean;
    /**
     * Use this refspec to map the command-line refspecs to remote-tracking refs (`--refmap`),
     * instead of the remote's configured fetch refspecs. An empty string (`--refmap=`) stops
     * remote-tracking refs from being updated. Git requires `refspec`.
     */
    refmap?: string;
    /** Use IPv4 addresses only */
    ipv4?: boolean;
    /** Use IPv6 addresses only */
    ipv6?: boolean;
    /** Partial clone filter specification */
    filter?: string;
    /** Check for forced updates */
    showForcedUpdates?: boolean;
    /**
     * Write commit graph after fetching. `'no'` passes `--no-write-commit-graph`, overriding
     * `fetch.writeCommitGraph`; `false` passes nothing and leaves the default to that
     * configuration.
     */
    writeCommitGraph?: boolean | 'no';
    /**
     * Protocol v2 server options (`--server-option=<option>`, repeatable). Each is sent to the
     * server as is; a line feed is refused because it would split the protocol line. Needs
     * protocol v2 (the default since Git 2.26, or `protocol.version=2`): Git exits with an error
     * on protocol v0/v1.
     */
    serverOption?: string | string[];
    /**
     * Only report commits reachable from these refs or globs as common during negotiation
     * (`--negotiation-tip=<revision>`, repeatable). Empty values are refused.
     */
    negotiationTip?: string | string[];
    /**
     * Run `git maintenance --auto` (older Git: `git gc --auto`) after fetching or not
     * (`--[no-]auto-gc`, which Git 2.29+ also spells `--[no-]auto-maintenance`). Unset keeps
     * Git's default.
     */
    autoMaintenance?: boolean;
  },
  'fetch'
>;

/**
 * Force with lease options for git push
 */
export type ForceWithLeaseOpts = {
  /**
   * Reference name to check (e.g., 'refs/heads/main'; short forms such as 'main' and
   * 'origin/main' are fine). It must be a valid ref name: `push()` throws `GitArgumentError`
   * otherwise, as Git 2.98 refuses it and earlier releases silently ignore the lease.
   */
  refname: string;
  /** Expected value of the ref (commit hash) */
  expect?: string | undefined;
};

/**
 * Options for git push
 */
export type PushOpts = CheckedOptions<
  {
    // Existing options
    /** Remote name to push to */
    remote?: string;
    /** Refspec(s) to push */
    refspec?: string | string[];
    /** Force updates even if they are not fast-forward */
    force?: boolean;
    /**
     * Force with lease - safer force push that fails if remote has been updated
     * - true: `--force-with-lease`; each ref is updated only if the remote's value still equals
     *   this repository's remote-tracking ref for it (a fetch since then moves that expectation)
     * - ForceWithLeaseOpts: specify refname and optional expected value
     */
    forceWithLease?: boolean | ForceWithLeaseOpts;
    /** Push all tags */
    tags?: boolean;
    /**
     * Set upstream tracking for the pushed branches. Git sets it for each branch this push
     * creates or updates, or finds up to date: with `tags` and no branch refspec only tags are
     * pushed, and a deletion sets nothing, so Git then ignores this option without an error.
     */
    setUpstream?: boolean;
    /** Bypass pre-push hook */
    noVerify?: boolean;
    /**
     * GPG-sign the push (for signed pushes)
     * - true: sign with default key
     * - 'if-asked': sign only if server supports and requests it
     * `'no'` passes `--no-signed`, overriding `push.gpgSign`; `false` passes nothing and leaves
     * the default to that configuration.
     */
    signed?: boolean | 'if-asked' | 'no';

    // New options
    /** Be more verbose */
    verbose?: boolean;
    /** Operate quietly (`--quiet`); an explicit `progress: true` still reports progress */
    quiet?: boolean;
    /**
     * Report transfer progress (`--progress`); `false` passes `--no-progress`. Git reports it to a
     * pipe only with `--progress`, which `quiet` does not suppress. Left out, `--progress` is
     * passed when `onProgress` or `onLfsProgress` is given. Git LFS progress for `onLfsProgress`
     * is asked for separately, whatever this says.
     */
    progress?: boolean;
    /** Override the default repository */
    repo?: string;
    /** Push all branches */
    all?: boolean;
    /** Push all branches (alias for all). Needs Git 2.41 or later. */
    branches?: boolean;
    /** Mirror mode - push all refs */
    mirror?: boolean;
    /** Delete the specified refs from the remote */
    deleteRefs?: boolean;
    /** Dry run - show what would be pushed without pushing */
    dryRun?: boolean;
    /**
     * Return the ref updates as a list (`--porcelain`): `push()` then resolves with one
     * {@link PushRefUpdate} per ref and push URL, in Git's order, up-to-date refs included. Git
     * lists nothing with `quiet` unless the push fails.
     * When a ref is rejected Git still exits 1 and `push()` rejects with a `GitError` whose
     * `pushRejections()` reads the rejected refs from Git's porcelain lines.
     */
    porcelain?: boolean;
    /**
     * Force only if the remote tip is included in local history. `'no'` passes
     * `--no-force-if-includes`, overriding `push.useForceIfIncludes`; `false` passes nothing and
     * leaves the default to that configuration. Needs Git 2.30 or later.
     */
    forceIfIncludes?: boolean | 'no';
    /** Push submodules recursively */
    recurseSubmodules?: 'check' | 'on-demand' | 'only' | 'no';
    /** Use thin pack transfer */
    thin?: boolean;
    /**
     * Delete branches on the remote that have no local counterpart under the pushed refspecs
     * (`--prune`). This removes refs from the remote repository, not only remote-tracking refs.
     */
    prune?: boolean;
    /**
     * Push all refs under refs/tags with the commits. `'no'` passes `--no-follow-tags`, overriding
     * `push.followTags`; `false` passes nothing and leaves the default to that configuration.
     */
    followTags?: boolean | 'no';
    /** Use atomic transaction to update refs */
    atomic?: boolean;
    /** Transmit push options to the server */
    pushOption?: string | string[];
    /** Use IPv4 addresses only */
    ipv4?: boolean;
    /** Use IPv6 addresses only */
    ipv6?: boolean;
  },
  'push'
>;

// =============================================================================
// High-level API Types
// =============================================================================

/**
 * Options for git add
 */
export type AddOpts = CheckedOptions<
  {
    // Existing options
    /** Add all files (including untracked) */
    all?: boolean;
    /** Dry run - show what would be added */
    dryRun?: boolean;
    /** Add modified and deleted files, but not untracked */
    update?: boolean;
    /** Force add of ignored files */
    force?: boolean;

    // New options
    /** Be verbose */
    verbose?: boolean;
    /** Record only the fact that the path will be added later */
    intentToAdd?: boolean;
    /** Apply the clean process freshly to all tracked files */
    renormalize?: boolean;
    /** Ignore removal of files from working tree */
    ignoreRemoval?: boolean;
    /** Don't add files, just refresh their stat info in the index */
    refresh?: boolean;
    /**
     * If some files could not be added, continue adding others. `'no'` passes `--no-ignore-errors`,
     * overriding `add.ignoreErrors`; `false` passes nothing and leaves the default to that
     * configuration.
     */
    ignoreErrors?: boolean | 'no';
    /** Don't report missing files (with --dry-run) */
    ignoreMissing?: boolean;
    /** Allow updating index entries outside of sparse-checkout cone. Needs Git 2.34 or later. */
    sparse?: boolean;
    /** Override the executable bit of the listed files */
    chmod?: '+x' | '-x';
    /**
     * Read pathspecs from file instead of command line.
     * Each line is read as a pathspec; a line that starts with `"` is unquoted, so the quoted
     * form type-git returns for a name that is not valid UTF-8 can be written as it is. `'-'` reads
     * the list from the call's `stdin` (see `PathspecStdinOpts`).
     */
    pathspecFromFile?: string;
    /**
     * Pathspecs in `pathspecFromFile` are separated by NUL instead of newlines, and are taken
     * literally (no quoting). Requires a nonempty `pathspecFromFile`.
     */
    pathspecFileNul?: boolean;
  },
  'add'
>;

/**
 * Branch information
 */
export type BranchInfo = {
  name: string;
  /**
   * The full ref name (`refs/heads/<name>` or `refs/remotes/<name>`), which tells a local branch
   * from a remote-tracking branch of the same `name`. `branchList()` sets it for every branch;
   * the detached-HEAD record has none.
   */
  ref?: string;
  current: boolean;
  /** The tip commit, abbreviated unless `abbrev` is 0 (`abbrev` sets the length) */
  commit: string;
  upstream?: string;
  /** The upstream is configured but its branch no longer exists (`[gone]`) */
  gone: boolean;
  /** Subject of the tip commit; present only when `branchList` is called with `verbose`. */
  subject?: string;
};

/**
 * Options for git branch
 */
export type BranchOpts = {
  // Existing options
  /** List all branches (including remote) */
  all?: boolean | undefined;
  /** List remote branches only (with `all`, which includes them, `all` wins) */
  remotes?: boolean | undefined;
  /** Also return the subject of each branch's tip commit (`BranchInfo.subject`), as `-v` shows */
  verbose?: boolean | undefined;

  // New options
  /** Suppress informational messages (`--quiet`). Listing prints none, so it changes nothing. */
  quiet?: boolean | undefined;
  /** Only list branches that contain the specified commit */
  contains?: string | undefined;
  /** Only list branches that don't contain the specified commit */
  noContains?: string | undefined;
  /**
   * Minimum length of `BranchInfo.commit`, as `--abbrev` sets it for `-v` (with or without
   * `verbose`): 0 returns the full object name, a value below 4 means 4, and the name is longer
   * when a shorter prefix would be ambiguous. Must be a 32-bit integer.
   */
  abbrev?: number | undefined;
  /** Only list branches whose tips are reachable from the specified commit */
  merged?: string | undefined;
  /**
   * Only list branches whose tips are not reachable from the specified commit. Git before 2.29
   * refuses it together with `merged`.
   */
  noMerged?: string | undefined;
  /** Sorting key (e.g., -committerdate, refname) */
  sort?: string | undefined;
  /** Only list branches that point at the specified object */
  pointsAt?: string | undefined;
  /** Sorting and filtering are case insensitive */
  ignoreCase?: boolean | undefined;
  /**
   * List only the branches matching any of these shell globs (`git branch --list <pattern>...`).
   * A pattern matches the name without `refs/heads/` or `refs/remotes/` (`'feat/*'`,
   * `'origin/*'` with `remotes` or `all`), case-insensitively with `ignoreCase`. An empty pattern
   * is passed to Git, where it matches no branch.
   */
  patterns?: string | readonly string[] | undefined;
};

/** Options shared by `grep` and `grepFiles`. */
export type GrepOpts = {
  /**
   * Search these revisions or trees instead of the working tree. As in the working tree, a handle
   * opened at a subdirectory searches only that subdirectory, also inside a tree such as
   * `HEAD:dir`, where it usually matches nothing; search trees from a top-level handle.
   */
  revs?: string | readonly string[] | undefined;
  /** Only search these pathspecs, relative to the directory the repository handle was opened at */
  paths?: string | readonly string[] | undefined;
  /** Match without regard to case (`-i`) */
  ignoreCase?: boolean | undefined;
  /** Match only whole words (`-w`) */
  wordRegexp?: boolean | undefined;
  /** Select lines that do not match (`-v`) */
  invertMatch?: boolean | undefined;
  /**
   * How patterns are read: `basic` (`-G`, the default), `extended` (`-E`), `fixed` (`-F`) or
   * `perl` (`-P`, needs a Git built with PCRE). One is always sent, so `grep.patternType` and
   * `grep.extendedRegexp` do not apply.
   */
  patternType?: 'basic' | 'extended' | 'fixed' | 'perl' | undefined;
  /** With several patterns, only report files that match every pattern (`--all-match`) */
  allMatch?: boolean | undefined;
  /** Search the index instead of the working tree (`--cached`) */
  cached?: boolean | undefined;
  /** Also search untracked files (`--untracked`) */
  untracked?: boolean | undefined;
  /** With `untracked`, `false` also searches ignored files (`--no-exclude-standard`) */
  excludeStandard?: boolean | undefined;
  /**
   * Also search submodules (`--recurse-submodules`). Otherwise `--no-recurse-submodules` is sent,
   * so `submodule.recurse` does not apply.
   */
  recurseSubmodules?: boolean | undefined;
  /**
   * Descend at most this many directory levels below each pathspec (`--max-depth`); -1 means no
   * limit. Git ignores it for pathspecs with wildcards.
   */
  maxDepth?: number | undefined;
  /**
   * Binary files: `report` (Git's default) reports a binary file that matches without its lines,
   * `skip` leaves binary files out (`-I`), `text` searches them as text (`-a`)
   */
  binary?: 'report' | 'skip' | 'text' | undefined;
};

/** Options for `grep`. */
export type GrepLinesOpts = CheckedOptions<
  GrepOpts & {
    /** Stop after this many matching lines in each file (`-m`, Git 2.38+) */
    maxCount?: number | undefined;
    /** Report each match on its own instead of the whole line (`-o`). With `invertMatch` Git reports the whole non-matching lines. */
    onlyMatching?: boolean | undefined;
  },
  'grep'
>;

/** Options for `grepFiles`. */
export type GrepFilesOpts = CheckedOptions<
  GrepOpts & {
    /** List the files that do not match instead (`-L`) */
    withoutMatch?: boolean | undefined;
  },
  'grepFiles'
>;

/** A file reported by `grep` or `grepFiles`. */
export type GrepFile = {
  /**
   * Path from the top of the working tree, or, with `revs`, from the searched tree (`HEAD:dir`
   * searches below `dir`). Empty for a blob given in `revs`.
   */
  path: string;
  /** The entry of `revs` the file was found in */
  rev?: string;
};

/** A line (or, with `onlyMatching`, a match) found by `grep`. */
export type GrepMatch = GrepFile & {
  /** Line number, from 1 */
  line: number;
  /**
   * Column of the first match on the line (of this match with `onlyMatching`), from 1, in bytes;
   * 1 with `invertMatch`.
   * With `onlyMatching`, Git before 2.55 counts the later matches on a line from the end of the
   * previous match.
   */
  column: number;
  /**
   * The line's text (the matched text with `onlyMatching`), decoded as UTF-8, without its line
   * feed (a carriage return stays)
   */
  content: string;
};

/** The result of `grep`. */
export type GrepResult = {
  /** The matching lines, in Git's order */
  matches: GrepMatch[];
  /** Binary files that matched, reported without their lines (only with `binary: 'report'`) */
  binaryMatches: GrepFile[];
};

/**
 * Options for git describe
 */
export type DescribeOpts = CheckedOptions<
  {
    /** Use any ref, not only annotated tags (`--all`). The name (`DescribeResult.name` with `long`) then has its kind, such as `heads/main` or `tags/v1.0`. */
    all?: boolean | undefined;
    /** Use lightweight tags too (`--tags`) */
    tags?: boolean | undefined;
    /**
     * Name the commit by the nearest tag that comes after it, in the form of `git name-rev`, such
     * as `v1.0~2` (`--contains`). Git ignores `dirty`, `broken`, `abbrev`, `candidates`,
     * `exactMatch`, `firstParent` and `tags` (lightweight tags are always used) here. `long` is
     * refused: the name-rev name has no parts for it to read apart. With `all`, Git before 2.55
     * ignores `match` and `exclude`, so the result depends on the Git version.
     */
    contains?: boolean | undefined;
    /**
     * Length of the abbreviated object name (`--abbrev=<n>`; below 4 means 4). 0 describes the
     * commit by the tag alone. Git refuses it with `long`.
     */
    abbrev?: number | undefined;
    /**
     * Consider this many most recent tags (`--candidates=<n>`, Git's default is 10). 0 means
     * `exactMatch`, and `exactMatch` wins when both are set.
     */
    candidates?: number | undefined;
    /** Only describe a commit that a tag points at; Git fails otherwise (`--exact-match`) */
    exactMatch?: boolean | undefined;
    /**
     * Print the long form `<tag>-<n>-g<hash>` even when a tag points at the commit (`--long`), and
     * read the description apart into `name`, `distance`, `commit` and the `dirty` / `broken` state
     */
    long?: boolean | undefined;
    /**
     * Only use tags matching these shell globs (`--match`, repeated). An empty pattern is passed
     * to Git and matches no tag (with `all`, no ref).
     */
    match?: string | readonly string[] | undefined;
    /**
     * Do not use tags matching these shell globs (`--exclude`, repeated). An empty pattern is
     * passed to Git and excludes no tag.
     */
    exclude?: string | readonly string[] | undefined;
    /** Describe by the abbreviated object name when no tag can (`--always`) */
    always?: boolean | undefined;
    /** Follow only the first parent of merge commits (`--first-parent`) */
    firstParent?: boolean | undefined;
    /**
     * Describe the working tree and append a mark when it has changes (`--dirty[=<mark>]`, mark
     * `-dirty` for `true`). Cannot be combined with a commit. `DescribeResult.dirty` reports the
     * state only with `long`. A custom mark must not be empty or hold a line feed or `:` (it could
     * not be told apart from a blob path), nor, with `long`, start with a hexadecimal digit or end
     * like `-g<hash>` (it could not be told apart from the object name).
     */
    dirty?: boolean | string | undefined;
    /**
     * Like `dirty`, and also append a mark when the working tree cannot be checked
     * (`--broken[=<mark>]`, mark `-broken` for `true`). Cannot be combined with a commit. The
     * same rules as for `dirty` apply to a custom mark, and with `long` neither mark may end with
     * the other. `DescribeResult.broken` reports the state only with `long`.
     */
    broken?: boolean | string | undefined;
  },
  'describe'
>;

/** The result of `describe` without `long`: the description as Git prints it. */
export type DescribeOutput = {
  /** The description as `git describe` prints it for these options, including any mark */
  description: string;
  /** For a blob, its path in the commit that added it (the text after the first `:`) */
  path?: string;
};

/** The result of `describe` with `long`: the description read apart. */
export type DescribeResult = DescribeOutput & {
  /** The tag (or with `all`, the ref) the description is based on. Not set for an object name only (`always`). */
  name?: string;
  /** Number of commits from `name` to the commit. Not set for an object name only. */
  distance?: number;
  /** Abbreviated object name of the commit */
  commit?: string;
  /** The working tree has changes (only with `dirty` or `broken`, and `long`) */
  dirty?: boolean;
  /** The working tree could not be checked (only with `broken` and `long`) */
  broken?: boolean;
};

/**
 * Options for git blame
 */
export type BlameOpts = {
  /** Blame the file as of this revision instead of the working tree */
  rev?: string | undefined;
  /**
   * Only blame these line ranges (`-L`, repeated), in Git's form: `10,20`, `10,+5`, `/regex/,+3`
   * or `:funcname`
   */
  lines?: string | readonly string[] | undefined;
  /** Pass over these commits, blaming the lines they changed on earlier commits (`--ignore-rev`) */
  ignoreRev?: string | readonly string[] | undefined;
  /**
   * Files listing commits to pass over (`--ignore-revs-file`). `false` sends
   * `--no-ignore-revs-file`, which also drops the files that `blame.ignoreRevsFile` names and,
   * from Git 2.98, the working tree's `.git-blame-ignore-revs` that Git reads by default.
   * A relative path is read from the top of the working tree, not from the handle's directory
   * as the blamed path is; prefer an absolute path.
   */
  ignoreRevsFile?: string | readonly string[] | false | undefined;
  /**
   * Follow lines moved within the file (`-M`, or `-M<n>` for a minimum number of alphanumeric
   * characters; 0 means Git's default of 20)
   */
  detectMoves?: boolean | number | undefined;
  /**
   * Follow lines copied from other files (`-C`): 1 looks at files changed in the same commit, 2
   * also at the commit that created the file, 3 at every commit (`-C` given that many times).
   * `true` means 1.
   */
  detectCopies?: boolean | 1 | 2 | 3 | undefined;
  /** Follow only the first parent of merge commits (`--first-parent`) */
  firstParent?: boolean | undefined;
  /** Ignore whitespace changes when finding where lines came from (`-w`) */
  ignoreWhitespace?: boolean | undefined;
  /** Do not look at commits older than this date (`--since`) */
  since?: string | undefined;
  /**
   * Treat root commits as normal commits, not boundaries (`--root`). `false` sends `--no-root`,
   * overriding `blame.showRoot`.
   */
  root?: boolean | undefined;
  /**
   * Blame this file's contents as if they replaced the file (`--contents`). `-` (standard input) is
   * refused because no input is given to Git. A relative path is read from the top of the
   * working tree, not from the handle's directory as the blamed path is; prefer an absolute path.
   */
  contents?: string | undefined;
};

/** A person and time in a blame commit. */
export type BlameIdentity = {
  name: string;
  /** Email address, without the angle brackets */
  email: string;
  /** Seconds since the epoch */
  time: number;
  /** Time zone offset as Git prints it, such as `+0900` */
  timezone: string;
};

/** A commit that `blame` attributes lines to. */
export type BlameCommit = {
  /** Full object name; all zeros for lines not committed yet */
  hash: string;
  author: BlameIdentity;
  committer: BlameIdentity;
  /** First line of the commit message; Git prints `(<hash>)` for an empty message */
  summary: string;
  /** The commit is a boundary of the blame (a root commit without `root`, or one cut off by `since`) */
  boundary: boolean;
};

/** One line of the blamed file. */
export type BlameLine = {
  commit: BlameCommit;
  /** Line number in `commit`'s version of the file, from 1 */
  originalLine: number;
  /** Line number in the blamed version of the file, from 1 */
  finalLine: number;
  /** Path of the file in `commit` (it differs after a rename, or with `detectCopies`) */
  path: string;
  /**
   * The commit and path in `commit`'s parent that Git followed the line's file into, when there is
   * one. It belongs to the line, because one commit can be blamed under several paths.
   */
  previous?: { hash: string; path: string };
  /**
   * The line was passed over by `ignoreRev`/`ignoreRevsFile` and blamed on an earlier commit.
   * Git reports this from 2.50; with older Git it is always false.
   */
  ignored: boolean;
  /**
   * The line was changed by an ignored commit, but Git found no earlier commit to blame it on.
   * Git reports this from 2.50; with older Git it is always false.
   */
  unblamable: boolean;
  /**
   * The line's text, without its line feed (a carriage return stays). Bytes are decoded as UTF-8,
   * so text in other encodings is not kept exactly.
   */
  content: string;
};

/** The result of `blame`. */
export type BlameResult = {
  /** Every blamed line, in file order */
  lines: BlameLine[];
  /** Each commit once, in the order it first appears; the same objects as `lines[].commit` */
  commits: BlameCommit[];
};

/**
 * Options for creating a branch
 */
export type BranchCreateOpts = {
  // Existing options
  /** Start point (commit, branch, or tag) */
  startPoint?: string | undefined;
  /** Force creation (overwrite existing) */
  force?: boolean | undefined;
  /**
   * Set up tracking. `'no'` passes `--no-track`, overriding `branch.autoSetupMerge`; `false` passes
   * nothing and leaves the default to that configuration.
   */
  track?: boolean | 'no' | undefined;

  // New options
  /**
   * Create the branch's reflog (`--create-reflog`). It changes nothing where
   * `core.logAllRefUpdates` already creates one, as it does by default in a repository with a
   * working tree.
   */
  createReflog?: boolean | undefined;
  /**
   * Also create the branch in each submodule (`--recurse-submodules`; Git marks it experimental
   * and needs `submodule.propagateBranches`). It does not update the submodules' checkouts.
   * Needs Git 2.36 or later.
   */
  recurseSubmodules?: boolean | undefined;
};

/**
 * Options for deleting a branch
 */
export type BranchDeleteOpts = {
  /**
   * Force delete (even if not merged). With `remote` it changes nothing: Git deletes a
   * remote-tracking branch without checking that it is merged.
   */
  force?: boolean | undefined;
  /** Delete remote-tracking branch */
  remote?: boolean | undefined;
};

/**
 * Options for git branch -m / -M
 */
export type BranchRenameOpts = {
  /**
   * Rename even if `newName` already exists, replacing that branch (`-M`). The replaced branch
   * and its reflog are deleted, so commits only it reached become unreachable. Git refuses to
   * replace the branch checked out in this worktree; current Git also refuses one checked out in
   * another worktree, while Git 2.25 replaces it. In a bare repository it replaces the branch HEAD
   * points to.
   */
  force?: boolean | undefined;
};

/**
 * Options for git branch -c / -C
 */
export type BranchCopyOpts = {
  /**
   * Copy even if `newName` already exists, replacing that branch (`-C`). The replaced branch and
   * its reflog are overwritten, so commits only it reached become unreachable. Git refuses to
   * replace the branch checked out in this worktree; current Git also refuses one checked out in
   * another worktree, while Git 2.25 replaces it. In a bare repository it replaces the branch HEAD
   * points to.
   */
  force?: boolean | undefined;
};

/**
 * Options for git checkout (branch switching mode)
 *
 * Used for: `git checkout <branch>`
 */
export type CheckoutBranchOpts = CheckedOptions<
  {
    /** Force checkout (discard local changes) */
    force?: boolean;
    /** Create new branch */
    createBranch?: boolean;
    /** Start point for new branch */
    startPoint?: string;
    /**
     * Track remote branch. `'no'` passes `--no-track`, overriding `branch.autoSetupMerge`; `false`
     * passes nothing and leaves the default to that configuration.
     */
    track?: boolean | 'no';
    /** Create or reset and checkout branch (like -b but forces) */
    forceCreateBranch?: boolean;
    /**
     * Create reflog for new branch (`-l`). Git uses it only when this call creates a branch
     * (`createBranch`, `forceCreateBranch`, `orphan`) and ignores it otherwise, without an error.
     */
    createReflog?: boolean;
    /**
     * Try to guess remote tracking branch if target not found. Git ignores it, without an error,
     * when this call creates a branch (`createBranch`, `forceCreateBranch`) or sets `track`.
     */
    guess?: boolean;
    /**
     * Suppress feedback messages (`--quiet`). Progress is still reported when `progress` is true
     * or a progress callback is given.
     */
    quiet?: boolean;
    /**
     * Report the progress of updating files (`--progress`), and of files a filter such as Git LFS
     * delays. `false` passes `--no-progress`. Git reports it to a pipe only with `--progress`, and
     * only after the update has run for two seconds (`GIT_PROGRESS_DELAY`); `quiet` does not
     * suppress it. Left out, `--progress` is passed when `onProgress` or `onLfsProgress` is given.
     * A delayed filter's progress ("Filtering content") goes to `onLfsProgress` when it is given,
     * otherwise to `onProgress`; some older Git (2.25, for one) reports it whatever this says.
     */
    progress?: boolean;
    /** Update submodules */
    recurseSubmodules?: boolean;
    /** Merge local modifications with the new branch */
    merge?: boolean;
    /** Conflict style for merge conflicts. `zdiff3` needs Git 2.35 or later. */
    conflict?: 'merge' | 'diff3' | 'zdiff3';
    /** Detach HEAD at specified commit */
    detach?: boolean;
    /** Create new orphan branch */
    orphan?: boolean;
    /** Silently overwrite ignored files */
    overwriteIgnore?: boolean;
    /** Ignore if branch is checked out in other worktrees */
    ignoreOtherWorktrees?: boolean;
  },
  'checkoutBranch'
>;

/**
 * Options for git checkout (pathspec mode)
 *
 * Used for: `git checkout [<tree-ish>] -- <pathspec>...`
 */
export type CheckoutPathOpts = CheckedOptions<
  {
    /** Force checkout (discard local changes) */
    force?: boolean;
    /** Source tree-ish to checkout from (default: index) */
    source?: string;
    /**
     * Suppress feedback messages (`--quiet`). Progress is still reported when `progress` is true
     * or a progress callback is given.
     */
    quiet?: boolean;
    /**
     * Report the progress of files a filter such as Git LFS delays (`--progress`); Git reports
     * none for other files checked out by path. `false` passes `--no-progress`. Git reports it to
     * a pipe only with `--progress`, and only after two seconds (`GIT_PROGRESS_DELAY`); `quiet`
     * does not suppress it. Left out, `--progress` is passed when `onProgress` or `onLfsProgress`
     * is given. The progress ("Filtering content") goes to `onLfsProgress` when it is given,
     * otherwise to `onProgress`; some older Git (2.25, for one) reports it whatever this says.
     */
    progress?: boolean;
    /**
     * Overlay mode (`--overlay`, Git's default for `checkout`) keeps tracked files that `source`
     * does not have; `false` (`--no-overlay`) removes them from the index and the working tree
     */
    overlay?: boolean;
    /** Check out 'our' version for unmerged files */
    ours?: boolean;
    /** Check out 'their' version for unmerged files */
    theirs?: boolean;
    /**
     * Read pathspecs from file instead of command line.
     * Each line is read as a pathspec; a line that starts with `"` is unquoted, so the quoted
     * form type-git returns for a name that is not valid UTF-8 can be written as it is. `'-'` reads
     * the list from the call's `stdin` (see `PathspecStdinOpts`).
     */
    pathspecFromFile?: string;
    /**
     * Pathspecs in `pathspecFromFile` are separated by NUL instead of newlines, and are taken
     * literally (no quoting). Requires a nonempty `pathspecFromFile`.
     */
    pathspecFileNul?: boolean;
  },
  'checkoutPath'
>;

/**
 * Options for git checkout (legacy combined type)
 * @deprecated Use CheckoutBranchOpts or CheckoutPathOpts for type safety
 */
export type CheckoutOpts = CheckoutBranchOpts & CheckoutPathOpts;

/**
 * Options for git commit
 */
export type CommitOpts = CheckedOptions<
  {
    // Existing options
    /** Commit message */
    message?: string;
    /** Allow empty commit */
    allowEmpty?: boolean;
    /** Amend previous commit */
    amend?: boolean;
    /** Add all tracked modified files */
    all?: boolean;
    /** Author name and email */
    author?: string;
    /** Override commit date */
    date?: string | Date;
    /** Bypass pre-commit and commit-msg hooks */
    noVerify?: boolean;
    /**
     * GPG-sign the commit: `true` with the default key (`-S`), a key ID with that key
     * (`-S<keyid>`). `'no'` passes `--no-gpg-sign`, overriding `commit.gpgSign`; `false` passes
     * nothing and leaves the default to that configuration. A key ID of `no` cannot be given here.
     * An empty key ID is refused: Git would sign with the default key.
     */
    gpgSign?: boolean | string | 'no';
    /**
     * Do not GPG-sign the commit (`--no-gpg-sign`, overriding `commit.gpgSign`); the same as
     * `gpgSign: 'no'`. With `gpgSign`, this wins: it is passed after `-S`, and Git keeps the later.
     */
    noGpgSign?: boolean;

    // New options
    /** Suppress commit summary message */
    quiet?: boolean;
    /**
     * Show the diff of the changes to be committed in the message editor (`--verbose`); with
     * `message` or `file` no editor runs, so nothing is shown. `'no'` passes `--no-verbose`,
     * overriding `commit.verbose`; `false` passes nothing and leaves the default to that
     * configuration.
     */
    verbose?: boolean | 'no';
    /** Read commit message from file */
    file?: string;
    /** Take existing commit message and reuse it */
    reuseMessage?: string;
    /** Create a fixup commit for the specified commit */
    fixup?: string;
    /** Create a squash commit for the specified commit */
    squash?: string;
    /** Override author date and ignore cached author identity */
    resetAuthor?: boolean;
    /** Add trailers to the commit message. Needs Git 2.32 or later. */
    trailer?: string | string[];
    /** Add Signed-off-by trailer */
    signoff?: boolean;
    /** How to clean up the commit message */
    cleanup?: 'strip' | 'whitespace' | 'verbatim' | 'scissors' | 'default';
    /**
     * Paths to commit, as `git commit -- <paths>`: by default only their current working-tree
     * contents are committed and other staged changes stay staged (`--only`); with `include`
     * they are staged on top of the index. Cannot be combined with `all`, a nonempty
     * `pathspecFromFile` or a `reword:` fixup.
     */
    paths?: string[];
    /** Before committing, also stage the given paths (`paths` or `pathspecFromFile`) */
    include?: boolean;
    /** Commit only the given paths (`paths` or `pathspecFromFile`), ignoring staged changes */
    only?: boolean;
    /** Bypass post-rewrite hook */
    noPostRewrite?: boolean;
    /** How to show untracked files */
    untrackedFiles?: 'no' | 'normal' | 'all';
    /**
     * Read pathspecs from file instead of command line.
     * Each line is read as a pathspec; a line that starts with `"` is unquoted, so the quoted
     * form type-git returns for a name that is not valid UTF-8 can be written as it is. `'-'` reads
     * the list from the call's `stdin` (see `PathspecStdinOpts`).
     */
    pathspecFromFile?: string;
    /**
     * Pathspecs in `pathspecFromFile` are separated by NUL instead of newlines, and are taken
     * literally (no quoting). Requires a nonempty `pathspecFromFile`.
     */
    pathspecFileNul?: boolean;
    /** Allow commit with empty message */
    allowEmptyMessage?: boolean;
  },
  'commit'
> &
  CommitPathStates;

/**
 * The states of `include`, `only`, `all`, `paths`, `pathspecFromFile` and `pathspecFileNul` that
 * the rules of `commit` allow (at most one of include/only/all; all without a pathspec file;
 * include with paths or a pathspec file; paths without all or a nonempty pathspec file; a NUL
 * file only with a pathspec file). The rules are marked `typedByOptionType`, since expanding them
 * one by one multiplied the members of `CommitOpts` to 288, which an editor walks for each
 * completion inside the option object; this union has 8.
 * `src/constraints/commit-path-states.test.ts` checks that it accepts the same states as the
 * expansion of those rules.
 */
export type CommitPathStates =
  | (NoCommitMode & { only?: boolean | undefined } & CommitPathsWithoutFile)
  | (NoCommitMode & { only?: boolean | undefined } & CommitPathsWithEmptyFile)
  | (NoCommitMode & { only?: boolean | undefined } & CommitFileWithoutPaths)
  | (NoCommitMode & { only?: boolean | undefined } & CommitNoPaths & CommitMaybeFile)
  | (IncludeMode & CommitNonemptyPaths & CommitNoFile)
  | (IncludeMode & CommitPathsWithEmptyFile)
  | (IncludeMode & CommitFileWithoutPaths)
  | (AllMode & CommitNoPaths & { pathspecFromFile?: undefined; pathspecFileNul?: Off });
type Off = false | undefined;
// `include` and `all` are boolean in their own states, whose false half is a state above, so that
// a value typed boolean (`all: opts.all`) is accepted as it is by the rules.
type IncludeMode = { include?: boolean | undefined; only?: Off; all?: Off };
type AllMode = { include?: Off; only?: Off; all?: boolean | undefined };
type NoCommitMode = { include?: Off; all?: Off };
type CommitNoPaths = { paths?: [] | undefined };
type CommitNonemptyPaths = { paths: readonly [string, ...string[]] };
type CommitNoFile = { pathspecFromFile?: undefined; pathspecFileNul?: Off };
// A file typed string | undefined: accepted without paths, as long as no NUL file is asked for.
type CommitMaybeFile = { pathspecFromFile?: string | undefined; pathspecFileNul?: Off };
type CommitEmptyFile = { pathspecFromFile: ''; pathspecFileNul?: boolean | undefined };
type CommitPathsWithoutFile = { paths?: string[] | undefined } & CommitNoFile;
type CommitPathsWithEmptyFile = { paths?: string[] | undefined } & CommitEmptyFile;
type CommitFileWithoutPaths = CommitNoPaths & {
  pathspecFromFile: string;
  pathspecFileNul?: boolean | undefined;
};

/**
 * Options for `commitDryRun()`: the options of `commit()` that choose what would be committed.
 * Git refuses the same combinations as for `commit()`.
 */
export type CommitDryRunOpts = CheckedOptions<
  {
    /** Also take the changes of every tracked file (`--all`) */
    all?: boolean;
    /** Show what amending the last commit would record (`--amend`) */
    amend?: boolean;
    /** Paths to commit, as for `commit()` (`-- <paths>`) */
    paths?: string[];
    /** Stage the given paths on top of the index (`--include`) */
    include?: boolean;
    /** Commit only the given paths (`--only`) */
    only?: boolean;
    /**
     * Read pathspecs from a file instead of `paths`.
     * Each line is read as a pathspec; a line that starts with `"` is unquoted, so the quoted
     * form type-git returns for a name that is not valid UTF-8 can be written as it is. `'-'` reads
     * the list from the call's `stdin` (see `PathspecStdinOpts`).
     */
    pathspecFromFile?: string;
    /** Pathspecs in `pathspecFromFile` are separated by NUL. Requires a nonempty `pathspecFromFile`. */
    pathspecFileNul?: boolean;
    /** Which untracked files to list (`--untracked-files`) */
    untrackedFiles?: 'no' | 'normal' | 'all';
  },
  'commitDryRun'
> &
  CommitPathStates;

/** The result of `commitDryRun()`. */
export type CommitDryRunResult = {
  /**
   * Whether `git commit` with these options would record a commit (Git exits 0), rather than
   * stop with nothing to commit (exit 1). Git answers `false` for a commit that changes nothing
   * also when `commit()` would record it with `allowEmpty`. It is Git's exit code only: Git
   * answers `true` when unmerged paths come with another staged change, or during a merge with
   * nothing left unmerged, although `commit()` refuses unmerged paths. An unmerged path has
   * `index` and `workdir` of `UU`, `AA`, `DD`, `AU`, `UA`, `DU` or `UD` in `entries` (both added
   * and both deleted show no `U`).
   */
  committable: boolean;
  /**
   * The paths as Git lists them for the commit (its short status format): `index` is what the
   * commit would record, `workdir` what stays only in the working tree. Codes are those of
   * `status()` (`.` for unchanged), and paths are from the top of the working tree.
   */
  entries: StatusEntry[];
};

/** `commit()`: what `git commit` printed on standard output. */
export type CommitOutput = {
  raw: string;
};

/** `commitEx()`: the new commit, read back from the repository after `git commit`. */
export type CommitResult = {
  /** Commit hash */
  hash: string;
  /** Branch name, or `null` when HEAD is detached, as `branchCurrent()` returns */
  branch: string | null;
  /** Commit message summary */
  summary: string;
  /** Files changed */
  filesChanged: number;
  /** Insertions */
  insertions: number;
  /** Deletions */
  deletions: number;
};

/**
 * Options for git diff
 */
export type DiffOpts = CheckedOptions<
  {
    // Existing options
    /** Compare staged changes */
    staged?: boolean;
    /** Show stat only */
    stat?: boolean;
    /** Show name only */
    nameOnly?: boolean;
    /** Show name and status */
    nameStatus?: boolean;
    /** Number of context lines */
    context?: number;
    /** Ignore whitespace changes */
    ignoreWhitespace?: boolean;
    /** Pathspecs to filter */
    paths?: string[];

    // New options
    /** Use NUL as line terminator */
    nullTerminated?: boolean;
    /** Generate patch output */
    patch?: boolean;
    /** Generate patch and raw format together */
    patchWithRaw?: boolean;
    /** Show number of added/deleted lines in decimal notation */
    numstat?: boolean;
    /** Generate patch and diffstat together */
    patchWithStat?: boolean;
    /** Show full 40-byte hexadecimal object name in diff */
    fullIndex?: boolean;
    /** Abbreviate object names to specified length */
    abbrev?: number;
    /** Swap two inputs (show reverse diff) */
    reverse?: boolean;
    /** Detect rewrites (optionally with threshold like '50%'). An empty string is refused. */
    detectRewrites?: boolean | string;
    /**
     * Detect renames (`-M`, optionally with a threshold like '50%'). `'no'` passes `--no-renames`,
     * turning off the detection that `diff.renames` enables by default; `false` passes nothing and
     * leaves it to that configuration. `'no'` is refused with `detectCopies` and
     * `findCopiesHarder`, which turn the detection back on. An empty string is refused.
     */
    detectRenames?: boolean | string;
    /** Detect copies (optionally with threshold like '50%'). An empty string is refused. */
    detectCopies?: boolean | string;
    /** Find copies harder (inspects unmodified files as source) */
    findCopiesHarder?: boolean;
    /** Rename limit threshold */
    renameLimit?: number;
    /** Look for string added/removed in a change (pickaxe) */
    pickaxe?: string;
    /** Show all files that changed, not just those with pickaxe match */
    pickaxeAll?: boolean;
    /**
     * Show only files with these kinds of change (`--diff-filter`): the letters `A` (added), `C`
     * (copied), `D` (deleted), `M` (modified), `R` (renamed), `T` (type changed), `U`
     * (unmerged), `X` (unknown), `B` (pairing broken) and `*` (all or none). A lowercase letter
     * excludes that kind. Git refuses any other character. An empty string is passed to Git,
     * which then filters nothing.
     */
    diffFilter?: string;
    /** Treat all files as text */
    text?: boolean;
    /**
     * Compare with the merge base of the target and `HEAD` (`--merge-base`). Needs a target
     * revision or `staged`; Git rejects it alone, and rejects a range target (`A..B`).
     * Needs Git 2.30 or later.
     */
    mergeBase?: boolean;
    /** Show word diff */
    wordDiff?: 'color' | 'plain' | 'porcelain' | 'none';
    /** Ignore changes in the amount of whitespace (`-b`) */
    ignoreSpaceChange?: boolean;
    /** Ignore changes whose lines are all blank (`--ignore-blank-lines`) */
    ignoreBlankLines?: boolean;
    /** Ignore whitespace changes at the end of a line (`--ignore-space-at-eol`) */
    ignoreSpaceAtEol?: boolean;
    /** Ignore a carriage return at the end of a line (`--ignore-cr-at-eol`) */
    ignoreCrAtEol?: boolean;
    /** The diff algorithm (`--diff-algorithm`); Git's default is `myers` (`diff.algorithm`) */
    diffAlgorithm?: DiffAlgorithm;
    /**
     * During a merge conflict, compare the working tree with one stage of the index instead of
     * showing the combined diff: `'base'` (`--base`, the common ancestor), `'ours'` (`--ours`)
     * or `'theirs'` (`--theirs`). Only for the working tree against the index: Git refuses it
     * with `staged` or a target. A path that is not conflicted shows as usual.
     */
    stage?: 'base' | 'ours' | 'theirs';
    /**
     * Leave out changes outside a directory and give the paths relative to it (`--relative`):
     * `true` for the handle's directory, or a string for a directory named from the top of the
     * working tree (`--relative=<path>`). Git matches that string as a plain prefix of each
     * path, so end a directory with `/` (`'sub/'`): `'sub'` also takes `subway/b` and gives it
     * as `way/b`. An empty string is passed on, and Git then keeps every path from the top.
     * Without this option the paths are always from the top, whatever `diff.relative` says.
     */
    relative?: boolean | string;
  },
  'diff'
>;

/**
 * A diff algorithm, as `--diff-algorithm` names it (`'default'` is `'myers'`). Git also reads the
 * names in any letter case; the types take them in lowercase.
 */
export type DiffAlgorithm = 'default' | 'myers' | 'minimal' | 'patience' | 'histogram';

/**
 * `DiffOpts` for a call that may have no target revision. Git accepts `--merge-base` only with a
 * revision or with `--cached` (`git diff --merge-base` alone prints usage and exits 129), so a
 * `mergeBase` written as `true` needs `staged: true`. A `mergeBase` typed `boolean` (an options
 * variable, for example) is left to the run-time check, which throws `GitArgumentError`.
 */
export type DiffOptsWithoutTarget<M extends boolean | undefined = boolean | undefined> =
  DiffOpts & {
    mergeBase?: M;
  } & ([M] extends [true] ? { staged: true } : unknown);

/** The two-commit revision forms: `A..B`, `A...B` (an end may be omitted), `R^!` and `R^-<n>`. */
type TwoRevisionTarget =
  | `${string}..${string}`
  | `${string}^!`
  | `${string}^-`
  | `${string}^-${number}`;

/**
 * The target of `diff()` or `hasDiff()` on a bare repository without `staged`: two commits
 * (`A..B`, `A...B`, an open end such as `A..`, `R^!`, `R^-<n>`, or `M^@` for a merge's two
 * parents; with three or more parents, Git 2.43 and later refuse it, and older Git may show a
 * combined diff), because there is no work tree
 * to compare one revision with. A lone `..` is refused (Git reads it as a path). A `string` that
 * is not a literal is checked at run time.
 */
export type BareDiffRange<T extends string> = string extends T
  ? T
  : T extends '..'
    ? never
    : T extends TwoRevisionTarget | `${string}^@`
      ? T
      : never;

/**
 * The target of a `staged` `diff()` or `hasDiff()` on a bare repository: one revision, because
 * Git refuses a two-commit form with `--cached`. A bare repository has no index file unless
 * something wrote one, so the index is usually empty and every file of the revision shows as
 * deleted.
 */
export type BareStagedTarget<T extends string> = string extends T
  ? T
  : T extends TwoRevisionTarget
    ? never
    : NonEmptyOperand<T>;

/**
 * Diff file entry
 */
export type DiffEntry = {
  path: string;
  status: 'A' | 'D' | 'M' | 'R' | 'C' | 'T' | 'U' | 'X';
  /** Rename/copy similarity percentage. */
  similarity?: number;
  /**
   * Dissimilarity percentage of a modification or type change, when Git scores one (`M100`,
   * `T100`): with `detectRewrites`, for a file rewritten enough to count as a complete rewrite.
   */
  dissimilarity?: number;
  oldPath?: string;
};

/** `diff()` without `nameOnly` or `nameStatus`: Git's output as printed for the options. */
export type DiffOutput = {
  raw: string;
};

/** `diff()` with `nameStatus`: each changed path with its status. */
export type DiffNameStatus = {
  files: DiffEntry[];
};

/** What `diff()` returns when the options do not tell which form: see `DiffOutput` and `DiffNameStatus`. */
export type DiffResult = DiffOutput | DiffNameStatus;

/**
 * Options for concluding a merge in progress, which needs no branch: one of `abort`,
 * `continue` or `quit`.
 */
export type MergeControlOpts = ExecOpts &
  (
    | { abort: true; continue?: undefined; quit?: undefined }
    | { continue: true; abort?: undefined; quit?: undefined }
    | { quit: true; abort?: undefined; continue?: undefined }
  );

/**
 * One control action of a cherry-pick or revert in progress, for `cherryPick(repo, control)` and
 * `revert(repo, control)`, which take no commits: `--abort`, `--continue`, `--skip` or `--quit`.
 * Only one of them: Git refuses two together.
 */
export type SequencerControlOpts = ExecOpts &
  (
    | { abort: true; continue?: undefined; skip?: undefined; quit?: undefined }
    | { continue: true; abort?: undefined; skip?: undefined; quit?: undefined }
    | { skip: true; abort?: undefined; continue?: undefined; quit?: undefined }
    | { quit: true; abort?: undefined; continue?: undefined; skip?: undefined }
  );

/**
 * Options for git merge
 */
export type MergeOpts = CheckedOptions<
  {
    // Existing options
    /** Merge message */
    message?: string;
    /**
     * Read the merge message from this file (`--file`). Git resolves a relative path from
     * `repo.workdir`, the directory the repository was opened at, which can be a subdirectory
     * of the working tree. With `message` too, Git puts the file's text on the line after it,
     * so both end up in the subject unless the file starts with a blank line.
     */
    file?: string;
    /**
     * Fast-forward behavior: `'only'` adds `--ff-only`, `'no'` or `false` adds `--no-ff`. `true`
     * adds no flag, so it does not override `merge.ff=false` in the configuration.
     */
    ff?: 'only' | 'no' | boolean;
    /** Squash merge */
    squash?: boolean;
    /** No commit after merge */
    noCommit?: boolean;
    /** Strategy to use. `ort` needs Git 2.31 or later. */
    strategy?: string;
    /** Strategy options */
    strategyOption?: string | string[];
    /** Abort merge */
    abort?: boolean;
    /**
     * Continue the merge after the conflicts are resolved and staged. No editor runs: Git commits
     * the message it prepared as if it were saved unchanged, so the configured `commit.cleanup`
     * applies (by default, lines that start with the comment character are removed). With
     * `whitespace` or `verbatim`, which would keep Git's comment lines, `strip` is used. With
     * `scissors`, the conflict list stays when the merge was started with another `cleanup`. A
     * `GIT_EDITOR` passed in the environment still runs.
     */
    continue?: boolean;
    /** Bypass the pre-merge-commit and commit-msg hooks */
    noVerify?: boolean;

    // New options
    /** Do not show diffstat at end of merge */
    noDiffstat?: boolean;
    /** Show diffstat at end of merge */
    stat?: boolean;
    /** Show compact summary of changed files. Needs Git 2.51 or later. */
    compactSummary?: boolean;
    /**
     * Add log of commits being merged (optionally with count). `'no'` passes `--no-log`, overriding
     * `merge.log`; `false` passes nothing and leaves the default to that configuration.
     */
    log?: boolean | number | 'no';
    /** How to clean up the commit message */
    cleanup?: 'strip' | 'whitespace' | 'verbatim' | 'scissors' | 'default';
    /** Automatically update rerere state */
    rerereAutoupdate?: boolean;
    /**
     * Verify that commit is signed with a valid key. `'no'` passes `--no-verify-signatures`,
     * overriding `merge.verifySignatures`; `false` passes nothing and leaves the default to that
     * configuration.
     */
    verifySignatures?: boolean | 'no';
    /** Be verbose */
    verbose?: boolean;
    /** Be quiet */
    quiet?: boolean;
    /**
     * Report the progress of rename detection (`--progress`); `false` passes `--no-progress`.
     * `quiet` does not suppress it. A fast-forward reports updating files, and files a filter such
     * as Git LFS delays, whatever this says; a true merge reports neither. Git reports progress
     * only after two seconds (`GIT_PROGRESS_DELAY`). Left out, `--progress` is passed when
     * `onProgress` is given. Not with `abort`, `continue` or `quit`, which Git refuses with any
     * other option.
     */
    progress?: boolean;
    /** Quit the current in-progress merge without cleanup */
    quit?: boolean;
    /** Allow merging histories that do not share a common ancestor */
    allowUnrelatedHistories?: boolean;
    /**
     * GPG-sign the merge commit (optionally with key id). `'no'` passes `--no-gpg-sign`, overriding
     * `commit.gpgSign`; `false` passes nothing and leaves the default to that configuration. A key
     * ID of `no` cannot be given here (`'no'` was passed as `-Sno` before).
     * Git does not keep `--no-gpg-sign` after a conflict stops the merge: `merge({ continue: true })`
     * then signs, so conclude with `commit({ noGpgSign: true })` instead.
     */
    gpgSign?: boolean | string | 'no';
    /**
     * Automatically stash before merge and unstash after. `'no'` passes `--no-autostash`,
     * overriding `merge.autoStash`; `false` passes nothing and leaves the default to that
     * configuration. Unlike `rebase`, `false` passes nothing here. Needs Git 2.27 or later.
     */
    autostash?: boolean | 'no';
    /** Silently overwrite ignored files */
    overwriteIgnore?: boolean;
    /** Add Signed-off-by trailer */
    signoff?: boolean;
    /** Use custom branch name in merge commit message. Needs Git 2.35 or later. */
    intoName?: string;
  },
  'merge'
>;

/**
 * Merge result
 */
/** `merge()`: what `git merge` printed on standard output. */
export type MergeOutput = {
  raw: string;
};

/** `mergeEx()`: the outcome, with the conflicted paths read back on a conflict. */
export type MergeResult = {
  success: boolean;
  hash?: string;
  /**
   * Files with conflicts. Paths are relative to the top of the working tree, while paths passed
   * to `add()` and the other functions are read from `repo.workdir`, which can be a
   * subdirectory. Prefix a path with Git's `:(top,literal)` pathspec magic to pass it as it is:
   * `add(repo, paths.map((p) => `:(top,literal)${p}`))`.
   */
  conflicts?: string[];
  fastForward?: boolean;
  /**
   * Paths left conflicted when the merge succeeded but re-applying its autostash did not.
   * Git keeps the stash entry; resolve the paths and drop it. Paths are relative to the top of
   * the working tree, as in `conflicts`. Set only by `mergeEx()`.
   */
  autostashConflicts?: string[];
};

/**
 * Options for git pull
 */
export type PullOpts = CheckedOptions<
  {
    // Existing options
    /** Remote name */
    remote?: string;
    /**
     * Branch to pull: one refspec word, as `refspec` with a single string. Kept for existing code;
     * prefer `refspec`, which matches `fetch` and `push`. Cannot be combined with `refspec`.
     */
    branch?: string;
    /**
     * Refspecs to fetch and merge or rebase (`git pull <remote> <refspec>...`), as for `fetch`.
     * Git needs `remote` with them.
     */
    refspec?: string | string[];
    /**
     * Rebase instead of merge: `true` (`--rebase`), `'merges'` (`--rebase=merges`) or
     * `'interactive'` (`--rebase=interactive`). `'no'` merges (`--no-rebase`) whatever
     * `pull.rebase` and `branch.<name>.rebase` say; without it, Git 2.33.1 and later refuse to
     * reconcile divergent branches when neither those nor `pull.ff` are configured. `false`
     * passes nothing and leaves the choice to that configuration, as an absent option does.
     */
    rebase?: boolean | 'merges' | 'interactive' | 'no';
    /**
     * Fast-forward behavior: `'only'` adds `--ff-only`, `'no'` or `false` adds `--no-ff`. `true`
     * adds no flag, so it does not override `merge.ff=false` in the configuration.
     */
    ff?: 'only' | 'no' | boolean;
    /** Fetch tags */
    tags?: boolean;
    /**
     * Prune remote-tracking refs. `'no'` passes `--no-prune`, overriding `fetch.prune` and
     * `remote.<name>.prune`; `false` passes nothing and leaves the default to that configuration.
     */
    prune?: boolean | 'no';
    /** Progress callback */
    onProgress?: (progress: GitProgress) => void;

    // New options
    /** Be verbose */
    verbose?: boolean;
    /** Be quiet */
    quiet?: boolean;
    /**
     * Report the fetch's transfer progress (`--progress`, which Git also hands to the merge, not to
     * a rebase); `false` passes `--no-progress`. Git reports it to a pipe only with `--progress`.
     * Left out, `--progress` is passed when `onProgress` or `onLfsProgress` is given. Updating
     * files in a fast-forward is reported whatever this says; Git LFS progress for
     * `onLfsProgress` is asked for separately.
     */
    progress?: boolean;
    /** Fetch submodules recursively */
    recurseSubmodules?: boolean | 'yes' | 'on-demand' | 'no';
    /** Do not show diffstat at end of merge */
    noStat?: boolean;
    /** Show diffstat at end of merge */
    stat?: boolean;
    /** Show compact summary of changed files. Needs Git 2.51 or later. */
    compactSummary?: boolean;
    /**
     * Add log of commits being merged (optionally with count). `'no'` passes `--no-log`, overriding
     * `merge.log`; `false` passes nothing and leaves the default to that configuration.
     */
    log?: boolean | number | 'no';
    /** Add Signed-off-by trailer */
    signoff?: boolean;
    /** Squash merge */
    squash?: boolean;
    /** Perform merge and commit (or not) */
    commit?: boolean;
    /** How to clean up the commit message */
    cleanup?: string;
    /** Run hooks or not */
    verify?: boolean;
    /**
     * Verify that commit is signed with a valid key. `'no'` passes `--no-verify-signatures`,
     * overriding `merge.verifySignatures`; `false` passes nothing and leaves the default to that
     * configuration.
     */
    verifySignatures?: boolean | 'no';
    /**
     * Automatically stash before pull and unstash after. `'no'` passes `--no-autostash`, overriding
     * `pull.autoStash` (Git 2.51 and later, which takes precedence when set), `merge.autoStash` and
     * `rebase.autoStash`; `false` passes nothing and leaves the default to that configuration.
     * Unlike `rebase`, `false` passes nothing here.
     * Without `rebase`, needs Git 2.27 or later (older Git accepts it only with `--rebase`).
     */
    autostash?: boolean | 'no';
    /** Merge strategy to use. `ort` needs Git 2.31 or later. */
    strategy?: string;
    /** Strategy options */
    strategyOption?: string | string[];
    /**
     * GPG-sign the merge commit (optionally with key id). `'no'` passes `--no-gpg-sign`, overriding
     * `commit.gpgSign`; `false` passes nothing and leaves the default to that configuration. A key
     * ID of `no` cannot be given here (`'no'` was passed as `-Sno` before).
     */
    gpgSign?: boolean | string | 'no';
    /** Allow merging histories that do not share a common ancestor */
    allowUnrelatedHistories?: boolean;
    /** Fetch from all remotes */
    all?: boolean;
    /** Append ref names and object names to FETCH_HEAD */
    append?: boolean;
    /** Force update of local branches */
    force?: boolean;
    /**
     * Number of parallel children for fetching submodules
     *
     * `0` lets Git choose the number. Git 2.39 aborts with `BUG()` on `0` (fixed in 2.40) unless
     * it fetches one remote with submodule fetching off (`recurseSubmodules: false` or `'no'`),
     * so pass a positive number when the installed Git can be 2.39.
     */
    jobs?: number;
    /** Dry run */
    dryRun?: boolean;
    /** Keep downloaded pack */
    keep?: boolean;
    /** Limit fetching depth */
    depth?: number;
    /**
     * Deepen shallow clone since date (`--shallow-since`).
     * Git's server (upload-pack) refuses it together with `depth`, a nonzero `deepen` or
     * `unshallow`, so that combination is refused before Git runs. Needs Git 2.27 or later.
     */
    shallowSince?: string | Date;
    /**
     * Deepen shallow clone excluding revision (`--shallow-exclude`).
     * Git's server (upload-pack) refuses it together with `depth`, a nonzero `deepen` or
     * `unshallow`, so that combination is refused before Git runs. Needs Git 2.27 or later.
     */
    shallowExclude?: string | string[];
    /** Deepen shallow clone by specified commits. Needs Git 2.27 or later. */
    deepen?: number;
    /** Convert shallow repository to complete one */
    unshallow?: boolean;
    /** Update shallow boundary if new refs need it */
    updateShallow?: boolean;
    /** Use IPv4 addresses only */
    ipv4?: boolean;
    /** Use IPv6 addresses only */
    ipv6?: boolean;
    /** Set upstream tracking for the current branch */
    setUpstream?: boolean;
    /**
     * Use this refspec to map the fetched branch to a remote-tracking ref (`--refmap`). An empty
     * string (`--refmap=`) stops remote-tracking refs from being updated. Git requires `branch`.
     */
    refmap?: string;
    /** Check for forced updates (`--[no-]show-forced-updates`); unset keeps Git's default */
    showForcedUpdates?: boolean;
    /**
     * Protocol v2 server options (`--server-option=<option>`, repeatable). Each is sent to the
     * server as is; a line feed is refused because it would split the protocol line. Needs
     * protocol v2 (the default since Git 2.26, or `protocol.version=2`): Git exits with an error
     * on protocol v0/v1. `pull` accepts it from Git 2.27.
     */
    serverOption?: string | string[];
    /**
     * Only report commits reachable from these refs or globs as common during negotiation
     * (`--negotiation-tip=<revision>`, repeatable, Git 2.27+ for `pull`). Empty values are
     * refused.
     */
    negotiationTip?: string | string[];
  },
  'pull'
>;

/**
 * Options for git reset
 */
export type ResetOpts = CheckedOptions<
  {
    // Existing options
    /** Reset mode */
    mode?: 'soft' | 'mixed' | 'hard' | 'merge' | 'keep';

    // New options
    /** Be quiet (report only errors) */
    quiet?: boolean;
    /** Skip refreshing the index after reset. Needs Git 2.36 or later. */
    noRefresh?: boolean;
    /**
     * Reset submodules. `'no'` passes `--no-recurse-submodules`, overriding `submodule.recurse`;
     * `false` passes nothing and leaves the default to that configuration.
     */
    recurseSubmodules?: boolean | 'no';
    /**
     * Keep the paths that the reset removes from the index as intent-to-add entries (`-N`);
     * only with `mode: 'mixed'` or no mode
     */
    intentToAdd?: boolean;
    /**
     * Paths whose index entries are reset to `target` (HEAD when `target` is left out), as
     * `git reset [<target>] -- <paths>`; the working tree and HEAD are left alone. Leave `mode`
     * out: Git refuses soft, hard, merge and keep with paths, and accepts `mode: 'mixed'` with
     * a deprecation warning on stderr. Cannot be combined with a nonempty `pathspecFromFile`.
     */
    paths?: string[];
    /**
     * Read pathspecs from file instead of command line.
     * Each line is read as a pathspec; a line that starts with `"` is unquoted, so the quoted
     * form type-git returns for a name that is not valid UTF-8 can be written as it is. `'-'` reads
     * the list from the call's `stdin` (see `PathspecStdinOpts`).
     */
    pathspecFromFile?: string;
    /**
     * Pathspecs in `pathspecFromFile` are separated by NUL instead of newlines, and are taken
     * literally (no quoting). Requires a nonempty `pathspecFromFile`.
     */
    pathspecFileNul?: boolean;
  },
  'reset'
>;

/**
 * Options for git rm
 */
export type RmOpts = CheckedOptions<
  {
    // Existing options
    /** Force removal */
    force?: boolean;
    /** Remove from index only (keep in working tree) */
    cached?: boolean;
    /** Allow recursive removal */
    recursive?: boolean;
    /** Dry run */
    dryRun?: boolean;

    // New options
    /** Suppress output */
    quiet?: boolean;
    /** Exit with zero status even if no files matched */
    ignoreUnmatch?: boolean;
    /** Allow removing files outside of sparse-checkout cone. Needs Git 2.34 or later. */
    sparse?: boolean;
    /**
     * Read pathspecs from file instead of command line. Needs Git 2.26 or later.
     * Each line is read as a pathspec; a line that starts with `"` is unquoted, so the quoted
     * form type-git returns for a name that is not valid UTF-8 can be written as it is. `'-'` reads
     * the list from the call's `stdin` (see `PathspecStdinOpts`).
     */
    pathspecFromFile?: string;
    /**
     * Pathspecs in `pathspecFromFile` are separated by NUL instead of newlines, and are taken
     * literally (no quoting). Requires a nonempty `pathspecFromFile`.
     */
    pathspecFileNul?: boolean;
  },
  'rm'
>;

/**
 * Stash entry
 */
export type StashEntry = {
  index: number;
  message: string;
  /**
   * The branch from the entry's `On <branch>:` or `WIP on <branch>:` prefix: `'(no branch)'` for
   * a stash made on a detached HEAD, and absent when the message has no such prefix (as with
   * `git stash store -m`)
   */
  branch?: string;
  commit: string;
};

/** What `stashPush()` reports. */
export type StashPushResult = {
  /**
   * `true` when Git saved a stash entry (it is now `stash@{0}`), `false` when there were no local
   * changes to save (Git exits with 0 and leaves the stash as it was), and `undefined` with
   * `quiet`, where Git prints neither.
   */
  saved: boolean | undefined;
};

/** What `stashPop()` and `stashDrop()` report. */
export type StashDropResult = {
  /**
   * The object ID of the stash commit Git dropped (`Dropped refs/stash@{0} (<oid>)`). Until it is
   * garbage-collected, `stashStore(repo, dropped)` or `stashApply` of it brings it back.
   */
  dropped: string | undefined;
};

/** Options for `stashBranch`. */
export type StashBranchOpts = {
  /**
   * Stash entry number (`stash@{<index>}`): an integer from 0 to 99999999, because Git reads
   * larger numbers as timestamps. The latest entry by default.
   */
  index?: number | undefined;
};

/** Options for `stashCreate`. */
export type StashCreateOpts = {
  /**
   * Message of the stash commit; Git writes `On <branch>: <message>` in place of
   * `WIP on <branch>: ...`. An empty message is passed to Git, which then uses that default
   * message.
   */
  message?: string | undefined;
};

/** Options for `stashStore`. */
export type StashStoreOpts = {
  /**
   * Message of the new entry (`-m`); Git writes `Created via "git stash store".` by default.
   * An empty message gives an empty entry message, and Git joins lines and runs of spaces.
   * Git before 2.38 reads a message starting with `-h`, or `--help`/`--help-all`, as a request
   * for help and fails.
   */
  message?: string | undefined;
};

/** Options for `stashShow`. */
export type StashShowOpts = CheckedOptions<
  {
    /**
     * Stash entry number (`stash@{<index>}`): an integer from 0 to 99999999, because Git reads
     * larger numbers as timestamps. The latest entry by default.
     */
    index?: number | undefined;
    /** Also show the untracked files saved in the entry (`--include-untracked`, Git 2.32+) */
    includeUntracked?: boolean | undefined;
    /** Show only the untracked files saved in the entry (`--only-untracked`, Git 2.32+) */
    onlyUntracked?: boolean | undefined;
    /**
     * Detect renames (`-M`, or `-M<n>%` with a minimum similarity percentage from 1 to 100). `false`
     * sends `--no-renames`. Defaults to `true` (50%, Git's default), whatever `diff.renames` says;
     * copies are never reported.
     */
    findRenames?: boolean | number | undefined;
  },
  'stashShow'
>;

/** A file changed by a stash entry. */
export type StashShowEntry = {
  /** Path after the change */
  path: string;
  /** Path before a rename */
  oldPath?: string;
  /** Added, deleted, modified, renamed, or type changed (such as a file becoming a symlink) */
  status: 'A' | 'D' | 'M' | 'R' | 'T';
  /** Rename similarity percentage */
  similarity?: number;
  /** File mode before the change, such as `100644`; `000000` for an added file */
  oldMode: string;
  /** File mode after the change; `000000` for a deleted file */
  newMode: string;
  /** Blob before the change; all zeros for an added file */
  oldObject: string;
  /** Blob after the change; all zeros for a deleted file */
  newObject: string;
  /** Lines added; undefined for a binary file */
  additions?: number;
  /** Lines deleted; undefined for a binary file */
  deletions?: number;
  /** Git treats the file as binary, so it counts no lines */
  binary: boolean;
};

/**
 * Options for git stash push
 */
export type StashPushOpts = CheckedOptions<
  {
    // Existing options
    /** Stash message */
    message?: string;
    /** Include untracked files */
    includeUntracked?: boolean;
    /** Keep index */
    keepIndex?: boolean;
    /** Specific paths to stash */
    paths?: string[];

    // New options
    /** Stash only staged changes. Needs Git 2.35 or later. */
    staged?: boolean;
    /**
     * Suppress output (`--quiet`). Git then does not say whether it saved a stash, so the result's
     * `saved` is `undefined`.
     */
    quiet?: boolean;
    /** Stash all files including untracked and ignored */
    all?: boolean;
    /**
     * Read pathspecs from file instead of command line. Needs Git 2.26 or later.
     * Each line is read as a pathspec; a line that starts with `"` is unquoted, so the quoted
     * form type-git returns for a name that is not valid UTF-8 can be written as it is. `'-'` reads
     * the list from the call's `stdin` (see `PathspecStdinOpts`).
     */
    pathspecFromFile?: string;
    /**
     * Pathspecs in `pathspecFromFile` are separated by NUL instead of newlines, and are taken
     * literally (no quoting). Requires a nonempty `pathspecFromFile`.
     */
    pathspecFileNul?: boolean;
  },
  'stashPush'
>;

/**
 * Options for git stash pop/apply
 */
export type StashApplyOpts = {
  /**
   * Stash entry number (`stash@{<index>}`): an integer from 0 to 99999999, because Git reads
   * larger numbers as timestamps.
   */
  index?: number | undefined;
  /** Try to reinstate index */
  reinstateIndex?: boolean | undefined;
};

/**
 * Conflict-marker labels for `stashApply` (`--label-ours`, `--label-theirs`, `--label-base`,
 * Git 2.55+). A label with a line break is refused because it would split the conflict marker.
 */
export type StashApplyLabelOpts = {
  /**
   * Label of the working-tree side (Git's default is `Updated upstream`). Needs Git 2.55 or later.
   */
  labelOurs?: string | undefined;
  /** Label of the stashed side (Git's default is `Stashed changes`). Needs Git 2.55 or later. */
  labelTheirs?: string | undefined;
  /**
   * Label of the base in diff3/zdiff3 conflict style (Git's default is `Stash base`). Needs
   * Git 2.55 or later.
   */
  labelBase?: string | undefined;
};

/**
 * Options for git switch
 */
export type SwitchOpts = CheckedOptions<
  {
    // Existing options
    /** Create new branch */
    create?: boolean;
    /** Force create (overwrite existing) */
    forceCreate?: boolean;
    /** Discard local changes */
    discard?: boolean;
    /** Start point for new branch */
    startPoint?: string;
    /**
     * Track remote branch. `'no'` passes `--no-track`, overriding `branch.autoSetupMerge`; `false`
     * passes nothing and leaves the default to that configuration.
     */
    track?: boolean | 'no';
    /** Detach HEAD */
    detach?: boolean;

    // New options
    /**
     * Try to guess remote tracking branch if target not found. Git ignores it, without an error,
     * when this call creates a branch (`create`, `forceCreate`, `orphan`) or sets `track`.
     */
    guess?: boolean;
    /**
     * Suppress feedback messages (`--quiet`). Progress is still reported when `progress` is true
     * or a progress callback is given.
     */
    quiet?: boolean;
    /**
     * Report the progress of updating files (`--progress`), and of files a filter such as Git LFS
     * delays. `false` passes `--no-progress`. Git reports it to a pipe only with `--progress`, and
     * only after the update has run for two seconds (`GIT_PROGRESS_DELAY`); `quiet` does not
     * suppress it. Left out, `--progress` is passed when `onProgress` or `onLfsProgress` is given.
     * A delayed filter's progress ("Filtering content") goes to `onLfsProgress` when it is given,
     * otherwise to `onProgress`; some older Git (2.25, for one) reports it whatever this says.
     */
    progress?: boolean;
    /**
     * Update submodules. `'no'` passes `--no-recurse-submodules`, overriding `submodule.recurse`;
     * `false` passes nothing and leaves the default to that configuration.
     */
    recurseSubmodules?: boolean | 'no';
    /** Merge local modifications with the new branch */
    merge?: boolean;
    /** Conflict style for merge conflicts. `zdiff3` needs Git 2.35 or later. */
    conflict?: 'merge' | 'diff3' | 'zdiff3';
    /** Force switch (throw away local modifications) */
    force?: boolean;
    /** Create new orphan branch */
    orphan?: boolean;
    /** Silently overwrite ignored files */
    overwriteIgnore?: boolean;
    /** Ignore if branch is checked out in other worktrees */
    ignoreOtherWorktrees?: boolean;
  },
  'switch'
>;

/** The type of a Git object. */
export type TagObjectType = 'commit' | 'tree' | 'blob' | 'tag';

/**
 * Tag information
 */
export type TagInfo = {
  name: string;
  /**
   * The object the tag points to, not peeled: usually a commit, but a tree, a blob or another
   * tag object when the tag was made on one
   */
  object: string;
  /** The type of `object` */
  objectType: TagObjectType;
  /**
   * The first object that is not a tag, reached by peeling `object` (the commit of a release
   * tag). It equals `object` unless `object` is a tag. Git before 2.44 peels only once, so for a
   * tag of a tag it is absent there.
   */
  peeled?: string;
  /**
   * The object the tag points to; the same value as `object`.
   *
   * @deprecated Use `object` (and `peeled` for the commit); the name was misleading, since the
   * object need not be a commit. It will be removed in a later release.
   */
  commit: string;
  /**
   * The tag message as Git stores it, closing line ending included (`'Release 1.0\n'`, as
   * `Commit.body` keeps it), without the signature of a signed tag
   */
  message?: string;
  /**
   * The signature block of a signed tag, as Git stores it after the message
   * (`-----BEGIN PGP SIGNATURE-----` ... `-----END PGP SIGNATURE-----`, or the SSH or X.509
   * equivalent; Git's `%(contents:signature)`). It is not verified. Git finds it itself: it is
   * everything from the last line that starts a signature block, so an unsigned message holding
   * such a line loses the rest to `signature`. Git recognises SSH signatures from 2.34; before
   * that an SSH-signed tag has no `signature` and its message keeps the block.
   */
  signature?: string;
  tagger?: {
    name: string;
    email: string;
    date: Date;
  };
  annotated: boolean;
};

/**
 * Options for git tag (list)
 */
export type TagListOpts = {
  // Existing options
  /** List pattern */
  pattern?: string | undefined;
  /** Sort by */
  sort?: string | undefined;

  // New options
  /** Print n lines of tag message */
  lines?: number | undefined;
  /** Only list tags that contain the specified commit */
  contains?: string | undefined;
  /** Only list tags that don't contain the specified commit */
  noContains?: string | undefined;
  /** Only list tags whose tips are reachable from the specified commit */
  merged?: string | undefined;
  /** Only list tags whose tips are not reachable from the specified commit */
  noMerged?: string | undefined;
  /** Only list tags that point at the specified object */
  pointsAt?: string | undefined;
  /** Sorting and filtering are case insensitive */
  ignoreCase?: boolean | undefined;
};

/**
 * Options for creating a tag
 */
export type TagCreateOpts = CheckedOptions<
  {
    // Existing options
    /** Tag message (creates annotated tag) */
    message?: string;
    /** Force (overwrite existing tag) */
    force?: boolean;
    /** Commit to tag */
    commit?: string;
    /** GPG-sign the tag with the default key */
    sign?: boolean;

    // New options
    /**
     * Read tag message from file. Git resolves a relative path from the work tree of a
     * `WorktreeRepo`. For a `BareRepo` it resolves it from the repository directory when the
     * repository was opened with an absolute path, and from the caller's working directory when
     * it was opened with a relative one (Git gets that path through `--git-dir` and does not
     * change directory).
     */
    file?: string;
    /** Add trailers to the tag message. Needs Git 2.46 or later. */
    trailer?: string | string[];
    /**
     * How to clean up the tag message. Git ignores it, without an error, for a lightweight tag
     * (no `message`, `file`, `annotate`, `sign`, `localUser` or `trailer`); an unknown mode still
     * fails.
     */
    cleanup?: string;
    /** Key to use for GPG signing */
    localUser?: string;
    /** Create the tag's reflog */
    createReflog?: boolean;
  },
  'tagCreate'
>;

// =============================================================================
// Medium Priority Commands
// =============================================================================

/** Options for `shortlog`. */
export type ShortlogOpts = {
  /** Revisions or ranges to summarise (`HEAD` when not given) */
  revs?: string | readonly string[] | undefined;
  /** Only count commits touching these pathspecs, relative to the handle's directory */
  paths?: string | readonly string[] | undefined;
  /** Group by committer instead of author (`--committer`) */
  committer?: boolean | undefined;
  /** Also return each author's email (`--email`) */
  email?: boolean | undefined;
  /** Sort by number of commits, most first, instead of by name (`--numbered`) */
  numbered?: boolean | undefined;
  /** Leave out merge commits (`--no-merges`) */
  noMerges?: boolean | undefined;
  /** Only commits more recent than this date (`--since`) */
  since?: string | undefined;
  /** Only commits older than this date (`--until`) */
  until?: string | undefined;
};

/** One author (or committer) in the result of `shortlog`, after `.mailmap` is applied. */
export type ShortlogEntry = {
  name: string;
  /** Only with `email` */
  email?: string;
  count: number;
};

/** A commit in the result of `cherry`. */
export type CherryEntry = {
  /** Full object name of the commit on `head` */
  hash: string;
  /**
   * The upstream already has a commit with the same change (`git patch-id`), shown as `-` by Git;
   * `false` (`+`) when the change is not upstream yet.
   */
  upstreamHasEquivalent: boolean;
};

/** Options for `nameRev`. */
export type NameRevOpts = {
  /** Only use tags (`--tags`); the name is then the tag name without `tags/` */
  tags?: boolean | undefined;
  /**
   * Only use refs matching these shell globs (`--refs`, repeated). An empty pattern is passed to
   * Git, where it matches no ref, so the commit is not named and the result is `undefined`.
   */
  refs?: string | readonly string[] | undefined;
  /**
   * Do not use refs matching these shell globs (`--exclude`, repeated). An empty pattern is
   * passed to Git, where it excludes no ref.
   */
  exclude?: string | readonly string[] | undefined;
};

/**
 * Options for git cherry-pick
 */
export type CherryPickOpts = CheckedOptions<
  {
    // Existing options
    /** Edit commit message. With `noCommit` Git makes no commit and ignores it. */
    edit?: boolean;
    /** No commit after cherry-pick */
    noCommit?: boolean;
    /** Add signoff */
    signoff?: boolean;
    /** Mainline parent number for merge commits */
    mainline?: number;
    /**
     * Strategy to use. Git 2.47 and earlier refuse it with `abort`, `continue`, `skip` or `quit`;
     * Git 2.48 and later accept it there. `ort` needs Git 2.31 or later.
     */
    strategy?: string;
    /**
     * Abort cherry-pick. Git ignores `edit`, `cleanup`, `gpgSign`, `allowEmpty` and
     * `allowEmptyMessage` here, without an error, and `strategy` from Git 2.48 (earlier Git
     * refuses it).
     */
    abort?: boolean;
    /**
     * Continue cherry-pick. `edit`, `cleanup`, `strategy` (Git 2.48 and later), `gpgSign`,
     * `allowEmpty` and `allowEmptyMessage` given here apply to the picks still to come, except
     * where the starting call saved a value, which wins: Git saves `edit`, `cleanup`, `strategy`
     * and a `gpgSign` key when given, and `allowEmpty` and `allowEmptyMessage` when `true`. Git
     * commits the resolved pick itself without them; to commit it with other options, call
     * `commit()` instead, and continue only when picks are still to come (Git refuses `continue`
     * once none is left). `edit` opens no editor here: type-git runs this with
     * `core.editor=:` (see `cherryPick()`), so a message is edited only through a `GIT_EDITOR`
     * passed in `env`.
     */
    continue?: boolean;
    /**
     * Skip current commit. `edit`, `cleanup`, `strategy` (Git 2.48 and later), `gpgSign`,
     * `allowEmpty` and `allowEmptyMessage` given here apply to the picks still to come, except
     * where the starting call saved a value, which wins: Git saves `edit`, `cleanup`, `strategy`
     * and a `gpgSign` key when given, and `allowEmpty` and `allowEmptyMessage` when `true`.
     * As with `continue`, `edit` opens no editor unless a `GIT_EDITOR` is passed in `env`.
     */
    skip?: boolean;
    /**
     * Forget the in-progress sequence but keep `HEAD` and the index where they are (`--quit`).
     * A no-op when nothing is in progress. Git ignores `edit`, `cleanup`, `gpgSign`, `allowEmpty`
     * and `allowEmptyMessage` here, without an error, and `strategy` from Git 2.48 (earlier Git
     * refuses it).
     */
    quit?: boolean;

    // New options
    /** How to clean up the commit message */
    cleanup?: 'strip' | 'whitespace' | 'verbatim' | 'scissors' | 'default';
    /** Automatically update rerere state */
    rerereAutoupdate?: boolean;
    /** Strategy options */
    strategyOption?: string | string[];
    /**
     * GPG-sign the commit (optionally with key id). `'no'` passes `--no-gpg-sign`, overriding
     * `commit.gpgSign`; `false` passes nothing and leaves the default to that configuration. A key
     * ID of `no` cannot be given here (`'no'` was passed as `-Sno` before).
     * Git does not keep `--no-gpg-sign` after a conflict stops the sequence: commit the resolved pick
     * with `commit({ noGpgSign: true })`, then pass `gpgSign: 'no'` again with `continue` or `skip`.
     */
    gpgSign?: boolean | string | 'no';
    /** Append (cherry picked from ...) line to original message */
    appendCommitName?: boolean;
    /** Fast-forward if possible */
    ff?: boolean;
    /** Allow recording empty commits */
    allowEmpty?: boolean;
    /** Allow empty commit messages */
    allowEmptyMessage?: boolean;
    /**
     * How to handle a commit that becomes empty because its changes are already in `HEAD`
     * (`--empty`); a commit that was empty to begin with is kept only with `allowEmpty` or
     * `empty: 'keep'`. Needs Git 2.45 or later.
     */
    empty?: 'drop' | 'keep' | 'stop';
    /**
     * Keep commits that become empty (`--keep-redundant-commits`, Git's deprecated spelling of
     * `--empty=keep`, which also implies `allowEmpty`). Prefer `empty: 'keep'`. Refused with a
     * control mode (`abort`, `continue`, `skip`, `quit`), as current Git does; older Git ignored it.
     */
    keepRedundantCommits?: boolean;
  },
  'cherryPick'
>;

/**
 * Options for git clean
 */
export type CleanOpts = CheckedOptions<
  {
    // Existing options
    /** Force clean */
    force?: boolean;
    /** Remove directories too */
    directories?: boolean;
    /** Remove ignored files too */
    ignored?: boolean;
    /** Only remove ignored files */
    onlyIgnored?: boolean;
    /** Dry run */
    dryRun?: boolean;
    /** Paths to clean */
    paths?: string[];

    // New options
    /** Suppress output */
    quiet?: boolean;
    /** Exclude files matching pattern */
    exclude?: string | string[];
  },
  'clean'
>;

/**
 * Options for git mv
 */
export type MvOpts = {
  // Existing options
  /** Force move */
  force?: boolean | undefined;
  /** Dry run */
  dryRun?: boolean | undefined;

  // New options
  /** Be verbose */
  verbose?: boolean | undefined;
  /** Skip errors */
  skipErrors?: boolean | undefined;
  /** Allow moving files outside of sparse-checkout cone. Needs Git 2.34 or later. */
  sparse?: boolean | undefined;
};

/**
 * Options for git rebase
 */
export type RebaseOpts = CheckedOptions<
  {
    // Existing options
    /**
     * Upstream branch. With `root`, Git takes this operand as the branch to rebase instead.
     */
    upstream?: string;
    /** Onto target */
    onto?: string;
    /**
     * Preserve merges. `'no'` passes `--no-rebase-merges`, overriding `rebase.rebaseMerges` (Git
     * 2.41 and later); `false` passes nothing and leaves the default to that configuration.
     */
    rebaseMerges?: boolean | 'no';
    /** Abort rebase */
    abort?: boolean;
    /**
     * Continue the rebase after the conflicts are resolved and staged. No editor runs: Git
     * commits the message it prepared as if it were saved unchanged, so the configured
     * `commit.cleanup` applies (by default, lines that start with the comment character are
     * removed). With `whitespace` or `verbatim`, Git's comment lines stay in that commit's
     * message. The apply backend (`apply`, and the default before Git 2.26) commits the
     * message unchanged instead. A `GIT_EDITOR` passed in the environment still runs.
     */
    continue?: boolean;
    /** Skip current commit */
    skip?: boolean;
    /**
     * End the rebase but keep `HEAD` where it is (`--quit`), unlike `abort`. Git fails when no
     * rebase is in progress.
     */
    quit?: boolean;
    /** Bypass pre-rebase hook */
    noVerify?: boolean;

    // New options
    /**
     * Rebase onto the merge base of `upstream` and the branch (`--keep-base`), so the commits stay
     * on their current base instead of moving to the tip of `upstream`
     */
    keepBase?: boolean;
    /** Be quiet */
    quiet?: boolean;
    /** Be verbose */
    verbose?: boolean;
    /** Add signoff */
    signoff?: boolean;
    /** Set committer date to author date */
    committerDateIsAuthorDate?: boolean;
    /** Set author date to committer date. Needs Git 2.29 or later. */
    resetAuthorDate?: boolean;
    /** Ignore whitespace differences */
    ignoreWhitespace?: boolean;
    /** Whitespace handling mode */
    whitespace?: string;
    /** Force rebase even if already up-to-date */
    forceRebase?: boolean;
    /**
     * Replay every commit even when it could be kept unchanged (`--no-ff`, Git's synonym of
     * `--force-rebase`). It does not create a merge commit.
     */
    noFf?: boolean;
    /** Use apply strategy. Needs Git 2.26 or later. */
    apply?: boolean;
    /** Automatically update rerere state */
    rerereAutoupdate?: boolean;
    /**
     * How to handle commits that become empty ('ask' is Git's deprecated synonym of 'stop'). Needs
     * Git 2.26 or later; `stop` needs Git 2.45 or later (earlier releases take `ask`).
     */
    empty?: 'drop' | 'keep' | 'stop' | 'ask';
    /** Automatically squash fixup commits */
    autosquash?: boolean;
    /** Update refs that point to rebased commits. Needs Git 2.38 or later. */
    updateRefs?: boolean;
    /**
     * GPG-sign commits. `'no'` passes `--no-gpg-sign`, overriding `commit.gpgSign` (Git before 2.27
     * accepts the option but still signs); `false` passes nothing and leaves the default to that
     * configuration. A key ID of `no` cannot be given here (`'no'` was passed as `-Sno` before).
     */
    gpgSign?: boolean | string | 'no';
    /** Automatically stash/unstash */
    autostash?: boolean;
    /** Execute command after each commit */
    exec?: string;
    /** Use fork point for base */
    forkPoint?: boolean;
    /** Merge strategy. `ort` needs Git 2.31 or later. */
    strategy?: string;
    /** Strategy options */
    strategyOption?: string | string[];
    /** Rebase from root commit */
    root?: boolean;
    /** Reschedule failed exec commands */
    rescheduleFailedExec?: boolean;
    /** Reapply cherry-picks. Needs Git 2.27 or later. */
    reapplyCherryPicks?: boolean;
    /**
     * Add these trailers to every rebased commit (`--trailer=<token>[:<value>]`, repeatable,
     * Git 2.54+). Git then rewrites every commit, as with `forceRebase`. Needs the merge backend,
     * so it cannot be combined with `apply` or `whitespace`. Empty or multi-line trailers are
     * refused.
     */
    trailer?: string | string[];
  },
  'rebase'
>;

/**
 * Options for git restore
 */
export type RestoreOpts = CheckedOptions<
  {
    // Existing options
    /** Restore staged files */
    staged?: boolean;
    /** Restore working tree files */
    worktree?: boolean;
    /** Source to restore from */
    source?: string;
    /** Restore the unmerged paths from our side of the conflict (`--ours`); see also `theirs` */
    ours?: boolean;
    /** Restore the unmerged paths from their side of the conflict (`--theirs`) */
    theirs?: boolean;

    // New options
    /** Ignore unmerged entries */
    ignoreUnmerged?: boolean;
    /** Allow overlay mode (default is no-overlay) */
    overlay?: boolean;
    /** Suppress output */
    quiet?: boolean;
    /** Recurse into submodules */
    recurseSubmodules?: boolean;
    /**
     * Report the progress of files a filter such as Git LFS delays (`--progress`); Git reports
     * none for other restored files. `false` passes `--no-progress`. Git reports it to a pipe
     * only with `--progress`, and only after two seconds (`GIT_PROGRESS_DELAY`); `quiet` does not
     * suppress it. Left out, `--progress` is passed when `onProgress` or `onLfsProgress` is given.
     * The progress ("Filtering content") goes to `onLfsProgress` when it is given, otherwise to
     * `onProgress`; some older Git (2.25, for one) reports it whatever this says.
     */
    progress?: boolean;
    /** Attempt to recreate merge conflicts */
    merge?: boolean;
    /** Conflict style for merge conflicts. `zdiff3` needs Git 2.35 or later. */
    conflict?: 'merge' | 'diff3' | 'zdiff3';
    /** Ignore skip-worktree bits */
    ignoreSkipWorktreeBits?: boolean;
    /**
     * Read pathspecs from file.
     * Each line is read as a pathspec; a line that starts with `"` is unquoted, so the quoted
     * form type-git returns for a name that is not valid UTF-8 can be written as it is. `'-'` reads
     * the list from the call's `stdin` (see `PathspecStdinOpts`).
     */
    pathspecFromFile?: string;
    /**
     * Pathspecs in `pathspecFromFile` are separated by NUL instead of newlines, and are taken
     * literally (no quoting). Requires a nonempty `pathspecFromFile`.
     */
    pathspecFileNul?: boolean;
  },
  'restore'
>;

/**
 * Options for git revert
 */
export type RevertOpts = CheckedOptions<
  {
    // Existing options
    /**
     * Edit commit message. Git ignores it, without an error, with `noCommit`, which makes no
     * commit.
     */
    edit?: boolean;
    /** No commit after revert */
    noCommit?: boolean;
    /** Mainline parent number for merge commits */
    mainline?: number;
    /**
     * Abort revert. Git ignores `edit`, `cleanup`, `gpgSign` and `reference` here, without an
     * error, and `strategy` from Git 2.48 (earlier Git refuses it).
     */
    abort?: boolean;
    /**
     * Continue revert. `edit`, `cleanup`, `strategy` (Git 2.48 and later), `gpgSign` and
     * `reference` given here apply to the reverts still to come, except where the starting call
     * saved a value, which wins: Git saves `edit`, `cleanup`, `strategy` and a `gpgSign` key when
     * given (not `reference`). Git commits the resolved revert itself without them; to commit it
     * with other options, call `commit()` instead, and continue only when reverts are still to
     * come (Git refuses `continue` once none is left). `edit` opens no editor here:
     * type-git runs this with `core.editor=:` (see `revert()`), so a message is edited only
     * through a `GIT_EDITOR` passed in `env`.
     */
    continue?: boolean;
    /**
     * Skip current commit. `edit`, `cleanup`, `strategy` (Git 2.48 and later), `gpgSign` and
     * `reference` given here apply to the reverts still to come, except where the starting call
     * saved a value, which wins: Git saves `edit`, `cleanup`, `strategy` and a `gpgSign` key when
     * given (not `reference`). As with `continue`, `edit` opens no editor unless a `GIT_EDITOR`
     * is passed in `env`.
     */
    skip?: boolean;
    /**
     * Forget the in-progress sequence but keep `HEAD` and the index where they are (`--quit`).
     * A no-op when nothing is in progress. Git ignores `edit`, `cleanup`, `gpgSign` and
     * `reference` here, without an error, and `strategy` from Git 2.48 (earlier Git refuses it).
     */
    quit?: boolean;

    // New options
    /** How to clean up the commit message */
    cleanup?: 'strip' | 'whitespace' | 'verbatim' | 'scissors' | 'default';
    /** Add signoff */
    signoff?: boolean;
    /** Automatically update rerere state */
    rerereAutoupdate?: boolean;
    /**
     * Merge strategy. Git 2.47 and earlier refuse it with `abort`, `continue`, `skip` or `quit`;
     * Git 2.48 and later accept it there. `ort` needs Git 2.31 or later.
     */
    strategy?: string;
    /** Strategy options */
    strategyOption?: string | string[];
    /**
     * GPG-sign the commit. `'no'` passes `--no-gpg-sign`, overriding `commit.gpgSign`; `false`
     * passes nothing and leaves the default to that configuration. A key ID of `no` cannot be given
     * here (`'no'` was passed as `-Sno` before).
     * Git does not keep `--no-gpg-sign` after a conflict stops the sequence: commit the resolved
     * revert with `commit({ noGpgSign: true })`, then pass `gpgSign: 'no'` again with `continue` or `skip`.
     */
    gpgSign?: boolean | string | 'no';
    /** Add reference to reverted commit. Needs Git 2.37 or later. */
    reference?: boolean;
  },
  'revert'
>;

/**
 * Options for git show
 */
export type ShowOpts = CheckedOptions<
  {
    // Existing options
    /** Show stat only. With `quiet`, Git 2.42 and later still print it; older Git prints nothing. */
    stat?: boolean;
    /** Show name only */
    nameOnly?: boolean;
    /** Show name and status */
    nameStatus?: boolean;
    /** Format string */
    format?: string;

    // New options
    /** Suppress output */
    quiet?: boolean;
    /** Show source ref for each commit */
    source?: boolean;
    /**
     * Use mailmap for author/committer names. `'no'` passes `--no-use-mailmap`, overriding
     * `log.mailmap` (on by default); `false` passes nothing and leaves the default
     * to that configuration.
     */
    useMailmap?: boolean | 'no';
    /** Only decorate refs matching pattern */
    decorateRefs?: string;
    /** Exclude refs matching pattern from decoration */
    decorateRefsExclude?: string;
    /** Decorate style */
    decorate?: 'short' | 'full' | 'auto' | 'no';
    /**
     * Show only files with these kinds of change (`--diff-filter`): the letters `A` (added), `C`
     * (copied), `D` (deleted), `M` (modified), `R` (renamed), `T` (type changed), `U`
     * (unmerged), `X` (unknown), `B` (pairing broken) and `*` (all or none). A lowercase letter
     * excludes that kind. Git refuses any other character. An empty string is passed to Git,
     * which then filters nothing. When no file of a commit matches, Git prints nothing for it,
     * not even the commit header (unless `quiet`), so the result can be empty.
     */
    diffFilter?: string;
    /**
     * Show the number of added and deleted lines per file (`--numstat`). With `quiet`, Git 2.42
     * and later still print it; older Git prints nothing.
     */
    numstat?: boolean;
    /** Ignore whitespace when comparing lines (`-w`) */
    ignoreWhitespace?: boolean;
    /** Ignore changes in the amount of whitespace (`-b`) */
    ignoreSpaceChange?: boolean;
    /** Ignore changes whose lines are all blank (`--ignore-blank-lines`) */
    ignoreBlankLines?: boolean;
    /** Ignore whitespace changes at the end of a line (`--ignore-space-at-eol`) */
    ignoreSpaceAtEol?: boolean;
    /** Ignore a carriage return at the end of a line (`--ignore-cr-at-eol`) */
    ignoreCrAtEol?: boolean;
    /** The diff algorithm (`--diff-algorithm`); Git's default is `myers` (`diff.algorithm`) */
    diffAlgorithm?: DiffAlgorithm;
    /**
     * For a merge commit, show the difference from its first parent (`--first-parent`) instead
     * of the combined diff. For a range it also follows only first parents.
     */
    firstParent?: boolean;
    /**
     * How to show the diff of a merge commit (`--diff-merges`): `'off'` (none), `'on'` (the
     * default format, from `log.diffMerges`), `'first-parent'`, `'separate'` (against each
     * parent), `'combined'`, `'dense-combined'` (the default of `show`) or `'remerge'` (against
     * an automatic re-merge), or Git's short names `'none'`, `'1'`, `'m'`, `'c'`, `'cc'` and
     * `'r'`. Needs Git 2.31 or later; `'on'` needs 2.32, and `'remerge'` and `'r'` 2.36. `'m'` is
     * `'separate'` on Git 2.31 and `'on'` from 2.32. It wins over the first-parent diff that
     * `firstParent` implies, whatever the order, except that with `'separate'` `firstParent`
     * still shows only the first parent.
     */
    diffMerges?:
      | 'off'
      | 'on'
      | 'first-parent'
      | 'separate'
      | 'combined'
      | 'dense-combined'
      | 'remerge'
      | 'none'
      | '1'
      | 'm'
      | 'c'
      | 'cc'
      | 'r';
  },
  'show'
>;

/**
 * `show()` returning Git's output as bytes (`Uint8Array`) instead of text, for a blob that is not
 * UTF-8 text, such as `show(repo, 'HEAD:image.png', { bytes: true })`. The output is the same as
 * without `bytes`, only not decoded. Git shows a blob as stored: no textconv (Git applies it to a
 * blob only with `--textconv`) and no end-of-line conversion, and an LFS-tracked file gives its
 * pointer.
 */
export type ShowBytes = { bytes: true };

// ==========================================================================
// rev-parse Types
// ==========================================================================

/**
 * Options that return a single path from rev-parse
 *
 * These options are mutually exclusive - only one can be specified at a time.
 */
export type RevParsePathQuery = ExclusiveQuery<
  | { gitDir: true }
  | { absoluteGitDir: true }
  | { gitCommonDir: true }
  | { showToplevel: true }
  | { showCdup: true }
  | { showPrefix: true }
  | { showSuperprojectWorkingTree: true }
  | { sharedIndexPath: true }
  | { gitPath: string }
  | { resolveGitDir: string }
>;

/**
 * Options that return a boolean from rev-parse
 *
 * These options are mutually exclusive - only one can be specified at a time.
 */
export type RevParseBooleanQuery = ExclusiveQuery<
  | { isInsideGitDir: true }
  | { isInsideWorkTree: true }
  | { isBareRepository: true }
  | { isShallowRepository: true }
>;

/**
 * Common options for list queries
 */
export type RevParseListOpts = {
  /** Exclude refs matching pattern */
  exclude?: string | undefined;
  /**
   * Exclude refs that would be hidden by the specified operation.
   * - 'fetch': hidden by `transfer.hideRefs` for fetch
   * - 'receive': hidden by `receive.hideRefs`
   * - 'uploadpack': hidden by `uploadpack.hideRefs`
   */
  excludeHidden?: 'fetch' | 'receive' | 'uploadpack' | undefined;
};

/**
 * Options that return a list of refs from rev-parse
 *
 * These options are mutually exclusive - only one can be specified at a time.
 * For branches/tags/remotes, you can pass `true` to list all, or a pattern string to filter.
 */
export type RevParseListQuery = ExclusiveQuery<
  | ({ all: true } & RevParseListOpts)
  | ({ branches: true | string } & RevParseListOpts)
  | ({ tags: true | string } & RevParseListOpts)
  | ({ remotes: true | string } & RevParseListOpts)
  | ({ glob: string } & RevParseListOpts)
  | { disambiguate: string }
>;

/**
 * Options that modify how a ref is resolved (shared by all ref-resolution modes)
 */
export type RevParseRefBaseOpts = {
  /** Verify that the parameter can be turned into a raw SHA-1 (stricter parsing) */
  verify?: boolean | undefined;
  /** Shorten to unique prefix (true for default length, number for specific length) */
  short?: boolean | number | undefined;
  /** Output abbreviated ref name (e.g., "main" instead of SHA) */
  abbrevRef?: boolean | 'strict' | 'loose' | undefined;
  /** Output in a form as close to the original input as possible */
  symbolic?: boolean | undefined;
  /** Output full refname (e.g., "refs/heads/main" instead of "main") */
  symbolicFullName?: boolean | undefined;
};

/**
 * Options that modify how a ref is resolved
 *
 * Resolution failures throw a `GitError`. Use {@link RevParseQuietRefOpts} to get
 * `undefined` instead.
 */
export type RevParseRefOpts = RevParseRefBaseOpts & { quiet?: false | undefined };

/**
 * Options for resolving a ref that may not exist (`git rev-parse --verify --quiet`)
 *
 * When the ref cannot be resolved (e.g. the commit does not exist), `revParse` returns
 * `undefined` instead of throwing. Other failures (e.g. not a repository) still throw.
 * `quiet` requires `verify`, as Git only honors `--quiet` in `--verify` mode.
 */
export type RevParseQuietRefOpts = RevParseRefBaseOpts & {
  verify: true;
  /** Return `undefined` instead of throwing when the ref cannot be resolved */
  quiet: true;
};

/**
 * Ref resolution options accepted by every `revParse(ref)` overload, including a dynamic
 * `quiet` flag when `verify` is set
 */
export type RevParseAnyRefOpts =
  | RevParseRefOpts
  | (RevParseRefBaseOpts & { verify: true; quiet?: boolean | undefined });

/**
 * Options that return other information from rev-parse
 */
export type RevParseOtherQuery = ExclusiveQuery<
  | { showObjectFormat: true | 'storage' | 'input' | 'output' }
  | { showRefFormat: true }
  | { localEnvVars: true }
>;

/**
 * Path format option for path queries
 */
export type RevParsePathFormat = 'absolute' | 'relative';

/**
 * Additional options for path queries
 */
export type RevParsePathOpts = {
  /** Control whether paths are output as absolute or relative */
  pathFormat?: RevParsePathFormat | undefined;
};

/**
 * Options for git submodule
 */
export type SubmoduleOpts = CheckedOptions<
  {
    /**
     * Update only the submodules at these paths (`-- <path>...`), such as
     * `{ init: true, paths: ['vendor/lib'] }`; all submodules when omitted or empty. A path that
     * is not a submodule makes Git fail with "did not match any file(s) known to git".
     */
    paths?: string[];
    /** Recursive operation */
    recursive?: boolean;
    /** Initialize submodules */
    init?: boolean;
    /** Remote tracking branch */
    remote?: boolean;
    /** Force update */
    force?: boolean;

    // New options
    /** Do not fetch from remotes */
    noFetch?: boolean;
    /** Checkout the superproject's recorded commit */
    checkout?: boolean;
    /** Merge the commit into the current branch */
    merge?: boolean;
    /** Rebase the current branch onto the commit */
    rebase?: boolean;
    /** Use recommended shallow clone depth */
    recommendShallow?: boolean;
    /** Reference repository for shared clone */
    reference?: string;
    /** Clone only one branch */
    singleBranch?: boolean;
    /** Partial clone filter specification. Git requires `init` or `requireInit`. */
    filter?: string;
    /**
     * Initialize submodules, and refuse to clone into a non-empty directory
     * (`--require-init`). Implies `init`.
     */
    requireInit?: boolean;
    /**
     * Shallow depth for cloning and fetching submodules (`--depth`), at least 1. Leave it unset
     * for no depth: Git versions disagree on what 0 or a negative depth does.
     */
    depth?: number;
    /**
     * Number of submodules cloned in parallel (`--jobs`), at least 1. Git aborts on 0; the
     * `submodule.fetchJobs` config is the way to use one job per CPU.
     */
    jobs?: number;
    /** Copy objects from the `reference` repositories after cloning (`--dissociate`). */
    dissociate?: boolean;
    /** Ref storage format of newly cloned submodules (`--ref-format`, Git 2.47+). */
    refFormat?: 'files' | 'reftable';
  },
  'submoduleUpdate'
>;

/**
 * Options for adding a submodule
 */
export type SubmoduleAddOpts = {
  /** Branch to track */
  branch?: string | undefined;
  /** Force addition */
  force?: boolean | undefined;
  /** Submodule name (if different from path) */
  name?: string | undefined;
  /** Reference repository */
  reference?: string | undefined;
  /** Depth for shallow clone */
  depth?: number | undefined;
  /** Copy objects from the `reference` repository after cloning (`--dissociate`). */
  dissociate?: boolean | undefined;
  /**
   * Ref storage format of the cloned submodule (`--ref-format`, Git 2.47+). Other values are
   * refused before Git runs.
   */
  refFormat?: 'files' | 'reftable' | undefined;
};

/**
 * Options for deinitializing a submodule
 */
export type SubmoduleDeinitOpts = {
  /** Force deinitialization */
  force?: boolean | undefined;
  /** Deinitialize all submodules */
  all?: boolean | undefined;
};

/**
 * Options for submodule status
 */
export type SubmoduleStatusOpts = {
  /** Check submodules recursively */
  recursive?: boolean | undefined;
  /** Show the commit recorded in the index instead of the submodule's HEAD (`--cached`) */
  cached?: boolean | undefined;
};

/**
 * Options for submodule summary
 */
export type SubmoduleSummaryOpts = CheckedOptions<
  {
    /** Limit to the specified number of commits */
    limit?: number | undefined;
    /** Compare the index with the submodule HEAD (`--files`). Cannot be combined with `cached`. */
    files?: boolean | undefined;
    /**
     * Use the commit recorded in the index instead of the submodule HEAD (`--cached`).
     * Cannot be combined with `files`.
     */
    cached?: boolean | undefined;
    /** Skip submodules whose `ignore` setting is `all` (`--for-status`) */
    forStatus?: boolean | undefined;
  },
  'submoduleSummary'
>;

/**
 * Options for submodule foreach
 */
export type SubmoduleForeachOpts = {
  /** Run the command recursively in nested submodules */
  recursive?: boolean | undefined;
};

/**
 * Options for submodule sync
 */
export type SubmoduleSyncOpts = {
  /** Sync recursively in nested submodules */
  recursive?: boolean | undefined;
};

/**
 * Options for submodule absorbgitdirs
 */
export type SubmoduleAbsorbGitDirsOpts = {
  /** Limit to the submodules at these paths (all submodules when omitted) */
  paths?: string[] | undefined;
};

/**
 * Options for submodule set-branch. `Branch` is the branch argument of `submoduleSetBranch`: when
 * it is a non-empty literal (a union that includes `''` is checked at runtime only), `default` must
 * be `false` or left out, because Git refuses `--default` together with `--branch`. An empty
 * branch without `default: true` is refused at runtime only.
 */
export type SubmoduleSetBranchOpts<Branch extends string = string> = {
  /**
   * `--default`: remove `submodule.<name>.branch` from `.gitmodules`, so that the submodule follows
   * the default branch of its remote again. Pass an empty branch with it, as in
   * `submoduleSetBranch(repo, path, '', { default: true })`; a non-empty branch is refused. Git
   * fails when the submodule has no branch set.
   */
  default?: string extends Branch
    ? boolean | undefined
    : Branch extends ''
      ? boolean | undefined
      : false | undefined;
};

/**
 * One line of `git submodule status`: the state, the commit, the path and, for a checked-out
 * submodule, the describe name Git prints after it.
 *
 * Git prints `<path> (<describe>)` without quoting either part, so the two are split at the last
 * ` (` of a line that ends with `)`. That is exact unless the describe name itself holds ` (`
 * (only the name inside a tag object can, as `git describe` prints that name and a ref name
 * cannot hold a space), or Git found no name at all (it then prints the path alone) and the path
 * ends with ` (...)`. Git 2.25 lists a submodule that is initialized but not checked out (its
 * directory empty) as current with no name, so on that release a path ending with ` (...)` is
 * misread there; Git 2.26 and later list such a submodule as `uninitialized`.
 */
export type SubmoduleInfo =
  | {
      /**
       * State from the line's first character: `current` (space) or `modified` (`+`, the
       * checked-out commit differs from the recorded one)
       */
      state: 'current' | 'modified';
      /** The checked-out commit */
      commit: string;
      /** The path, relative to the repository handle's directory, as Git prints it */
      path: string;
      /**
       * The name `git describe` gives the checked-out commit (`git describe`, then `--tags`,
       * `--contains` and `--all --always`), such as `v1.0-2-g1a2b3c4` or `heads/main`; absent
       * when Git found none
       */
      describe?: string;
    }
  | {
      /** The submodule is not initialized (`-`) */
      state: 'uninitialized';
      /** The commit recorded in the superproject */
      commit: string;
      /** The path, relative to the repository handle's directory, as Git prints it */
      path: string;
    }
  | {
      /** The gitlink has merge conflicts (`U`); Git prints no commit for it */
      state: 'conflict';
      /** The path, relative to the repository handle's directory, as Git prints it */
      path: string;
    };

/** The state `git submodule status` shows in a line's first character */
export type SubmoduleState = 'current' | 'modified' | 'uninitialized' | 'conflict';

/**
 * LFS status information
 */
export type LfsStatus = {
  files: Array<{
    /**
     * The path from the top of the working tree. A name that is not valid UTF-8 comes back in Git's
     * quoted form (`"caf\351.bin"`), as in `status()`.
     */
    name: string;
    /** The path before a rename or copy (status `R` or `C`), in the same form as `name`. */
    from?: string;
    /** Present only when Git LFS supplies a size. */
    size?: number;
    /** Status code supplied by git lfs status (for example A or M). */
    status: string;
  }>;
};

/**
 * Options for LFS pull
 */
export type LfsPullOpts = CheckedOptions<
  {
    remote?: string;
    ref?: string;
    /**
     * Include patterns (`--include`, joined with commas). An empty list or string, an empty
     * pattern, and a list item with a comma or outer whitespace are refused: Git LFS would read
     * them as no filter, an empty pattern, two patterns or a trimmed one.
     */
    include?: string[];
    /** Exclude patterns (`--exclude`), checked like `include`. */
    exclude?: string[];
  },
  'lfsPull'
>;

/** An object `lfsPush()` with `dryRun` would push (`push <oid> => <path>`). */
export type LfsPushObject = {
  oid: string;
  /**
   * One path that points at the object in the pushed commits, the first Git LFS saw (Git LFS
   * lists each object once, so files with the same content give one entry); with `objectId`, the
   * object's file in the local LFS store. A path that is not valid UTF-8 comes in Git's
   * C-quoted form (`"caf\351.bin"`), as `lsFiles()` returns it.
   */
  path: string;
};

/**
 * Options for LFS push
 */
export type LfsPushOpts = CheckedOptions<
  {
    remote?: string;
    /**
     * The ref whose objects are pushed. Without `all`, git-lfs skips the objects that a
     * remote-tracking ref of the remote already reaches, as `git lfs push <remote> <ref>` does.
     * Without `ref`, `all` and `objectId`, git-lfs 3 refuses the call (`At least one ref must be
     * supplied without --all`), and git-lfs 2 pushes nothing and succeeds.
     */
    ref?: string;
    /**
     * Push every object reachable from `ref`, or from all local branches and tags when `ref` is
     * omitted, whether or not the remote is known to have it (`--all`). Ignored by git-lfs with
     * `objectId`.
     */
    all?: boolean;

    // New options
    /** Dry run - show what would be pushed without actually pushing */
    dryRun?: boolean;
    /** Push specified object IDs (OID hashes) instead of all objects. Empty arrays require stdin: true. */
    objectId?: string | string[];
    /**
     * Send objectId values (or ref) as newline-delimited standard input. Requires objectId or ref.
     * If git-lfs exits with 0 without reading that input, the call throws `GitError` with kind
     * `StdinWriteFailed` when a write fails. A list that fits in the pipe buffer is usually written
     * before git-lfs exits, so it is usually not detected; see `failOnStdinError`.
     */
    stdin?: boolean;
  },
  'lfsPush'
>;

/**
 * Options for LFS status
 */
export type LfsStatusOpts = CheckedOptions<
  {
    json?: boolean;

    // New options
  },
  'lfsStatus'
>;

/**
 * Options for LFS prune (`lfsPrune()`)
 *
 * @remarks
 * Without options, `git lfs prune` deletes every local LFS object that none of these needs: the
 * current checkout, the index (Git LFS 3.5.0+; older releases delete objects only the index
 * holds), a stash, another worktree's checkout, a commit not yet pushed, and the recent branches
 * and commits that `lfs.fetchrecent*` describe. It takes "pushed" from the
 * remote-tracking refs and does not ask the server, so an object the server lost is deleted too.
 * To see what a prune would remove first, call it with `dryRun` and the same options, and add
 * `verifyRemote` to make the remote confirm each object (see `verifyRemote` for `file://`).
 * Objects referenced only from the reflog or an orphaned commit are always deleted.
 */
export type LfsPruneOpts = CheckedOptions<
  {
    /**
     * Prune every object that has been pushed, including those the current checkout needs
     * (`--force`, Git LFS 3.0.0+; implies `recent`); they are downloaded again when next needed
     */
    force?: boolean | undefined;
    /**
     * Delete nothing; the result counts what would be deleted (`--dry-run`). Run it first, with
     * the same options, to see what a prune would remove.
     */
    dryRun?: boolean | undefined;
    /**
     * Ask the remote (the one `lfs.pruneremotetocheck` names, `origin` by default) whether it
     * has each object before deleting it (`--verify-remote`). Without it, an object counts as
     * pushed when a remote-tracking ref reaches its commit, whatever the server holds. A
     * reachable object the remote lacks stops the prune (exit 2, nothing deleted) unless
     * `whenUnverified` is `continue`. An unreachable one (say, only on a deleted branch) is deleted
     * whatever the remote holds, in every Git LFS release, unless `verifyUnreachable` (Git LFS
     * 3.5.0+) or `lfs.pruneverifyunreachablealways` asks for it to be checked too.
     * Over a `file://` remote Git LFS reports every object as present, so the check
     * proves nothing there.
     */
    verifyRemote?: boolean | undefined;
    /**
     * Skip the remote check even where `lfs.pruneverifyremotealways` asks for it
     * (`--no-verify-remote`). Git LFS refuses it together with `verifyRemote`.
     */
    noVerifyRemote?: boolean | undefined;
    /**
     * With verifyRemote, also verify unreachable objects on the remote (`--verify-unreachable`,
     * Git LFS 3.5.0+)
     */
    verifyUnreachable?: boolean | undefined;
    /**
     * Skip the check of unreachable objects even where `lfs.pruneverifyunreachablealways` asks
     * for it (`--no-verify-unreachable`, Git LFS 3.5.0+)
     */
    noVerifyUnreachable?: boolean | undefined;
    /**
     * @deprecated Use `verifyUnreachable`. Git LFS has no `--verify-unreferenced` flag; this
     * option now sends `--verify-unreachable`.
     */
    verifyUnreferenced?: boolean | undefined;
    /**
     * Also prune objects that the `lfs.fetchrecent*` settings would keep (`--recent`, Git LFS
     * 3.0.0+), not only the older ones
     */
    recent?: boolean | undefined;
    /**
     * Have Git LFS list each object it deletes (`--verbose`). The list is not returned. With
     * `dryRun`, Git LFS prints no count of the objects it would prune, so `pruned` and
     * `prunedSize` are `undefined`.
     */
    verbose?: boolean | undefined;
    /**
     * What to do when verifyRemote finds objects the remote lacks (`--when-unverified`, Git LFS
     * 3.5.0+): `halt` (Git LFS's default) stops without deleting anything, `continue` keeps those
     * objects and deletes the rest. The deprecated `panic` and `ignore`, which Git LFS refuses,
     * now send `halt` and `continue`.
     */
    whenUnverified?: 'halt' | 'continue' | 'panic' | 'ignore' | undefined;
  },
  'lfsPrune'
>;

/**
 * What `lfsPrune()` found and deleted, from the summary Git LFS prints.
 */
/**
 * What `git lfs prune` printed. A count Git LFS did not print is `undefined`, never guessed.
 */
export type LfsPruneResult = {
  /**
   * Objects in the local LFS store (`N local objects`; 0 when Git LFS printed nothing, which it
   * does only with no local object); `undefined` when other output has no summary line
   */
  localObjects: number | undefined;
  /**
   * Objects kept because a ref, the checkout, the index, a stash or an unpushed commit needs them;
   * `undefined` when other output has no summary line
   */
  retained: number | undefined;
  /**
   * Objects deleted, or with `dryRun` the objects that would be. `undefined` when Git LFS printed
   * no count: with `dryRun` and `verbose` the object list replaces the `would be pruned` line.
   */
  pruned: number | undefined;
  /** With `dryRun`: their total size as Git LFS prints it, such as `9 B` or `3.0 KB` */
  prunedSize?: string;
  /** With `verifyRemote`: objects the remote confirmed (`N verified with remote`) */
  verifiedWithRemote?: number;
  /**
   * With `verifyRemote` and `whenUnverified: 'continue'` on Git LFS 3.x: objects the remote
   * lacks, which were kept (`N not on remote`)
   */
  notOnRemote?: number;
};

/**
 * Options for LFS fetch
 */
export type LfsFetchOpts = CheckedOptions<
  {
    /** Fetch all LFS objects for all refs */
    all?: boolean;
    /**
     * Include patterns (`--include`; a list is joined with commas, a string is passed as written).
     * An empty list or string, an empty pattern, and a list item with a comma or outer whitespace
     * are refused: Git LFS would read them as no filter, an empty pattern, two patterns or a
     * trimmed one.
     */
    include?: string | string[];
    /** Exclude patterns (`--exclude`), checked like `include`. */
    exclude?: string | string[];
    /**
     * Also fetch the objects of recent branches and commits (`--recent`), in addition to the
     * ones fetched anyway
     */
    recent?: boolean;
    /** Prune old objects after fetch */
    prune?: boolean;
    /** Refetch objects even if already local (`--refetch`, Git LFS 3.7.0+) */
    refetch?: boolean;
    /** Dry run - show what would be fetched (`--dry-run`, Git LFS 3.7.0+) */
    dryRun?: boolean;
    /**
     * @deprecated Omit it. `lfs.fetch()` returns nothing, so the JSON that `--json` prints is
     * discarded and the option changes no result. It only makes the call need Git LFS 3.7.0, since
     * older releases refuse `--json` as an unknown flag. Use `raw()` to read the JSON.
     */
    json?: boolean;
    /** Remote to fetch from */
    remote?: string;
    /** Refs to fetch */
    refs?: string | string[];
  },
  'lfsFetch'
>;

/**
 * Options for repository-level LFS install
 *
 * Used with `lfsInstall()` for repository-local LFS configuration.
 *
 * @remarks
 * Internally runs `git lfs install --local` by default, which writes to
 * the repository's .git/config file. This ensures LFS configuration is
 * scoped to the current repository only.
 *
 * For global (user-level) or system-wide installation, use `globalLfsInstall()` instead.
 */
export type RepoLfsInstallOpts = {
  /** Overwrite existing hooks */
  force?: boolean | undefined;
  /**
   * Install for worktree only (instead of repository)
   *
   * @remarks
   * Internally uses `--worktree` flag instead of `--local`.
   * Requires Git 2.20.0+ with worktreeConfig extension enabled.
   */
  worktree?: boolean | undefined;
  /** Skip smudge filter (don't download during checkout) */
  skipSmudge?: boolean | undefined;
};

/**
 * Options for repository-level LFS uninstall
 *
 * Used with `lfsUninstall()` for repository-local LFS configuration removal.
 *
 * @remarks
 * Internally runs `git lfs uninstall --local` by default, which modifies
 * the repository's .git/config file only.
 *
 * For global or system-wide uninstallation, use `globalLfsUninstall()` instead.
 */
export type RepoLfsUninstallOpts = {
  /**
   * Uninstall for worktree only (instead of repository)
   *
   * @remarks
   * Internally uses `--worktree` flag instead of `--local`.
   * Requires Git 2.20.0+ with worktreeConfig extension enabled.
   */
  worktree?: boolean | undefined;
};

/**
 * LFS file entry
 */
export type LfsFileEntry = {
  /** File path */
  path: string;
  /** Object ID (SHA-256) */
  oid: string;
  /** File size in bytes */
  size?: number;
  /**
   * Whether the working tree holds the file's content (`*` in `git lfs ls-files`) rather than
   * its pointer or something else (`-`)
   */
  status: 'checked-out' | 'not-checked-out';
  /**
   * Whether the object's content is in the local LFS object store, whatever the working tree
   * holds: `true` after `lfsFetch` even before `lfsCheckout` (`downloaded` in `--json`)
   */
  downloaded: boolean;
};

/**
 * Options for LFS ls-files
 */
export type LfsLsFilesOpts = CheckedOptions<
  {
    /** Show full OID (not abbreviated) */
    long?: boolean;
    /** Show file sizes */
    size?: boolean;
    /** Show all LFS files (not just current ref) */
    all?: boolean;
    /** Show deleted files */
    deleted?: boolean;
    /**
     * Include patterns (`--include`; a list is joined with commas, a string is passed as written).
     * An empty list or string, an empty pattern, and a list item with a comma or outer whitespace
     * are refused: Git LFS would read them as no filter, an empty pattern, two patterns or a
     * trimmed one.
     */
    include?: string | string[];
    /** Exclude patterns (`--exclude`), checked like `include`. */
    exclude?: string | string[];
    /** Output in JSON format */
    json?: boolean;
    /** Ref to list files for */
    ref?: string;
  },
  'lfsLsFiles'
>;

/**
 * LFS track entry
 */
export type LfsTrackEntry = {
  /** Pattern being tracked */
  pattern: string;
  /** Source file (e.g., .gitattributes) */
  source: string;
  /** Whether files matching pattern are lockable */
  lockable: boolean;
};

/**
 * Options for LFS track
 */
export type LfsTrackOpts = {
  /** Show verbose output */
  verbose?: boolean | undefined;
  /** Dry run - show what would be tracked */
  dryRun?: boolean | undefined;
  /** Treat pattern as filename, not glob */
  filename?: boolean | undefined;
  /** Make files lockable */
  lockable?: boolean | undefined;
  /** Make files not lockable */
  notLockable?: boolean | undefined;
  /** In the listing of patterns, leave out the excluded ones (`--no-excluded`) */
  noExcluded?: boolean | undefined;
  /** Don't modify .gitattributes */
  noModifyAttrs?: boolean | undefined;
};

/**
 * LFS lock entry
 */
export type LfsLockEntry = {
  /** Whether the lock belongs to us; provided when verifying locks. */
  ours?: boolean;
  /** Lock ID */
  id: string;
  /** Locked file path */
  path: string;
  /** Lock owner */
  owner: {
    name: string;
  };
  /** Lock timestamp */
  lockedAt: Date;
};

/**
 * Options for LFS lock
 */
export type LfsLockOpts = {
  /** Remote name */
  remote?: string | undefined;
  /** Output in JSON format */
  json?: boolean | undefined;
};

/**
 * Options for LFS unlock
 */
export type LfsUnlockOpts = {
  /** Remote name */
  remote?: string | undefined;
  /** Force unlock (even if owned by another user) */
  force?: boolean | undefined;
  /**
   * Unlock the lock with this ID instead of a path. It is sent as `--id=<id>`; `pathOrId` must
   * then be the same ID or empty.
   */
  id?: string | undefined;
  /** Output in JSON format */
  json?: boolean | undefined;
};

/**
 * Options for LFS locks
 */
export type LfsLocksOpts = CheckedOptions<
  {
    /** Remote name */
    remote?: string;
    /** Filter by lock ID */
    id?: string;
    /** Filter by path */
    path?: string;
    /** Show local cache only */
    local?: boolean;
    /** Show cached locks */
    cached?: boolean;
    /** Verify locks with server */
    verify?: boolean;
    /**
     * Limit number of results. A negative limit is refused unless `local` or `cached` is set:
     * git-lfs panics on it for a server or verifiable search. This method always sends `--json`,
     * under which git-lfs hides its refusal of a limit for a cached search and returns an empty
     * list, so `cached` with a negative limit (and without `verify`) resolves to no locks.
     */
    limit?: number;
    /** Output in JSON format */
    json?: boolean;
  },
  'lfsLocks'
>;

/**
 * Options for LFS checkout
 */
export type LfsCheckoutOpts = CheckedOptions<
  {
    /** Use base version for conflicts */
    base?: boolean;
    /** Use ours version for conflicts */
    ours?: boolean;
    /** Use theirs version for conflicts */
    theirs?: boolean;
    /** Write to file instead of working tree */
    to?: string;
  },
  'lfsCheckout'
>;

/**
 * Options for LFS migrate info
 */
export type LfsMigrateInfoOpts = CheckedOptions<
  {
    /**
     * Include patterns (combined as a comma-separated LFS filter). An empty list or string, an
     * empty pattern, and a list item with a comma or outer whitespace are refused: Git LFS would
     * read them as no filter, an empty pattern, two patterns or a trimmed one.
     */
    include?: string | string[];
    /** Exclude patterns, checked like `include`. */
    exclude?: string | string[];
    /**
     * References to include, each sent as its own --include-ref. git-lfs reads every value as
     * one CSV record, so a comma separates references and double quotes quote a field.
     */
    includeRef?: string | string[];
    /** References to exclude, read like includeRef. */
    excludeRef?: string | string[];
    skipFetch?: boolean;
    everything?: boolean;
    yesReally?: boolean;
    /** Positional references to migrate. */
    refs?: string | string[];
    above?: string | number;
    top?: number;
    /** Git LFS storage unit (for example b, kb, mb, gb, tib). */
    unit?: string;
    pointers?: 'follow' | 'no-follow' | 'ignore';
    fixup?: boolean;
  },
  'lfsMigrateInfo'
>;

/** Options for git lfs migrate import. */
export type LfsMigrateImportOpts = CheckedOptions<
  {
    /**
     * Include patterns (combined as a comma-separated LFS filter). An empty list or string, an
     * empty pattern, and a list item with a comma or outer whitespace are refused: Git LFS would
     * read them as no filter, an empty pattern, two patterns or a trimmed one.
     */
    include?: string | string[];
    /** Exclude patterns, checked like `include`. */
    exclude?: string | string[];
    /**
     * References to include, each sent as its own --include-ref. git-lfs reads every value as
     * one CSV record, so a comma separates references and double quotes quote a field.
     */
    includeRef?: string | string[];
    /** References to exclude, read like includeRef. */
    excludeRef?: string | string[];
    skipFetch?: boolean;
    everything?: boolean;
    yesReally?: boolean;
    /** Positional references to migrate. */
    refs?: string | string[];
    above?: string | number;
    fixup?: boolean;
    verbose?: boolean;
    objectMap?: string;
    noRewrite?: boolean;
    message?: string;
    /** Files for --no-rewrite; these are positional paths, not object IDs. */
    files?: [string, ...string[]];
  },
  'lfsMigrateImport'
>;

/** Options for git lfs migrate export. */
export type LfsMigrateExportOpts = CheckedOptions<
  {
    /**
     * Include patterns (combined as a comma-separated LFS filter). An empty list or string, an
     * empty pattern, and a list item with a comma or outer whitespace are refused: Git LFS would
     * read them as no filter, an empty pattern, two patterns or a trimmed one.
     */
    include?: string | string[];
    /** Exclude patterns, checked like `include`. */
    exclude?: string | string[];
    /**
     * References to include, each sent as its own --include-ref. git-lfs reads every value as
     * one CSV record, so a comma separates references and double quotes quote a field.
     */
    includeRef?: string | string[];
    /** References to exclude, read like includeRef. */
    excludeRef?: string | string[];
    skipFetch?: boolean;
    everything?: boolean;
    yesReally?: boolean;
    /** Positional references to migrate. */
    refs?: string | string[];
    verbose?: boolean;
    objectMap?: string;
    remote?: string;
  },
  'lfsMigrateExport'
>;

/**
 * LFS environment info
 */
export type LfsEnvInfo = {
  /** LFS version; absent when Git LFS printed none */
  lfsVersion?: string;
  /** Git version; absent when Git LFS printed none */
  gitVersion?: string;
  /** Endpoint URL; absent when Git LFS printed none (a repository with no remote) */
  endpoint?: string;
  /** SSH endpoint */
  sshEndpoint?: string;
  /** Local working directory */
  localWorkingDir?: string;
  /** Local git directory */
  localGitDir?: string;
  /** Local git storage directory */
  localGitStorageDir?: string;
  /** Local media directory */
  localMediaDir?: string;
  /** Local reference directories */
  localReferenceDirs?: string;
  /** Temp directory */
  tempDir?: string;
  /** Concurrent transfers */
  concurrentTransfers?: number;
  /** TUS transfers enabled */
  tusTransfers?: boolean;
  /** Basic transfers only */
  basicTransfersOnly?: boolean;
  /** Skip download errors */
  skipDownloadErrors?: boolean;
  /** Fetch recent always */
  fetchRecentAlways?: boolean;
  /** Fetch recent refs days */
  fetchRecentRefsDays?: number;
  /** Fetch recent commits days */
  fetchRecentCommitsDays?: number;
  /** Fetch recent refs include remotes */
  fetchRecentRefsIncludeRemotes?: boolean;
  /** Prune offset days */
  pruneOffsetDays?: number;
  /** Prune verify remote always */
  pruneVerifyRemoteAlways?: boolean;
  /** Prune remote name */
  pruneRemoteName?: string;
  /** Access mode for downloads */
  accessDownload?: string;
  /** Access mode for uploads */
  accessUpload?: string;
};

// =============================================================================
// LFS 2-Phase Upload/Download (§10.3)
// =============================================================================

/**
 * Options for LFS pre-upload (§10.3)
 *
 * Pre-upload allows pushing LFS objects before the refs push,
 * enabling 2-phase commit patterns for improved reliability.
 */
export type LfsPreUploadOpts = {
  /** Object IDs to upload (if omitted, auto-detect pending objects) */
  oids?: string[] | undefined;
  /**
   * Number of OIDs per `git lfs push --object-id` invocation (default: 200).
   *
   * Each batch is one spawned process, so the batch size is bounded by the
   * OS command-line length limit. Git is spawned without a shell, so the
   * binding limit is the Windows CreateProcess limit (32,767 characters);
   * the default stays around 40% of it.
   */
  batchSize?: number | undefined;
  /**
   * Maximum number of batches uploaded concurrently (default: 4).
   *
   * Each `git lfs push` invocation pays a fixed cost (process spawn,
   * credential lookup, LFS batch API round-trip) before any bytes are
   * transferred; concurrent batches overlap that cost with other batches'
   * transfers. The first batch always runs alone and the remaining batches
   * start only after it succeeds, so a failure common to all batches (e.g.
   * an unreachable remote) costs a single round-trip. Once a batch fails, no
   * new batch is started; in-flight batches are awaited and the remaining
   * objects are reported in `skippedCount`. Set to 1 for strictly serial
   * uploads.
   *
   * Note: each `git lfs push` process transfers multiple objects in parallel
   * on its own (`lfs.concurrenttransfers`, default 8), so the peak transfer
   * parallelism is `concurrency` times that value. With `concurrency` > 1,
   * progress callbacks from different batches may interleave.
   */
  concurrency?: number | undefined;
  /** Remote name (default: 'origin') */
  remote?: string | undefined;
};

/**
 * Result from LFS pre-upload
 */
export type LfsPreUploadResult = {
  /** Number of objects uploaded */
  uploadedCount: number;
  /**
   * Total size of the objects pushed, as Git LFS reports it on its progress meter: rounded to
   * one decimal place in the displayed unit per `git lfs push` batch ("1.2 MB"), and counting objects that the remote
   * already had (and so were not sent again).
   */
  uploadedBytes: number;
  /**
   * Number of objects not uploaded: the objects of the batch that failed or
   * was aborted, plus those of the batches never started after that failure.
   * `uploadedCount + skippedCount` always equals the number of objects.
   */
  skippedCount: number;
};

/**
 * Options for LFS pre-download (§10.3)
 *
 * Pre-download allows fetching LFS objects before checkout,
 * useful for controlled large file management.
 */
type LfsPreDownloadCommonOpts = {
  /**
   * Most objects per `git lfs fetch --include` invocation when `oids` is given (default: 50).
   * Each object adds one path pattern to the command line; a batch is also split when its
   * patterns would pass 24,000 characters once quoted for a Windows command line, and a requested object whose path alone is longer
   * throws `GitArgumentError`.
   */
  batchSize?: number | undefined;
  /** Remote name (default: 'origin') */
  remote?: string | undefined;
};

/**
 * Options for `lfsPreDownloadEx()`.
 *
 * `git lfs fetch` selects objects by ref and path, not by object ID, so `oids` needs the `ref`
 * whose tree holds them. Without a `ref`, or with LFS disabled (`lfs: 'disabled'`), nothing is
 * fetched and every count in the result is 0; the arguments are still checked. `ref` is resolved
 * to a commit once, and `lfs.fetchinclude` / `lfs.fetchexclude` are not applied to the requested
 * objects.
 */
export type LfsPreDownloadOpts = LfsPreDownloadCommonOpts &
  (
    | {
        /** Git ref to get LFS objects for (branch, tag, or commit) */
        ref: string;
        /**
         * Download only these objects of `ref` (default: every LFS object of `ref`). An object
         * ID that `ref` does not hold is counted in `skippedCount`; an empty list downloads
         * nothing.
         */
        oids?: string[] | undefined;
      }
    | { ref?: undefined; oids?: undefined }
  );

/**
 * Result from LFS pre-download
 */
export type LfsPreDownloadResult = {
  /**
   * Number of requested objects that were not stored locally before this call and are after it.
   * It counts objects that became local during the call, not bytes this call transferred: an
   * object another process stores meanwhile is counted too.
   */
  downloadedCount: number;
  /** Total size in bytes of the objects counted in `downloadedCount` */
  downloadedBytes: number;
  /**
   * Number of requested objects not downloaded: already stored locally, not held by `ref`, or
   * still not stored locally after `git lfs fetch` succeeded. `downloadedCount + skippedCount` is
   * the number of distinct requested objects. A failed `git lfs fetch` (unknown remote,
   * unreachable LFS server) throws `GitError` instead. When LFS is disabled for the repository
   * (`lfs: 'disabled'`), nothing is listed or fetched and every count is 0, even with `oids`.
   */
  skippedCount: number;
};

// =============================================================================
// Worktree Support (§7.4)
// =============================================================================

/**
 * Worktree information (§7.4)
 *
 * Parsed from `git worktree list --porcelain` output.
 */
export type Worktree = {
  /** Worktree path */
  path: string;
  /**
   * HEAD commit hash; Git prints all zeros for a branch that has no commit yet (an empty
   * repository, or a worktree added with `orphan`)
   */
  head: string;
  /** Branch name (if checked out) */
  branch?: string;
  /** Whether the worktree is locked */
  locked: boolean;
  /**
   * The reason given to `worktree lock --reason`, when there is one (Git 2.31 and later list it)
   */
  lockReason?: string;
  /** Whether the worktree is prunable */
  prunable: boolean;
  /**
   * Why `worktree prune` would remove the worktree, such as
   * `gitdir file points to non-existent location`, as Git prints it (Git 2.31 and later; the
   * text is translated in a context with `localizedMessages: true`)
   */
  prunableReason?: string;
};

/**
 * The bare repository itself, as `worktreeList()` returns it with `includeBare`: Git lists it
 * with no HEAD and no branch. Tell it apart with `'bare' in entry`.
 */
export type BareWorktree = {
  /** The bare repository's directory */
  path: string;
  bare: true;
};

/**
 * Options for listing worktrees
 */
export type WorktreeListOpts = {
  /**
   * Also return the bare repository itself, which Git lists first when the repository is bare,
   * as a {@link BareWorktree}. Left out by default, so that every entry has a `head`.
   */
  includeBare?: boolean | undefined;
};

/**
 * Options for adding a worktree
 */
export type WorktreeAddOpts = CheckedOptions<
  {
    /**
     * Commit-ish to checkout (branch, tag, or commit hash)
     *
     * @example
     * ```typescript
     * // Checkout a specific commit in detached mode
     * await git.worktreeAdd(repo, '/tmp/worktree', { detach: true, commitish: 'abc1234' });
     *
     * // Checkout a tag
     * await git.worktreeAdd(repo, '/tmp/worktree', { detach: true, commitish: 'v1.0.0' });
     *
     * // Checkout a branch
     * await git.worktreeAdd(repo, '/tmp/worktree', { commitish: 'feature-branch' });
     * ```
     */
    commitish?: string;
    /** Branch name to create (-b flag) */
    branch?: string;
    /** Create detached HEAD */
    detach?: boolean;
    /**
     * Track remote branch. `'no'` passes `--no-track`, overriding `branch.autoSetupMerge`; `false`
     * passes nothing and leaves the default to that configuration.
     *
     * Git reads it only when the command creates a branch: with `branch` or `forceBranch`; with
     * a `commitish` that names no commit but one remote-tracking branch (the only match, or the
     * one `checkout.defaultRemote` picks), which Git copies into a new local branch; and without
     * `commitish`, unless a branch named after the path's last component already exists.
     * Otherwise Git fails with "--[no-]track can only be used if a new branch is created" and adds
     * no worktree. In a repository without commits Git 2.42 and later make an orphan branch
     * instead and refuse `--track` with it. Which case applies depends on the repository, so it is
     * not checked before Git runs.
     */
    track?: boolean | 'no';

    // New options
    /** Force creation even if branch is already checked out */
    force?: boolean;
    /** Checkout the worktree (true) or not (false) */
    checkout?: boolean;
    /** Keep the worktree locked after creation */
    lock?: boolean;
    /** Create worktree with orphan branch. Needs Git 2.42 or later. */
    orphan?: boolean;
    /**
     * Branch to create, or reset to the commit-ish if it already exists (`-B`). Git refuses a
     * branch that is checked out in any worktree, even with `force`; with `orphan` it acts like
     * `branch` and refuses an existing name. Cannot be combined with `branch` or `detach`.
     */
    forceBranch?: string;
    /** Lock reason recorded with `lock` (`--reason`, Git 2.33+). Git requires `lock: true`. */
    lockReason?: string;
    /**
     * Base the branch named after the path on a same-named remote-tracking branch
     * (`--guess-remote`), or turn off `worktree.guessRemote` (`false`, `--no-guess-remote`). Git
     * reads it only without `branch`, `forceBranch`, `detach`, `orphan` and `commitish`, and
     * ignores it otherwise: with `branch` or `forceBranch` Git starts the new branch at HEAD; pass
     * the remote-tracking branch as `commitish` for that.
     */
    guessRemote?: boolean;
    /**
     * Link the worktree with relative paths (`--relative-paths`, Git 2.48+), or with absolute
     * paths (`false`, `--no-relative-paths`) whatever `worktree.useRelativePaths` says.
     */
    relativePaths?: boolean;
  },
  'worktreeAdd'
>;

/**
 * Options for removing a worktree
 */
export type WorktreeRemoveOpts = {
  /** Force removal even if dirty */
  force?: boolean | undefined;
};

/**
 * Options for pruning worktrees
 */
export type WorktreePruneOpts = {
  /** Show what would be pruned without actually pruning */
  dryRun?: boolean | undefined;
  /** Show more details */
  verbose?: boolean | undefined;

  // New options
  /** Expire worktrees older than the given time */
  expire?: string | undefined;
};

/**
 * Options for worktree move
 */
export type WorktreeMoveOpts = {
  /** Force move even if destination exists */
  force?: boolean | undefined;
  /**
   * Rewrite the worktree links with relative paths (`--relative-paths`, Git 2.48+), or with
   * absolute paths (`false`, `--no-relative-paths`) whatever `worktree.useRelativePaths` says.
   */
  relativePaths?: boolean | undefined;
};

/**
 * Options for worktree repair
 */
export type WorktreeRepairOpts = {
  /**
   * Rewrite the worktree links with relative paths (`--relative-paths`, Git 2.48+), or with
   * absolute paths (`false`, `--no-relative-paths`) whatever `worktree.useRelativePaths` says.
   */
  relativePaths?: boolean | undefined;
};

/**
 * Options for locking a worktree
 */
export type WorktreeLockOpts = {
  /**
   * Reason for locking (`--reason`). An empty reason is passed to Git, which records an empty
   * reason, as a lock without one does.
   */
  reason?: string | undefined;
};

// =============================================================================
// Remote Operations
// =============================================================================

/**
 * Remote information
 */
export type RemoteInfo = {
  /** Remote name */
  name: string;
  /**
   * Fetch URL: the first `url`, after `url.<base>.insteadOf` rewriting. Empty when the remote has
   * no `url` (Git lists such a remote without a fetch URL, even when it has a `pushurl`).
   */
  fetchUrl: string;
  /**
   * Push URL (may differ from fetchUrl); with several push URLs, the last one Git lists. Empty
   * when the remote has neither a `url` nor a `pushurl`.
   */
  pushUrl: string;
  /**
   * Every URL `git push` pushes to, in Git's order: the `pushurl` values, or every `url` when
   * the remote has no `pushurl`. Empty for a remote with no URL.
   */
  pushUrls: string[];
};

/**
 * Options for adding a remote
 */
export type RemoteAddOpts = CheckedOptions<
  {
    /**
     * Fetch only this branch: the remote's fetch refspec covers just `refs/heads/<track>`
     * instead of every branch (`-t`)
     */
    track?: string;
    /** Fetch from the new remote right after adding it (`-f`) */
    fetch?: boolean;
    /** Set up as mirror */
    mirror?: 'fetch' | 'push';

    // New options
    /** Import tags from remote (true) or not (false) */
    tags?: boolean;
  },
  'remoteAdd'
>;

/**
 * Options for remote set-head
 */
export type RemoteSetHeadOpts = CheckedOptions<
  {
    /** Automatically determine remote HEAD */
    auto?: boolean;
    /** Delete the symbolic-ref for remote HEAD */
    delete?: boolean;
  },
  'remoteSetHead'
>;

/**
 * Options for remote show
 */
export type RemoteShowOpts = {
  /** Do not query remote heads */
  noQuery?: boolean | undefined;
};

/**
 * Options for remote prune
 */
export type RemotePruneOpts = {
  /** Dry run - show what would be pruned */
  dryRun?: boolean | undefined;
};

/**
 * Options for remote update
 */
export type RemoteUpdateOpts = {
  /** Prune remote-tracking branches */
  prune?: boolean | undefined;
};

/**
 * Options for remote set-branches
 */
export type RemoteSetBranchesOpts = {
  /** Add branches instead of replacing */
  add?: boolean | undefined;
};

/**
 * Options for `checkIgnore()`
 */
export type CheckIgnoreOpts = {
  /** Also report tracked files that match an ignore rule (`--no-index`) */
  noIndex?: boolean | undefined;
};

/**
 * Options for `hasDiff()`
 */
export type HasDiffOpts = {
  // No ignoreBlankLines: under --quiet with --no-ext-diff, which hasDiff always passes, Git does not
  // apply --ignore-blank-lines (checked on Git 2.25 to 2.98), so a blank-line change still counts.
  /** Compare the index instead of the working tree (`--staged`) */
  staged?: boolean | undefined;
  /** Ignore whitespace when comparing lines (`-w`) */
  ignoreWhitespace?: boolean | undefined;
  /** Ignore changes in the amount of whitespace (`-b`) */
  ignoreSpaceChange?: boolean | undefined;
  /** Ignore whitespace changes at the end of a line (`--ignore-space-at-eol`) */
  ignoreSpaceAtEol?: boolean | undefined;
  /** Ignore a carriage return at the end of a line (`--ignore-cr-at-eol`) */
  ignoreCrAtEol?: boolean | undefined;
  /**
   * Limit the comparison to these pathspecs (after `--`). Unlike `checkIgnore()`, pathspec magic
   * such as `:(exclude)dist` applies. A path that holds a NUL character throws `GitArgumentError`.
   */
  paths?: string[] | undefined;
} & (
  | { stage?: undefined }
  | {
      /**
       * Compare the working tree with one stage of a conflicted path (`--base`, `--ours` or
       * `--theirs`), as `diff()` does. It does not change the answer: Git counts every unmerged
       * path as a difference, with or without it, and a path that is not conflicted compares
       * as usual. Git refuses it with `staged` or a target, so they are refused here too
       * (`staged` in the types).
       */
      stage: 'base' | 'ours' | 'theirs';
      staged?: false | undefined;
    }
);

/**
 * Options for getting/setting remote URL
 */
export type RemoteUrlOpts = {
  /** Target push URL instead of fetch URL */
  push?: boolean | undefined;
} & (
  | {
      /**
       * Add `url` as one more URL (`--add`) instead of replacing the URL. With `push`, the remote
       * then pushes to every push URL.
       */
      add?: boolean | undefined;
      delete?: false | undefined;
      oldUrl?: undefined;
    }
  | {
      /**
       * Remove every URL that matches `url`, read as a POSIX extended regular expression
       * (`--delete`), such as `'example\\.com'`. Git fails with "could not unset" when none
       * matches, and refuses to remove every fetch URL ("Will not delete all non-push URLs").
       * With `push` it removes push URLs, all of them too (Git then pushes to the fetch URL).
       */
      delete?: boolean | undefined;
      add?: false | undefined;
      oldUrl?: undefined;
    }
  | {
      add?: false | undefined;
      delete?: false | undefined;
      /**
       * Replace only the URL that matches this POSIX extended regular expression
       * (`set-url <name> <url> <oldUrl>`); Git fails with "No such URL found" when none matches,
       * and with "could not set" when several do. Without it, Git replaces the URL, and fails
       * ("could not set") when the remote has several: pass `oldUrl` to choose one.
       */
      oldUrl?: string | undefined;
    }
);

/**
 * Options for `remote.getUrl()`
 */
export type RemoteGetUrlOpts = {
  /** Read the push URLs (the fetch URL when there is no push URL) instead of the fetch URLs */
  push?: boolean | undefined;
  /**
   * Return every URL as an array (`--all`), in configuration order, instead of the first one.
   * Git prints one URL per line without quoting, so a URL that holds a line break (Git takes
   * one in a configured URL) comes back as several entries.
   */
  all?: boolean | undefined;
  /**
   * Return `undefined` instead of throwing when the remote is not configured in this repository's
   * configuration (Git exits with 2 and `No such remote`). A remote defined only in the global or
   * system configuration counts as missing here, as it does for `git remote get-url`. Git before
   * 2.30 exits with 128 for a missing remote, as for any other failure, so there the call throws.
   * `remoteList` lists the configured remotes, also one defined only in global or system
   * configuration, for which `get-url` fails on every version.
   */
  allowMissing?: boolean | undefined;
};

// =============================================================================
// Config Operations (Repository-level)
// =============================================================================

/**
 * Config entry
 */
export type ConfigEntry = {
  /** Source and scope, when requested. */
  origin?: string;
  scope?: string;
  /** Config key (e.g., 'user.name') */
  key: string;
  /** Config value */
  value: string;
};

/**
 * Options for config get
 */
export type ConfigGetOpts = CheckedOptions<
  {
    /** Get all values for multi-valued key */
    all?: boolean;

    // New options
    /** Type to interpret the value as */
    type?: 'bool' | 'int' | 'bool-or-int' | 'path' | 'expiry-date' | 'color';
    /** Default value to use if the key is not set */
    default?: string;
  },
  'configGet'
>;

/**
 * Options for config set
 */
export type ConfigSetOpts = {
  /** Add value to multi-valued key instead of replacing */
  add?: boolean | undefined;
};

/**
 * Options for config list
 */
export type ConfigListOpts = CheckedOptions<
  {
    /** Show origin of each value */
    showOrigin?: boolean;
    /** Show scope of each value */
    showScope?: boolean;

    // New options
    /** Respect include directives */
    includes?: boolean;
  },
  'configList'
>;

/** A configuration file selected by `git config --local`, `--worktree`, `--global` or `--system`. */
export type ConfigLocation = 'local' | 'worktree' | 'global' | 'system';

/**
 * Which configuration a repository config call reads. Without any of these, Git reads the merged
 * configuration (system, global, local and worktree files). Only one may be given: Git refuses
 * "only one config file at a time".
 */
export type ConfigReadLocationOpts =
  | {
      /**
       * Read only this file (`--local`, `--worktree`, `--global`, `--system`). `system` reads the
       * system file even when `GIT_CONFIG_NOSYSTEM` is set, and `list` fails where it does not
       * exist. `worktree` reads `.git/config` unless `extensions.worktreeConfig` is enabled, and
       * Git refuses it in a repository with several worktrees without that extension.
       */
      location?: ConfigLocation | undefined;
      file?: undefined;
      blob?: undefined;
    }
  | {
      location?: undefined;
      /**
       * Read only this file (`--file=<path>`). Git resolves a relative path against the directory
       * it runs in (the directory the repository was opened at, or a bare repository's git
       * directory), so prefer an absolute path. A missing file reads as unset keys.
       */
      file: string;
      blob?: undefined;
    }
  | {
      location?: undefined;
      file?: undefined;
      /**
       * Read the configuration stored in this blob (`--blob=<blob>`, e.g. `HEAD:.gitmodules`). A
       * blob Git cannot resolve is an error, not an unset key.
       */
      blob: string;
    };

/**
 * Which configuration file a repository config call writes. Without either, Git writes the
 * repository's own file (`.git/config`). A blob cannot be written: Git refuses "writing config
 * blobs is not supported".
 */
export type ConfigWriteLocationOpts =
  | {
      /**
       * Write this file (`--local`, `--worktree`, `--global`, `--system`). `worktree` writes
       * `.git/config` unless `extensions.worktreeConfig` is enabled, and Git refuses it in a
       * repository with several worktrees without that extension.
       */
      location?: ConfigLocation | undefined;
      file?: undefined;
      blob?: undefined;
    }
  | {
      location?: undefined;
      /** Write this file (`--file=<path>`); a relative path resolves as for reads. */
      file: string;
      blob?: undefined;
    };

// =============================================================================
// Typed Config Keys
// =============================================================================

/**
 * Well-known git config keys with their expected value types
 *
 * This provides type safety for common config operations.
 * For arbitrary keys, use getRaw/setRaw.
 */
export type ConfigSchema = {
  // User settings
  'user.name': string;
  'user.email': string;
  'user.signingkey': string;

  // Core settings
  'core.autocrlf': 'true' | 'false' | 'input';
  'core.filemode': 'true' | 'false';
  'core.ignorecase': 'true' | 'false';
  'core.bare': 'true' | 'false';
  'core.logallrefupdates': 'true' | 'false' | 'always';
  'core.repositoryformatversion': string;
  'core.quotepath': 'true' | 'false';
  'core.editor': string;
  'core.pager': string;
  'core.excludesfile': string;
  'core.attributesfile': string;
  'core.hooksPath': string;
  'core.sshCommand': string;

  // Init settings
  'init.defaultBranch': string;

  // Commit settings
  'commit.gpgsign': 'true' | 'false';
  'commit.template': string;

  // Tag settings
  'tag.gpgsign': 'true' | 'false';
  'tag.forcesignannotated': 'true' | 'false';

  // Push settings
  'push.default': 'nothing' | 'current' | 'upstream' | 'tracking' | 'simple' | 'matching';
  'push.followTags': 'true' | 'false';
  'push.autoSetupRemote': 'true' | 'false';
  'push.gpgSign': 'true' | 'false' | 'if-asked';

  // Pull settings
  'pull.rebase': 'true' | 'false' | 'merges' | 'interactive';
  'pull.ff': 'true' | 'false' | 'only';

  // Fetch settings
  'fetch.prune': 'true' | 'false';
  'fetch.pruneTags': 'true' | 'false';

  // Merge settings
  'merge.ff': 'true' | 'false' | 'only';
  'merge.conflictstyle': 'merge' | 'diff3' | 'zdiff3';

  // Rebase settings
  'rebase.autoStash': 'true' | 'false';
  'rebase.autoSquash': 'true' | 'false';
  'rebase.updateRefs': 'true' | 'false';

  // Diff settings
  'diff.algorithm': 'default' | 'minimal' | 'patience' | 'histogram';
  'diff.colorMoved': 'no' | 'default' | 'plain' | 'blocks' | 'zebra' | 'dimmed-zebra';

  // Color settings
  'color.ui': 'auto' | 'always' | 'never' | 'true' | 'false';

  // Credential settings
  'credential.helper': string;

  // GPG settings
  'gpg.format': 'openpgp' | 'x509' | 'ssh';
  'gpg.program': string;
  'gpg.ssh.program': string;
  'gpg.ssh.allowedSignersFile': string;

  // HTTP settings
  'http.proxy': string;
  'http.sslVerify': 'true' | 'false';

  // LFS settings
  'lfs.fetchexclude': string;
  'lfs.fetchinclude': string;

  // Safe directory
  'safe.directory': string;
};

/**
 * Known config key names
 */
export type ConfigKey = keyof ConfigSchema;

/**
 * Marks the handle types so that a hand-written `{ kind, workdir }` or `{ kind, gitDir }` is a type
 * error. Only the type exists: handles carry no such property at run time, and a copy that keeps
 * the mark (for example `{ ...repo }`) is still refused when a command runs.
 */
declare const repoHandle: unique symbol;

/**
 * A repository with a working tree, as `openRepo`, `clone`, `init` and `worktreeAdd` return it.
 *
 * The value only names the repository; pass it to the command functions
 * (`git.status(repo)`, `git.commit(repo, { message })`, ...). It also carries, out of sight, the
 * context it was opened with and its LFS mode, so a hand-written `{ kind: 'worktree', workdir }`
 * is refused, by the type checker and when a command runs.
 */
export type WorktreeRepo = {
  readonly kind: 'worktree';
  /** Path to the working directory, as it was opened. */
  readonly workdir: string;
  /** Type-only mark of a handle that type-git created; it has no runtime value. */
  readonly [repoHandle]: 'worktree';
};

/** A bare repository, as `openBareRepo`, `clone({ bare: true })` and `init({ bare: true })` return it. */
export type BareRepo = {
  readonly kind: 'bare';
  /** Path to the repository directory, as it was opened. */
  readonly gitDir: string;
  /** Type-only mark of a handle that type-git created; it has no runtime value. */
  readonly [repoHandle]: 'bare';
};

/** Either kind of repository. Commands that also run in bare repositories accept this. */
export type Repo = WorktreeRepo | BareRepo;
