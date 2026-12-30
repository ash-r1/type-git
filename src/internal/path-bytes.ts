/**
 * File names that are not valid UTF-8.
 *
 * Git prints a file name as the bytes it has on disk. With `-z` it does not quote them, so a name
 * that is not valid UTF-8 cannot be read as text without losing bytes: a text decoder turns each
 * invalid byte into U+FFFD, and two names that differ in such a byte read the same.
 *
 * The functions that return file names from `-z` output therefore read stdout as bytes and
 * decode it with {@link decodeEscaped}, which keeps each byte that is not part of valid UTF-8 as
 * a lone surrogate (U+DC80 to U+DCFF, as Python's `surrogateescape` does). Valid UTF-8 never
 * decodes to a lone surrogate, so these mark exactly the bytes that did not decode. The parsers
 * split the text as before; a file name then goes through {@link pathText}, which returns a name
 * that holds such bytes in Git's C-quoted form (`"caf\351.txt"`, as `git status` without `-z`
 * prints it with `core.quotePath`), and any other field goes through {@link plainText}, which
 * reads those bytes as U+FFFD as before. A name that is valid UTF-8 is returned as it is.
 */

const LONE_ESCAPE = /(?<![\uD800-\uDBFF])[\uDC80-\uDCFF]/;

const STRICT = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

/** The length of the valid UTF-8 sequence that starts at `i`, or 0 when none does. */
function sequenceLength(bytes: Uint8Array, i: number): number {
  const lead = bytes[i]!;
  if (lead < 0x80) {
    return 1;
  }
  let length: number;
  let low = 0x80;
  let high = 0xbf;
  if (lead >= 0xc2 && lead <= 0xdf) {
    length = 2;
  } else if (lead >= 0xe0 && lead <= 0xef) {
    length = 3;
    if (lead === 0xe0) {
      low = 0xa0;
    } else if (lead === 0xed) {
      high = 0x9f;
    }
  } else if (lead >= 0xf0 && lead <= 0xf4) {
    length = 4;
    if (lead === 0xf0) {
      low = 0x90;
    } else if (lead === 0xf4) {
      high = 0x8f;
    }
  } else {
    return 0;
  }
  if (i + length > bytes.length) {
    return 0;
  }
  const second = bytes[i + 1]!;
  if (second < low || second > high) {
    return 0;
  }
  for (let k = 2; k < length; k++) {
    const next = bytes[i + k]!;
    if (next < 0x80 || next > 0xbf) {
      return 0;
    }
  }
  return length;
}

/**
 * Decode `bytes` as UTF-8, keeping each byte that is not part of a valid sequence as the lone
 * surrogate U+DC00 + byte.
 */
export function decodeEscaped(bytes: Uint8Array): string {
  try {
    return STRICT.decode(bytes);
  } catch {
    // Not valid UTF-8: decode it here, escaping the bytes that do not decode.
  }
  // At most one UTF-16 code unit per byte.
  const units = new Uint16Array(bytes.length);
  let n = 0;
  let i = 0;
  while (i < bytes.length) {
    const lead = bytes[i]!;
    if (lead < 0x80) {
      units[n++] = lead;
      i += 1;
      continue;
    }
    const length = sequenceLength(bytes, i);
    if (length === 0) {
      units[n++] = 0xdc00 + lead;
      i += 1;
      continue;
    }
    let code = lead & (0xff >> (length + 1));
    for (let k = 1; k < length; k++) {
      code = (code << 6) | (bytes[i + k]! & 0x3f);
    }
    if (code >= 0x10000) {
      code -= 0x10000;
      units[n++] = 0xd800 + (code >> 10);
      units[n++] = 0xdc00 + (code & 0x3ff);
    } else {
      units[n++] = code;
    }
    i += length;
  }
  let text = '';
  const CHUNK = 8192;
  for (let at = 0; at < n; at += CHUNK) {
    text += String.fromCharCode(...units.subarray(at, Math.min(at + CHUNK, n)));
  }
  return text;
}

/** Whether `text` holds a byte that {@link decodeEscaped} kept. */
export function hasEscapedBytes(text: string): boolean {
  return LONE_ESCAPE.test(text);
}

/**
 * `text` as a text decoder reads Git's bytes: each sequence of kept bytes that is not UTF-8 becomes
 * one U+FFFD, as `TextDecoder` (and so the text-read output) gives it.
 */
export function plainText(text: string): string {
  return hasEscapedBytes(text) ? LOSSY.decode(escapedBytes(text)) : text;
}

const LOSSY = new TextDecoder('utf-8', { ignoreBOM: true });

/** The bytes Git printed, from text {@link decodeEscaped} made (the inverse of it). */
function escapedBytes(text: string): Uint8Array {
  const bytes = new Uint8Array(text.length * 3);
  let n = 0;
  for (let i = 0; i < text.length; i++) {
    let code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      const low = text.charCodeAt(i + 1);
      if (low >= 0xdc00 && low <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (low - 0xdc00);
        i += 1;
      }
    } else if (code >= 0xdc80 && code <= 0xdcff) {
      // A byte decodeEscaped kept (a lone low surrogate: the pair case is handled above).
      bytes[n++] = code - 0xdc00;
      continue;
    }
    if (code < 0x80) {
      bytes[n++] = code;
    } else if (code < 0x800) {
      bytes[n++] = 0xc0 | (code >> 6);
      bytes[n++] = 0x80 | (code & 0x3f);
    } else if (code < 0x10000) {
      bytes[n++] = 0xe0 | (code >> 12);
      bytes[n++] = 0x80 | ((code >> 6) & 0x3f);
      bytes[n++] = 0x80 | (code & 0x3f);
    } else {
      bytes[n++] = 0xf0 | (code >> 18);
      bytes[n++] = 0x80 | ((code >> 12) & 0x3f);
      bytes[n++] = 0x80 | ((code >> 6) & 0x3f);
      bytes[n++] = 0x80 | (code & 0x3f);
    }
  }
  return bytes.subarray(0, n);
}

/** Git's C escapes (quote.c `cq_lookup`); other control bytes, DEL and bytes >= 0x80 are octal. */
const C_ESCAPES: Readonly<Record<number, string>> = {
  7: '\\a',
  8: '\\b',
  9: '\\t',
  10: '\\n',
  11: '\\v',
  12: '\\f',
  13: '\\r',
  34: '\\"',
  92: '\\\\',
};

/**
 * An option key that only `diffEx()` passes to `diff()`: names stay as read (with the bytes that
 * are not valid UTF-8 kept as U+DC80 to U+DCFF), and `numstat` output is read the same way, so
 * that `diffEx()` pairs the two lists by the bytes Git printed before it quotes the names.
 */
export const KEEP_NAME_BYTES: unique symbol = Symbol('keepNameBytes');

/**
 * A file name as returned to the caller: the name itself when it is valid UTF-8, otherwise its
 * bytes in Git's C-quoted form with `core.quotePath` (`"caf\351.txt"`), the way `git status`,
 * `git ls-files` and `git clean` print it without `-z`.
 */
export function pathText(name: string): string {
  if (!hasEscapedBytes(name)) {
    return name;
  }
  const bytes = escapedBytes(name);
  let quoted = '"';
  for (const byte of bytes) {
    const escaped = C_ESCAPES[byte];
    if (escaped !== undefined) {
      quoted += escaped;
    } else if (byte < 0x20 || byte >= 0x7f) {
      quoted += `\\${byte.toString(8).padStart(3, '0')}`;
    } else {
      quoted += String.fromCharCode(byte);
    }
  }
  return `${quoted}"`;
}
