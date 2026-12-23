/**
 * Ref name syntax from Git 2.55.0 refs.c (check_refname_format with no flags) and the branch
 * name checks of refs.c:check_branch_ref, which branch.c:validate_branchname applies to every
 * new branch name.
 */

/** refs.c refname_disposition: 4 forbidden, 5 '*' (forbidden without a refspec pattern). */
function forbiddenRefnameByte(code: number): boolean {
  return (
    code < 0x20 ||
    code === 0x20 ||
    code === 0x7f ||
    code === 0x2a ||
    code === 0x3a ||
    code === 0x3f ||
    code === 0x5b ||
    code === 0x5c ||
    code === 0x5e ||
    code === 0x7e
  );
}

/**
 * refs.c:check_refname_format. Without `allowOnelevel` (flags 0) a ref needs at least two
 * components; REFNAME_ALLOW_ONELEVEL lifts that. With `pattern` (REFNAME_REFSPEC_PATTERN) the
 * first '*' is allowed and clears the flag, so a second one is refused.
 */
export function validRefnameFormat(
  refname: string,
  allowOnelevel: boolean = false,
  pattern: boolean = false,
): boolean {
  if (refname === '@' || refname.includes('\0')) {
    return false;
  }
  let allowStar = pattern;
  const components = refname.split('/');
  if (components.length < 2 && !allowOnelevel) {
    return false;
  }
  for (const component of components) {
    if (
      component === '' ||
      component.startsWith('.') ||
      component.endsWith('.lock') ||
      component.includes('..') ||
      component.includes('@{')
    ) {
      return false;
    }
    for (let index = 0; index < component.length; index += 1) {
      // Non-ASCII UTF-16 units encode to bytes >= 0x80, which the table allows.
      const code = component.charCodeAt(index);
      if (code === 0x2a && allowStar) {
        allowStar = false;
      } else if (forbiddenRefnameByte(code)) {
        return false;
      }
    }
  }
  return !refname.endsWith('.');
}

/**
 * ref-filter.c:ref_filter_forked_add, which checks each --forked value while parsing and each
 * --delete-merged value after it. A value with a glob special ('?', '*' or '[') is kept as a
 * pattern; any other must dwim to a branch or remote-tracking ref. That is possible only when an
 * expansion of refs.c:ref_rev_parse_rules passes check_refname_format(REFNAME_ALLOW_ONELEVEL):
 * the value itself (the refs/, refs/tags/, refs/heads/ and refs/remotes/ prefixes add only valid
 * components) or refs/remotes/<value>/HEAD, which also admits a value ending in '.'. Values with
 * '@' are left to the repository, because @{-N}, @{upstream}, @{push} and a lone @ are rewritten
 * first. `false` means the value is refused in every repository.
 */
