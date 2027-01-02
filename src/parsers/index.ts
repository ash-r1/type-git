import {
  LFS_CONTENT_MISMATCH,
  LFS_OBJECT_MISSING,
  LFS_SMUDGE_PREFIX,
  LFS_STORAGE_FULL,
} from '../core/lfs-permanent.js';
import type { CommitDecoration } from '../core/repo.js';
import { GitError } from '../core/types.js';
import { pathText, plainText } from '../internal/path-bytes.js';

/**
 * stdout parsing utilities for Git output
 *
 * This module provides:
 * - parseLines: Parse newline-separated output
 * - parseRecords: Parse delimited records (NUL-terminated or custom)
 * - parseJson: Parse JSON output
 * - parseKeyValue: Parse key-value pairs
 */

// Regex patterns for parsing git output
const GIT_PROGRESS_PERCENT_REGEX = /^(.+?):\s*(\d+)%\s*\((\d+)\/(\d+)\)(?:,\s*(done))?/;
const GIT_PROGRESS_SIMPLE_REGEX = /^(.+?):\s*(\d+)\/(\d+)/;
const WHITESPACE_REGEX = /\s+/;
const BYTES_RATIO_REGEX = /^(\d+)\/(\d+)$/;
const SIZE_REGEX = /^([\d.]+)\s*(B|KB|MB|GB|TB|PB)?$/i;
const BITRATE_REGEX = /^([\d.]+)\s*(B|KB|MB|GB|TB|PB)\/s$/i;
const LFS_DOWNLOAD_REGEX = /downloading|filtering/i;
const LFS_UPLOAD_REGEX = /uploading/i;
const LFS_CHECKOUT_REGEX = /checking out/i;
const LFS_PROGRESS_REGEX =
  /(\d+)%\s*\((\d+)\/(\d+)\)(?:,\s*([\d.]+\s*(?:B|KB|MB|GB|TB|PB)?)\s*(?:\|\s*([\d.]+\s*(?:B|KB|MB|GB|TB|PB)\/s))?)?/i;

/**
 * One value Git printed on a line of its own, without the line end. Unlike `trim()`, it keeps
 * whitespace that belongs to the value: a ref name may end in Unicode whitespace such as U+3000,
 * and a path or URL may end in spaces.
 */
export function outputLine(stdout: string): string {
  return stdout.replace(/\r?\n$/, '');
}

/** The non-empty lines of Git's output, each kept whole (see {@link outputLine}). */
export function outputLines(stdout: string): string[] {
  return stdout.split(/\r?\n/).filter((line) => line.length > 0);
}

/**
 * Parse newline-separated output into lines
 *
 * @param stdout - Raw stdout string
 * @param options - Parse options
 * @returns Array of non-empty lines
 */
export function parseLines(
  stdout: string,
  options?: {
    /** Keep empty lines (default: false) */
    keepEmpty?: boolean;
    /** Trim each line (default: true) */
    trim?: boolean;
  },
): string[] {
  const { keepEmpty = false, trim = true } = options ?? {};

  const lines = stdout.split('\n');

  return lines
    .map((line) => (trim ? line.trim() : line))
    .filter((line) => keepEmpty || line.length > 0);
}

/**
 * Parse delimited records (e.g., NUL-terminated for --format with %x00)
 *
 * @param stdout - Raw stdout string
 * @param delimiter - Record delimiter (default: '\0')
 * @returns Array of records
 */
export function parseRecords(stdout: string, delimiter: string = '\0'): string[] {
  if (!stdout) {
    return [];
  }

  // Remove trailing delimiter if present
  const normalized = stdout.endsWith(delimiter) ? stdout.slice(0, -delimiter.length) : stdout;

  return normalized.split(delimiter);
}

/**
 * Parse JSON output from git commands
 *
 * @param stdout - Raw stdout string (single JSON object or NDJSON)
 * @param options - Parse options
 * @returns Parsed JSON value(s)
 */
export function parseJson<T = unknown>(
  stdout: string,
  options?: {
    /** Parse as newline-delimited JSON (NDJSON) */
    ndjson?: boolean;
  },
): T | T[] {
  const { ndjson = false } = options ?? {};

  const trimmed = stdout.trim();

  if (!trimmed) {
    return ndjson ? [] : (undefined as T);
  }

  if (ndjson) {
    return trimmed
      .split('\n')
      .filter((line) => line.trim())
      .map((line) => JSON.parse(line) as T);
  }

  return JSON.parse(trimmed) as T;
}

/**
 * Parse key-value pairs from git output
 *
 * Used for parsing config output, show --format output, etc.
 *
 * @param stdout - Raw stdout string
 * @param options - Parse options
 * @returns Map of key-value pairs
 */
export function parseKeyValue(
  stdout: string,
  options?: {
    /** Key-value separator (default: '=') */
    separator?: string;
    /** Record delimiter (default: '\n') */
    delimiter?: string;
  },
): Map<string, string> {
  const { separator = '=', delimiter = '\n' } = options ?? {};

  const result = new Map<string, string>();
  const lines = delimiter === '\n' ? parseLines(stdout) : parseRecords(stdout, delimiter);

  for (const line of lines) {
    const sepIndex = line.indexOf(separator);
    if (sepIndex > 0) {
      const key = line.slice(0, sepIndex);
      const value = line.slice(sepIndex + separator.length);
      result.set(key, value);
    }
  }

  return result;
}

/**
 * Parse porcelain v2 status output
 *
 * @param stdout - Raw stdout from `git status --porcelain=v2`
 * @returns Parsed status entries
 */
export type PorcelainV2Entry =
  | {
      type: 'changed';
      xy: string;
      sub: string;
      mH: string;
      mI: string;
      mW: string;
      hH: string;
      hI: string;
      path: string;
      origPath?: string;
    }
  | {
      type: 'untracked';
      path: string;
    }
  | {
      type: 'ignored';
      path: string;
    }
  | {
      type: 'unmerged';
      xy: string;
      sub: string;
      m1: string;
      m2: string;
      m3: string;
      mW: string;
      h1: string;
      h2: string;
      h3: string;
      path: string;
    };

/**
 * Decode Git's C-quoted paths for callers parsing non-NUL output. A name whose bytes are not valid
 * UTF-8 keeps Git's quoted form, as the functions return such a name from `-z` output too (see
 * `internal/path-bytes.ts`); with `fatal`, it throws a TypeError instead.
 */
