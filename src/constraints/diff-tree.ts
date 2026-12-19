/**
 * Revision-word checks of git diff-tree (Git 2.55.0 builtin/diff-tree.c:cmd_diff_tree and
 * diff-lib.c:diff_get_merge_base) that the words before "--" decide on their own.
 */

/** A^@ adds the parents of A, whose number depends on the repository. */
const parents = (word: string): boolean => word.endsWith('^@');

/**
 * A word whose object count depends on the repository: A..B and A...B add one to three objects
 * (or name one commit when a side fails, as :/x..y can), and A^! and A^- add a parent each when
 * there is one.
 */
const computed = (word: string): boolean => word.includes('..') || /\^(!|-\d*)$/.test(word);

/** Narrow a state value to the list of revision words. */
function words(value: unknown): string[] | undefined {
  return Array.isArray(value) && value.every((word) => typeof word === 'string')
    ? (value as string[])
    : undefined;
}

/**
 * --merge-base needs exactly two pending objects. One word adds at most one object that is not
 * part of a range (a range is refused too), so fewer than two words are refused unless A^@
 * names the parents.
 */
export function diffTreeMergeBaseCount(value: unknown): boolean {
  const list = words(value);
  return list === undefined ? value === undefined : list.length >= 2 || list.some(parents);
}

/**
 * Before an explicit "--" every word is a revision, so more than two words that each add one
 * object are refused.
 */
export function diffTreeMergeBaseSeparatedCount(value: unknown): boolean {
  const list = words(value);
  return list === undefined
    ? value === undefined
    : list.length <= 2 || list.some((word) => parents(word) || computed(word));
}

const negative = (word: string): boolean => word.startsWith('^') && word !== '^';

/**
 * A word that starts with "^" marks its object uninteresting, which diff_get_merge_base refuses
 * as a range; when it does not resolve, setup_revisions refuses it as a bad revision. Before an
 * explicit "--" every word is a revision, so every word is checked.
 */
export function diffTreeMergeBaseNegative(value: unknown): boolean {
  const list = words(value);
  return list === undefined ? value === undefined : !list.some(negative);
}

/**
 * Without "--", a word that does not resolve to a revision starts the paths when a file of that
 * name exists, and every later word is then a path (setup_revisions), so only the first word is
 * known to be a revision: a later "^x" can be a path.
 */
export function diffTreeMergeBaseNegativeFirst(value: unknown): boolean {
  const list = words(value);
  return list === undefined ? value === undefined : !(list.length > 0 && negative(list[0] ?? ''));
}

/**
 * With --ignore-missing an empty word adds no object, so when every word is empty diff-tree has
 * no tree and prints its usage. (--default does not help: a skipped word still counts as
 * revision input.)
 */
export function diffTreeIgnoreMissingTrees(value: unknown): boolean {
  return !Array.isArray(value) || value.length === 0 || value.some((word) => word !== '');
}
