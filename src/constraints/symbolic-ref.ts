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

/**
 * rev-parse --verify counts the plain revisions after it (builtin/rev-parse.c:cmd_rev_parse).
 * A word with "..", "^!", "^@" or "^-" is shown as a range or parent shorthand when its ends
 * resolve and is not counted; otherwise it is counted, so whether it counts is left to Git. More
 * than one plain word always fails, and with nothing to show (no default) so does none.
 */
export function validRevParseVerifyWords(words: readonly string[], requireOne: boolean): boolean {
  const shorthand = (word: string) =>
    word.includes('..') || word.includes('^!') || word.includes('^@') || word.includes('^-');
  const plain = words.filter((word) => !shorthand(word)).length;
  if (plain > 1) {
    return false;
  }
  return !requireOne || plain === 1 || words.length > plain;
}
