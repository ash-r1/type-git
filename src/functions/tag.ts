import {
  checkedNewTagName,
  checkedOperand,
  checkedOptionValue,
  checkedRefSortKey,
  checkedRevision,
  checkedTagName,
} from '../core/operands.js';
import { validateOptions } from '../core/option-rules.js';
import type { Repo, TagCreateOpts, TagInfo, TagListOpts } from '../core/repo.js';
import type { ExecOpts } from '../core/types.js';
import { repoStateOf } from '../internal/repo-state.js';
import { outputLines, parseLines } from '../parsers/index.js';

/**
 * List tags
 *
 * Wraps: `git tag --list`
 */
export async function tagList(repo: Repo, opts?: TagListOpts & ExecOpts): Promise<string[]> {
  const { runner, context } = repoStateOf(repo);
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
  const { runner, context } = repoStateOf(repo);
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

  if (opts?.trailer) {
    const trailers = Array.isArray(opts.trailer) ? opts.trailer : [opts.trailer];
    for (const trailer of trailers) {
      args.push('--trailer', trailer);
    }
  }

  if (opts?.cleanup) {
    args.push(`--cleanup=${opts.cleanup}`);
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
  const { runner, context } = repoStateOf(repo);
  await runner.runOrThrow(
    context,
    ['tag', '-d', checkedTagName('tagDelete', 'name', checkedOperand('tagDelete', 'name', name))],
    {
      signal: opts?.signal,
    },
  );
}

/**
 * Get tag info
 *
 * Wraps: `git cat-file -t <name>`, then `git cat-file tag <name>` for an annotated tag or
 * `git rev-parse <name>` for a lightweight tag. Signatures are not verified.
 */
export async function tagShow(repo: Repo, name: string, opts?: ExecOpts): Promise<TagInfo> {
  const { runner, context } = repoStateOf(repo);
  // Try to get tag info using cat-file
  const typeResult = await runner.runOrThrow(
    context,
    ['cat-file', '-t', checkedOperand('tagShow', 'name', name)],
    {
      signal: opts?.signal,
    },
  );

  const isAnnotated = typeResult.stdout.trim() === 'tag';

  if (isAnnotated) {
    const result = await runner.runOrThrow(context, ['cat-file', 'tag', name], {
      signal: opts?.signal,
    });

    const lines = result.stdout.split('\n');
    let commit = '';
    let taggerName = '';
    let taggerEmail = '';
    let taggerDate: Date | undefined;
    const messageLines: string[] = [];
    let inMessage = false;

    for (const line of lines) {
      if (line.startsWith('object ')) {
        commit = line.slice(7);
      } else if (line.startsWith('tagger ')) {
        const match = line.match(/^tagger (.+?) <(.+?)> (\d+)/);
        if (match) {
          const matchedName = match[1];
          const matchedEmail = match[2];
          const matchedTimestamp = match[3];
          if (
            matchedName !== undefined &&
            matchedEmail !== undefined &&
            matchedTimestamp !== undefined
          ) {
            taggerName = matchedName;
            taggerEmail = matchedEmail;
            taggerDate = new Date(Number.parseInt(matchedTimestamp, 10) * 1000);
          }
        }
      } else if (line === '') {
        inMessage = true;
      } else if (inMessage) {
        messageLines.push(line);
      }
    }

    return {
      name,
      commit,
      annotated: true,
      message: messageLines.join('\n').trim() || undefined,
      tagger:
        taggerName && taggerDate
          ? {
              name: taggerName,
              email: taggerEmail,
              date: taggerDate,
            }
          : undefined,
    };
  } else {
    // Lightweight tag - get the commit it points to
    const result = await runner.runOrThrow(context, ['rev-parse', name], {
      signal: opts?.signal,
    });

    return {
      name,
      commit: result.stdout.trim(),
      annotated: false,
    };
  }
}
