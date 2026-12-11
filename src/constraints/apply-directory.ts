/**
 * path.c:normalize_path_copy_len as used by `git apply --directory` (Git 2.55.0
 * apply.c:apply_option_parse_directory). Normalization fails when a `..` component climbs above
 * the start of the path; `.` components and repeated slashes are dropped. A leading slash is kept
 * as the root, which `..` cannot climb above either. Only `/` separates components, as in Git on
 * POSIX. Git for Windows also splits at `\`, so a value that contains `\` is left to Git (it is a
 * file name character on POSIX). A drive prefix only makes Git for Windows refuse more, and this
 * check never refuses a value for it.
 */
export function normalizablePath(value: unknown): boolean {
  if (typeof value !== 'string' || value.includes('\\')) {
    return true;
  }
  let depth = 0;
  for (const component of value.split('/')) {
    if (component === '' || component === '.') {
      continue;
    }
    if (component === '..') {
      if (depth === 0) {
        return false;
      }
      depth -= 1;
    } else {
      depth += 1;
    }
  }
  return true;
}
