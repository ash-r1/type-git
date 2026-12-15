/**
 * The characters Go's strings.TrimSpace removes (unicode.IsSpace): ASCII spaces, U+0085, U+00A0
 * and the Unicode White_Space separators. JavaScript's trim() differs in U+0085 and U+FEFF.
 */
const GO_SPACE =
  '[\\t\\n\\v\\f\\r \\u0085\\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000]';
const GO_TRIM = new RegExp(`^${GO_SPACE}+|${GO_SPACE}+$`, 'g');

const BYTE_UNITS: Readonly<Record<string, number>> = {
  '': 1,
  b: 1,
  kb: 1000,
  mb: 1000 ** 2,
  gb: 1000 ** 3,
  tb: 1000 ** 4,
  pb: 1000 ** 5,
  kib: 1024,
  mib: 1024 ** 2,
  gib: 1024 ** 3,
  tib: 1024 ** 4,
  pib: 1024 ** 5,
};

/** Go's strings.TrimSpace. */
export function goTrimSpace(value: string): string {
  return value.replace(GO_TRIM, '');
}

/** Git LFS v3.8.0 tools/humanize.ParseByteUnit: the multiplier of a unit, or undefined. */
export function lfsByteUnit(value: unknown): number | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  // Go's strings.ToLower uses the simple case mapping, which lowers U+0130 to a plain i.
  const unit = goTrimSpace(value).replaceAll('\u0130', 'i').toLowerCase();
  return Object.hasOwn(BYTE_UNITS, unit) ? BYTE_UNITS[unit] : undefined;
}

/**
 * Git LFS v3.8.0 tools/humanize.ParseBytes: the number of bytes, or undefined where git-lfs
 * refuses the value. The number is the leading run of digits, dots and commas (commas dropped)
 * that strconv.ParseFloat reads; a Unicode digit outside ASCII in that run makes ParseFloat fail.
 * The rest is a unit for ParseByteUnit, and a product of 2^64 or more is refused.
 */
export function lfsBytes(value: unknown): number | undefined {
  if (typeof value !== 'string' && typeof value !== 'number') {
    return undefined;
  }
  const text = String(value);
  const run = /^[\p{Nd}.,]*/u.exec(text)![0];
  const digits = run.replaceAll(',', '');
  if (digits !== '' && !/^(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)$/.test(digits)) {
    return undefined;
  }
  const multiplier = lfsByteUnit(text.slice(run.length));
  if (multiplier === undefined) {
    return undefined;
  }
  const bytes = (digits === '' ? 0 : Number(digits)) * multiplier;
  return Number.isFinite(bytes) && bytes < 2 ** 64 ? Math.trunc(bytes) : undefined;
}

/**
 * pflag v1.0.9 stringSlice.Set (readAsCSV): the fields of the first record that Go's encoding/csv
 * reads from the value with its defaults, or undefined where it fails. The empty value is no field;
 * empty lines are skipped, a value made only of them reaches the end of input and fails, \r\n is
 * read as \n and one trailing \r is dropped. A field that starts with a double quote is quoted,
 * may hold commas, newlines and doubled quotes, and must close before a comma or the end of its
 * line; any other field must not hold a double quote. Lines after the first record are ignored.
 */
export function pflagCsv(value: string): string[] | undefined {
  if (value === '') {
    return [];
  }
  let rest = value;
  const readLine = (): string | undefined => {
    if (rest === '') {
      return undefined;
    }
    const end = rest.indexOf('\n');
    let line = end < 0 ? rest : rest.slice(0, end + 1);
    rest = end < 0 ? '' : rest.slice(end + 1);
    if (end < 0 && line.endsWith('\r')) {
      line = line.slice(0, -1);
    }
    return line.endsWith('\r\n') ? `${line.slice(0, -2)}\n` : line;
  };
  let line: string | undefined;
  do {
    line = readLine();
    if (line === undefined) {
      return undefined;
    }
  } while (line === '' || line === '\n');
  const fields: string[] = [];
  for (;;) {
    if (!line.startsWith('"')) {
      const comma = line.indexOf(',');
      const field =
        comma >= 0 ? line.slice(0, comma) : line.endsWith('\n') ? line.slice(0, -1) : line;
      if (field.includes('"')) {
        return undefined;
      }
      fields.push(field);
      if (comma < 0) {
        return fields;
      }
      line = line.slice(comma + 1);
      continue;
    }
    line = line.slice(1);
    let field = '';
    for (;;) {
      const quote = line.indexOf('"');
      if (quote >= 0) {
        field += line.slice(0, quote);
        line = line.slice(quote + 1);
        if (line.startsWith('"')) {
          field += '"';
          line = line.slice(1);
        } else if (line.startsWith(',')) {
          line = line.slice(1);
          break;
        } else if (line === '' || line === '\n') {
          fields.push(field);
          return fields;
        } else {
          return undefined;
        }
      } else if (line !== '') {
        field += line;
        line = readLine() ?? '';
      } else {
        return undefined;
      }
    }
    fields.push(field);
  }
}
