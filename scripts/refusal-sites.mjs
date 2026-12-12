// Enumerate the refusal sites of named C functions in the pinned Git source.
//
// A complete audit closure (spec/command-audit.json, "closure") lists the functions it
// audited and maps every refusal site in them to a disposition. This extractor is the
// source-side half of that check: import-refusal-sites.mjs records its output in
// spec/upstream/git-refusal-sites.json, verify-upstream.mjs reproduces that snapshot from
// the pinned source, and command-coverage.mjs compares every closure with the snapshot.
// It is deliberately syntactic: it finds call sites and same-file function references; it
// does not decide which of them are reachable from argv. BUG() is an internal invariant,
// not a refusal, and is not listed.

/** Calls that end the command, print usage or report an error back to it. */
export const REFUSAL_CALLS = [
  'die',
  'die_errno',
  'die_message',
  'die_message_errno',
  'die_for_incompatible_opt2',
  'die_for_incompatible_opt3',
  'die_for_incompatible_opt4',
  'usage',
  'usagef',
  'usage_with_options',
  'usage_msg_opt',
  'usage_msg_optf',
  'show_usage_if_asked',
  'show_usage_with_options_if_asked',
  'error',
  'error_errno',
  'error_with_usage',
  'exit',
];

/** Offset just past the string or char literal starting at `start`. */
function literalEnd(source, start) {
  const quote = source[start];
  let i = start + 1;
  while (i < source.length && source[i] !== quote && source[i] !== '\n') {
    i += source[i] === '\\' ? 2 : 1;
  }
  return i + 1;
}

/**
 * Two offset-preserving views of the source: `code` blanks comments only, `scan` also
 * blanks the contents of string and char literals so text inside them never reads as a
 * call or a brace.
 */
export function views(source) {
  let code = '';
  let scan = '';
  for (let i = 0; i < source.length; ) {
    const c = source[i];
    if (c === '/' && source[i + 1] === '*') {
      const end = source.indexOf('*/', i + 2);
      const stop = end < 0 ? source.length : end + 2;
      const blank = source.slice(i, stop).replace(/[^\n]/g, ' ');
      code += blank;
      scan += blank;
      i = stop;
    } else if (c === '/' && source[i + 1] === '/') {
      const end = source.indexOf('\n', i);
      const stop = end < 0 ? source.length : end;
      code += ' '.repeat(stop - i);
      scan += ' '.repeat(stop - i);
      i = stop;
    } else if (c === '"' || c === "'") {
      const stop = literalEnd(source, i);
      code += source.slice(i, stop);
      scan += c + ' '.repeat(Math.max(0, stop - i - 2)) + source[stop - 1];
      i = stop;
    } else {
      code += c;
      scan += c;
      i += 1;
    }
  }
  return { code, scan };
}

/** Offset of the bracket matching the opener at `start` in a literal-blanked text. */
function matching(scan, start) {
  const open = scan[start];
  const close = { '(': ')', '{': '}' }[open];
  let depth = 0;
  for (let i = start; i < scan.length; i += 1) {
    if (scan[i] === open) depth += 1;
    else if (scan[i] === close && --depth === 0) return i;
  }
  throw new Error(`Unbalanced ${open} at offset ${start}`);
}

