import { describe, expect, it } from 'vitest';
import { decodeEscaped, hasEscapedBytes, pathText, plainText } from './path-bytes.js';

const bytes = (...values: number[]): Uint8Array => new Uint8Array(values);
const utf8 = (text: string): Uint8Array => new TextEncoder().encode(text);

describe('path-bytes', () => {
  it('decodes valid UTF-8 as it is', () => {
    for (const text of [
      '',
      'a.txt',
      'ü.txt',
      '日本.txt',
      '😀 x',
      '\uFEFFbom',
      'tab\there\nline"q\\',
    ]) {
      const decoded = decodeEscaped(utf8(text));
      expect(decoded).toBe(text);
      expect(hasEscapedBytes(decoded)).toBe(false);
      expect(pathText(decoded)).toBe(text);
      expect(plainText(decoded)).toBe(text);
    }
  });

  it.each([
    // Latin-1 "café.txt"
    [bytes(0x63, 0x61, 0x66, 0xe9, 0x2e, 0x74, 0x78, 0x74), '"caf\\351.txt"'],
    // Shift_JIS "日本.txt": 0x7b ('{') is a byte of its own.
    [bytes(0x93, 0xfa, 0x96, 0x7b, 0x2e, 0x74, 0x78, 0x74), '"\\223\\372\\226{.txt"'],
    // Valid UTF-8 next to an invalid byte is quoted byte by byte, as Git quotes it.
    [Uint8Array.of(...utf8('ü'), 0xff), '"\\303\\274\\377"'],
    // Special characters in the same name are escaped as Git escapes them.
    [
      Uint8Array.of(...utf8('a\tb\n"c\\'), 0x07, 0x7f, 0x01, 0xe9),
      '"a\\tb\\n\\"c\\\\\\a\\177\\001\\351"',
    ],
    // A truncated sequence, an overlong form, a surrogate and a code point past U+10FFFF.
    [bytes(0xe6, 0x97), '"\\346\\227"'],
    [bytes(0xc0, 0xaf), '"\\300\\257"'],
    [bytes(0xed, 0xa0, 0x80), '"\\355\\240\\200"'],
    [bytes(0xf4, 0x90, 0x80, 0x80), '"\\364\\220\\200\\200"'],
  ])('quotes a name that is not valid UTF-8 (%#)', (name, quoted) => {
    const decoded = decodeEscaped(name);
    expect(hasEscapedBytes(decoded)).toBe(true);
    expect(pathText(decoded)).toBe(quoted);
    expect(plainText(decoded)).not.toMatch(/[\uDC80-\uDCFF]/);
  });

  it('keeps names that differ in an invalid byte apart', () => {
    const a = pathText(decodeEscaped(bytes(0x61, 0xe8)));
    const b = pathText(decodeEscaped(bytes(0x61, 0xe9)));
    expect(a).not.toBe(b);
    // plainText reads both as U+FFFD, as a text decoder does.
    expect(plainText(decodeEscaped(bytes(0x61, 0xe9)))).toBe('a\uFFFD');
  });

  it('keeps the valid parts of a record and its separators', () => {
    const record = Uint8Array.of(...utf8('?? ü '), 0xe9, 0, ...utf8('1 .M x'), 0);
    const text = decodeEscaped(record);
    const [first, second] = text.split('\0');
    expect(pathText((first as string).slice(3))).toBe('"\\303\\274 \\351"');
    expect(second).toBe('1 .M x');
  });

  it('does not read the low half of a surrogate pair as a kept byte', () => {
    // U+1F080 is D83C DC80 in UTF-16.
    const text = decodeEscaped(utf8('\u{1F080}'));
    expect(hasEscapedBytes(text)).toBe(false);
    expect(pathText(text)).toBe('\u{1F080}');
  });
});
