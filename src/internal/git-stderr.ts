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

/**
 * Drop the lines Git prints for an alternates entry whose directory is gone (as left by a
 * `--reference` clone whose reference was removed); Git goes on and answers correctly.
 */
export function withoutStaleAlternates(stderr: string): string {
  return stderr.replace(
    /^error: (?:object directory [\s\S]*? does not exist; check [^\n]*alternates|unable to normalize alternate object path: [^\n]*)$\n?/gm,
    '',
  );
}
