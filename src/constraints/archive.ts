/**
 * Read a C-style quoted string as quote.c:unquote_c_style does, starting at the opening quote.
 * Returns the index just past the closing quote, or `undefined` when Git refuses the quoting
 * (an unknown escape, a bad octal digit or no closing quote).
 */
function unquoteCStyle(value: string): number | undefined {
  let index = 1;
  while (index < value.length) {
    const char = value[index];
    if (char === '"') {
      return index + 1;
    }
    if (char !== '\\') {
      index += 1;
      continue;
    }
    const escaped = value[index + 1];
    if (escaped !== undefined && 'abfnrtv\\"'.includes(escaped)) {
      index += 2;
    } else if (escaped !== undefined && '0123'.includes(escaped)) {
      const octal = value.slice(index + 2, index + 4);
      if (!/^[0-7]{2}$/.test(octal)) {
        return undefined;
      }
      index += 4;
    } else {
      return undefined;
    }
  }
  return undefined;
}

/**
 * Whether archive.c:add_file_cb accepts an --add-virtual-file value: an unquoted path runs up to
 * the first ':', a value that starts with '"' is a C-style quoted path, which must be followed
 * by ':'. The path before the colon must not be empty; the content after it may be.
 */
export function validArchiveVirtualFile(value: unknown): boolean {
  if (typeof value !== 'string') {
    return value === undefined;
  }
  if (!value.startsWith('"')) {
    const colon = value.indexOf(':');
    return colon > 0;
  }
  const end = unquoteCStyle(value);
  // A quoted path that unquotes to nothing keeps the raw quotes as its name, so it is not empty.
  return end !== undefined && value[end] === ':';
}

/**
 * Whether the archive format that archive.c:archive_format_from_filename derives from an -o name
 * can only be tar: a name whose extension is .tar picks tar first, and a name without a '.' after
 * its first character matches no format, so tar is the default. Any other extension may name a
 * format from tar.<format>.command configuration. Returns false for those decided-tar names.
 */
export function archiveOutputLeavesFormatOpen(value: unknown): boolean {
  if (typeof value !== 'string') {
    return true;
  }
  if (value.length >= 5 && value.endsWith('.tar')) {
    return false;
  }
  return value.indexOf('.', 1) !== -1;
}
