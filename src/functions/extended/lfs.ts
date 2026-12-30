import { checkedLfsObjectIds, checkedOperand, checkedRevision } from '../../core/operands.js';
import type {
  LfsPreDownloadOpts,
  LfsPreDownloadResult,
  LfsPreUploadOpts,
  LfsPreUploadResult,
  WorktreeRepo,
} from '../../core/repo.js';
import { type ExecOpts, GitArgumentError } from '../../core/types.js';
import { runWithConcurrency } from '../../internal/concurrency.js';
import { lfsLsFilesDebug } from '../../internal/lfs-debug-listing.js';
import {
  type LfsRefObject,
  lfsIncludePattern,
  lfsRejectedJsonFlag,
  parseLfsRefObjectsDebug,
  parseLfsRefObjectsJson,
} from '../../internal/lfs-output.js';
import { repoStateOf } from '../../internal/repo-state.js';
import { parseLfsStderrProgress, parseLines } from '../../parsers/index.js';

/**
 * Bytes moved by one `git lfs push` / `git lfs fetch`, read from the last progress line it
 * printed for that direction (`GIT_LFS_FORCE_PROGRESS=1`). Git LFS prints the meter to stdout,
 * rounds the figure to one decimal place in the displayed unit ("1.2 MB", "124 MB"), and reports
 * 0 when nothing was transferred.
 */
function lfsTransferredBytes(output: string, direction: 'upload' | 'download'): number {
  let bytes = 0;
  for (const line of output.split(/[\r\n]/)) {
    const info = parseLfsStderrProgress(line.trim());
    if (info?.direction === direction) {
      bytes = info.bytesSoFar;
    }
  }
  return bytes;
}

/**
 * Number of leading batches run alone before widening to full concurrency.
 *
 * When every batch would fail for the same reason (unreachable remote,
 * missing local objects), the failure is discovered with a single round-trip
 * instead of `concurrency` parallel ones.
 */
const PRE_UPLOAD_WARMUP_BATCH_COUNT = 1;

/**
 * Default number of `git lfs push` batches run concurrently.
 *
 * Each batch pays its fixed cost before any bytes are transferred; running
 * batches concurrently overlaps that cost with other batches' transfers.
 */
const PRE_UPLOAD_DEFAULT_CONCURRENCY = 4;

/**
 * Upper bound on the characters a pattern takes on a Windows command line. libuv quotes an
 * argument that holds a space or a quote, escapes each `"` as `\"`, and doubles backslashes before
 * a quote, so counting every `"` and `\` twice covers the escaping (the surrounding quotes fit
 * in the headroom left by `PRE_DOWNLOAD_MAX_INCLUDE_LENGTH`).
 */