/** Names of all top-level function definitions in a literal-blanked text. */
export function definedFunctions(scan) {
  const names = new Set();
  for (const match of scan.matchAll(/^(?:[A-Za-z_][^;{}()\n=]*?[\s*])?([A-Za-z_]\w*)\s*\(/gm)) {
    const params = match.index + match[0].length - 1;
    const after = matching(scan, params) + 1;
    if (/^\s*\{/.test(scan.slice(after))) names.add(match[1]);
  }
  return names;
}

/** Body offsets of the top-level definition of `name`; throw when missing or ambiguous. */
export function functionBody(scan, name) {
  const pattern = new RegExp(`^(?:[A-Za-z_][^;{}()\\n=]*?[\\s*])?${name}\\s*\\(`, 'gm');
  const bodies = [];
  for (const match of scan.matchAll(pattern)) {
    const params = match.index + match[0].length - 1;
    const after = matching(scan, params) + 1;
    const rest = scan.slice(after).match(/^\s*\{/);
    if (!rest) continue; // a prototype
    const open = after + rest[0].length - 1;
    bodies.push({ start: open, end: matching(scan, open) + 1 });
  }
  if (bodies.length !== 1) throw new Error(`${name}: expected one definition, found ${bodies.length}`);
  return bodies[0];
}

/** Decode one C string literal body; escapes are read left to right. */
const decode = (body) =>
  body.replace(/\\(.)/g, (_, c) => ({ n: '\n', t: '\t', '"': '"', '\\': '\\' })[c] ?? `\\${c}`);

/**
 * The message alternatives of one argument: adjacent literals concatenate, and a top-level
 * conditional yields one alternative per branch. A non-literal argument is kept as its
 * normalized expression in angle brackets.
 */
function messages(argument) {
  const inner = unwrap(argument.trim());
  if (inner !== argument.trim()) return messages(inner);
  const parts = splitTopLevel(argument, '?');
  if (parts.length === 2) {
    const [, branches] = parts;
    const [yes, no] = splitTopLevel(branches, ':');
    if (no !== undefined) return [...messages(yes), ...messages(no)];
  }
  const literals = [...argument.matchAll(/"((?:[^"\\\n]|\\.)*)"/g)].map((m) => decode(m[1]));
  if (literals.length) return [literals.join('')];
  return [`<${argument.replace(/\s+/g, ' ').trim()}>`];
}

/** The expression inside parentheses that enclose all of `text`, or `text` itself. */
function unwrap(text) {
  if (!text.startsWith('(')) return text;
  const { scan } = views(text);
  return matching(scan, 0) === text.length - 1 ? text.slice(1, -1).trim() : text;
}

/** Split at the first top-level occurrence of `separator`, ignoring literals and brackets. */
function splitTopLevel(text, separator) {
  const { scan } = views(text);
  let depth = 0;
  for (let i = 0; i < scan.length; i += 1) {
    const c = scan[i];
    if ('([{'.includes(c)) depth += 1;
    else if (')]}'.includes(c)) depth -= 1;
    else if (c === separator && depth === 0) return [text.slice(0, i), text.slice(i + 1)];
  }
  return [text];
}

/** Split a call's argument list at top-level commas, using the blanked view for structure. */
function splitArguments(code, scan) {
  const args = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < scan.length; i += 1) {
    const c = scan[i];
    if ('([{'.includes(c)) depth += 1;
    else if (')]}'.includes(c)) depth -= 1;
    else if (c === ',' && depth === 0) {
      args.push(code.slice(start, i).trim());
      start = i + 1;
    }
  }
  if (code.slice(start).trim()) args.push(code.slice(start).trim());
  return args;
}

/** Whether an argument is exactly one C string literal (possibly wrapped in _() or N_()). */
const isLiteral = (arg) => /^(?:N?_\()?\s*"(?:[^"\\\n]|\\.)*"\s*\)?$/.test(arg);

/** Text of the call's diagnostic, or null for calls that carry none. */
function siteTexts(call, args) {
  if (call.startsWith('die_for_incompatible_opt')) {
    return [args.filter((_, i) => i % 2 === 1).map((arg) => messages(arg).join('|')).join(' / ')];
  }
  if (call === 'usage_with_options' || call === 'show_usage_with_options_if_asked' || call === 'show_usage_if_asked') {
    return [null];
  }
  if (call === 'exit') return [`exit ${args[0] ?? ''}`.trim()];
  const formats = messages(args[0] ?? '');
  // Literal format arguments ("--long", "-z") tell apart sites sharing one format.
  const literals = args.slice(1).map((arg) => (isLiteral(arg) ? messages(arg)[0] : null));
  const suffix = literals.some((l) => l !== null) ? ` [${literals.map((l) => l ?? '*').join(', ')}]` : '';
  return formats.map((format) => format + suffix);
}

/**
 * Refusal sites of one function, in source order. `text` is the diagnostic format for
 * message calls (one site per conditional branch), the option names for
 * die_for_incompatible_optN, the status for exit, and null for usage calls without a
 * message. `line` is 1-based in the original file.
 */
export function refusalSites(source, name) {
  const { code, scan } = views(source);
  const body = functionBody(scan, name);
  const text = scan.slice(body.start, body.end);
  const pattern = new RegExp(`\\b(${REFUSAL_CALLS.join('|')})\\s*\\(`, 'g');
  const sites = [];
  for (const match of text.matchAll(pattern)) {
    // Skip member accesses and identifiers that merely end with a call name.
    const before = text[match.index - 1];
    if (before && /[\w.>]/.test(before)) continue;
    const open = body.start + match.index + match[0].length - 1;
    const close = matching(scan, open);
    const args = splitArguments(code.slice(open + 1, close), scan.slice(open + 1, close));
    const line = code.slice(0, body.start + match.index).split('\n').length;
    for (const site of siteTexts(match[1], args)) {
      sites.push({ function: name, call: match[1], text: site, line });
    }
  }
  return sites;
}

