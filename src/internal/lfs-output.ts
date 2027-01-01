import type { LfsFileEntry, LfsStatus, LfsTrackEntry } from '../core/repo.js';
import { GitError } from '../core/types.js';
import { decodePath } from '../parsers/index.js';

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function data(stdout: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(stdout);
    if (record(value)) {
      return value;
    }
  } catch {
    /* Report one consistent parse failure below. */
  }
  throw new GitError('ParseError', 'Invalid Git LFS JSON', { stdout });
}
function validSize(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}
export function parseLfsStatusJson(stdout: string): LfsStatus {
  const files = data(stdout).files;
  if (!record(files)) {
    throw new GitError('ParseError', 'Missing Git LFS status files');
  }
  return {
    files: Object.entries(files).map(([name, value]) => {
      if (
        !record(value) ||
        typeof value.status !== 'string' ||
        (value.size !== undefined && !validSize(value.size)) ||
        (value.from !== undefined && typeof value.from !== 'string')
      ) {
        throw new GitError('ParseError', 'Invalid Git LFS status entry');
      }
      return {
        name: decodePath(name),
        status: value.status,
        ...(validSize(value.size) ? { size: value.size } : {}),
        ...(typeof value.from === 'string' ? { from: decodePath(value.from) } : {}),
      };
    }),
  };
}
export function parseLfsFilesJson(stdout: string): LfsFileEntry[] {
  const files = data(stdout).files;
  if (files === null) {
    return []; // Git LFS encodes an empty slice as null.
  }
  if (!Array.isArray(files)) {
    throw new GitError('ParseError', 'Missing Git LFS file list');
  }
  return files.map((value: unknown) => {
    if (
      !record(value) ||
      typeof value.name !== 'string' ||
      typeof value.oid !== 'string' ||
      !/^[a-f0-9]{64}$/.test(value.oid) ||
      typeof value.checkout !== 'boolean' ||
      typeof value.downloaded !== 'boolean' ||
      !validSize(value.size)
    ) {
      throw new GitError('ParseError', 'Invalid Git LFS file entry');
    }
    return {
      path: value.name,
      oid: value.oid,
      size: value.size,
      status: value.checkout ? 'checked-out' : 'not-checked-out',
      downloaded: value.downloaded,
    };
  });
}

/** One LFS object of `git lfs ls-files --json <ref>`, with whether its content is stored locally. */
export type LfsRefObject = { path: string; oid: string; size: number; downloaded: boolean };

/**
 * Parse `git lfs ls-files --json` for the objects of a ref, keeping `downloaded`: Git LFS sets it
 * when the object's content is in the local object store, whatever the working tree holds.
 */
export function parseLfsRefObjectsJson(stdout: string): LfsRefObject[] {
  const files = data(stdout).files;
  if (files === null) {
    return []; // Git LFS encodes an empty slice as null.
  }
  if (!Array.isArray(files)) {
    throw new GitError('ParseError', 'Missing Git LFS file list');
  }
  return files.map((value: unknown) => {
    if (
      !record(value) ||
      typeof value.name !== 'string' ||
      typeof value.oid !== 'string' ||
      !/^[a-f0-9]{64}$/.test(value.oid) ||
      typeof value.downloaded !== 'boolean' ||
      !validSize(value.size)
    ) {
      throw new GitError('ParseError', 'Invalid Git LFS file entry');
    }
    return { path: value.name, oid: value.oid, size: value.size, downloaded: value.downloaded };
  });
}

/** One record of `git lfs ls-files --debug`, the structured listing of Git LFS before 3.2. */
type LfsDebugRecord = {
  path: string;
  size: number;
  checkout: boolean;
  downloaded: boolean;
  oid: string;
};

/**
 * Parse `git lfs ls-files --debug`, which Git LFS before 3.2 (without `--json`) prints as
 * fixed-width `name: value` lines, one blank-line-terminated record per file:
 *
 * ```text
 * filepath: <path, written raw: it can hold line feeds>
 *     size: <bytes>
 * checkout: true|false
 * download: true|false
 *      oid: sha256 <64 hex digits>
 *  version: <pointer spec URL>
 * ```
 *
 * The path is the only free-form field: each record reads it from `filepath: ` up to the first
 * line feed followed by the size line, and the remaining fixed lines must follow; anything else is
 * a ParseError.
 */
