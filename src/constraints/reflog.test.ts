import { describe, expect, it } from 'vitest';
import { validExpiryDate } from './commit-ident.js';
import {
  isRootRef,
  oidHexPrefix,
  validReflogSelector,
  validReflogWriteOperands,
} from './reflog.js';

const oid = '0'.repeat(40);

describe('reflog operand checks (Git 2.55.0 builtin/reflog.c)', () => {
  it('recognizes root refs as refs.c:is_root_ref does', () => {
    for (const name of ['HEAD', 'ORIG_HEAD', 'CHERRY_PICK_HEAD', 'A-B_HEAD', 'AUTO_MERGE']) {
      expect(isRootRef(name), name).toBe(true);
    }
    for (const name of [
      'FETCH_HEAD',
      'MERGE_HEAD',
      'FOO',
      'head',
      'Orig_HEAD',
      'refs/heads/x',
      '',
    ]) {
      expect(isRootRef(name), name).toBe(false);
    }
  });

  it('needs 40 leading hex digits in an object ID and ignores what follows', () => {
    expect(oidHexPrefix(oid)).toBe(true);
    expect(oidHexPrefix(`${'A'.repeat(40)}xyz`)).toBe(true);
    expect(oidHexPrefix(oid.slice(1))).toBe(false);
    expect(oidHexPrefix(`g${oid.slice(1)}`)).toBe(false);
  });

  it('checks reflog write operands only when there are four', () => {
    expect(validReflogWriteOperands(['refs/heads/x', oid, oid, ''])).toBe(true);
    expect(validReflogWriteOperands(['ORIG_HEAD', oid, `${oid}1`, 'm'])).toBe(true);
    expect(validReflogWriteOperands(['main', oid, oid, 'm'])).toBe(false);
    expect(validReflogWriteOperands(['FETCH_HEAD', oid, oid, 'm'])).toBe(false);
    expect(validReflogWriteOperands(['a..b/c', oid, oid, 'm'])).toBe(false);
    expect(validReflogWriteOperands(['refs/heads/x', 'xyz', oid, 'm'])).toBe(false);
    expect(validReflogWriteOperands(['refs/heads/x', oid, '', 'm'])).toBe(false);
    expect(validReflogWriteOperands(['main'])).toBe(true);
  });

  it('needs a name before the first @{ of a reflog selector', () => {
    expect(validReflogSelector('HEAD@{0}')).toBe(true);
    expect(validReflogSelector('main@{1.day.ago}')).toBe(true);
    expect(validReflogSelector('HEAD')).toBe(false);
    expect(validReflogSelector('')).toBe(false);
    expect(validReflogSelector('@{0}')).toBe(false);
    expect(validReflogSelector('@{0}x@{1}')).toBe(false);
  });

  it('accepts an expiry date exactly when parse_expiry_date does', () => {
    for (const value of [
      'never',
      'false',
      'all',
      'now',
      'NOW',
      '1',
      '2.weeks.ago',
      'jan',
      'x never',
      'ten',
      'tea',
      'Last',
    ]) {
      expect(validExpiryDate(value), value).toBe(true);
    }
    for (const value of ['', ' ', 'bogus', 'ja', 'febx', 'Mon', 'weeks', 'days.ago']) {
      expect(validExpiryDate(value), value).toBe(false);
    }
  });
});
