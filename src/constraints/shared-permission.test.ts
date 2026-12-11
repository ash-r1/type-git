import { describe, expect, it } from 'vitest';
import { validSharedPermission } from './shared-permission.js';

describe('validSharedPermission', () => {
  it('reads names exactly, octal modes in an int, and other text as a Git boolean', () => {
    for (const value of [
      undefined,
      true,
      false,
      '',
      'umask',
      'group',
      'all',
      'world',
      'everybody',
      '0',
      '1',
      '2',
      '0660',
      ' +0600',
      '-1',
      '077777777777',
      'TRUE',
      'off',
      '1k',
      '0x10',
      0o640,
    ]) {
      expect(validSharedPermission(value), String(value)).toBe(true);
    }
    for (const value of [
      'Group',
      '3',
      '0400',
      '0044',
      '08',
      '0660 ',
      ' ',
      '+',
      'bogus',
      0o400,
      1.5,
      '99999999999999999999',
    ]) {
      expect(validSharedPermission(value), String(value)).toBe(false);
    }
  });

  it('saturates strtol at the C long width before the int conversion', () => {
    // 0o20000000000 (2^31) becomes INT_MIN, which lacks 0600, with a 64-bit long, but
    // saturates to LONG_MAX (0x7fffffff) with a 32-bit long.
    expect(validSharedPermission('20000000000', 64)).toBe(false);
    expect(validSharedPermission('20000000000', 32)).toBe(true);
  });

  it('follows the selected boolean grammar for the fallback', () => {
    expect(validSharedPermission('0b1', 64, 'modern', true)).toBe(true);
    expect(validSharedPermission('0b1', 64, 'modern', false)).toBe(false);
    expect(validSharedPermission('k', 64, 'legacy-units')).toBe(true);
    expect(validSharedPermission('k', 64, 'modern')).toBe(false);
  });
});