function parseLfsDebugRecords(stdout: string): LfsDebugRecord[] {
  const pattern = new RegExp(
    [
      // The path stops at the first "\n    size: ", so a damaged record is refused instead of
      // being read as part of the next record's path. A path with line feeds can still spell
      // out whole records; lfsLsFilesDebug refuses repositories that hold one.
      'filepath: ((?:(?!\\n {4}size: )[\\s\\S])*)\\n',
      // Git LFS prints the size with %d, so a leading zero is not its output.
      ' {4}size: (0|[1-9]\\d*)\\n',
      'checkout: (true|false)\\n',
      'download: (true|false)\\n',
      ' {5}oid: sha256 ([a-f0-9]{64})\\n',
      ' version: [^\\n]*\\n\\n',
    ].join(''),
    'y',
  );
  const records: LfsDebugRecord[] = [];
  while (pattern.lastIndex < stdout.length) {
    const match = pattern.exec(stdout);
    if (!match) {
      throw new GitError('ParseError', 'Invalid Git LFS debug file listing', { stdout });
    }
    const size = Number(match[2]);
    if (!validSize(size)) {
      throw new GitError('ParseError', 'Invalid Git LFS file size', { stdout });
    }
    records.push({
      path: match[1] as string,
      size,
      checkout: match[3] === 'true',
      downloaded: match[4] === 'true',
      oid: match[5] as string,
    });
  }
  return records;
}

/** Parse `git lfs ls-files --debug` (Git LFS before 3.2) into the `--json` file entries. */
export function parseLfsFilesDebug(stdout: string): LfsFileEntry[] {
  return parseLfsDebugRecords(stdout).map(({ path, oid, size, checkout, downloaded }) => ({
    path,
    oid,
    size,
    status: checkout ? 'checked-out' : 'not-checked-out',
    downloaded,
  }));
}

/** Parse `git lfs ls-files --debug <ref>` (Git LFS before 3.2) into the `--json` ref objects. */
export function parseLfsRefObjectsDebug(stdout: string): LfsRefObject[] {
  return parseLfsDebugRecords(stdout).map(({ path, oid, size, downloaded }) => ({
    path,
    oid,
    size,
    downloaded,
  }));
}

/** True when Git LFS refused `--json` as an unknown flag (Git LFS before 3.2). */
export function lfsRejectedJsonFlag(result: {
  exitCode: number;
  stderr: string;
  aborted?: boolean;
}): boolean {
  return (
    result.aborted !== true &&
    result.exitCode !== 0 &&
    /^Error: unknown flag: --json$/m.test(result.stderr)
  );
}

/**
 * Pattern for `git lfs fetch --include` that selects exactly one repository path.
 *
 * Git LFS matches include patterns like gitignore: a pattern without a slash matches the name in
 * any directory, so the leading `/` anchors it at the root. `*`, `?` and `[` are wildcards, which a
 * one-character class makes literal (`[*]`); a backslash is escaped with a backslash. Git LFS
 * splits the option value on commas and has no escape for one, so a comma becomes `?`, which can
 * also match a path that differs from this one only in that position. Git LFS trims white space
 * from each pattern (Go `strings.TrimSpace`), so a final white-space character is written as a
 * class (`[ ]`, `[\t]`). (A backslash can only occur in
 * a path committed outside Windows; how Git LFS on Windows reads `\\` in a pattern is unverified.)
 */