export function validForkedPattern(value: string): boolean {
  return (
    /[?*[@]/.test(value) ||
    validRefnameFormat(value, true) ||
    validRefnameFormat(`refs/remotes/${value}/HEAD`)
  );
}

/**
 * branch.c:dwim_branch_start for `git branch --set-upstream-to` (explicit tracking): the value
 * must resolve as a revision and dwim to a ref, so it can name an upstream only when an expansion
 * of refs.c:ref_rev_parse_rules passes check_refname_format(REFNAME_ALLOW_ONELEVEL), as in
 * validForkedPattern but without the glob exemption. Values with '@' are left to the repository.
 * `false` means the value is refused in every repository.
 */
export function validUpstreamName(value: string): boolean {
  return (
    value.includes('@') ||
    validRefnameFormat(value, true) ||
    validRefnameFormat(`refs/remotes/${value}/HEAD`)
  );
}

/**
 * repo_interpret_branch_name (INTERPRET_BRANCH_LOCAL) can rewrite a leading @{-N} from the
 * reflog (interpret_nth_prior_checkout reads N with strtol up to the first '}' and needs it
 * positive) and an @{upstream}, @{u} or @{push} mark from configuration, unless a ':' precedes
 * the mark. copy_branchname appends the text after the last rewritten part literally.
 */
const NTH_PRIOR = /^@\{-[ \t\n\v\f\r]*\+?0*[1-9][0-9]*\}/;
const BRANCH_MARK = /@\{(?:upstream|u|push)\}/gi;

/**
 * Whether a new branch name (branch creation, rename and copy targets, switch -c/-C/--orphan,
 * checkout -b/-B, worktree add -b/-B) can pass refs.c:check_branch_ref. `true` means valid,
 * `false` means refused in every repository, and `'repository'` means the repository decides,
 * because @{-N} or an upstream/push mark is rewritten first. A rewritten part is a valid
 * branch name, so the name is refused whenever ':' appears (it is forbidden, and before a mark
 * it stops the rewrite) or the literal text after the last rewritable part cannot follow one.
 */
export function branchNameSyntax(name: string): boolean | 'repository' {
  if (name.startsWith('-')) {
    return false;
  }
  if (name.includes('@{')) {
    let end = NTH_PRIOR.exec(name)?.[0].length ?? 0;
    for (const mark of name.matchAll(BRANCH_MARK)) {
      end = Math.max(end, mark.index + mark[0].length);
    }
    if (end > 0) {
      // 'x' stands in for the rewritten branch name, which never ends in '.' or '/'.
      return !name.includes(':') && validRefnameFormat(`refs/heads/x${name.slice(end)}`)
        ? 'repository'
        : false;
    }
  }
  return name !== 'HEAD' && validRefnameFormat(`refs/heads/${name}`);
}

/**
 * refs.c:check_tag_ref, which tag creation applies to the tag name: no leading '-', not HEAD,
 * and a valid refs/tags/<name>. Unlike branch names, nothing is interpreted first.
 */
export function validTagName(value: unknown): boolean {
  return (
    typeof value === 'string' &&
    !value.startsWith('-') &&
    value !== 'HEAD' &&
    validRefnameFormat(`refs/tags/${value}`)
  );
}

/** Runtime check for one new branch name; repository-dependent names are left to Git. */
export function validNewBranchName(value: unknown): boolean {
  return typeof value === 'string' && branchNameSyntax(value) !== false;
}

function isDirSeparator(char: string | undefined): boolean {
  return char === '/' || char === '\\';
}

/**
 * The branch name that `git worktree add <path>` derives from its path when no -b, -B or
 * --detach is given (builtin/worktree.c:worktree_basename as used by dwim_branch and the
 * --orphan default), or `undefined` when it depends on the caller's directory.
 *
 * worktree_basename skips trailing separators to find the last component; Git 2.55 never takes
 * the first byte as a separator (so '/x' names '/x'), Git 2.56 does. Git 2.55 then copies as many bytes from that component as the whole
 * path has without its trailing separators, so trailing separators can stay in the name (and
 * below the top level also after a single relative component); Git 2.56 copies only the
 * component. type-git returns the component, the name every version checks, and leaves leading
 * and trailing separators to Git. A path made only of separators (or an empty one) is replaced by the
 * subdirectory and left to Git. Both '/' and '\\' are treated as separators, as on Windows; on POSIX a name containing
 * '\\' fails check_refname_format anyway, so this refuses nothing more than Git does.
 */
export function worktreeDefaultBranchName(path: string): string | undefined {
  let end = path.length;
  while (end > 0 && isDirSeparator(path[end - 1])) {
    end--;
  }
  if (end === 0) {
    return undefined;
  }
  let start = 0;
  for (let index = end - 1; index >= 0; index--) {
    if (isDirSeparator(path[index])) {
      start = index + 1;
      break;
    }
  }
  return path.slice(start, end);
}

/**
 * Whether `git worktree add <path>` without -b, -B or --detach can name its new or existing
 * branch after `path`: check_branch_ref and `git branch` refuse the derived name otherwise, and a
 * leading '-' reaches the `git branch` child as an option.
 */
export function validWorktreeDefaultBranch(value: unknown): boolean {
  if (typeof value !== 'string') {
    return false;
  }
  const name = worktreeDefaultBranchName(value);
  return name === undefined || branchNameSyntax(name) !== false;
}