function quotedLength(pattern: string): number {
  return pattern.length + (pattern.match(/["\\]/g)?.length ?? 0);
}

/**
 * Longest `--include` value of one `git lfs fetch` in `lfsPreDownloadEx()`, in characters
 * once quoted for a Windows command line (see `quotedLength`).
 * It leaves room for the rest of the command line under the Windows limit of 32,767 characters.
 * A requested object whose path alone is longer throws `GitArgumentError` before any fetch.
 */
const PRE_DOWNLOAD_MAX_INCLUDE_LENGTH = 24_000;

/**
 * Default number of OIDs per `git lfs push --object-id` invocation.
 *
 * Each batch becomes a single spawned process, so the batch size is bounded
 * by the OS command-line length limit. Git is spawned directly without a
 * shell, so the binding limit is the Windows CreateProcess limit of 32,767
 * characters; 200 OIDs at 65 characters each plus the command prefix use
 * roughly 40% of it. Larger batches directly reduce the number of times the
 * per-invocation fixed cost (process spawn, credential lookup, LFS batch API
 * round-trip) is paid.
 */
const PRE_UPLOAD_DEFAULT_BATCH_SIZE = 200;

/**
 * Pre-upload LFS objects before refs push (§10.3)
 *
 * Enables 2-phase commit pattern for improved reliability with large files.
 * Objects are uploaded in batches to handle Windows command line limits.
 *
 * @example
 * ```typescript
 * // Phase 1: Upload LFS objects first
 * await lfs.lfsPreUploadEx(repo, { onProgress: handleProgress });
 *
 * // Phase 2: Create commit
 * await git.commit(repo, { message: 'Add large files' });
 *
 * // Phase 3: Push refs (LFS already uploaded, so this is fast)
 * await git.push(repo);
 * ```
 */
export async function lfsPreUploadEx(
  repo: WorktreeRepo,
  opts?: LfsPreUploadOpts & ExecOpts,
): Promise<LfsPreUploadResult> {
  const state = repoStateOf(repo, 'worktree');
  const { context } = state;
  const runner = state.runner.forCall(opts?.env);

  const remote = checkedOperand('lfsPreUploadEx', 'remote', opts?.remote ?? 'origin');
  const batchSize = opts?.batchSize ?? PRE_UPLOAD_DEFAULT_BATCH_SIZE;
  const concurrency = opts?.concurrency ?? PRE_UPLOAD_DEFAULT_CONCURRENCY;
  if (!Number.isInteger(batchSize) || batchSize < 1) {
    throw new RangeError(`batchSize must be a positive integer, got: ${batchSize}`);
  }
  if (!Number.isInteger(concurrency) || concurrency < 1) {
    throw new RangeError(`concurrency must be a positive integer, got: ${concurrency}`);
  }
  const requested =
    opts?.oids && opts.oids.length > 0
      ? checkedLfsObjectIds('lfsPreUploadEx', 'oids', opts.oids)
      : undefined;
  // The options are refused the same way whether or not Git LFS is enabled.
  if (state.lfsMode === 'disabled') {
    return { uploadedCount: 0, uploadedBytes: 0, skippedCount: 0 };
  }

  // Get OIDs to upload
  let oids: string[];
  if (requested !== undefined) {
    oids = requested;
  } else {
    // Get all LFS objects that need to be pushed
    const lsFilesResult = await runner.run(context, ['lfs', 'ls-files', '--all', '--long'], {
      signal: opts?.signal,
    });

    if (lsFilesResult.exitCode !== 0) {
      return { uploadedCount: 0, uploadedBytes: 0, skippedCount: 0 };
    }

    // Parse OIDs from ls-files output (format: <oid> [-|*] <path>)
    oids = [];
    for (const line of parseLines(lsFilesResult.stdout)) {
      const match = line.match(/^([a-f0-9]{64})\s+[-*]\s+/);
      const oid = match?.[1];
      if (oid !== undefined) {
        oids.push(oid);
      }
    }
  }

  if (oids.length === 0) {
    return { uploadedCount: 0, uploadedBytes: 0, skippedCount: 0 };
  }

  // Split into batches; each batch is one `git lfs push` invocation
  const batches: string[][] = [];
  for (let i = 0; i < oids.length; i += batchSize) {
    batches.push(oids.slice(i, i + batchSize));
  }

  let uploadedCount = 0;
  let uploadedBytes = 0;
  let skippedCount = 0;
  let attemptedCount = 0;

  // Identity sentinel: thrown by a failed batch so the scheduler stops
  // starting new batches; converted back to counts below, never surfaced.
  const batchFailedStop = new Error('lfs pre-upload batch failed');

  const pushBatch = async (batch: string[]): Promise<void> => {
    const args = ['lfs', 'push', remote, '--object-id', ...batch];

    const result = await runner.run(context, args, {
      signal: opts?.signal,
      onProgress: opts?.onProgress,
      onLfsProgress: opts?.onLfsProgress,
      // The byte count is read from the progress meter, which Git LFS prints only to a terminal.
      env: { GIT_LFS_FORCE_PROGRESS: '1' },
    });

    attemptedCount += batch.length;

    if (result.exitCode === 0 && !result.aborted) {
      // Parse upload stats from output if available
      uploadedCount += batch.length;

      uploadedBytes += lfsTransferredBytes(`${result.stdout}\n${result.stderr}`, 'upload');
    } else {
      skippedCount += batch.length;
      throw batchFailedStop;
    }
  };

  try {
    await runWithConcurrency(batches, pushBatch, {
      concurrency,
      warmupCount: PRE_UPLOAD_WARMUP_BATCH_COUNT,
    });
  } catch (error) {
    if (error !== batchFailedStop) {
      throw error;
    }
    // Batches that were never started count as skipped, keeping
    // uploadedCount + skippedCount equal to the number of OIDs.
    skippedCount += oids.length - attemptedCount;
  }

  return { uploadedCount, uploadedBytes, skippedCount };
}

/**
 * Pre-download LFS objects before checkout (§10.3)
 *
 * Enables controlled download of large files before checkout.
 * Useful when you need to verify available space or report progress separately.
 */
export async function lfsPreDownloadEx(
  repo: WorktreeRepo,
  opts?: LfsPreDownloadOpts & ExecOpts,
): Promise<LfsPreDownloadResult> {
  const state = repoStateOf(repo, 'worktree');
  const { context } = state;
  const runner = state.runner.forCall(opts?.env);
  const none = { downloadedCount: 0, downloadedBytes: 0, skippedCount: 0 };
  // Arguments are checked before anything else, whatever the LFS mode or the oids list.
  const remote = checkedOperand('lfsPreDownloadEx', 'remote', opts?.remote ?? 'origin');
  const batchSize = opts?.batchSize ?? 50;
  if (!Number.isInteger(batchSize) || batchSize < 1) {
    throw new RangeError(`batchSize must be a positive integer, got: ${batchSize}`);
  }
  const requested = opts?.oids === undefined ? undefined : [...new Set(opts.oids)];
  if (opts?.ref === undefined && requested !== undefined) {
    throw new GitArgumentError(
      'lfsPreDownloadEx: oids needs ref; git lfs fetch selects objects by ref and path, not by object ID',
    );
  }
  const refName =
    opts?.ref === undefined ? undefined : checkedRevision('lfsPreDownloadEx', 'ref', opts.ref);
  if (state.lfsMode === 'disabled' || refName === undefined || requested?.length === 0) {
    return none;
  }
  // Pin the ref to one commit, so that the listing before, the fetch and the listing after
  // see the same tree even if the ref moves meanwhile.
  const ref = (
    await runner.runOrThrow(context, ['rev-parse', '--verify', `${refName}^{commit}`], {
      signal: opts?.signal,
    })
  ).stdout.trim();

  const listObjects = async (): Promise<Map<string, LfsRefObject>> => {
    const args = ['lfs', 'ls-files', '--json', ref];
    const json = await runner.run(context, args, { signal: opts?.signal });
    let listed: LfsRefObject[];
    if (lfsRejectedJsonFlag(json)) {
      // Git LFS before 3.2 has no --json; its --debug listing carries the same fields.
      const stdout = await lfsLsFilesDebug(
        runner,
        context,
        ['--debug', ref],
        { ref },
        opts?.signal,
      );
      listed = parseLfsRefObjectsDebug(stdout);
    } else {
      runner.checkResult(context, args, json);
      listed = parseLfsRefObjectsJson(json.stdout);
    }
    const objects = new Map<string, LfsRefObject>();
    for (const object of listed) {
      // One object can sit at several paths; prefer one without a comma (see lfsIncludePattern).
      const known = objects.get(object.oid);
      if (known === undefined || (known.path.includes(',') && !object.path.includes(','))) {
        objects.set(object.oid, object);
      }
    }
    return objects;
  };

  const before = await listObjects();
  const wanted = requested ?? [...before.keys()];
  const missing = wanted.filter((oid) => before.get(oid)?.downloaded === false);
  if (missing.length === 0) {
    return { ...none, skippedCount: wanted.length };
  }

  // An empty --include / --exclude clears lfs.fetchinclude / lfs.fetchexclude, which would
  // otherwise leave requested objects out while git lfs fetch still succeeds, and
  // lfs.fetchrecentalways=false keeps git lfs fetch from also fetching recent refs, whose
  // objects were not requested and whose failure would fail the call.
  const fetchCommand = ['-c', 'lfs.fetchrecentalways=false', 'lfs', 'fetch'];
  const fetchArgs: string[][] = [];
  if (requested === undefined) {
    fetchArgs.push([...fetchCommand, '--include=', '--exclude=', remote, ref]);
  } else {
    // Batches are bounded by object count and by length: unlike object IDs, paths have no
    // fixed size, and the Windows command line is limited to 32,767 characters.
    let patterns: string[] = [];
    let length = 0;
    const flush = (): void => {
      if (patterns.length > 0) {
        fetchArgs.push([
          ...fetchCommand,
          `--include=${patterns.join(',')}`,
          '--exclude=',
          remote,
          ref,
        ]);
        patterns = [];
        length = 0;
      }
    };
    for (const oid of missing) {
      const pattern = lfsIncludePattern(before.get(oid)?.path ?? '');
      const size = quotedLength(pattern);
      if (size > PRE_DOWNLOAD_MAX_INCLUDE_LENGTH) {
        throw new GitArgumentError(
          `lfsPreDownloadEx: the path of object ${oid} is too long for a git lfs fetch command line (${size} characters in --include once quoted)`,
        );
      }
      if (
        patterns.length >= batchSize ||
        (patterns.length > 0 && length + size + 1 > PRE_DOWNLOAD_MAX_INCLUDE_LENGTH)
      ) {
        flush();
      }
      patterns.push(pattern);
      length += size + 1;
    }
    flush();
  }

  for (const args of fetchArgs) {
    // A failed fetch (unknown remote, unreachable LFS server) throws, so that it is not
    // mistaken for objects that were already local.
    await runner.runOrThrow(context, args, {
      signal: opts?.signal,
      onProgress: opts?.onProgress,
      onLfsProgress: opts?.onLfsProgress,
    });
  }

  const after = await listObjects();
  let downloadedCount = 0;
  let downloadedBytes = 0;
  for (const oid of missing) {
    const object = after.get(oid);
    if (object?.downloaded) {
      downloadedCount += 1;
      downloadedBytes += object.size;
    }
  }
  return { downloadedCount, downloadedBytes, skippedCount: wanted.length - downloadedCount };
}

/**
 * The old name of {@link lfsPreUploadEx}.
 *
 * @deprecated Use `lfsPreUploadEx`: it runs more than one command, so it carries the `Ex` name of
 * the extended functions. This name will be removed in a later release.
 */
export const lfsPreUpload: typeof lfsPreUploadEx = lfsPreUploadEx;

/**
 * The old name of {@link lfsPreDownloadEx}.
 *
 * @deprecated Use `lfsPreDownloadEx`: it runs more than one command, so it carries the `Ex` name
 * of the extended functions. This name will be removed in a later release.
 */
export const lfsPreDownload: typeof lfsPreDownloadEx = lfsPreDownloadEx;
