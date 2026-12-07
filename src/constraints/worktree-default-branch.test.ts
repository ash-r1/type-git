import { describe, expect, it } from 'vitest';
import { validWorktreeDefaultBranch, worktreeDefaultBranchName } from './refname.js';

describe('worktree add default branch names (builtin/worktree.c worktree_basename)', () => {
  it('takes the last component, without leading or trailing separators', () => {
    // Git 2.55 keeps a leading separator ('/x') and trailing ones after an inner separator
    // ('a/x/'); Git 2.56 drops both, so only the component is the same on every version.
    expect(worktreeDefaultBranchName('x')).toBe('x');
    expect(worktreeDefaultBranchName('../x')).toBe('x');
    expect(worktreeDefaultBranchName('/x')).toBe('x');
    expect(worktreeDefaultBranchName('a/x/')).toBe('x');
    expect(worktreeDefaultBranchName('a\\x')).toBe('x');
    expect(worktreeDefaultBranchName('')).toBeUndefined();
    expect(worktreeDefaultBranchName('//')).toBeUndefined();
  });

  it('refuses only a component that fails the branch-name check', () => {
    for (const path of ['/new-worktree', '../x/', 'a/b', 'x']) {
      expect(validWorktreeDefaultBranch(path), path).toBe(true);
    }
    for (const path of ['../-D', '/HEAD', '../HEAD/', 'a/x.']) {
      expect(validWorktreeDefaultBranch(path), path).toBe(false);
    }
  });
});
