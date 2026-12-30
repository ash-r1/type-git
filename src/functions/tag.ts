import {
  checkedNewTagName,
  checkedOperand,
  checkedOptionValue,
  checkedRefSortKey,
  checkedRevision,
  checkedTagName,
} from '../core/operands.js';
import { validateOptions } from '../core/option-rules.js';
import type { Repo, TagCreateOpts, TagInfo, TagListOpts, TagObjectType } from '../core/repo.js';
import type { ExecOpts } from '../core/types.js';
import { repoStateOf } from '../internal/repo-state.js';
import { outputLines, parseLines } from '../parsers/index.js';

/**
 * List tags
 *
 * Wraps: `git tag --list`
 */
export async function tagList(repo: Repo, opts?: TagListOpts & ExecOpts): Promise<string[]> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  // --no-column: column.tag or column.ui would join the names into rows.
  const args = ['tag', '--list', '--no-column'];

  // Existing options
  if (opts?.sort !== undefined) {
    args.push(
      `--sort=${checkedRefSortKey('tagList', checkedOptionValue('tagList', 'sort', opts.sort))}`,
    );
  }

  // New options
  if (opts?.lines !== undefined) {
    args.push(`-n${opts.lines}`);
  }

  if (opts?.contains !== undefined) {
    args.push(`--contains=${checkedOptionValue('tagList', 'contains', opts.contains)}`);
  }

  if (opts?.noContains !== undefined) {
    args.push(`--no-contains=${checkedOptionValue('tagList', 'noContains', opts.noContains)}`);
  }

  if (opts?.merged !== undefined) {
    args.push(`--merged=${checkedOptionValue('tagList', 'merged', opts.merged)}`);
  }

  if (opts?.noMerged !== undefined) {
    args.push(`--no-merged=${checkedOptionValue('tagList', 'noMerged', opts.noMerged)}`);
  }

  if (opts?.pointsAt !== undefined) {
    args.push(`--points-at=${checkedOptionValue('tagList', 'pointsAt', opts.pointsAt)}`);
  }

  if (opts?.ignoreCase) {
    args.push('--ignore-case');
  }

  // An empty pattern is forwarded: `git tag -l ''` lists no tags.
  if (opts?.pattern !== undefined) {
    args.push(checkedOperand('tagList', 'pattern', opts.pattern));
  }

  const result = await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });

  // With `lines` above 0, Git pads each name to a column and indents message lines: trim those.
  // Plain names (also `-n0`) are not trimmed: a tag name may begin or end in Unicode whitespace.
  return (opts?.lines ?? 0) > 0 ? parseLines(result.stdout) : outputLines(result.stdout);
}

/**
 * Create a tag
 *
 * Wraps: `git tag <name>`
 */
export async function tagCreate(
  repo: Repo,
  name: string,
  opts?: TagCreateOpts & ExecOpts,
): Promise<void> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  validateOptions('tagCreate', opts);
  const args = ['tag'];

  // Existing options
  if (opts?.sign) {
    args.push('-s');
  }

  if (opts?.message !== undefined) {
    // If signing with -s, we don't need -a (signed tags are always annotated)
    if (!opts.sign) {
      args.push('-a');
    }
    args.push('-m', opts.message);
  }

  if (opts?.force) {
    args.push('--force');
  }

  // New options
  if (opts?.file !== undefined) {
    // If using file, we need -a for annotated tag (unless signing)
    if (!(opts.sign || opts.message)) {
      args.push('-a');
    }
    args.push('--file', opts.file);
  }

  if (opts?.trailer !== undefined) {
    const trailers = Array.isArray(opts.trailer) ? opts.trailer : [opts.trailer];
    for (const trailer of trailers) {
      args.push('--trailer', checkedOptionValue('tagCreate', 'trailer', trailer));
    }
  }

  if (opts?.cleanup !== undefined) {
    args.push(`--cleanup=${checkedOptionValue('tagCreate', 'cleanup', opts.cleanup)}`);
  }

  // An empty localUser is forwarded: `-u ''` still asks Git to sign the tag.
  if (opts?.localUser !== undefined) {
    args.push(`--local-user=${opts.localUser}`);
  }

  if (opts?.createReflog) {
    args.push('--create-reflog');
  }

  args.push(checkedNewTagName('tagCreate', 'name', checkedOperand('tagCreate', 'name', name)));

  if (opts?.commit !== undefined) {
    args.push(checkedRevision('tagCreate', 'commit', opts.commit));
  }

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });
}