/**
 * Same-file functions that a function calls or references (option callbacks appear as
 * bare identifiers in option tables). A closure must list each of them or waive it.
 */
export function referencedFunctions(source, name) {
  const { scan } = views(source);
  const defined = definedFunctions(scan);
  const body = functionBody(scan, name);
  const found = new Set();
  for (const match of scan.slice(body.start, body.end).matchAll(/\b[A-Za-z_]\w*\b/g)) {
    if (match[0] !== name && defined.has(match[0])) found.add(match[0]);
  }
  return [...found].sort();
}

/** Commands that end a shell frontend or print its usage (git-sh-setup and the shell). */
export const SHELL_REFUSAL_COMMANDS = ['usage', 'die', 'exit'];

/**
 * Body line ranges of the shell functions of a script. `main` is the top-level code outside
 * every function definition. A definition is `name()` at column 0 with its body between a
 * `{` and the next `}` at column 0.
 */
function shellFunctions(source) {
  const lines = source.split('\n');
  const functions = new Map();
  const inside = new Array(lines.length).fill(false);
  for (let i = 0; i < lines.length; i += 1) {
    const match = /^([A-Za-z_]\w*)\s*\(\)\s*(\{)?\s*$/.exec(lines[i]);
    if (!match) continue;
    let open = match[2] ? i : i + 1;
    if (!match[2] && !/^\{\s*$/.test(lines[open] ?? '')) continue;
    let close = open + 1;
    while (close < lines.length && !/^\}\s*$/.test(lines[close])) close += 1;
    if (functions.has(match[1])) throw new Error(`${match[1]}: expected one definition`);
    functions.set(match[1], { from: open + 1, to: close });
    for (let j = i; j <= close; j += 1) inside[j] = true;
  }
  const main = [];
  for (let i = 0; i < lines.length; i += 1) if (!inside[i]) main.push(i);
  return { lines, functions, main };
}

/** Line indexes of one shell function (or `main`); throw when it is missing. */
function shellBody(source, name) {
  const { lines, functions, main } = shellFunctions(source);
  if (name === 'main') return { lines, indexes: main, functions };
  const body = functions.get(name);
  if (!body) throw new Error(`${name}: expected one definition, found 0`);
  const indexes = [];
  for (let i = body.from; i < body.to; i += 1) indexes.push(i);
  return { lines, indexes, functions };
}

/** A shell line with comments and quoted text blanked, so only command words remain. */
function shellCode(line) {
  let out = '';
  let quote = null;
  for (let i = 0; i < line.length; i += 1) {
    const c = line[i];
    if (quote) {
      if (c === '\\' && quote === '"') {
        out += '  ';
        i += 1;
      } else if (c === quote) {
        quote = null;
        out += c;
      } else out += ' ';
    } else if (c === '#' && (i === 0 || /\s/.test(line[i - 1]))) break;
    else if (c === '"' || c === "'") {
      quote = c;
      out += c;
    } else out += c;
  }
  return out;
}

const indent = (line) => /^\s*/.exec(line)[0].replace(/\t/g, '        ').length;

/**
 * What reaches a shell `usage`: the enclosing case arm (with ": empty value" for the inline
 * `case "$2" in '')` check of a detached value) or the enclosing `if` or `while` condition.
 */
function shellCondition(lines, index, before) {
  const own = indent(lines[index]);
  for (let i = index - (/case\s/.test(before) ? 0 : 1); i >= 0; i -= 1) {
    const line = shellCode(lines[i]);
    if (!line.trim() || (i !== index && indent(line) >= own)) continue;
    if (i === index) continue;
    const arm = /^\s*(\S.*?)\)\s*$/.exec(line);
    if (arm) return /case\s/.test(before) ? `${arm[1]}: empty value` : arm[1];
    if (/^\s*(then|else|do)\s*$/.test(line)) {
      for (let j = i - 1; j >= 0; j -= 1) {
        const head = /^\s*(if|elif|while)\s+(.*)$/.exec(lines[j]);
        if (head && indent(lines[j]) === indent(line)) {
          const condition = `${head[1]} ${head[2].trim()}`;
          return /else/.test(line) ? `else of ${condition}` : condition;
        }
      }
    }
    const head = /^\s*(if|elif|while)\s+(.*?);\s*then\s*$/.exec(lines[i]);
    if (head) return `${head[1]} ${head[2].trim()}`;
    return lines[i].trim();
  }
  return null;
}

