const GLOB_CHARACTER = /[*?[\]]/;
// Git for Windows also separates components at `\`; accepting it here only defers to Git.
const PATH_SEPARATOR = /[\\/]/;

/**
 * Cone-mode pattern words for `git sparse-checkout set --cone` (Git 2.55.0
 * builtin/sparse-checkout.c:sanitize_paths). Without --skip-checks, a word that contains any of
 * `*?[]` is refused as a pattern rather than a directory. From a subdirectory Git first prefixes
 * and normalizes the word, so a `..` component can remove the component that holds the
 * character (`gone?/..` from `sub/` becomes `sub/`); a word with a `..` component is therefore
 * left to Git. Otherwise prefixing never removes these characters, so the refusal does not depend
 * on the working directory. The leading `/` and `!` checks and path normalization do depend on
 * it and are left to Git.
 */
export function sparseConeDirectoryWord(value: unknown): boolean {
  return (
    typeof value !== 'string' ||
    !GLOB_CHARACTER.test(value) ||
    value.split(PATH_SEPARATOR).includes('..')
  );
}
