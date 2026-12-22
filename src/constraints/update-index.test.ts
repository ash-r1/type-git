import { describe, expect, it } from 'vitest';
import { validUpdateIndexCacheinfo } from './update-index.js';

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
});
