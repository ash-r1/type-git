import { describe, expect, it } from 'vitest';
import { validateOptions } from './option-rules.js';

describe('validateOptions messages', () => {
  it('names the options an exclusive rule found together', () => {
    expect(() => validateOptions('commit', { message: 'x', file: 'f' })).toThrow(
      'commit: [commit.message-file-reuseMessage] Git rejects these simultaneous modes or ' +
        'operands. (given: message, file)',
    );
  });

  it('names the options of each group an exclusiveGroups rule found together', () => {
    expect(() =>
      validateOptions('rebase', { apply: true, whitespace: 'fix', strategy: 'ort' }),
    ).toThrow(/\[rebase\.backend\] .* \(given: apply, whitespace, strategy\)/);
  });

  it('leaves the message of other rule kinds as it was', () => {
    let message = '';
    try {
      validateOptions('status', { untracked: 'no', ignored: 'matching' });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain('[status.ignored-untracked]');
    expect(message).not.toContain('given:');
  });
});
