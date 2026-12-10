import { validRefnameFormat } from './refname.js';

/**
 * Name checks of `git symbolic-ref <name> <ref>` that every repository makes.
 *
 * refs_update_symref goes through transaction_refname_valid (Git 2.55.0 refs.c), which refuses the
 * pseudorefs FETCH_HEAD and MERGE_HEAD and any name that fails refname_is_safe. That check is
 * weaker than check_refname_format: under refs/ the rest must be nonempty, must not start or end
 * with '/', and must be unchanged by normalize_path_copy (no empty, '.' or '..' component); any
 * other name must consist of ASCII capital letters and underscores. A backslash is a directory
 * separator only on Windows, where Git refuses such a name itself.
 */
export function validSymbolicRefUpdateName(name: string): boolean {
  if (name === 'FETCH_HEAD' || name === 'MERGE_HEAD') {
    return false;
  }
  if (name.startsWith('refs/')) {
    const rest = name.slice(5);
    return rest.split('/').every((part) => part !== '' && part !== '.' && part !== '..');
  }
  return /^[A-Z_]+$/.test(name);
}

/**
 * Whether `git show-ref --verify` can read this name in some repository: cmd_show_ref__verify
 * reads only a name under refs/ or one that passes refname_is_safe (ASCII capitals and
 * underscores), and refs_read_ref finds nothing for a name that fails check_refname_format with
 * REFNAME_ALLOW_ONELEVEL.
 */
export function validShowRefVerifyName(name: string): boolean {
  return (name.startsWith('refs/') || /^[A-Z_]+$/.test(name)) && validRefnameFormat(name, true);
}

/** How the --verify count of rev-parse is checked (builtin/rev-parse.c:cmd_rev_parse). */
export type RevParseVerifyMode = 'one' | 'default' | 'at-most-one';

/**
 * rev-parse --verify counts the plain revisions after it (builtin/rev-parse.c:cmd_rev_parse).
 * A word with "..", "^!", "^@" or "^-" is first tried as a range or parent shorthand: when its
 * ends resolve it is shown, never counted, and clears --default; otherwise the whole word must
 * resolve as one object and is counted, which only a word with ":" or "{" can do (a refname
 * cannot hold "..", "^" or ":"). A lone "^" looks up the empty name and never resolves. So more
 * than one plain word always fails; without a default (mode "one"), or with a default and a
 * shorthand that can only be a range (mode "default"), exactly one plain word is needed unless a
 * word with ":" or "{" may count, which is left to Git. A word whose only shorthand is "^@"
 * shows nothing for a root commit and then keeps the default, so it does not decide mode
 * "default". Mode "at-most-one" checks only the upper
 * bound (under --no-revs a shorthand neither counts nor clears the default).
 */
export function validRevParseVerifyWords(
  words: readonly string[],
  mode: RevParseVerifyMode,
): boolean {
  const shorthand = (word: string) =>
    word.includes('..') || word.includes('^!') || word.includes('^@') || word.includes('^-');
  const whole = (word: string) => word.includes(':') || word.includes('{');
  if (words.includes('^')) {
    return false;
  }
  const plain = words.filter((word) => !shorthand(word)).length;
  if (plain > 1) {
    return false;
  }
  // "^@" alone shows the parents, so on a root commit it shows nothing and keeps the default.
  const parentsOnly = (word: string) =>
    word.includes('^@') && !word.includes('..') && !word.includes('^!') && !word.includes('^-');
  const range = words.some((word) => shorthand(word) && !whole(word) && !parentsOnly(word));
  if (mode === 'at-most-one' || (mode === 'default' && !range)) {
    return true;
  }
  return plain === 1 || words.some((word) => shorthand(word) && whole(word));
}