export function decodePath(path: string, fatal = false): string {
  if (!path.startsWith('"')) {
    return path;
  }
  const bytes = quotedBytes(path);
  try {
    // ignoreBOM: a name may begin with U+FEFF.
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch (error) {
    if (fatal) {
      throw error;
    }
    return path;
  }
}

/**
 * A file name the functions return (see {@link decodePath}) as a text decoder reads it: Git's
 * quoted text of a name that is not valid UTF-8 becomes that name with U+FFFD for each byte that
 * does not decode, so it can be matched against text output; any other name is returned as it is.
 */
export function lossyPath(path: string): string {
  if (!(path.startsWith('"') && path.endsWith('"'))) {
    return path;
  }
  let bytes: Uint8Array;
  try {
    bytes = quotedBytes(path);
  } catch {
    return path;
  }
  try {
    new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
    // A valid quoted name is returned decoded, so this is a name that is itself such text.
    return path;
  } catch {
    return new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
  }
}

/** Decode Git's C-quoted text that is not a file name, reading bytes that are not UTF-8 as U+FFFD. */
function decodeQuotedText(text: string): string {
  if (!text.startsWith('"')) {
    return text;
  }
  return new TextDecoder('utf-8', { ignoreBOM: true }).decode(quotedBytes(text));
}

/** The bytes of Git's C-quoted text (which starts with `"`). */
function quotedBytes(path: string): Uint8Array {
  if (!path.endsWith('"')) {
    throw new GitError('ParseError', 'Unterminated quoted path');
  }
  const bytes: number[] = [];
  const encoder = new TextEncoder();
  const escapes: Record<string, string> = {
    a: '\x07',
    b: '\b',
    f: '\f',
    n: '\n',
    r: '\r',
    t: '\t',
    v: '\v',
    '"': '"',
    '\\': '\\',
  };
  const value = path.slice(1, -1);
  for (let i = 0; i < value.length; ) {
    if (value[i] === '\\') {
      const octal = value.slice(i + 1).match(/^[0-7]{1,3}/)?.[0];
      if (octal) {
        bytes.push(Number.parseInt(octal, 8));
        i += octal.length + 1;
        continue;
      }
      const escaped = escapes[value[i + 1] ?? ''];
      if (escaped === undefined) {
        throw new GitError('ParseError', 'Invalid quoted path escape');
      }
      bytes.push(...encoder.encode(escaped));
      i += 2;
    } else {
      const char = String.fromCodePoint(value.codePointAt(i)!);
      bytes.push(...encoder.encode(char));
      i += char.length;
    }
  }
  return new Uint8Array(bytes);
}

export function parsePorcelainV2(stdout: string): PorcelainV2Entry[] {
  const entries: PorcelainV2Entry[] = [];
  const nul = stdout.includes('\0');
  const records = nul ? parseRecords(stdout) : parseLines(stdout, { trim: false });
  // A rename consumes the following record as its source path.
  // biome-ignore lint/style/useForOf: the cursor also advances over rename source records
  for (let i = 0; i < records.length; i++) {
    const line = records[i]!;
    if (line.startsWith('# ')) {
      continue;
    }
    const kind = line[0];
    if (kind === '?' || kind === '!') {
      if (line[1] !== ' ' || line.length < 3) {
        throw new GitError('ParseError', 'Invalid status path');
      }
      entries.push({
        type: kind === '?' ? 'untracked' : 'ignored',
        path: nul ? pathText(line.slice(2)) : decodePath(line.slice(2)),
      });
      continue;
    }
    if (kind !== '1' && kind !== '2' && kind !== 'u') {
      throw new GitError('ParseError', 'Unknown status record');
    }
    const count = kind === 'u' ? 10 : kind === '2' ? 9 : 8;
    const parts = line.split(' ');
    if (parts.length <= count || parts[1]?.length !== 2) {
      throw new GitError('ParseError', 'Invalid status record');
    }
    let path = parts.slice(count).join(' ');
    let origPath: string | undefined;
    if (kind === '2') {
      if (nul) {
        const source = records[++i];
        origPath = source === undefined ? undefined : pathText(source);
      } else {
        const tab = path.indexOf('\t');
        if (tab < 0) {
          throw new GitError('ParseError', 'Missing rename source');
        }
        origPath = decodePath(path.slice(tab + 1));
        path = path.slice(0, tab);
      }
      if (origPath === undefined) {
        throw new GitError('ParseError', 'Missing rename source');
      }
    }
    path = nul ? pathText(path) : decodePath(path);
    if (kind === 'u') {
      entries.push({
        type: 'unmerged',
        xy: parts[1]!,
        sub: parts[2]!,
        m1: parts[3]!,
        m2: parts[4]!,
        m3: parts[5]!,
        mW: parts[6]!,
        h1: parts[7]!,
        h2: parts[8]!,
        h3: parts[9]!,
        path,
      });
    } else {
      entries.push({
        type: 'changed',
        xy: parts[1]!,
        sub: parts[2]!,
        mH: parts[3]!,
        mI: parts[4]!,
        mW: parts[5]!,
        hH: parts[6]!,
        hI: parts[7]!,
        path,
        ...(origPath !== undefined ? { origPath } : {}),
      });
    }
  }
  return entries;
}

/**
 * Parse git progress output from stderr
 *
 * Parses lines like:
 * - "Counting objects: 100% (10/10), done."
 * - "Compressing objects:  50% (4/8)"
 * - "Receiving objects:  10% (1/10)"
 *
 * @param line - Single line from stderr
 * @returns Parsed progress or null if not a progress line
 */
export type GitProgressInfo = {
  phase: string;
  current: number;
  total: number | null;
  percent: number | null;
  done: boolean;
};

export function parseGitProgress(line: string): GitProgressInfo | null {
  // Pattern: "Phase: XX% (current/total), done." or "Phase: XX% (current/total)"
  const match = line.match(GIT_PROGRESS_PERCENT_REGEX);

  if (match) {
    const percent = match[2];
    const current = match[3];
    const total = match[4];
    if (percent === undefined || current === undefined || total === undefined) {
      return null;
    }
    return {
      phase: match[1]?.trim() ?? '',
      percent: Number.parseInt(percent, 10),
      current: Number.parseInt(current, 10),
      total: Number.parseInt(total, 10),
      done: match[5] === 'done',
    };
  }

  // Pattern without percentage: "Phase: current/total"
  const simpleMatch = line.match(GIT_PROGRESS_SIMPLE_REGEX);
  if (simpleMatch) {
    const currentStr = simpleMatch[2];
    const totalStr = simpleMatch[3];
    if (currentStr === undefined || totalStr === undefined) {
      return null;
    }
    const current = Number.parseInt(currentStr, 10);
    const total = Number.parseInt(totalStr, 10);
    return {
      phase: simpleMatch[1]?.trim() ?? '',
      current,
      total,
      percent: total > 0 ? Math.round((current / total) * 100) : null,
      done: false,
    };
  }

  return null;
}

/**
 * Parse LFS progress file line
 *
 * Format: <direction> <oid> <bytes_so_far>/<bytes_total> <bytes_transferred>
 *
 * @param line - Single line from GIT_LFS_PROGRESS file
 * @returns Parsed LFS progress or null if invalid
 */
export type LfsProgressInfo = {
  direction: 'download' | 'upload' | 'checkout';
  oid: string;
  bytesSoFar: number;
  bytesTotal: number;
  bytesTransferred: number;
};

export function parseLfsProgress(line: string): LfsProgressInfo | null {
  const parts = line.trim().split(WHITESPACE_REGEX);

  if (parts.length < 4) {
    return null;
  }

  const directionStr = parts[0];
  if (directionStr !== 'download' && directionStr !== 'upload' && directionStr !== 'checkout') {
    return null;
  }
  const direction = directionStr;

  const oid = parts[1];
  const bytesStr = parts[2];
  const transferredStr = parts[3];
  if (oid === undefined || bytesStr === undefined || transferredStr === undefined) {
    return null;
  }

  const bytesMatch = bytesStr.match(BYTES_RATIO_REGEX);
  if (!bytesMatch) {
    return null;
  }

  const bytesSoFar = bytesMatch[1];
  const bytesTotal = bytesMatch[2];
  if (bytesSoFar === undefined || bytesTotal === undefined) {
    return null;
  }

  return {
    direction,
    oid,
    bytesSoFar: Number.parseInt(bytesSoFar, 10),
    bytesTotal: Number.parseInt(bytesTotal, 10),
    bytesTransferred: Number.parseInt(transferredStr, 10),
  };
}

// =============================================================================
// LFS Stderr Progress Parser (GIT_LFS_FORCE_PROGRESS=1)
// =============================================================================

/**
 * Parsed LFS stderr progress info
 */
export type LfsStderrProgressInfo = {
  direction: 'download' | 'upload' | 'checkout';
  percent: number;
  filesCompleted: number;
  filesTotal: number;
  bytesSoFar: number;
  /** Total bytes: equal to `bytesSoFar` once every file has finished, 0 while still unknown */
  bytesTotal: number;
  /** Transfer rate in bytes per second */
  bitrate: number | null;
  done: boolean;
};

/**
 * Decimal (SI) multipliers: Git LFS formats sizes and rates with powers of 1000, so
 * "1.5 MB" is 1,500,000 bytes (see git-lfs `tools/humanize`).
 */
const SI_MULTIPLIERS: Record<string, number> = {
  B: 1,
  KB: 1e3,
  MB: 1e6,
  GB: 1e9,
  TB: 1e12,
  PB: 1e15,
};

/**
 * Parse size string like "1.2 MB", "500 KB", "10 GB" to bytes
 */
function parseSizeToBytes(sizeStr: string): number {
  const match = sizeStr.match(SIZE_REGEX);
  if (!match) {
    return 0;
  }

  const value = Number.parseFloat(match[1] ?? '0');
  const unit = (match[2] || 'B').toUpperCase();

  return Math.round(value * (SI_MULTIPLIERS[unit] ?? 1));
}

/**
 * Parse bitrate string like "500 KB/s", "1.5 MB/s" to bytes per second
 */
function parseBitrateToBytes(bitrateStr: string): number | null {
  const match = bitrateStr.match(BITRATE_REGEX);
  if (!match) {
    return null;
  }

  const value = Number.parseFloat(match[1] ?? '0');
  const unit = (match[2] ?? 'B').toUpperCase();

  return Math.round(value * (SI_MULTIPLIERS[unit] ?? 1));
}

/**
 * Parse LFS progress from stderr (GIT_LFS_FORCE_PROGRESS=1)
 *
 * Formats:
 * - "Downloading LFS objects:  50% (1/2), 1.2 MB | 500 KB/s"
 * - "Uploading LFS objects: 100% (5/5), 10 MB | 1.5 MB/s, done."
 * - "Filtering content:  75% (3/4), 500.0 KB | 100 KB/s"
 * - "Checking out LFS objects:  25% (1/4), 2.0 MB | 1 MB/s"
 *
 * @param line - Single line from stderr
 * @returns Parsed LFS progress or null if not an LFS progress line
 */
export function parseLfsStderrProgress(line: string): LfsStderrProgressInfo | null {
  // Determine direction
  let direction: 'download' | 'upload' | 'checkout';
  if (LFS_DOWNLOAD_REGEX.test(line)) {
    direction = 'download';
  } else if (LFS_UPLOAD_REGEX.test(line)) {
    direction = 'upload';
  } else if (LFS_CHECKOUT_REGEX.test(line)) {
    direction = 'checkout';
  } else {
    return null;
  }

  // Match: percent% (filesCompleted/filesTotal), size | bitrate[, done.]
  // Also handle format without size: percent% (filesCompleted/filesTotal)
  const progressMatch = line.match(LFS_PROGRESS_REGEX);

  if (!progressMatch) {
    return null;
  }

  const percentStr = progressMatch[1];
  const filesCompletedStr = progressMatch[2];
  const filesTotalStr = progressMatch[3];
  if (percentStr === undefined || filesCompletedStr === undefined || filesTotalStr === undefined) {
    return null;
  }

  const percent = Number.parseInt(percentStr, 10);
  const filesCompleted = Number.parseInt(filesCompletedStr, 10);
  const filesTotal = Number.parseInt(filesTotalStr, 10);
  const sizeStr = progressMatch[4];
  const bitrateStr = progressMatch[5];

  const bytesSoFar = sizeStr ? parseSizeToBytes(sizeStr) : 0;
  // Git LFS prints only the bytes moved so far, and its percentage counts finished files, not
  // bytes, so the total is known only once every file has finished. Until then it is 0.
  const bytesTotal = filesTotal > 0 && filesCompleted === filesTotal ? bytesSoFar : 0;
  const bitrate = bitrateStr ? parseBitrateToBytes(bitrateStr) : null;
  const done = /,\s*done\.?\s*$/i.test(line);

  return {
    direction,
    percent,
    filesCompleted,
    filesTotal,
    bytesSoFar,
    bytesTotal,
    bitrate,
    done,
  };
}

// =============================================================================
// ls-remote Parser
// =============================================================================

/**
 * Parse git ls-remote output
 *
 * Format: <hash>\t<refname>
 *
 * @param stdout - Raw stdout from `git ls-remote`
 * @returns Parsed refs
 */
export type LsRemoteRef = {
  hash: string;
  name: string;
};

export function parseLsRemote(stdout: string): LsRemoteRef[] {
  const refs: LsRemoteRef[] = [];
  const lines = parseLines(stdout);

  for (const line of lines) {
    const [hash, name] = line.split('\t');
    if (hash && name) {
      refs.push({ hash, name });
    }
  }

  return refs;
}

// =============================================================================
// ls-tree Parser
// =============================================================================

/**
 * Object type in a tree
 */
export type LsTreeObjectType = 'blob' | 'tree' | 'commit';

/**
 * Entry from git ls-tree output
 */
export type ParsedLsTreeEntry = {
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

// Regex for standard ls-tree output: <mode> <type> <hash>\t<path>
const LS_TREE_REGEX = /^(\d+)\s+(blob|tree|commit)\s+([a-f0-9]+)\t([\s\S]+)$/;

// Regex for ls-tree --long output: <mode> <type> <hash> <size>\t<path>
const LS_TREE_LONG_REGEX = /^(\d+)\s+(blob|tree|commit)\s+([a-f0-9]+)\s+(-|\d+)\t([\s\S]+)$/;

/**
 * Parse git ls-tree output
 *
 * Supports multiple output formats:
 * - Default: <mode> <type> <hash>\t<path>
 * - With --long: <mode> <type> <hash> <size>\t<path>
 * - With --name-only: <path>
 * - With --object-only: <hash>
 *
 * @param stdout - Raw stdout from `git ls-tree`
 * @param opts - Parser options to handle different output modes
 * @returns Parsed tree entries
 */
export function parseLsTree(
  stdout: string,
  opts:
    | { nameOnly: true; objectOnly?: false; long?: false }
    | { objectOnly: true; nameOnly?: false; long?: false },
): string[];
export function parseLsTree(
  stdout: string,
  opts?: { nameOnly?: false; objectOnly?: false; long?: boolean },
): ParsedLsTreeEntry[];
export function parseLsTree(
  stdout: string,
  opts?: { nameOnly?: boolean; objectOnly?: boolean; long?: boolean },
): ParsedLsTreeEntry[] | string[];
export function parseLsTree(
  stdout: string,
  opts?: { nameOnly?: boolean; objectOnly?: boolean; long?: boolean },
): ParsedLsTreeEntry[] | string[] {
  const nul = stdout.includes('\0');
  const records = nul ? parseRecords(stdout) : parseLines(stdout, { trim: false });
  if (opts?.nameOnly) {
    return records.map((path) => (nul ? pathText(path) : decodePath(path)));
  }
  if (opts?.objectOnly) {
    return records;
  }
  return records.map((line) => {
    const match = line.match(opts?.long ? LS_TREE_LONG_REGEX : LS_TREE_REGEX);
    if (!match) {
      throw new GitError('ParseError', 'Invalid ls-tree record', { stdout: line });
    }
    const path = match[opts?.long ? 5 : 4]!;
    const size = opts?.long && match[4] !== '-' ? Number(match[4]) : undefined;
    if (size !== undefined && !Number.isSafeInteger(size)) {
      throw new GitError('ParseError', 'Invalid tree object size');
    }
    return {
      mode: match[1]!,
      type: match[2] as LsTreeObjectType,
      hash: match[3]!,
      path: nul ? pathText(path) : decodePath(path),
      ...(size !== undefined ? { size } : {}),
    };
  });
}

// =============================================================================
// git log Parser
// =============================================================================

/**
 * Commit information from git log
 */
export type ParsedCommit = {
  hash: string;
  abbrevHash: string;
  parents: string[];
  authorName: string;
  authorEmail: string;
  authorTimestamp: number;
  committerName: string;
  committerEmail: string;
  committerTimestamp: number;
  subject: string;
  body: string;
};

/**
 * The format string used for git log parsing
 *
 * Uses %x00 (NUL) as field separator; pass -z to terminate each record with NUL
 */
export const GIT_LOG_FORMAT =
  '%H%x00%h%x00%P%x00%an%x00%ae%x00%at%x00%cn%x00%ce%x00%ct%x00%s%x00%b';

/** Parse the fixed eleven NUL-delimited fields emitted by `git log -z`. */
export function parseGitLog(stdout: string): ParsedCommit[] {
  return parseGitLogWithExtras(stdout, 0).map(({ commit }) => commit);
}

/**
 * Parse `git log -z` output whose format is {@link GIT_LOG_FORMAT} followed by `extraCount`
 * more NUL-separated fields. Returns each commit with its extra fields in order.
 *
 * @internal
 */
export function parseGitLogWithExtras(
  stdout: string,
  extraCount: number,
): { commit: ParsedCommit; extras: string[] }[] {
  if (!stdout) {
    return [];
  }
  const fields = parseRecords(stdout);
  const width = 11 + extraCount;
  if (fields.length % width !== 0) {
    throw new GitError('ParseError', 'Invalid git log field count');
  }
  const commits: { commit: ParsedCommit; extras: string[] }[] = [];
  for (let i = 0; i < fields.length; i += width) {
    const authorTimestamp = Number(fields[i + 5]);
    const committerTimestamp = Number(fields[i + 8]);
    if (
      !(
        fields[i] &&
        Number.isSafeInteger(authorTimestamp) &&
        Number.isSafeInteger(committerTimestamp)
      )
    ) {
      throw new GitError('ParseError', 'Invalid git log metadata');
    }
    commits.push({
      commit: {
        hash: fields[i]!,
        abbrevHash: fields[i + 1]!,
        parents: fields[i + 2]?.split(' ').filter(Boolean) ?? [],
        authorName: fields[i + 3]!,
        authorEmail: fields[i + 4]!,
        authorTimestamp,
        committerName: fields[i + 6]!,
        committerEmail: fields[i + 7]!,
        committerTimestamp,
        subject: fields[i + 9]!,
        body: fields[i + 10]!,
      },
      extras: fields.slice(i + 11, i + width),
    });
  }
  return commits;
}

/**
 * Parse one `%D` value written with `--decorate=full`, such as
 * `grafted, HEAD -> refs/heads/main, tag: refs/tags/v1, refs/remotes/origin/main`.
 *
 * Ref names cannot contain spaces, so `, ` separates entries. Every ref is a full name under
 * `refs/`, which keeps the bare markers `HEAD`, `grafted` and `replaced` unambiguous.
 *
 * @internal
 */
export function parseFullDecorations(value: string): CommitDecoration[] {
  if (value === '') {
    return [];
  }
  const decorations: CommitDecoration[] = [];
  for (const entry of value.split(', ')) {
    if (entry === 'HEAD') {
      decorations.push({ kind: 'head' });
    } else if (entry.startsWith('HEAD -> ')) {
      const target = entry.slice('HEAD -> '.length);
      checkFullRef(target, value);
      decorations.push({ kind: 'head', target }, { kind: 'ref', ref: target });
    } else if (entry === 'grafted' || entry === 'replaced') {
      decorations.push({ kind: entry });
    } else {
      const ref = entry.startsWith('tag: ') ? entry.slice('tag: '.length) : entry;
      checkFullRef(ref, value);
      decorations.push({ kind: 'ref', ref });
    }
  }
  return decorations;
}

function checkFullRef(ref: string, value: string): void {
  if (!ref.startsWith('refs/') || ref.length === 'refs/'.length || ref.includes(' ')) {
    throw new GitError('ParseError', `Invalid git log decoration: ${JSON.stringify(value)}`);
  }
}

// =============================================================================
// git worktree list --porcelain Parser
// =============================================================================

/**
 * Worktree information from git worktree list --porcelain
 */
export type ParsedWorktree = {
  path: string;
  head: string;
  branch?: string;
  locked: boolean;
  lockReason?: string;
  prunable: boolean;
  prunableReason?: string;
};

/**
 * Parse git worktree list --porcelain output
 *
 * Format:
 * worktree /path/to/worktree
 * HEAD <sha>
 * branch refs/heads/main | detached
 * [locked [<reason>]]          (the reason C-quoted when it needs quoting)
 * [prunable <reason>]
 *
 * An entry without a HEAD line (the `bare` entry of a bare repository) is left out; the
 * `includeBare` option of `worktreeList()` keeps it.
 *
 * @param stdout - Raw stdout from `git worktree list --porcelain`
 * @returns Parsed worktrees
 */
export function parseWorktreeList(stdout: string): ParsedWorktree[] {
  return parseWorktreeEntries(stdout).filter(
    (entry): entry is ParsedWorktree => !('bare' in entry),
  );
}

/** The line Git prints after a worktree's path, unless the entry is `bare`. */
const WORKTREE_HEAD_LINE = /^HEAD [0-9a-f]{40}(?:[0-9a-f]{24})?$/;

/**
 * Parse `git worktree list --porcelain` output, keeping the `bare` entry of a bare repository as
 * `{ path, bare: true }`.
 *
 * @internal
 */
export function parseWorktreeEntries(
  stdout: string,
): (ParsedWorktree | { path: string; bare: true })[] {
  const worktrees: (ParsedWorktree | { path: string; bare: true })[] = [];
  const lines = parseLines(stdout, { keepEmpty: true, trim: false });

  let current: (Partial<ParsedWorktree> & { bare?: true }) | null = null;
  // Without -z (Git 2.36 and later only), Git prints the path's bytes as they are, newlines
  // included. Git always follows the path with `HEAD <object name>` or `bare`, so the lines before
  // that one belong to the path.
  let rawPath: string | null = null;
  const finish = (): void => {
    if (rawPath !== null) {
      throw new GitError(
        'ParseError',
        'git worktree list printed a worktree path with no HEAD or bare line after it',
        { stdout },
      );
    }
    if (current?.path && current.bare && !current.head) {
      worktrees.push({ path: current.path, bare: true });
    } else if (current?.path && current.head) {
      worktrees.push({
        path: current.path,
        head: current.head,
        branch: current.branch,
        locked: current.locked ?? false,
        ...(current.lockReason !== undefined ? { lockReason: current.lockReason } : {}),
        prunable: current.prunable ?? false,
        ...(current.prunableReason !== undefined ? { prunableReason: current.prunableReason } : {}),
      });
    }
    current = null;
  };

  for (const line of lines) {
    if (rawPath !== null && current) {
      if (line === 'bare' || WORKTREE_HEAD_LINE.test(line)) {
        // Git 2.25 to 2.98 print the path's bytes as they are; one that is not UTF-8 is quoted here.
        current.path = pathText(rawPath);
        rawPath = null;
      } else {
        rawPath += `\n${line}`;
        continue;
      }
    }
    if (line.startsWith('worktree ')) {
      finish();
      rawPath = line.slice('worktree '.length);
      current = { locked: false, prunable: false };
    } else if (!current) {
      // Nothing outside an entry.
    } else if (line === 'bare') {
      current.bare = true;
    } else if (line.startsWith('HEAD ')) {
      current.head = line.slice('HEAD '.length);
    } else if (line.startsWith('branch ')) {
      current.branch = plainText(line.slice('branch '.length));
    } else if (line === 'locked' || line.startsWith('locked ')) {
      current.locked = true;
      if (line.length > 'locked '.length) {
        // The reason is text the user gave `worktree lock --reason`; Git quotes it like a path.
        current.lockReason = decodeQuotedText(plainText(line.slice('locked '.length)));
      }
    } else if (line === 'prunable' || line.startsWith('prunable ')) {
      current.prunable = true;
      if (line.length > 'prunable '.length) {
        current.prunableReason = plainText(line.slice('prunable '.length));
      }
    } else if (line === '') {
      // Empty line marks end of worktree entry
      finish();
    }
  }

  // Don't forget the last worktree
  finish();

  return worktrees;
}

// =============================================================================
// Error Category Detection (§13.3)
// =============================================================================

import { hasLockConflict } from '../core/lock-conflict.js';
import type { GitErrorCategory } from '../core/types.js';

/**
 * Start of a line on which Git reports a libcurl failure of an HTTP(S) remote: either
 * `fatal: unable to access '<url>': <curl error>` (discovery) or
 * `error: RPC failed; [HTTP <status> ]curl <code> <curl error>` (the pack transfer).
 */
const CURL_ERROR_LINE = String.raw`^(?:fatal: unable to access '[^\n]*?': |error: RPC failed; (?:HTTP \d+ )?curl \d+ )`;

/**
 * Git's line for an HTTP proxy that wants credentials (407). A server's text that Git printed can
 * hold such a line after a carriage return, so the runner checks its lines again with
 * `hasProxyAuthenticationRequired()` before it reads a 407 from them.
 */
export const PROXY_AUTHENTICATION_LINE: RegExp = new RegExp(
  `${CURL_ERROR_LINE}(?:The requested URL returned error: 407\\b|CONNECT tunnel failed, response 407\\b|Received HTTP code 407 from proxy after CONNECT\\b)`,
  'm',
);

/** libcurl errors that mean the server could not be reached or the transfer broke off. */
const CURL_NETWORK_ERRORS: readonly string[] = [
  'Could not resolve (?:host|proxy)',
  'Failed to connect to ',
  "Couldn't connect to server",
  'Connection (?:was )?(?:timed out|refused|reset)',
  '(?:Operation|Resolving) timed out',
  'Operation too slow',
  'Empty reply from server',
  'transfer closed with ',
  // curl 8.6 and later: a reply cut off before its Content-Length was read.
  'end of response with .* bytes missing',
  '(?:Recv|Send) failure',
  // TLS connections closed or reset by the peer: OpenSSL / LibreSSL (`SSL_ERROR_SYSCALL`,
  // OpenSSL 3 `unexpected eof while reading`), GnuTLS and Windows Schannel.
  'SSL_ERROR_SYSCALL',
  'unexpected eof while reading',
  'TLS connection was non-properly terminated',
  'GnuTLS recv error \\(-(?:9|54)\\)',
  'Error in the (?:pull|push) function',
  'schannel: (?:failed to receive handshake|server closed abruptly)',
  'schannel: failed to (?:read data from server|send initial handshake data)',
  // HTTP/2 streams that the server closed or reset.
  'HTTP/2 stream \\d+ (?:was not closed cleanly|reset by|was closed cleanly, but before getting all response)',
  'Error in the HTTP2 framing layer',
  // Server overload or timeouts: 408 Request Timeout, 429 Too Many Requests and 502/503/504.
  'The requested URL returned error: (?:408|429|50[234])\\b',
];

/**
 * Error detection patterns for category classification (§13.3)
 */
const MISSING_REPOSITORY_START = "fatal: '";
const MISSING_REPOSITORY_END = "' does not appear to be a git repository";

/** Next `fatal: '` at the start of a line, at or after `from`. */
function nextMissingRepositoryStart(stderr: string, from: number): number {
  if (from === 0 && stderr.startsWith(MISSING_REPOSITORY_START)) {
    return 0;
  }
  const index = stderr.indexOf(`\n${MISSING_REPOSITORY_START}`, Math.max(from - 1, 0));
  return index === -1 ? -1 : index + 1;
}

/**
 * Whether stderr holds Git's `fatal: '<path>' does not appear to be a git repository` line. The
 * quoted path can span lines, as Git prints it unchanged, so the message ends a line that a
 * `fatal: '` line start precedes. Both are searched in one forward pass, in linear time.
 */
function hasMissingRepositoryMessage(stderr: string): boolean {
  let start = -1;
  let nextStart = nextMissingRepositoryStart(stderr, 0);
  let end = stderr.indexOf(MISSING_REPOSITORY_END);
  while (end !== -1) {
    while (nextStart !== -1 && nextStart <= end) {
      start = nextStart;
      nextStart = nextMissingRepositoryStart(stderr, nextStart + 1);
    }
    const after = end + MISSING_REPOSITORY_END.length;
    const endsLine =
      after === stderr.length ||
      stderr[after] === '\n' ||
      (stderr[after] === '\r' && (after + 1 === stderr.length || stderr[after + 1] === '\n'));
    if (start !== -1 && start + MISSING_REPOSITORY_START.length - 1 <= end && endsLine) {
      return true;
    }
    end = stderr.indexOf(MISSING_REPOSITORY_END, end + 1);
  }
  return false;
}

/** A full object ID: SHA-1 (40 hex digits) or SHA-256 (64). */
const OBJECT_ID = '[0-9a-f]{40}(?:[0-9a-f]{24})?';

/** Go's wordings, in git-lfs's output, for a connection that failed or broke off. */
/**
 * The prefixes git-lfs puts before the error of a lock request: `Locking <path> failed: `
 * (`Lock failed: ` in git-lfs 2), `unable to get lock ID: ` (`id` in git-lfs 2) and `Unable to
 * unlock <id>: ` (commands/command_lock.go, command_unlock.go, locking/locks.go).
 */
const LFS_LOCK_PREFIX =
  'Locking .+ failed: |Lock failed: |unable to get lock (?:ID|id): |Unable to unlock .+: ';
const LFS_NETWORK_ERRORS: readonly string[] = [
  'dial tcp ',
  'connection refused',
  'connection reset by peer',
  'broken pipe',
  'i/o timeout',
  'no such host',
  'unexpected EOF',
  ': EOF$',
  'use of closed network connection',
  'forcibly closed by the remote host',
  'established connection was aborted',
  'actively refused it',
  'TLS handshake timeout',
  'Client\\.Timeout exceeded',
  'connection timed out',
  'could not resolve hostname',
];

const ERROR_PATTERNS: Array<{
  pattern: { test(stderr: string): boolean };
  category: GitErrorCategory;
}> = [
  // Auth errors
  { pattern: /fatal:\s*Authentication failed/i, category: 'auth' },
  // Git's own prompt failure, on a line of its own: `fatal: could not read Username for
  // '<url>': <reason>`. It need not be the last line (a submodule clone adds lines after it). The
  // URL may hold an apostrophe (with credential.useHttpPath); the reason (an OS error or
  // "terminal prompts disabled") holds none, so those words inside a quoted path that goes on
  // after them on the same line do not match. A quoted path whose line break comes right after
  // such a fake reason cannot be told apart.
  {
    pattern: /^fatal: could not read (?:Username|Password) for '.*': [^'\n]*$/m,
    category: 'auth',
  },
  // The same refusal when Git may not ask at all (`credential.interactive` false or `never`,
  // Git 2.47 and later) and no credential helper had an answer.
  { pattern: /^fatal: unable to get password from user\r?$/m, category: 'auth' },
  { pattern: /Permission denied \(publickey\)/i, category: 'auth' },
  // PuTTY's plink when the server accepts none of the keys or methods it offered.
  { pattern: /^FATAL ERROR: No supported authentication methods available/m, category: 'auth' },
  // plink in batch mode cannot ask for a password or a key's passphrase.
  { pattern: /^FATAL ERROR: Cannot answer interactive prompts in batch mode/m, category: 'auth' },
  { pattern: /HTTP\s+401/i, category: 'auth' },
  // git-lfs: a 401 or 403 from the LFS server without a message of its own (lfshttp/errors.go
  // defaultErrors, `Authorization error: <url>` before `Check that you have proper access to the
  // repository`, after the lock commands' own prefix too: `Locking <path> failed: `,
  // `Unable to unlock <id>: `), and a 401 or 403 for one object of a batch response, whose message
  // is the server's (`[<oid>] <message>: [403] <message>`).
  {
    pattern: new RegExp(
      `^(?:${LFS_SMUDGE_PREFIX}|${LFS_LOCK_PREFIX})?(?:(?:batch (?:request|response): )?(?:LFS: )?Authorization error: |\\[[0-9a-f]{64}\\] .*: \\[40[13]\\] )`,
      'm',
    ),
    category: 'auth',
  },
  // The lock verification before a push (lfs.locksverify) that the server refused with 401 or
  // 403: `error: Authentication error: Authentication required: ...` (`ERROR: ` in git-lfs 2,
  // commands/lockverifier.go).
  { pattern: /^(?:error|ERROR): Authentication error: /m, category: 'auth' },
  // An HTTP(S) remote that refuses the request (wrong or missing permission for the credentials).
  {
    pattern: new RegExp(`${CURL_ERROR_LINE}The requested URL returned error: 403\\b`, 'm'),
    category: 'auth',
  },
  // An HTTP proxy that wants credentials (407): the answer to a request for an http:// URL, or to
  // CONNECT for https:// (curl 7.87 and later; `Received HTTP code 407 from proxy after CONNECT`
  // before). Git asks a credential helper for the proxy only when `http.proxy` names a user.
  {
    pattern: PROXY_AUTHENTICATION_LINE,
    category: 'auth',
  },
  // ssh servers that refuse the key or user: GitHub (a key that may not push or read the repository,
  // or a read-only deploy key), GitLab (gitlab-shell prints the refusal on `remote: ` lines; the
  // Ruby gitlab-shell of older releases printed it after a `GitLab: ` prefix instead) and Bitbucket
  // Cloud (with or without its older `conq: ` prefix).
  { pattern: /^ERROR: Permission to .* denied to /m, category: 'auth' },
  {
    pattern: /^ERROR: The key you are authenticating with has been marked as read only\./m,
    category: 'auth',
  },
  {
    pattern:
      /^(?:remote: )?(?:GitLab: |ERROR: )?You are not allowed to (?:push|download|upload) code(?: (?:to|from|for) this project)?\./m,
    category: 'auth',
  },
  {
    pattern:
      /^(?:remote: )?(?:GitLab: |ERROR: )?This deploy key does not have write access to this project\./m,
    category: 'auth',
  },
  { pattern: /^(?:conq: )?repository access denied\./m, category: 'auth' },

  // A missing repository is not a network failure: Git prints "Could not read from remote
  // repository" after it too, but retrying cannot help. Git's own message covers a local path, a
  // `file://` URL and an unknown remote name; ssh servers print their own (GitHub, GitLab,
  // Bitbucket, Azure DevOps).
  // The quoted path can span lines, as Git prints it unchanged.
  { pattern: { test: hasMissingRepositoryMessage }, category: 'unknown' },
  { pattern: /^ERROR: Repository not found\./m, category: 'unknown' },
  {
    pattern:
      /^(?:remote: )?(?:GitLab: |ERROR: )?The project you were looking for could not be found/m,
    category: 'unknown',
  },
  {
    pattern:
      /^(?:remote: )?(?:GitLab: |ERROR: )?A repository for this project does not exist yet\./m,
    category: 'unknown',
  },
  // GitLab refuses every push to an archived project, whoever pushes.
  {
    pattern: /^(?:remote: )?(?:GitLab: |ERROR: )?You can't push code to an archived project\./m,
    category: 'unknown',
  },
  { pattern: /^conq: repository does not exist\./m, category: 'unknown' },
  // OpenSSH refuses a server whose host key it cannot verify: unknown with no terminal to ask (the
  // default `StrictHostKeyChecking=ask`, `BatchMode` or `yes`) or changed. Someone has to check and
  // record the key, so retrying cannot help, and new credentials cannot either.
  { pattern: /^Host key verification failed\.\r?$/m, category: 'unknown' },
  // PuTTY's plink in batch mode (`-batch`, which Git needs) refuses an unknown or changed host
  // key, a weak cached host key or weak cryptography: `FATAL ERROR: Cannot confirm a ... in batch
  // mode`, after `Connection abandoned.`, which also covers a release that words the last line
  // differently.
  { pattern: /^FATAL ERROR: Cannot confirm a .* in batch mode\r?$/m, category: 'unknown' },
  { pattern: /^Connection abandoned\.\r?$/m, category: 'unknown' },
  // An ssh configuration that cannot work: a ControlPath socket name over the system's limit
  // (104 bytes on macOS).
  { pattern: /^ControlPath too long /m, category: 'unknown' },
  // Bitbucket Cloud, Bitbucket Data Center and Azure DevOps, which do not say whether the
  // repository is missing or hidden from the user.
  {
    pattern: /^The requested repository either does not exist or you do not have access\./m,
    category: 'unknown',
  },
  {
    pattern:
      /^The requested repository does not exist, or you do not have permission to access it\./m,
    category: 'unknown',
  },
  {
    pattern: /^(?:remote: )?TF401019: The Git repository with name or identifier /m,
    category: 'unknown',
  },

  // Network errors. The curl errors count only on the lines where Git reports a curl failure
  // (anywhere after the prefix, as TLS backends prepend their own name), so that hook output or
  // `remote:` lines that mention a connection do not.
  {
    pattern: new RegExp(`${CURL_ERROR_LINE}.*(?:${CURL_NETWORK_ERRORS.join('|')})`, 'm'),
    category: 'network',
  },
  // Any other HTTP status a smart HTTP server answered with (404, 413, 500, ...): a push prints
  // the sideband disconnect line below after it, which must not make it a network error.
  { pattern: /^error: RPC failed; HTTP \d+ curl 22 /m, category: 'unknown' },
  // git:// remotes: "fatal: unable to connect to <host>:" followed by the errno line.
  { pattern: /^fatal: unable to connect to /m, category: 'network' },
  // An ssh connection that breaks off after Git started talking to the server: Git does not print
  // "Could not read from remote repository" then. OpenSSH reports the server closing the
  // connection, a failed read or write, or the server not answering its keepalives
  // (ServerAliveInterval), and PuTTY's plink the server closing it; `packet_write_wait:` is the
  // OpenSSH 7 form of a failed write. Git 2.30 and later report the stream ending inside a
  // sideband packet.
  { pattern: /^Connection to .* closed by remote host\.\r?$/m, category: 'network' },
  {
    pattern: /^FATAL ERROR: Remote side unexpectedly closed network connection/m,
    category: 'network',
  },
  { pattern: /^Read from remote host .*: /m, category: 'network' },
  { pattern: /^Timeout, server .* not responding\.\r?$/m, category: 'network' },
  { pattern: /^(?:client_loop: send disconnect|packet_write_wait): /m, category: 'network' },
  {
    pattern:
      /^(?:fetch-pack|send-pack|archive): unexpected disconnect while reading sideband packet$/m,
    category: 'network',
  },
  // git-lfs: a server out of space, a downloaded object whose content does not match its ID and
  // an object the server does not have (core/lfs-permanent.ts, where `isRetryable()` reads them
  // too). Checked before git-lfs's network errors, which another object of the same transfer can
  // print beside them.
  ...LFS_STORAGE_FULL.map((pattern) => ({ pattern, category: 'lfs' as const })),
  { pattern: LFS_CONTENT_MISMATCH, category: 'lfs' },
  { pattern: LFS_OBJECT_MISSING, category: 'lfs' },
  // git-lfs reports a transfer that broke off, or a server it cannot reach, with Go's network
  // errors on its own lines: `LFS: Put "<url>": write tcp ...: connection reset by peer`,
  // `cannot write data to temporary file "<path>": LFS: unexpected EOF` (`tempfile` before
  // git-lfs 3.1) and `batch response: Post "<url>": dial tcp ...: connect: connection refused`.
  // Windows words a reset or abort in its own way. The smudge filter of a clone or checkout
  // puts the same error after its own prefix on one line (LFS_SMUDGE_PREFIX).
  {
    pattern: new RegExp(
      `^(?:${LFS_SMUDGE_PREFIX})?(?:LFS: |batch (?:request|response): |` +
        `cannot write data to temp(?:orary )?file |${LFS_LOCK_PREFIX}).*(?:${LFS_NETWORK_ERRORS.join('|')})`,
      'im',
    ),
    category: 'network',
  },
  // git-lfs's lock and unlock commands put the same errors after their own prefix (LFS_LOCK_PREFIX).
  // ssh remotes print their own error, then "Could not read from remote repository" below.
  { pattern: /fatal:\s*Could not read from remote repository/i, category: 'network' },

  // Conflict errors
  { pattern: /CONFLICT \(content\)/i, category: 'conflict' },
  { pattern: /Automatic merge failed/i, category: 'conflict' },
  { pattern: /error:\s*you need to resolve your current index first/i, category: 'conflict' },
  // A step refused because the index still holds unmerged paths (advice.c), such as `continue`
  // before every conflict is resolved; see GitError.isUnresolvedConflict().
  {
    pattern:
      /^(?:error: (?:(?:Committing|Merging|Pulling|Cherry-picking|Reverting|Rebasing) is|It is) not possible (?:to \S+ )?because you have unmerged files\.|fatal: Exiting because of an unresolved conflict\.)\r?$/m,
    category: 'conflict',
  },

  // LFS errors
  { pattern: /LFS:.*507 Insufficient Storage/i, category: 'lfs' },
  // git-lfs's wording for a 5xx answer (`Fatal error: <reason>`, errors.NewFatalError, which
  // `batch response: `, the lock prefix or nothing precedes) and a 429 (`Rate limit exceeded:
  // <url>`). lock and unlock print the cause without `Fatal error: `, so the default messages of
  // a 5xx, 429 or 509 answer without a message of its own (lfshttp/errors.go defaultError) are
  // matched as well: `Server error: <url>`, `Server error <url> from HTTP 503`, ...
  {
    pattern: new RegExp(
      `^(?:batch (?:request|response): |${LFS_LOCK_PREFIX})?(?:LFS: )?(?:Fatal error: |` +
        'Rate limit exceeded: |Server error(?:: | \\S+ from HTTP 5\\d\\d)|Not Implemented: |' +
        'Insufficient server storage: |Bandwidth limit exceeded: )',
      'm',
    ),
    category: 'lfs',
  },
  // The default message of a 404 answer (no locks API, a wrong URL), alone or after the lock
  // prefix: the same for every lock command, and not the lock server's refusal.
  {
    pattern: new RegExp(`^(?:${LFS_LOCK_PREFIX})(?:LFS: )?Repository or object not found: `, 'm'),
    category: 'lfs',
  },
  // A 5xx or 429 answer for one object of a batch (`[<oid>] <message>: [503] <message>`).
  {
    pattern: new RegExp(
      `^(?:${LFS_SMUDGE_PREFIX})?\\[[0-9a-f]{64}\\] .*: \\[(?:5\\d\\d|429)\\] `,
      'm',
    ),
    category: 'lfs',
  },
  { pattern: /batch response:.*error/i, category: 'lfs' },
  { pattern: /smudge filter lfs failed/i, category: 'lfs' },

  // Permission errors, which include file locks: a lock file that already exists
  // (GitError.isLockConflict), whatever the command and release put before it on Git's own
  // `fatal:` / `error:` line (`fatal: cannot lock ref ...` from branch and commit, `error: could
  // not delete reference <ref>: cannot lock ref ...` from newer `branch -d`), and Git's own
  // `error: cannot lock ref` lines. A `remote: error: cannot lock ref` line is the remote's, which
  // the remote's configuration may color, and does not count (as for isLockConflict); nor do the
  // other `remote:` lines below. Hook output that prints such a line itself cannot be told apart.
  { pattern: { test: hasLockConflict }, category: 'permission' },
  { pattern: /^error: cannot lock ref /m, category: 'permission' },
  {
    pattern: /^(?:error|fatal): .*[Uu]nable to create .*Permission denied/m,
    category: 'permission',
  },
  {
    pattern: /^error: could not lock (?:config file .*|'.*'): Permission denied\r?$/m,
    category: 'permission',
  },
  { pattern: /^(?:error|fatal): .*unable to unlink .*Permission denied/m, category: 'permission' },

  // Corruption errors
  { pattern: /fatal:\s*bad object/i, category: 'corruption' },
  { pattern: /fatal:\s*loose object.*is corrupt/i, category: 'corruption' },
  // A pack the server sent as it is stored, with a damaged object in it.
  { pattern: /^fatal: pack has bad object at offset \d+: /m, category: 'corruption' },
  { pattern: /error:\s*object file.*is empty/i, category: 'corruption' },
  // A damaged loose object: Git names it in an `error:` line and may end with a message of the
  // command that does not say why (`fatal: not a valid branch point: '<oid>'`, `fatal: Could not
  // parse object '<oid>'.`). `unable to unpack <oid> header` before Git 2.38, `header for <oid>
  // too long, exceeds 32 bytes` since.
  {
    pattern: new RegExp(
      `^error: (?:unable to unpack ${OBJECT_ID} header|header for ${OBJECT_ID} too long, exceeds \\d+ bytes)\r?$`,
      'm',
    ),
    category: 'corruption',
  },
  // An object that a tree, commit or ref of the repository names but that is not there:
  // `fatal: unable to read <oid>` (show, diff), `error: unable to read sha1 file of <path> (<oid>)`
  // (reset, checkout), `fatal: missing blob object '<oid>'` (rev-list --objects) and git fsck's
  // `error: <ref>: invalid sha1 pointer <oid>`. A full object ID that was passed in and does not
  // exist gives `fatal: bad object <oid>` and the like instead, which an object that a ref names
  // but that is gone gives too (see the `bad object` pattern above).
  {
    pattern: new RegExp(
      `^(?:fatal: unable to read ${OBJECT_ID}|error: unable to read sha1 file of .* \\(${OBJECT_ID}\\)|fatal: missing (?:blob|tree|commit|tag) object '${OBJECT_ID}'|error: .*: invalid sha1 pointer ${OBJECT_ID})\r?$`,
      'm',
    ),
    category: 'corruption',
  },
];

/**
 * The bare error of the unlock request that `git lfs unlock <path>` prints after its lock search
 * succeeded (commands/command_unlock.go): `Post "<url>/locks/<id>/unlock": dial tcp ...` (without
 * the quotes from git-lfs built with Go 1.13 or earlier). It has
 * no prefix of git-lfs's own, so the runner applies it only when the command is `lfs unlock`.
 */
export const LFS_UNLOCK_REQUEST_NETWORK: RegExp = new RegExp(
  `^Post "?[^"\\s]*/locks/[^"\\s]*/unlock"?: .*(?:${LFS_NETWORK_ERRORS.join('|')})`,
  'im',
);

/**
 * Detect error category from stderr content (§13.3)
 *
 * @param stderr - stderr content from git command
 * @returns Detected error category
 */
export function detectErrorCategory(stderr: string): GitErrorCategory {
  for (const { pattern, category } of ERROR_PATTERNS) {
    if (pattern.test(stderr)) {
      return category;
    }
  }
  return 'unknown';
}
