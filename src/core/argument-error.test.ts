import { describe, expect, it } from 'vitest';
import { GitArgumentError, GitError } from './types.js';

describe('GitArgumentError', () => {
  it('is a GitError of kind InvalidArgument with an empty context', () => {
    const error = new GitArgumentError('bad input');
    expect(error).toBeInstanceOf(GitError);
    expect(error).toBeInstanceOf(GitArgumentError);
    expect(error.name).toBe('GitArgumentError');
    expect(error.kind).toBe('InvalidArgument');
    expect(error.category).toBe('unknown');
    expect(error.context).toEqual({});
    expect(error.isRetryable()).toBe(false);
    expect(error.message).toBe('bad input');
    expect(error.needsAuthentication()).toBe(false);
  });

  it('still hides URL user information in the message', () => {
    const error = new GitArgumentError('bad url https://user:secret@example.com/repo.git');
    expect(error.message).not.toContain('secret');
    expect(error.message).toContain('***');
    expect(error.stack).not.toContain('secret');
    expect(String(error)).not.toContain('secret');
  });

  it('keeps a value the caller already redacted as written', () => {
    const message = 'refused http.extraHeader=***';
    expect(new GitArgumentError(message).message).toBe(message);
  });
});
