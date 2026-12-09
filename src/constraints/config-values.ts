/**
 * Argv-decided value grammars of `git config`, restated from Git 2.55.0.
 *
 * - `validConfigUrl`: urlmatch.c url_normalize (no globs), used by `--url` and `--get-urlmatch`.
 * - `validConfigSectionName`: config.c section_name_is_ok for the new name of rename-section.
 * - `validConfigSetValue`: builtin/config.c normalize_value for a value written with a type.
 */
import { gitBoolean } from './git-boolean.js';
import { type GitIntegerParser, parseGitInteger } from './git-integer.js';
import { validGitColor } from './ref-format.js';

const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const DIGIT = '0123456789';
const SCHEME_CHARS = `${ALPHA}${DIGIT}+.-`;
const HOST_CHARS = `${ALPHA}${DIGIT}.-_[:]`;

/** strspn over byte values. */
function span(bytes: Uint8Array, from: number, to: number, set: string): number {
  let index = from;
  while (index < to && set.includes(String.fromCharCode(bytes[index] as number))) {
    index++;
  }
  return index - from;
}

/** Index of the first byte at or after `from` that is in `set`, or `bytes.length`. */
function cspan(bytes: Uint8Array, from: number, set: string): number {
  let index = from;
  while (index < bytes.length && !set.includes(String.fromCharCode(bytes[index] as number))) {
    index++;
  }
  return index;
}

const isHex = (byte: number | undefined): boolean =>
  byte !== undefined &&
  ((byte >= 0x30 && byte <= 0x39) ||
    (byte >= 0x41 && byte <= 0x46) ||
    (byte >= 0x61 && byte <= 0x66));

/**
 * append_normalized_escapes: every '%' needs two hex digits. Returns the normalized text, where
 * any escaped or unsafe byte becomes a three-character escape, or undefined.
 */
function escapes(bytes: Uint8Array, from: number, to: number): string | undefined {
  let out = '';
  for (let index = from; index < to; index++) {
    let byte = bytes[index] as number;
    let escaped = false;
    if (byte === 0x25) {
      if (to - index - 1 < 2 || !isHex(bytes[index + 1]) || !isHex(bytes[index + 2])) {
        return undefined;
      }
      byte = Number.parseInt(
        String.fromCharCode(bytes[index + 1] as number, bytes[index + 2] as number),
        16,
      );
      index += 2;
      escaped = true;
    }
    const char = String.fromCharCode(byte);
    // Escaped reserved characters stay escaped; the exact spelling is irrelevant for validity
    // except that it never forms a '.' or '..' segment.
    if (
      byte <= 0x1f ||
      byte >= 0x7f ||
      ' <>"%{}|\\^`'.includes(char) ||
      (escaped && ":/?#[]@!$&'()*+,;=".includes(char))
    ) {
      out += `%${byte.toString(16).toUpperCase().padStart(2, '0')}`;
    } else {
      out += char;
    }
  }
  return out;
}