export function lfsIncludePattern(path: string): string {
  const escaped = path.replace(/[*?[\\,]/g, (c) =>
    c === '\\' ? '\\\\' : c === ',' ? '?' : `[${c}]`,
  );
  return `/${escaped.replace(/[\s\u0085]$/u, (c) => `[${c}]`)}`;
}

/**
 * Parse `git lfs track --json` (Git LFS 3.2+). Returns the patterns the text listing prints in
 * its first section: those with `filter=lfs` (`tracked`) and those marked only `lockable`.
 * Excluded patterns (neither flag set) are left out.
 */
export function parseLfsTrackListJson(stdout: string): LfsTrackEntry[] {
  const patterns = data(stdout).patterns;
  if (patterns === null || patterns === undefined) {
    return [];
  }
  if (!Array.isArray(patterns)) {
    throw new GitError('ParseError', 'Missing Git LFS track patterns');
  }
  const entries: LfsTrackEntry[] = [];
  for (const value of patterns as unknown[]) {
    if (
      !record(value) ||
      typeof value.pattern !== 'string' ||
      typeof value.source !== 'string' ||
      typeof value.lockable !== 'boolean' ||
      typeof value.tracked !== 'boolean'
    ) {
      throw new GitError('ParseError', 'Invalid Git LFS track entry');
    }
    if (value.tracked || value.lockable) {
      entries.push({ pattern: value.pattern, source: value.source, lockable: value.lockable });
    }
  }
  return entries;
}

const LOCKABLE_SUFFIX = ' [lockable]';

/**
 * Text listing fallback for Git LFS before 3.2, which has no `track --json`. The text form cannot
 * tell a quoted pattern ending in ` [lockable]` from a lockable pattern; the JSON form can.
 *
 * Split one tracked line, `    <pattern>[ [lockable]] (<source>)`, into its parts.
 *
 * Git LFS escapes spaces inside a pattern (`a[[:space:]]b`), but prefixes a pattern from a
 * nested .gitattributes with that file's directory as is, so `sub (1)/*.png (sub (1)/.gitattributes)`
 * holds ` (` more than once. The source is the split whose directory begins the pattern.
 */
function parseTrackEntry(line: string): LfsTrackEntry | null {
  if (!(line.startsWith('    ') && line.endsWith(')'))) {
    return null;
  }
  const body = line.slice(4);
  let fallback: LfsTrackEntry | null = null;
  for (let at = body.indexOf(' ('); at !== -1; at = body.indexOf(' (', at + 1)) {
    let pattern = body.slice(0, at);
    const source = body.slice(at + 2, -1);
    const lockable = pattern.endsWith(LOCKABLE_SUFFIX);
    if (lockable) {
      pattern = pattern.slice(0, -LOCKABLE_SUFFIX.length);
    }
    if (pattern === '' || source === '') {
      continue;
    }
    const entry = { pattern, source, lockable };
    const directory = source.slice(0, source.lastIndexOf('/') + 1);
    if (pattern.startsWith(directory) && pattern.length > directory.length) {
      return entry;
    }
    // A source outside the work tree (global attributes) does not prefix its patterns.
    fallback = entry;
  }
  return fallback;
}

/**
 * Parse the listing printed by `git lfs track` with no arguments.
 *
 * Git LFS prints a header line, the tracked patterns indented by four spaces, then a second
 * header and the excluded patterns. Header text is translated, so sections are told apart by
 * position (the first unindented line opens the tracked section), not by wording.
 */
export function parseLfsTrackList(stdout: string): LfsTrackEntry[] {
  const entries: LfsTrackEntry[] = [];
  let section = -1;
  for (const rawLine of stdout.split('\n')) {
    const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
    if (line === '') {
      continue;
    }
    if (!line.startsWith(' ')) {
      section++;
      continue;
    }
    if (section !== 0) {
      continue;
    }
    const entry = parseTrackEntry(line);
    if (entry !== null) {
      entries.push(entry);
    }
  }
  return entries;
}

/**
 * The version number in `git lfs version` output ("git-lfs/3.4.1 (GitHub; linux amd64; go 1.22.2)"
 * gives "3.4.1"), or the trimmed output when it has no `git-lfs/` prefix.
 */
export function parseLfsVersion(stdout: string): string {
  return stdout.match(/git-lfs\/(\S+)/)?.[1] ?? stdout.trim();
}
