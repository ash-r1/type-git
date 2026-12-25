import { describe, expect, it } from 'vitest';
import { parsePushRejections } from './push-rejection.js';

describe('parsePushRejections', () => {
  it('reads each form transport.c prints', () => {
    const stderr = [
      'To ../b.git',
      ' ! [rejected]        main -> main (fetch first)',
      ' ! [rejected]        HEAD@{1 day ago} -> next (non-fast-forward)',
      ' ! [remote rejected] main -> other (hook said (no) way: a b)',
      ' ! [remote rejected] gone (deletion prohibited)',
      ' ! [remote rejected] main -> helper',
      ' ! [remote failure]  main -> main (remote failed to report status)',
      ' ! [remote rejected] main -> main (pre-receive hook declined: a -> b)',
      ' ! [remote rejected] old (x -> y)',
      ' ! [remote rejected] feat\u00a0x (deletion prohibited)',
      ' ! [rejected]        (delete) -> prot (stale info)',
      ' ! [rejected]        HEAD^{/fix (bug)} -> main (fetch first)',
      ' ! [rejected]        :/fix (bug) -> main (fetch first)',
      ' ! [rejected]        HEAD^{/a -> b} -> main (fetch first)',
      ' ! [rejected]        :/a -> b (c) -> main (non-fast-forward)',
      "error: failed to push some refs to '../b.git'",
      'remote:  ! [rejected]        spoof -> spoof (fake)',
    ].join('\n');
    expect(parsePushRejections(stderr)).toEqual([
      { ref: 'main', source: 'main', reason: 'fetch first', remote: false },
      { ref: 'next', source: 'HEAD@{1 day ago}', reason: 'non-fast-forward', remote: false },
      { ref: 'other', source: 'main', reason: 'hook said (no) way: a b', remote: true },
      { ref: 'gone', reason: 'deletion prohibited', remote: true },
      { ref: 'helper', source: 'main', reason: '', remote: true },
      { ref: 'main', source: 'main', reason: 'remote failed to report status', remote: true },
      { ref: 'main', source: 'main', reason: 'pre-receive hook declined: a -> b', remote: true },
      { ref: 'old', reason: 'x -> y', remote: true },
      { ref: 'feat\u00a0x', reason: 'deletion prohibited', remote: true },
      { ref: 'prot', source: '(delete)', reason: 'stale info', remote: false },
      { ref: 'main', source: 'HEAD^{/fix (bug)}', reason: 'fetch first', remote: false },
      { ref: 'main', source: ':/fix (bug)', reason: 'fetch first', remote: false },
      { ref: 'main', source: 'HEAD^{/a -> b}', reason: 'fetch first', remote: false },
      { ref: 'main', source: ':/a -> b (c)', reason: 'non-fast-forward', remote: false },
    ]);
  });

  it('reads coloured output (color.transport=always)', () => {
    expect(
      parsePushRejections(' \u001b[31m! [rejected]       \u001b[m main -> main (fetch first)'),
    ).toEqual([{ ref: 'main', source: 'main', reason: 'fetch first', remote: false }]);
  });

  it('reads long hostile lines in linear time', () => {
    const lines = [
      ` ! [rejected]${' '.repeat(60000)}a${' -> x ('.repeat(8000)} `,
      ` ! [remote rejected] main -> main${' ('.repeat(30000)}`,
      ` ! [rejected] a${' -> b'.repeat(100000)} c`,
    ];
    const started = Date.now();
    for (const line of lines) {
      parsePushRejections(line);
    }
    expect(Date.now() - started).toBeLessThan(500);
  });

  it('finds nothing in other errors or in fetch output', () => {
    expect(parsePushRejections("fatal: 'x' does not appear to be a git repository")).toEqual([]);
    expect(
      parsePushRejections(
        [
          ' ! [rejected]        v1         -> v1  (would clobber existing tag)',
          ' ! [rejected]        main       -> topic  (non-fast-forward)',
          ' ! [remote rejected] main (denied',
        ].join('\n'),
      ),
    ).toEqual([]);
  });
});