/**
 * Refusal sites of one shell function (or `main`), in source order. `text` is the first
 * quoted argument of `die` (the eval_gettext or gettext text inside it when present), null
 * for `usage`, and the status for `exit`.
 */
export function shellRefusalSites(source, name) {
  const { lines, indexes } = shellBody(source, name);
  const pattern = new RegExp(
    `(?:^|[;&|(){]|\\b(?:then|else|do))\\s*(${SHELL_REFUSAL_COMMANDS.join('|')})(?=\\s|;|$|\\))`,
    'g',
  );
  const sites = [];
  for (const index of indexes) {
    const code = shellCode(lines[index]);
    for (const match of code.matchAll(pattern)) {
      const call = match[1];
      const at = match.index + match[0].length;
      const rest = lines[index].slice(at);
      let text = null;
      if (call === 'usage') text = shellCondition(lines, index, code.slice(0, match.index));
      if (call === 'exit') text = `exit ${/^\s*(\S*)/.exec(rest)[1].replace(/;$/, '')}`.trim();
      else if (call === 'die') {
        const translated = /^\s*"\$\((?:eval_)?gettext "((?:[^"\\]|\\.)*)"\)"/.exec(rest)?.[1];
        text = translated ?? /^\s*"((?:[^"\\]|\\.)*)"/.exec(rest)?.[1] ?? rest.trim();
      }
      sites.push({ function: name, call, text, line: index + 1 });
    }
  }
  return sites;
}

/** Same-file shell functions that a shell function (or `main`) calls by name. */
export function shellReferencedFunctions(source, name) {
  const { lines, indexes, functions } = shellBody(source, name);
  const found = new Set();
  for (const index of indexes) {
    for (const match of shellCode(lines[index]).matchAll(/[A-Za-z_][\w-]*/g)) {
      if (match[0] !== name && functions.has(match[0])) found.add(match[0]);
    }
  }
  return [...found].sort();
}

// Git LFS (Go). The commands package of the pinned git-lfs release ends a command through a
// few helpers in commands/commands.go; cobra argument validators refuse argv before Run.

/** Calls that end a git-lfs command with a diagnostic or a status, or validate its operands. */
export const GO_REFUSAL_CALLS = [
  'Exit',
  'ExitWithError',
  'ExitWithCode',
  'FullError',
  'LoggedError',
  'Panic',
  'os.Exit',
  'cobra.ExactArgs',
  'cobra.MinimumNArgs',
  'cobra.MaximumNArgs',
  'cobra.RangeArgs',
  'cobra.NoArgs',
  'cobra.OnlyValidArgs',
];
/**
 * Package helpers that only print (Print, Error) or are the refusal calls themselves. They
 * are not references a closure must list: a call to them is either a site or output.
 */
const GO_SINKS = new Set(['Print', 'Error', ...GO_REFUSAL_CALLS.filter((call) => !call.includes('.'))]);

/** Offset just past the Go literal ("...", `raw` or 'r') starting at `start`. */
function goLiteralEnd(source, start) {
  const quote = source[start];
  if (quote === '`') {
    const end = source.indexOf('`', start + 1);
    return end < 0 ? source.length : end + 1;
  }
  let i = start + 1;
  while (i < source.length && source[i] !== quote && source[i] !== '\n') i += source[i] === '\\' ? 2 : 1;
  return i + 1;
}

/** Offset-preserving views of Go source: `code` blanks comments, `scan` also literal contents. */
export function goViews(source) {
  let code = '';
  let scan = '';
  for (let i = 0; i < source.length; ) {
    const c = source[i];
    if (c === '/' && (source[i + 1] === '*' || source[i + 1] === '/')) {
      const block = source[i + 1] === '*';
      const end = block ? source.indexOf('*/', i + 2) : source.indexOf('\n', i);
      const stop = end < 0 ? source.length : block ? end + 2 : end;
      const blank = source.slice(i, stop).replace(/[^\n]/g, ' ');
      code += blank;
      scan += blank;
      i = stop;
    } else if (c === '"' || c === '`' || c === "'") {
      const end = goLiteralEnd(source, i);
      const literal = source.slice(i, end);
      code += literal;
      scan += c + literal.slice(1, -1).replace(/[^\n]/g, ' ') + literal.slice(-1);
      i = end;
    } else {
      code += c;
      scan += c;
      i += 1;
    }
  }
  return { code, scan };
}

