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

/** The character classes wildmatch v2.0.1 knows, after strings.ToLower. */
const WILDMATCH_CLASSES = new Set([
  'alnum',
  'alpha',
  'blank',
  'cntrl',
  'digit',
  'graph',
  'lower',
  'print',
  'punct',
  'space',
  'upper',
  'xdigit',
]);
const WILDMATCH_ESCAPES = '\\[]*?#';

/** Whether wildmatch v2.0.1 parseComponent reads one path component without a panic. */
function wildmatchComponent(component: string): boolean {
  let s = component;
  while (s !== '') {
    const first = s[0];
    if (first === '\\') {
      if (s.length < 2) {
        return false;
      }
      s = s.slice(2);
    } else if (first === '[') {
      let i = 1;
      while (i < s.length) {
        if (s[i] === '^' || s[i] === '!') {
          i += 1;
        } else if (s.startsWith('[:', i)) {
          const close = s.indexOf(':]', i) - i;
          if (close < 0) {
            return false;
          }
          if (close === 1) {
            i += 2;
            continue;
          }
          // Go's simple case mapping lowers U+0130 to a plain i.
          const name = s
            .slice(i + 2, i + close)
            .replaceAll('İ', 'i')
            .toLowerCase();
          if (!WILDMATCH_CLASSES.has(name)) {
            return false;
          }
          i += close + 2;
        } else if (s[i] === '-' || s[i] === '\\') {
          // A range reads the byte after the dash, and an escape the byte after it.
          if (i + 1 >= s.length) {
            return false;
          }
          i += 2;
        } else if (s[i] === ']') {
          break;
        } else {
          i += 1;
        }
      }
      s = i + 1 < s.length ? s.slice(i + 1) : '';
    } else if (first === '?' || first === '*') {
      s = s.slice(1);
    } else {
      const special = s.search(/[[*?\\]/);
      s = special < 0 ? '' : s.slice(special);
    }
  }
  return true;
}

/**
 * Git LFS v3.8.0 lfs checkout operand: rootedPathPatterns hands each operand, unsplit and
 * untrimmed, to filepathfilter.NewPattern and so to wildmatch v2.0.1, which panics (exit 2) on a
 * component lfsWildmatchPatterns describes. At the top of the working tree the operand is used as
 * is; below it, filepath.Rel cleans the path, so a `..` drops the component before it. Returns
 * false only when the cleaned operand still holds such a component, so the panic happens in every
 * directory. An operand with a backslash (a separator on Windows, an escape elsewhere), an
 * absolute one, one with a volume name (an ASCII character and a colon) and one whose `..` climbs
 * above where it starts depend on the platform or the location and are accepted.
 */
export function lfsCheckoutPattern(value: string): boolean {
  // Go's Windows volume test reads the second byte, so only an ASCII first character can start
  // a volume name: any other one is two or more UTF-8 bytes.
  const volume = value.charCodeAt(0) < 0x80 && value[1] === ':';
  if (value.includes('\\') || value.startsWith('/') || volume) {
    return true;
  }
  const kept: string[] = [];
  for (const part of value.split('/')) {
    if (part === '..') {
      // Climbing out of the directory git-lfs runs in can come back through a directory whose
      // name filepath.Rel then absorbs, so what follows depends on the location.
      if (kept.pop() === undefined) {
        return true;
      }
    } else if (part !== '' && part !== '.') {
      kept.push(part);
    }
  }
  return kept.every((part) => part === '**' || wildmatchComponent(part));
}

/**
 * Git LFS v3.8.0 --include and --exclude: tools.CleanPaths splits the value at commas, trims each
 * pattern and drops one trailing slash or backslash, and filepathfilter.NewPattern hands each
 * pattern to wildmatch v2.0.1 NewWildmatch. That turns a backslash before anything but \[]*?# into
 * a slash, splits the pattern at slashes and panics on an unknown character class ([:name:]), an
 * unclosed one ([: without :]) or a range or escape that ends the component. Returns whether
 * every pattern parses. Case folding (core.ignorecase) lowers the pattern first, which changes
 * none of these.
 */
export function lfsWildmatchPatterns(value: string): boolean {
  if (goTrimSpace(value) === '') {
    return true;
  }
  return value.split(',').every((raw) => {
    let pattern = goTrimSpace(raw);
    if (pattern.endsWith('/') || pattern.endsWith('\\')) {
      pattern = pattern.slice(0, -1);
    }
    let escaped = '';
    for (let i = 0; i < pattern.length; ) {
      if (pattern[i] === '\\') {
        if (i + 1 < pattern.length && WILDMATCH_ESCAPES.includes(pattern[i + 1]!)) {
          escaped += pattern.slice(i, i + 2);
          i += 2;
        } else {
          escaped += '/';
          i += 1;
        }
      } else {
        escaped += pattern[i];
        i += 1;
      }
    }
    return escaped.split('/').every((part) => part === '**' || wildmatchComponent(part));
  });
}
