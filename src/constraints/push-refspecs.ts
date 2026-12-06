/**
 * Refspec words and push options as Git 2.55.0 reads them.
 *
 * builtin/push.c set_refspecs and builtin/fetch.c fetch_one walk the words after the
 * repository: a word `tag` consumes the next word as a tag name and dies when none follows.
 * Under push --delete every other word must be a nonempty name without ':'. Every word, or the
 * refspec it expands to (`refs/tags/<tag>` for push, `:refs/tags/<tag>` under --delete, `:<name>`
 * for a deleted name, `refs/tags/<tag>:refs/tags/<tag>` for fetch), goes to refspec.c
 * parse_refspec at once, which dies on an invalid one before any transport runs. cmd_push refuses a command-line push option that contains
 * a newline. clone --origin must pass remote.c valid_remote_name, which parses
 * `refs/heads/test:refs/remotes/<name>/test` as a fetch refspec; so must the name of
 * `git remote add` and the new name of `git remote rename`. `git remote set-head` reads
 * `refs/remotes/<remote>/<branch>` and deletes `refs/remotes/<remote>/HEAD`.
 */
import { validRefnameFormat } from './refname.js';

export type PushRefspecParser =
  | 'refspec-operands'
  | 'push-delete-operands'
  | 'refspec-words'
  | 'push-delete-refspecs'
  | 'fetch-refspec-operands'
  | 'fetch-refspec-words'
  | 'push-option-text'
  | 'remote-name'
  | 'remote-rename-operands'
  | 'remote-head-operands'
  | 'remote-head-delete'
  | 'remote-track-branch';

/** Which caller expands the words: push, push --delete, or fetch (and pull, which runs it). */
type RefspecMode = 'push' | 'delete' | 'fetch';

/** A full object name; whether it counts as one depends on the repository's hash. */
const FULL_OBJECT_NAME = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i;

/**
 * refspec.c parse_refspec: whether a push (`fetch` false) or fetch refspec parses. A negative
 * refspec spelled as a full object name is refused only for the repository's hash length, so it
 * is left to Git.
 */
export function validRefspec(refspec: string, fetch: boolean): boolean {
  let lhs = refspec;
  let negative = false;
  if (lhs.startsWith('+')) {
    lhs = lhs.slice(1);
  } else if (lhs.startsWith('^')) {
    negative = true;
    lhs = lhs.slice(1);
  }
  const colon = lhs.lastIndexOf(':');
  if (negative && colon >= 0) {
    return false;
  }
  if (!fetch && lhs === ':') {
    return true;
  }
  const dst = colon >= 0 ? lhs.slice(colon + 1) : undefined;
  const left = colon >= 0 ? lhs.slice(0, colon) : lhs;
  let glob = dst !== undefined && dst.includes('*');
  if (left.includes('*')) {
    if ((dst !== undefined && !glob) || (dst === undefined && !negative && fetch)) {
      return false;
    }
    glob = true;
  } else if (glob) {
    return false;
  }
  const src = left === '@' ? 'HEAD' : left;
  const valid = (name: string): boolean => validRefnameFormat(name, true, glob);
  if (negative) {
    return src !== '' && (FULL_OBJECT_NAME.test(src) || valid(src));
  }
  if (fetch) {
    return (src === '' || valid(src)) && (dst === undefined || dst === '' || valid(dst));
  }
  if (src !== '' && glob && !valid(src)) {
    return false;
  }
  if (dst === undefined) {
    return valid(src);
  }
  return dst !== '' && valid(dst);
}

/** Whether the words after the first `skip` words pass the tag shorthand (and delete) checks. */
export function validRefspecWords(value: unknown, skip: number, mode: RefspecMode): boolean {
  const words = typeof value === 'string' ? [value] : value;
  if (!Array.isArray(words)) {
    return false;
  }
  for (let index = skip; index < words.length; index++) {
    const word = words[index];
    if (word === 'tag') {
      index++;
      if (index >= words.length) {
        return false;
      }
      const tag = words[index];
      if (typeof tag !== 'string') {
        continue;
      }
      const refspec =
        mode === 'fetch'
          ? `refs/tags/${tag}:refs/tags/${tag}`
          : `${mode === 'delete' ? ':' : ''}refs/tags/${tag}`;
      if (!validRefspec(refspec, mode === 'fetch')) {
        return false;
      }
    } else if (mode === 'delete') {
      if (
        typeof word !== 'string' ||
        word === '' ||
        word.includes(':') ||
        !validRefspec(`:${word}`, false)
      ) {
        return false;
      }
    } else if (typeof word === 'string' && !validRefspec(word, mode === 'fetch')) {
      // A push word without ':' that uniquely names a local branch is mapped instead, but such
      // a word is a valid ref name and parses either way.
      return false;
    }
  }
  return true;
}