/**
 * Top-level Go functions of one file, keyed by name; a method is keyed `Type.name`. Each
 * entry is the body's [start, end) offsets in the scan view, braces excluded.
 */
export function goFunctions(scan) {
  const found = new Map();
  for (const match of scan.matchAll(/^func\s+(?:\(\s*\w*\s*\*?\s*(\w+)[^)]*\)\s*)?(\w+)\s*\(/gm)) {
    const name = match[1] ? `${match[1]}.${match[2]}` : match[2];
    const params = match.index + match[0].length - 1;
    const afterParams = matching(scan, params) + 1;
    // gofmt ends the signature line with the body's opening brace.
    const lineEnd = scan.indexOf('\n', afterParams);
    const line = scan.slice(afterParams, lineEnd < 0 ? scan.length : lineEnd);
    const open = afterParams + line.lastIndexOf('{');
    if (open < afterParams) continue;
    const close = matching(scan, open);
    found.set(name, { start: open + 1, end: close });
  }
  return found;
}

/** Package-level function names (methods as `Type.name`) defined in a set of Go files. */
export function goPackageFunctions(sources) {
  const names = new Set();
  for (const source of sources) for (const name of goFunctions(goViews(source).scan).keys()) names.add(name);
  return names;
}

function goBody(source, name) {
  const { code, scan } = goViews(source);
  const body = goFunctions(scan).get(name);
  if (!body) throw new Error(`Go function ${name} not found`);
  return { code, scan, body };
}

const goDecode = (literal) =>
  literal.startsWith('`') ? literal.slice(1, -1) : decode(literal.slice(1, -1));

/** Diagnostic text of a Go refusal call. */
function goSiteText(call, args) {
  if (call === 'ExitWithCode' || call === 'os.Exit') return `exit ${args[0] ?? ''}`.trim();
  if (call.startsWith('cobra.')) return `${call.slice(6)}(${args.join(', ')})`;
  // LoggedError and Panic take the error first and the message second.
  const message = call === 'LoggedError' || call === 'Panic' ? args[1] : args[0];
  if (message === undefined) return `<${args.join(', ')}>`;
  const literals = [...message.matchAll(/"(?:[^"\\\n]|\\.)*"|`[^`]*`/g)].map((m) => goDecode(m[0]));
  if (!literals.length) return `<${message.replace(/\s+/g, ' ').trim()}>`;
  // tr.Tr.GetN(singular, plural, n, ...) carries both forms.
  return /\bGetN\s*\(/.test(message) ? literals.slice(0, 2).join('|') : literals[0];
}

/** Refusal sites of one Go function (or `Type.method`), in source order. */
export function goRefusalSites(source, name) {
  const { code, scan, body } = goBody(source, name);
  const text = scan.slice(body.start, body.end);
  const calls = GO_REFUSAL_CALLS.map((call) => call.replace('.', '\\.')).join('|');
  const sites = [];
  for (const match of text.matchAll(new RegExp(`(?<![\\w.])(${calls})\\s*\\(`, 'g'))) {
    const open = body.start + match.index + match[0].length - 1;
    const close = matching(scan, open);
    const args = splitArguments(code.slice(open + 1, close), scan.slice(open + 1, close));
    const line = code.slice(0, body.start + match.index).split('\n').length;
    sites.push({ function: name, call: match[1], text: goSiteText(match[1], args), line });
  }
  // cobra.OnlyValidArgs is passed as a value, not called.
  for (const match of text.matchAll(/(?<![\w.])cobra\.OnlyValidArgs\b(?!\s*\()/g)) {
    const line = code.slice(0, body.start + match.index).split('\n').length;
    sites.push({ function: name, call: 'cobra.OnlyValidArgs', text: 'OnlyValidArgs', line });
  }
  return sites.sort((a, b) => a.line - b.line);
}

/**
 * Package functions that a Go function calls or passes as a value (RegisterCommand takes the
 * Run function by name). Methods reached through a value are not enumerated. The output and
 * refusal helpers are sinks, not references.
 */
export function goReferencedFunctions(source, name, packageFunctions) {
  const { scan, body } = goBody(source, name);
  const found = new Set();
  for (const match of scan.slice(body.start, body.end).matchAll(/(?<![\w.])[A-Za-z_]\w*\b/g)) {
    const word = match[0];
    if (word !== name && packageFunctions.has(word) && !GO_SINKS.has(word)) found.add(word);
  }
  return [...found].sort();
}
