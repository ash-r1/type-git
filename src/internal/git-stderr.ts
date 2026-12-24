/**
 * Whether Git's stderr reports an error (a line starting with `error: ` or `fatal: `).
 *
 * Some commands exit 1 both for "no answer" and for real failures, so callers tell them apart
 * by stderr. Read the output untranslated (`GIT_TEXTDOMAINDIR`) so that the prefixes are the
 * English ones. Warnings, their continuation lines and `GIT_TRACE` lines are not errors.
 */
export function reportsGitError(stderr: string): boolean {
  return /^(?:error|fatal): /m.test(stderr);
}