/** Whether urlmatch.c url_normalize (allow_globs = 0) accepts `url`. */
export function validConfigUrl(url: unknown): boolean {
  if (typeof url !== 'string') {
    return false;
  }
  const bytes = new TextEncoder().encode(url);
  const length = bytes.length;
  const scheme = span(bytes, 0, length, SCHEME_CHARS);
  if (
    scheme === 0 ||
    !ALPHA.includes(String.fromCharCode(bytes[0] as number)) ||
    scheme + 3 > length ||
    bytes[scheme] !== 0x3a ||
    bytes[scheme + 1] !== 0x2f ||
    bytes[scheme + 2] !== 0x2f
  ) {
    return false;
  }
  const isFile = url.slice(0, scheme).toLowerCase() === 'file';
  let at = scheme + 3;
  const slash = cspan(bytes, at, '/?#');
  const atSign = bytes.indexOf(0x40, at);
  if (atSign >= 0 && atSign < slash) {
    if (atSign > at && escapes(bytes, at, atSign) === undefined) {
      return false;
    }
    at = atSign + 1;
  }
  let hasHost = true;
  if (at >= length || ':/?#'.includes(String.fromCharCode(bytes[at] as number))) {
    if (!isFile) {
      return false;
    }
    hasHost = false;
  }
  // colon_ptr starts just before slash_ptr and may stop at the byte before the host.
  let colon = slash - 1;
  while (colon > at && bytes[colon] !== 0x3a && bytes[colon] !== 0x5d) {
    colon--;
  }
  if (bytes[colon] !== 0x3a) {
    colon = slash;
  } else if (!hasHost && colon < slash && colon + 1 !== slash) {
    return false;
  }
  if (span(bytes, at, length, HOST_CHARS) < colon - at) {
    return false;
  }
  let cursor = Math.max(at, colon);
  if (colon < slash) {
    cursor = colon + 1;
    while (cursor < slash && bytes[cursor] === 0x30) {
      cursor++;
    }
    if (cursor === slash && bytes[cursor - 1] === 0x30) {
      cursor--;
    }
    const port = new TextDecoder().decode(bytes.slice(cursor, slash));
    const schemeName = url.slice(0, scheme).toLowerCase();
    if (
      port !== '' &&
      !(port === '80' && schemeName === 'http') &&
      !(port === '443' && schemeName === 'https')
    ) {
      if (span(bytes, cursor, slash, DIGIT) < slash - cursor) {
        return false;
      }
      const value = slash - cursor <= 5 ? Number(port) : 0;
      if (value === 0 || value > 65535) {
        return false;
      }
    }
    cursor = slash;
  }
  // Path segments: '.' and '..' are folded, and '..' above the root is refused.
  let norm = '/';
  const root = 0;
  if (bytes[cursor] === 0x2f) {
    cursor++;
  }
  for (;;) {
    const segmentStart = norm.length;
    const next = cspan(bytes, cursor, '/?#');
    const segment = escapes(bytes, cursor, next);
    if (segment === undefined) {
      return false;
    }
    norm += segment;
    let skipSlash = false;
    if (segment === '.') {
      if (segmentStart === root + 1) {
        norm = norm.slice(0, -1);
        skipSlash = true;
      } else {
        norm = norm.slice(0, -2);
      }
    } else if (segment === '..') {
      let previous = norm.length - 3;
      if (previous === root) {
        return false;
      }
      do {
        previous--;
      } while (norm[previous] !== '/');
      if (previous === root) {
        norm = norm.slice(0, previous + 1);
        skipSlash = true;
      } else {
        norm = norm.slice(0, previous);
      }
    }
    cursor = next;
    if (bytes[cursor] !== 0x2f) {
      break;
    }
    cursor++;
    if (!skipSlash) {
      norm += '/';
    }
  }
  return cursor >= length || escapes(bytes, cursor, length) !== undefined;
}

/** config.c section_name_is_ok: nonempty, and ASCII alphanumerics or '-' before the first dot. */
export function validConfigSectionName(name: unknown): boolean {
  if (typeof name !== 'string' || name === '') {
    return false;
  }
  const head = name.split('.')[0] as string;
  return /^[A-Za-z0-9-]*$/.test(head);
}

const INT64: GitIntegerParser = { kind: 'integer', signed: true, bits: 64 };

/**
 * builtin/config.c normalize_value for `--type=<type>` with a value from argv: int is a 64-bit
 * integer with an optional unit (git_parse_int64), bool and bool-or-int are boolean text or a
 * 32-bit int, color passes color_parse; other types store the value unchanged.
 */
export function validConfigSetValue(type: unknown, value: unknown): boolean {
  if (typeof value !== 'string') {
    return false;
  }
  switch (type) {
    case 'int':
      return parseGitInteger(value, INT64) !== undefined;
    case 'bool':
    case 'bool-or-int':
      // Boolean text or a 32-bit int, which includes the C23 0b prefix on the recorded libc.
      return gitBoolean(value) !== undefined;
    case 'color':
      return validGitColor(value);
    default:
      return true;
  }
}
