import { describe, expect, it } from 'vitest';
import { commandArguments, commandExecutableShapeArguments } from '../commands/build.js';
import { GitArgumentError } from '../core/types.js';
import { portableIndexPath, validUpdateIndexCacheinfo } from './update-index.js';

const oid = '78981922613b2afb6025042ff6bd878ac1994e85';

describe('update-index --cacheinfo', () => {
  it('accepts the one-word form with a mode that fits an unsigned int', () => {
    for (const mode of ['100644', ' 100644', '+100644', '-0', '37777777777']) {
      expect(validUpdateIndexCacheinfo([`${mode},${oid},a`]), mode).toBe(true);
    }
    expect(validUpdateIndexCacheinfo([`100644,${'0'.repeat(64)},a`])).toBe(true);
    for (const mode of ['-1', '40000000000', '100648', 'x', '']) {
      expect(validUpdateIndexCacheinfo([`${mode},${oid},a`]), mode).toBe(false);
    }
    expect(validUpdateIndexCacheinfo([`100644,${oid.slice(1)},a`])).toBe(false);
  });

  it('falls back to three words for a mode, an object ID prefix and a path', () => {
    expect(validUpdateIndexCacheinfo(['100644', { operand: oid }, { operand: 'a' }])).toBe(true);
    expect(validUpdateIndexCacheinfo(['100644', { operand: `${oid}x` }, { operand: 'a' }])).toBe(
      true,
    );
    expect(validUpdateIndexCacheinfo(['100644', { operand: oid }])).toBe(false);
    expect(validUpdateIndexCacheinfo(['100644', { operand: 'x' }, { operand: 'a' }])).toBe(false);
    for (const mode of ['-0', '100644 ', '0x1', '40000000000']) {
      expect(validUpdateIndexCacheinfo([mode, { operand: oid }, { operand: 'a' }]), mode).toBe(
        false,
      );
    }
  });

  it('follows the C long width of strtoul', () => {
    // With a 32-bit long, a negated mode wraps modulo 2^32 and an octal value past 2^32 overflows.
    expect(validUpdateIndexCacheinfo([`-1,${oid},a`], 32)).toBe(true);
    expect(validUpdateIndexCacheinfo([`-1,${oid},a`], 64)).toBe(false);
    expect(validUpdateIndexCacheinfo([`40000000000,${oid},a`], 32)).toBe(false);
  });

  it('checks the path with the setting-independent part of verify_path', () => {
    for (const path of ['a', 'sub/b', '.gitmodules', 'a.git', '...', 'git~1/x', '.git ']) {
      expect(portableIndexPath(path, 0o100644n), path).toBe(true);
    }
    for (const path of [
      '',
      '/a',
      'a/',
      'a//b',
      '.',
      'a/./b',
      'a/../b',
      '.git',
      '.GIT/x',
      'a/.Git',
    ]) {
      expect(portableIndexPath(path, 0o100644n), path).toBe(false);
    }
    expect(portableIndexPath('.gitmodules', 0o120000n)).toBe(false);
    expect(portableIndexPath('a/.GitModules', 0o120000n)).toBe(false);
    expect(validUpdateIndexCacheinfo([`100644,${oid},.git/x`])).toBe(false);
    expect(validUpdateIndexCacheinfo([`100644,${oid},`])).toBe(false);
    expect(validUpdateIndexCacheinfo(['100644', { operand: oid }, { operand: 'a/' }])).toBe(false);
  });
});

describe('update-index --cacheinfo in the argv builders', () => {
  it('reads the form with the profile long width', () => {
    // A 32-bit strtoul takes "-1" as a mode that does not fit, so Git reads the one-word form and
    // parses the next words as options.
    const args = [
      ['--add'],
      ['--cacheinfo', `-1,${oid},a`],
      { operand: '--remove' },
      { operand: '--again' },
    ];
    expect(() =>
      commandArguments('update-index', args, true, { longBits: 32, sizeTBits: 32 }),
    ).toThrow(GitArgumentError);
    expect(() =>
      commandArguments('update-index', args, true, { longBits: 64, sizeTBits: 64 }),
    ).toThrow(GitArgumentError);
  });
  it('reads the form at both widths in the shape pass and refuses option words as raw words', () => {
    // 32 bits read "-1,..." as the one-word form, so the next words are live options there.
    expect(() =>
      commandExecutableShapeArguments(
        'update-index',
        [['--cacheinfo', `-1,${oid},a`], { operand: '--remove' }, { operand: '--again' }],
        true,
      ),
    ).toThrow(GitArgumentError);
    for (const between of [['--add'], ['-h']]) {
      const args = [['--cacheinfo', '100644'], { operand: oid }, between, { operand: '--remove' }];
      expect(() => commandExecutableShapeArguments('update-index', args, true)).toThrow(
        GitArgumentError,
      );
      expect(() => commandArguments('update-index', args, true)).toThrow(GitArgumentError);
    }
  });
  it('reads --cacheinfo as a path in the shape pass where Git takes the rest as paths', () => {
    for (const args of [
      [['--again'], ['--cacheinfo', '100644']],
      [['--unresolve'], ['--cacheinfo', '100644']],
      [['--add'], ['--remove'], ['--'], ['--cacheinfo', '100644']],
    ]) {
      expect(commandExecutableShapeArguments('update-index', args, true)).toContain('--cacheinfo');
    }
  });
  it('lets the shape pass accept a dash-leading path in the three-word form', () => {
    const args = [['--add'], ['--cacheinfo', '100644'], { operand: oid }, { operand: '-h' }];
    const argv = ['update-index', '--add', '--cacheinfo', '100644', oid, '-h'];
    expect(commandArguments('update-index', args, true)).toEqual(argv);
    expect(commandExecutableShapeArguments('update-index', args, true)).toEqual(argv);
  });
});
