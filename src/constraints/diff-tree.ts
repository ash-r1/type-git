/**
 * Revision-word checks of git diff-tree (Git 2.55.0 builtin/diff-tree.c:cmd_diff_tree and
 * diff-lib.c:diff_get_merge_base) that the words before "--" decide on their own.
 */

/** A word whose revision setup marks an object uninteresting or adds a computed one. */
function rangeLike(word: string): boolean {
  return word.includes('..') || (word.startsWith('^') && word !== '^') || /\^(!|-\d*)$/.test(word);
}

/**
 * --merge-base needs exactly two pending objects, neither from a range: A..B, A...B, ^A, A^!
 * and A^- mark or add objects that diff_get_merge_base refuses, and fewer than two words cannot
 * add two objects. More words can still be valid, because a word that is not a revision but
 * names a file is a path, and A^@ adds the parents of A; both depend on the repository and are
 * left to Git.
 */
export function diffTreeMergeBaseRevisions(value: unknown): boolean {
  if (!(Array.isArray(value) && value.every((word) => typeof word === 'string'))) {
    return value === undefined;
  }
  const words = value as string[];
  if (words.some(rangeLike)) {
    return false;
  }
  return words.some((word) => word.endsWith('^@')) || words.length >= 2;
}

/**
 * With --ignore-missing an empty word adds no object, so a list of empty words leaves
 * diff-tree without a tree and it prints its usage.
 */
export function diffTreeIgnoreMissingTrees(value: unknown): boolean {
  return !Array.isArray(value) || value.length === 0 || value.some((word) => word !== '');
}