/**
 * Delete a tag
 *
 * Wraps: `git tag -d <name>`
 */
export async function tagDelete(repo: Repo, name: string, opts?: ExecOpts): Promise<void> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  await runner.runOrThrow(
    context,
    ['tag', '-d', checkedTagName('tagDelete', 'name', checkedOperand('tagDelete', 'name', name))],
    {
      signal: opts?.signal,
    },
  );
}

const TAG_FIELDS = [
  'refname',
  'objecttype',
  'objectname',
  'object',
  'taggername',
  'taggeremail',
  'taggerdate:unix',
  'contents',
  'contents:signature',
  'type',
  '*objecttype',
  '*objectname',
] as const;

/**
 * Get tag info
 *
 * Wraps: `git for-each-ref --format=... refs/tags/<name>` (one call). `object` is the object the
 * tag names (for an annotated tag, the object its tag object points to), `objectType` its type and
 * `peeled` the first object that is not a tag. `message` is the tag
 * object's message as `%(contents)` prints it (Git leaves out leading blank lines), without its
 * closing line ending and without the signature of a signed tag, which is `signature`
 * (`%(contents:signature)`); signatures are not verified.
 *
 * Resolves to `undefined` when `refs/tags/<name>` does not exist. Git reads the refs below the
 * name too (`refs/tags/<name>/...`), so a broken one there makes the call throw.
 */
export async function tagShow(
  repo: Repo,
  name: string,
  opts?: ExecOpts,
): Promise<TagInfo | undefined> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  const ref = `refs/tags/${checkedTagName('tagShow', 'name', checkedOperand('tagShow', 'name', name))}`;
  // Each field ends with NUL, which no ref name holds; Git cuts a message at a NUL itself (only a
  // hand-written tag object can hold one), so the fields stay aligned. Git adds a newline after
  // each ref. A pattern also matches refs below it (refs/tags/rel matches refs/tags/rel/1).
  const format = TAG_FIELDS.map((field) => `%(${field})%00`).join('');
  const args = ['for-each-ref', `--format=${format}`, ref];
  const result = await runner.runOrThrow(context, args, { signal: opts?.signal });
  const fields = result.stdout.split('\0');
  for (let i = 0; i + TAG_FIELDS.length <= fields.length; i += TAG_FIELDS.length) {
    const [
      refname,
      type,
      object,
      target,
      tagger,
      email,
      date,
      contents,
      signature,
      targetType,
      peeledType,
      peeledName,
    ] = fields
      .slice(i, i + TAG_FIELDS.length)
      .map((field, index) => (index === 0 ? field.replace(/^\n/, '') : field));
    if (refname !== ref) {
      continue;
    }
    if (type !== 'tag') {
      return {
        name,
        object: object ?? '',
        objectType: type as TagObjectType,
        peeled: object ?? '',
        commit: object ?? '',
        annotated: false,
      };
    }
    const seconds = Number.parseInt(date ?? '', 10);
    // %(contents) is the message followed by the signature, which %(contents:signature) prints.
    const message =
      signature && contents?.endsWith(signature)
        ? contents.slice(0, contents.length - signature.length)
        : contents;
    // Git 2.44+ peels %(*...) fully; older Git peels once, so a tag of a tag has no peeled value.
    return {
      name,
      object: target ?? '',
      objectType: targetType as TagObjectType,
      ...(peeledType && peeledType !== 'tag' ? { peeled: peeledName ?? '' } : {}),
      commit: target ?? '',
      annotated: true,
      // Only the closing line ending is removed: the message can start or end with whitespace.
      message: message?.replace(/\r?\n$/, '') || undefined,
      ...(signature ? { signature } : {}),
      tagger:
        tagger && Number.isFinite(seconds)
          ? {
              name: tagger,
              email: (email ?? '').replace(/^<(.*)>$/s, '$1'),
              date: new Date(seconds * 1000),
            }
          : undefined,
    };
  }
  return undefined;
}