/** Whether every command-line push option is free of newline characters. */
export function validPushOptionText(value: unknown): boolean {
  const items = typeof value === 'string' ? [value] : value;
  return (
    Array.isArray(items) && items.every((item) => typeof item !== 'string' || !item.includes('\n'))
  );
}

/**
 * Whether Git 2.55.0 valid_remote_name accepts a name. It parses
 * `refs/heads/test:refs/remotes/<name>/test` as a fetch refspec: a ':' or '*' in the name breaks
 * the refspec, and the right side must pass check_refname_format, which refuses both as well.
 */
export function validRemoteName(value: unknown): boolean {
  return typeof value === 'string' && validRefnameFormat(`refs/remotes/${value}/test`);
}

/**
 * Whether `git remote rename <old> <new>` can pass valid_remote_name. Git checks the new name
 * only when it differs from the old one: renaming a remote to itself migrates a remotes or
 * branches file instead. Other operand counts belong to the arity rule.
 */
export function validRemoteRenameOperands(value: unknown): boolean {
  if (!Array.isArray(value) || value.length !== 2) {
    return true;
  }
  const [oldName, newName] = value;
  return oldName === newName || validRemoteName(newName);
}

/**
 * Whether `git remote set-head <remote> <branch>` can name an existing ref:
 * refs_ref_exists() resolves `refs/remotes/<remote>/<branch>` only when it passes
 * check_refname_format, so any other pair always fails with "Not a valid ref".
 */
export function validRemoteHeadOperands(value: unknown): boolean {
  if (!Array.isArray(value) || value.length !== 2) {
    return true;
  }
  const [remote, branch] = value;
  return (
    typeof remote === 'string' &&
    typeof branch === 'string' &&
    validRefnameFormat(`refs/remotes/${remote}/${branch}`)
  );
}

/**
 * Whether `git remote set-head --delete <remote>` can delete `refs/remotes/<remote>/HEAD`.
 * A deletion checks refs.c refname_is_safe, not check_refname_format: every '/'-separated
 * component of the name must be nonempty and neither '.' nor '..' (normalize_path_copy must keep
 * the name unchanged). Windows also treats '\\' as a separator there; that stays native.
 */
export function validRemoteHeadDelete(value: unknown): boolean {
  return (
    typeof value === 'string' &&
    value.split('/').every((part) => part !== '' && part !== '.' && part !== '..')
  );
}

/**
 * Whether `git remote add -t <branch>` writes a fetch refspec that git fetch can parse.
 * add_branch() writes `+refs/heads/<branch>:refs/remotes/<name>/<branch>` (or
 * `+refs/<branch>:refs/<branch>` for a fetch mirror), which parses exactly when the branch does
 * in the first form for a valid remote name; -f then fetches with it and fails otherwise.
 */
export function validRemoteTrackBranch(value: unknown): boolean {
  return (
    typeof value === 'string' && validRefspec(`+refs/heads/${value}:refs/remotes/n/${value}`, true)
  );
}

/** Runtime check for one of the refspec parsers. */
export function parsePushRefspecs(parser: PushRefspecParser, value: unknown): boolean {
  switch (parser) {
    case 'refspec-operands':
      return validRefspecWords(value, 1, 'push');
    case 'push-delete-operands':
      return validRefspecWords(value, 1, 'delete');
    case 'refspec-words':
      return validRefspecWords(value, 0, 'push');
    case 'push-delete-refspecs':
      return validRefspecWords(value, 0, 'delete');
    case 'fetch-refspec-operands':
      return validRefspecWords(value, 1, 'fetch');
    case 'fetch-refspec-words':
      return validRefspecWords(value, 0, 'fetch');
    case 'push-option-text':
      return validPushOptionText(value);
    case 'remote-name':
      return validRemoteName(value);
    case 'remote-rename-operands':
      return validRemoteRenameOperands(value);
    case 'remote-head-operands':
      return validRemoteHeadOperands(value);
    case 'remote-head-delete':
      return value === undefined || validRemoteHeadDelete(value);
    case 'remote-track-branch':
      return value === undefined || validRemoteTrackBranch(value);
  }
}

const PARSERS: readonly string[] = [
  'refspec-operands',
  'push-delete-operands',
  'refspec-words',
  'push-delete-refspecs',
  'fetch-refspec-operands',
  'fetch-refspec-words',
  'push-option-text',
  'remote-name',
  'remote-rename-operands',
  'remote-head-operands',
  'remote-head-delete',
  'remote-track-branch',
];
/** Whether a scalar parser name selects one of the push parsers. */
export function isPushRefspecParser(parser: unknown): parser is PushRefspecParser {
  return typeof parser === 'string' && PARSERS.includes(parser);
}
