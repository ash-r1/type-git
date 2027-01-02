/**
 * type-git/plumbing - low-level queries on objects and refs.
 *
 * ```typescript
 * import * as plumbing from 'type-git/plumbing';
 *
 * const head = await plumbing.revParse(repo, 'HEAD');
 * const files = await plumbing.lsTree(repo, 'HEAD', { recursive: true, nameOnly: true });
 * const untracked = await plumbing.lsFiles(repo, { others: true, excludeStandard: true });
 * ```
 */

export { checkIgnore } from '../functions/check-ignore.js';
export { mergeBaseForkPointEx } from '../functions/extended/merge-base.js';
export { lsFiles } from '../functions/ls-files.js';
export { lsTree } from '../functions/ls-tree.js';
export {
  isAncestor,
  mergeBase,
  mergeBaseForkPoint,
  mergeBaseIndependent,
  mergeBaseOctopus,
} from '../functions/merge-base.js';
export { refExists } from '../functions/ref-exists.js';
export { revListCount } from '../functions/rev-list.js';
export { revParse } from '../functions/rev-parse.js';
export { showRef } from '../functions/show-ref.js';
export { symbolicRef, symbolicRefDelete } from '../functions/symbolic-ref.js';
