// Independent native oracle for the config completion closures (docs/design/audit-completion.md).
// The root command (legacy action options) and every config subcommand run each word and ordered
// pair of distinct words of its vocabulary crossed with operand shapes, in a fresh copy of a seed
// area holding a repository, a global and a system configuration file, a configuration file named
// by --file and a configuration blob, so accepted cases really execute. Outcomes that Git decides
// from the configuration it reads or the file system are recorded as delegated. The corpus
// witnesses the closures' mappings; it is not a completeness argument.
//
//   node scripts/config-closure-corpus.mjs [--check]
import { spawnSync } from 'node:child_process';
import { closeSync, cpSync, openSync, rmSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nativeOracleBaseEnv } from './native-oracle-env.mjs';

// Pinned to the release this scope was audited against until its re-audit
// (docs/design/audit-completion.md, workflow step 4).
const baseline = '2.56.1';

const check = process.argv.includes('--check');
const root = new URL('../', import.meta.url);
const base = await mkdtemp(join(tmpdir(), 'type-git-config-closure-'));
const seed = join(base, 'seed');
const area = join(base, 'area');
const directory = join(area, 'repo');
const env = {
  ...nativeOracleBaseEnv(),
  HOME: area,
  XDG_CONFIG_HOME: join(area, 'xdg'),
  GIT_CONFIG_GLOBAL: join(area, 'global.cfg'),
  GIT_CONFIG_SYSTEM: join(area, 'system.cfg'),
  GIT_CONFIG_COUNT: '0',
  LC_ALL: 'C',
  GIT_PAGER: 'cat',
  // edit succeeds without touching the file.
  GIT_EDITOR: 'true',
  GIT_TERMINAL_PROMPT: '0',
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.test',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.test',
  GIT_AUTHOR_DATE: '2001-01-01T00:00:00Z',
  GIT_COMMITTER_DATE: '2001-01-01T00:00:00Z',
};
delete env.GIT_CONFIG_NOSYSTEM;
/** Execute native Git with empty file-backed stdin. */
function git(args, cwd = directory) {
  const input = openSync(join(base, 'oracle-stdin'), 'r');
  try {
    const result = spawnSync('git', args, { cwd, env, stdio: [input, 'pipe', 'pipe'], encoding: 'utf8', timeout: 60000 });
    if (result.error || result.signal) throw result.error ?? new Error(`Git terminated: ${result.signal}`);
    return result;
  } finally {
    closeSync(input);
  }
}
const operand = (value) => ({ operand: value });
/** Spell tokens without importing production serialization: long values attach with '='. */
const serialize = (tokens) =>
  tokens.flatMap((token) =>
    !Array.isArray(token) ? [token.operand] : token.length === 1 ? token : token[0].startsWith('--') ? [`${token[0]}=${token[1]}`] : token,
  );
/** Refusals decided by argv in the baseline Git, labeled by refusal site. */
const RULES = [
  [/^usage: git config /, 'usage'],
  [/^error: wrong number of arguments, should be /, 'argc'],
  [/^error: only one config file at a time$/, 'one-location'],
  [/^error: only one type at a time$/, 'one-type'],
  [/^(?:error|fatal): unrecognized --type argument, /, 'type-name'],
  [/^fatal: (?:invalid URL scheme name or missing ':\/\/' suffix|missing host and scheme is not 'file:'|invalid %XX escape sequence|invalid characters in host name|invalid port number|a 'file:' URL may not have a port number|invalid '\.\.' path segment)$/, 'url'],
  [/^error: --get-color and variable type are incoherent$/, 'get-color-type'],
  [/^error: no action specified$/, 'no-action'],
  [/^error: --name-only is only applicable to --list or --get-regexp$/, 'name-only'],
  [/^error: --show-origin is only applicable to /, 'show-origin'],
  [/^error: --default is only applicable to --get$/, 'default'],
  [/^error: --comment is only applicable to /, 'comment'],
  [/^error: --fixed-value only applies with 'value-pattern'$/, 'fixed-value'],
  [/^fatal: --fixed-value only applies with /, 'fixed-value'],
  [/^fatal: --append cannot be used with /, 'append-value'],
  [/^fatal: --default= cannot be used with /, 'default-all-url'],
  [/^fatal: --url= cannot be used with /, 'url-mode'],
  [/^fatal: writing to stdin is not supported$/, 'write-stdin'],
  [/^fatal: writing config blobs is not supported$/, 'write-blob'],
  [/^fatal: editing stdin is not supported$/, 'edit-stdin'],
  [/^fatal: editing blobs is not supported$/, 'edit-blob'],
  [/^error: missing value to set to /, 'missing-value'],
  [/^error: (?:key does not contain a section|key does not contain variable name|invalid key): /, 'key'],
  [/^error: invalid key pattern: /, 'key-pattern'],
  [/^error: invalid pattern: /, 'value-pattern'],
  [/^fatal: bad (?:numeric|boolean) config value /, 'value-type'],
  [/^fatal: cannot parse color /, 'value-color'],
  [/^fatal: failed to format default config value: /, 'default-value'],
  [/^error: invalid color value: /, 'value-color'],
  [/^error: invalid section name: /, 'section'],
  [/^fatal: no multi-line comment allowed: /, 'comment-line'],
  [/^error: (?:unknown (?:option|switch)|(?:option|switch) `[^']*' (?:takes no value|requires a value)|ambiguous option)/, 'parse-options'],
  [/^error: options '.*' and '.*' cannot be used together$/, 'cmdmode'],
  [/^error: unknown subcommand: /, 'unknown-subcommand'],
];
/** Outcomes decided from the configuration that is read or the file system. */
const DELEGATED = [
  /^fatal: no such section: /,
  /^error: cannot overwrite multiple values with a single value$/,
  /^warning: /,
  /^fatal: unable to read config file /,
  /^fatal: bad config /,
  // Stored values are converted for --type and --expiry-date output.
  /^error: '.*' for '.*' is not a valid timestamp$/,
  /^fatal: bad (?:numeric|boolean) config value '.*' for '.*' in /,
  /^fatal: \$HOME not set$/,
  // Key and value patterns are compiled by the platform regcomp.
  /^error: invalid (?:key )?pattern: /,
  // A default is formatted only when the key is missing from the configuration.
  /^fatal: failed to format default config value: /,
  /^error: unable to parse default color value$/,
];

/** Diagnostics of value conversion (normalize_value, format_config, color parsing). */
const VALUE_TYPE = /^(?:fatal: bad (?:numeric|boolean) config value |error: invalid color value: |error: '.*' for '.*' is not a valid timestamp$)/;
const ACTIONS = ['--get', '--get-all', '--get-regexp', '--get-urlmatch', '--replace-all', '--add', '--unset', '--unset-all', '--rename-section', '--remove-section', '-l', '--list', '-e', '--edit', '--get-color', '--get-colorbool'];
/** Whether the case writes a value from argv: config set, or a legacy set, --add or --replace-all. */
const writes = (command, tokens) => {
  if (command === 'config set') return true;
  if (command !== 'config') return false;
  const action = tokens.filter((token) => Array.isArray(token) && ACTIONS.includes(token[0])).at(-1)?.[0];
  const operands = tokens.filter((token) => !Array.isArray(token)).length;
  return action === '--add' || action === '--replace-all' || (action === undefined && (operands === 2 || operands === 3));
};
/**
 * Value failures that no configuration can change: --get-colorbool parses its second operand as
 * 'command line', and an empty name is never found, so its color default is always parsed.
 */
const argvValue = (tokens, diagnostic) =>
  / for 'command line'$/.test(diagnostic) ||
  (tokens.find((token) => !Array.isArray(token))?.operand === '' && /^error: invalid color value: /.test(diagnostic));
/** Root cases with a typed option after --: Git's root parser drops the --, type-git refuses. */
const restricted = (row) =>
  row.command === 'config' &&
  (row.tokens.some((token, index) => Array.isArray(token) && token[0] === '--' && row.tokens.slice(index + 1).some(Array.isArray)) ||
    leadingDash(row.tokens));
/** Git also reads a dash-prefixed first operand after a leading -- as an option; type-git refuses it. */
const leadingDash = (tokens) =>
  Array.isArray(tokens[0]) && tokens[0].length === 1 && tokens[0][0] === '--' && !Array.isArray(tokens[1]) && tokens[1] !== undefined && tokens[1].operand.startsWith('-') && tokens[1].operand !== '-';
const LOCATIONS = [['--global'], ['--system'], ['--local'], ['--worktree'], ['-f', 'f.cfg'], ['--file', 'f.cfg'], ['--file', '-'], ['--blob', 'HEAD:b.cfg']];
const TYPES = [['--type', 'bool'], ['--type', 'color'], ['--type', 'bogus'], ['-t', 'int'], ['--bool'], ['--int'], ['--bool-or-int'], ['--bool-or-str'], ['--path'], ['--expiry-date'], ['--no-type']];
const DISPLAY = [['-z'], ['--name-only'], ['--show-origin'], ['--show-scope'], ['--show-names'], ['--no-show-names'], ['--includes'], ['--no-includes']];
const WORDS = {
  '': [...LOCATIONS, ...TYPES, ...DISPLAY, ['--get'], ['--get-all'], ['--get-regexp'], ['--get-urlmatch'], ['--replace-all'], ['--add'], ['--unset'], ['--unset-all'], ['--rename-section'], ['--remove-section'], ['-l'], ['--list'], ['-e'], ['--get-color'], ['--get-colorbool'], ['--default', 'd'], ['--comment', 'c'], ['--fixed-value'], ['--bogus']],
  list: [...LOCATIONS, ...TYPES, ...DISPLAY, ['--bogus']],
  get: [...LOCATIONS, ...TYPES, ...DISPLAY, ['--all'], ['--regexp'], ['--value', 'v1'], ['--fixed-value'], ['--url', 'https://h/x'], ['--default', 'd'], ['--bogus']],
  set: [...LOCATIONS, ...TYPES, ['--all'], ['--value', 'v1'], ['--fixed-value'], ['--comment', 'c'], ['--append'], ['--bogus']],
  unset: [...LOCATIONS, ['--all'], ['--value', 'v1'], ['--fixed-value'], ['--bogus']],
  'rename-section': [...LOCATIONS, ['--bogus']],
  'remove-section': [...LOCATIONS, ['--bogus']],
  edit: [...LOCATIONS, ['--bogus']],
};
const OPERANDS = {
  '': [[], [operand('a.k')], [operand('a.k'), operand('v')], [operand('a.k'), operand('v'), operand('w')], [operand('a.k'), operand('v'), operand('w'), operand('z')]],
  list: [[], [operand('x')]],
  get: [[], [operand('a.k')], [operand('m.k')], [operand('a.k'), operand('x')]],
  set: [[], [operand('a.k')], [operand('a.k'), operand('true')], [operand('m.k'), operand('v')], [operand('a.k'), operand('v'), operand('x')]],
  unset: [[], [operand('a.k')], [operand('m.k')], [operand('a.k'), operand('x')]],
  'rename-section': [[], [operand('s')], [operand('s'), operand('t')], [operand('s'), operand('t'), operand('x')]],
  'remove-section': [[], [operand('s')], [operand('s'), operand('x')]],
  edit: [[], [operand('x')]],
};
/** Boundary values of normalize_value (int64 and int ranges, units, strtoimax prefixes). */
const NUMBERS = [
    '',
    // C23 strtoimax reads a 0b prefix on the recorded glibc.
    '0b1',
    '0b',
    '0b2',
    '-0B1k',
    ' 0b1',
    '0b1g',
    `0b${'1'.repeat(63)}`,
    `0b1${'0'.repeat(63)}`,
    `0b1${'0'.repeat(30)}`,
    `0b1${'0'.repeat(31)}`,
    ' ',
    '1',
    '+1',
    '-1',
    ' 1',
    '1 ',
    '0x10',
    '0X1f',
    '0x',
    '010',
    '08',
    '0',
    '-0',
    '1k',
    '1K',
    '1m',
    '1g',
    '1t',
    '1kb',
    'k',
    '-k',
    '9223372036854775807',
    '9223372036854775808',
    '-9223372036854775808',
    '-9223372036854775809',
    '8589934591g',
    '8589934592g',
    '-8589934592g',
    '-8589934593g',
    '2147483647',
    '2147483648',
    '-2147483648',
    '-2147483649',
    '2097151k',
    '2097152k',
    '-2097152k',
    '-2097153k',
    '2047m',
    '2048m',
    '1g',
    '2g',
    '-2g',
    '-3g',
    'true',
    'TRUE',
    'Yes',
    'oN',
    'off',
    'no',
    'False',
    'x',
    '\t5',
    '0x7fffffffffffffff',
    '0x8000000000000000',
    '1.5',
    '1e3',
    '١',
  ];
/** color_parse words, attributes and RGB forms. */
const COLORS = [
    'red',
    'RED',
    'bold red',
    'red blue',
    'red blue green',
    'nope',
    '',
    ' ',
    '#fff',
    '#ffffff',
    '#ff',
    'brightred',
    'no-bold',
    'nobold',
    'reset',
    'normal',
    '255',
    '256',
    '-1',
    '-2',
    'italic',
    'ul',
    'red  blue',
    'default',
  ];
/** url_normalize schemes, user info, hosts, ports, escapes and dot segments. */
const URLS = [
    'https://h/x',
    'https://h',
    'https://',
    'http://h:80/',
    'http://h:0/',
    'http://h:00/',
    'http://h:/',
    'http://h:65535',
    'http://h:65536',
    'http://h:000080',
    'http://h:x',
    'https://h:443',
    'file:///x',
    'file://',
    'file://h/x',
    'file://:1/',
    'file://:/',
    'file://u@/',
    'x',
    '',
    '1a://h',
    'a+b.c-d://h',
    'h t://x',
    'https://u@h',
    'https://u:p@h',
    'https://%zz@h',
    'https://%41@h',
    'https://h%41',
    'https://h/a%2',
    'https://h/a%41',
    'https://h/..',
    'https://h/a/..',
    'https://h/a/../..',
    'https://h/./..',
    'https://h/%2e%2e',
    'https://h/a/%2E%2e/..',
    'https://h/?q=%zz',
    'https://h/#%',
    'https://h?x',
    'https://[::1]/',
    'https://[::1]:8080/',
    'https://h_x/',
    'https://h x/',
    'https://h:1:2/',
    'https://é/',
    'https://h/é',
    'https://@h',
    'https://h/../a',
    'https://h/a/./../..',
    'https://h:123456/',
    'http://h:99999/',
    'https://h/a?b/../..',
    'HTTPS://H',
    'https://u@:1/',
    'file://h:1/',
  ];
/** section_name_is_ok inputs for the new name of rename-section. */
const NEW_SECTIONS = [
    't',
    'T',
    't.sub',
    't.a b',
    '',
    '1',
    't_x',
    't-x',
    't.',
    't..x',
    '-t',
    'é',
    't x',
    '.t',
  ];
const KEYS = ['a.k', 'A.K', 'a', '.k', 'a.', 'a.b.k', 'a.B.k', 'a..k', '1a.k', 'a.1k', 'a-b.k', 'a_b.k', 'a.k-1', 'a.k_1', 'a. .k', 'a.x y.k', '', '-a.k', 'a.k.'];
const SECTIONS = ['s', 'S', 's.sub', 's.Sub', 's.a b', '', '1', 's_x', 's-x', 's.', 's..x', '-s'];
const TYPED_VALUES = {
  bool: ['true', 'false', 'yes', 'no', 'on', 'off', '1', '0', '', 'TRUE', 'x', '2'],
  int: ['1', '-1', '1k', '1m', '1g', '1K', 'x', '', '1x', '99999999999999999999', ' 1'],
  'bool-or-int': ['true', '1', 'x', '', '2k'],
  'bool-or-str': ['true', 'x', ''],
  path: ['~/x', 'x', '', ':(optional)x'],
  'expiry-date': ['now', 'never', 'bogus', '', '2.weeks.ago', '1'],
  color: ['red', 'bold', 'red blue', 'nope', '', '#ff0000', 'red blue green'],
};

try {
  await mkdir(seed);
  await mkdir(area);
  await writeFile(join(base, 'oracle-stdin'), '');
  if (git(['--version'], area).stdout.trim() !== `git version ${baseline}`) throw new Error(`The oracle requires Git ${baseline}`);
  // The value grammars restate the recorded libc: strtoimax reads the C23 0b prefix, and bool,
  // bool-or-int and int use 32-bit and 64-bit bounds. Stop when this Git build parses otherwise.
  for (const [type, value, valid] of [
    ['bool', '0b1', true],
    ['bool', '2147483647', true],
    ['bool', '2147483648', false],
    ['bool', '-2147483648', true],
    ['int', '0b1', true],
    ['int', '9223372036854775807', true],
    ['int', '9223372036854775808', false],
    ['int', '-9223372036854775808', true],
  ]) {
    const result = git(['-c', `probe.value=${value}`, 'config', 'get', `--type=${type}`, 'probe.value'], area);
    if ((result.status === 0) !== valid || (!valid && result.status !== 128)) {
      throw new Error(`Native integer profile differs from the recorded corpus: --type=${type} ${value}: ${result.status}`);
    }
  }
  await mkdir(directory);
  await writeFile(join(area, 'global.cfg'), '[a]\n\tk = g\n');
  await writeFile(join(area, 'system.cfg'), '[a]\n\tk = s\n');
  await writeFile(join(directory, 'f.cfg'), '[a]\n\tk = f\n[m]\n\tk = v1\n\tk = v2\n');
  await writeFile(join(directory, 'b.cfg'), '[a]\n\tk = b\n');
  for (const args of [
    ['init', '-qb', 'main'],
    ['add', 'b.cfg'],
    ['commit', '-q', '-m', 'seed'],
    ['config', 'a.k', 'v1'],
    ['config', 'm.k', 'v1'],
    ['config', '--add', 'm.k', 'v2'],
    ['config', 's.k', 'x'],
    ['config', 'color.c', 'red'],
    ['config', 'http.https://h/.k', 'u'],
  ]) {
    if (git(args).status !== 0) throw new Error(`Cannot seed oracle: ${args.join(' ')}`);
  }
  rmSync(seed, { recursive: true, force: true });
  cpSync(area, seed, { recursive: true });
  const cases = [];
  const unexpected = [];
  const seen = new Set();
  const record = (command, tokens, parser = false) => {
    const key = JSON.stringify([command, tokens, parser]);
    if (seen.has(key)) return;
    seen.add(key);
    rmSync(area, { recursive: true, force: true });
    cpSync(seed, area, { recursive: true });
    const sub = command === 'config' ? [] : [command.slice('config '.length)];
    const argv = ['config', ...sub, ...serialize(tokens)];
    const result = git(argv);
    // get and get-regexp exit 1 when nothing matches, unset exits 5, set exits 3 for a key
    // pattern that matches several values.
    if (![0, 1, 2, 3, 4, 5, 6, 128, 129, 255].includes(result.status)) {
      throw new Error(`Unclassified ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    result.stderr = result.stderr.replaceAll(area, '<area>');
    if (parser) {
      const valid = result.status === 0 || (result.status === 129 && result.stdout.startsWith('usage:') && !result.stderr);
      const diagnostic = result.stderr.split('\n')[0];
      const row = { command, tokens, argv, valid, delegated: false, parser: true, status: result.status, diagnostic };
      if (valid && restricted(row)) row.restricted = true;
      cases.push(row);
      return;
    }
    const lines = result.stderr.split('\n').filter((line) => line && !/^hint: /.test(line));
    const diagnostic = lines.find((line) => /^(?:usage|fatal|error):/.test(line)) ?? '';
    let site;
    let delegated = false;
    // A quiet exit 1 (no match), 5 (nothing to unset) or 3/6 with no diagnostic is a lookup
    // outcome decided by the configuration.
    if (result.status !== 0 && diagnostic === '') {
      delegated = true;
    } else if (result.status !== 0 && !writes(command, tokens) && VALUE_TYPE.test(diagnostic) && !argvValue(tokens, diagnostic)) {
      // Reads convert stored values, and a --default or --get-color default only when the key is
      // missing, so these failures depend on the configuration.
      delegated = true;
    } else if (result.status !== 0) {
      delegated = DELEGATED.some((pattern) => pattern.test(diagnostic));
      site = delegated ? undefined : RULES.find(([pattern]) => pattern.test(diagnostic))?.[1];
      if (!delegated && site === undefined) {
        unexpected.push(`${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
      }
    }
    // A help word reached by the parser prints usage on stdout and exits 129.
    const help = result.status === 129 && result.stdout.startsWith('usage:') && !result.stderr;
    const row = { command, tokens, argv, valid: result.status === 0 || help, delegated: delegated && !help, status: result.status, diagnostic, ...(site ? { site } : {}) };
    if (row.valid && leadingDash(tokens)) row.restricted = true;
    cases.push(row);
  };
  for (const [sub, words] of Object.entries(WORDS)) {
    const command = sub ? `config ${sub}` : 'config';
    for (const tail of OPERANDS[sub]) {
      record(command, tail);
      for (const first of words) {
        record(command, [first, ...tail]);
        for (const second of words) if (first !== second) record(command, [first, second, ...tail]);
      }
    }
  }
  for (const key of KEYS) {
    record('config get', [operand(key)]);
    record('config set', [operand(key), operand('v')]);
    record('config unset', [operand(key)]);
    record('config get', [['--regexp'], operand(key)]);
    record('config', [operand(key)]);
    record('config', [operand(key), operand('v')]);
    record('config', [['--unset'], operand(key)]);
    record('config', [['--get-all'], operand(key)]);
    record('config', [['--unset-all'], operand(key)]);
    record('config', [['--add'], operand(key), operand('v')]);
    record('config', [['--replace-all'], operand(key), operand('v')]);
    record('config', [operand(key), operand('v'), operand('x')]);
    record('config', [['--get-urlmatch'], operand(key), operand('https://h/x')]);
    record('config', [['--get-color'], operand(key)]);
    record('config', [['--get-colorbool'], operand(key)]);
    record('config set', [['--all'], operand(key), operand('v')]);
    record('config get', [['--url', 'https://h/x'], operand(key)]);
  }
  for (const pattern of ['a.*', '(', 'a[', '*']) {
    record('config get', [['--regexp'], operand(pattern)]);
    record('config get', [['--value', pattern], operand('m.k')]);
    record('config unset', [['--value', pattern], operand('m.k')]);
    record('config', [['--get-regexp'], operand(pattern)]);
    record('config', [['--get'], operand('m.k'), operand(pattern)]);
  }
  for (const section of SECTIONS) {
    record('config rename-section', [operand('s'), operand(section)]);
    record('config rename-section', [operand(section), operand('t')]);
    record('config remove-section', [operand(section)]);
    record('config', [['--rename-section'], operand('s'), operand(section)]);
    record('config', [['--remove-section'], operand(section)]);
  }
  for (const [type, values] of Object.entries(TYPED_VALUES)) {
    for (const value of values) {
      record('config set', [['--type', type], operand('n.k'), operand(value)]);
      record('config', [['--type', type], operand('n.k'), operand(value)]);
      record('config', [['--type', type], ['--add'], operand('n.k'), operand(value)]);
      record('config', [['--type', type], ['--replace-all'], operand('n.k'), operand(value)]);
      record('config', [['--type', type], operand('n.k'), operand(value), operand('x')]);
      record('config get', [['--type', type], ['--default', value], operand('n.k')]);
      record('config', [['--type', type], ['--default', value], ['--get'], operand('n.k')]);
    }
  }
  for (const type of ['int', 'bool', 'bool-or-int', 'bool-or-str', 'path', 'expiry-date']) {
    for (const value of NUMBERS) record('config set', [['--type', type], ['--'], operand('n.k'), operand(value)]);
  }
  for (const value of COLORS) record('config set', [['--type', 'color'], ['--'], operand('n.k'), operand(value)]);
  for (const url of URLS) {
    record('config get', [['--url', url], operand('http.k')]);
    record('config', [['--get-urlmatch'], operand('http.k'), operand(url)]);
  }
  for (const section of NEW_SECTIONS) record('config rename-section', [operand('s'), operand(section)]);
  // cmd_config_get prints an empty name with --type=color and a default through get_color.
  for (const key of ['', 'n.k', 'a']) {
    for (const def of ['red', '', 'nope']) {
      record('config get', [['--type', 'color'], ['--default', def], operand(key)]);
      record('config get', [['--type', 'int'], ['--default', def], operand(key)]);
      record('config', [['--type', 'color'], ['--default', def], ['--get'], operand(key)]);
      // Only --url is checked before the get_color branch; --regexp and --value take it too.
      record('config get', [['--type', 'color'], ['--default', def], ['--regexp'], operand(key)]);
      record('config get', [['--type', 'color'], ['--default', def], ['--value', 'x'], operand(key)]);
    }
    record('config get', [['--type', 'color'], operand(key)]);
    record('config get', [['--type', 'color'], ['--default', 'red'], ['--no-default'], operand(key)]);
  }
  // git_config_prepare_comment_string refuses a newline before the value is normalized.
  for (const comment of ['c', 'a\nb', '\n', '# c', '']) {
    record('config set', [['--comment', comment], operand('n.k'), operand('x')]);
    record('config set', [['--comment', comment], ['--type', 'int'], operand('n.k'), operand('x')]);
    record('config set', [['--comment', comment], operand('bad'), operand('x')]);
    record('config', [['--comment', comment], operand('n.k'), operand('x')]);
    record('config', [['--comment', comment], ['--add'], operand('n.k'), operand('x')]);
    record('config', [['--comment', comment], ['--replace-all'], operand('n.k'), operand('x'), operand('y')]);
    record('config', [['--comment', comment], ['--get'], operand('n.k')]);
  }
  for (const value of ['red', 'nope', '']) {
    record('config', [['--get-color'], operand('color.c'), operand(value)]);
    record('config', [['--get-color'], operand('n.k'), operand(value)]);
  }
  // get_colorbool parses its second operand with git_config_bool before reading any configuration.
  for (const value of ['true', 'false', 'x', 'yes', '', '1', '-1', '2', 'auto', '0b1', '2147483648', '99999999999999']) {
    record('config', [['--get-colorbool'], operand('color.ui'), operand(value)]);
    record('config', [['--get-colorbool'], operand(''), operand(value)]);
  }
  // An empty name is never found, so --get-color always parses its default.
  for (const value of ['red', 'nope', '', 'red blue green']) record('config', [['--get-color'], operand(''), operand(value)]);
  // cmd_config's subcommand pass drops a leading --, so cmd_config_actions reads the next words as
  // options up to the first operand that is not one.
  for (const word of ['-l', '--list', '-x', '--bogus', '-h', '--get', '--', '-e', '-', 'a.k']) {
    for (const tail of [[], [operand('a.k')], [operand('a.k'), operand('v')]]) record('config', [['--'], operand(word), ...tail]);
  }
  record('config', [['--'], operand('a.k'), operand('-l')]);
  record('config', [['--get'], ['--'], operand('-x')]);
  record('config', [['--global'], ['--'], operand('-l')]);
  record('config', [['--get'], ['--'], operand('--'), operand('-x')]);
  for (const url of ['https://h/x', 'x', '', 'https://']) {
    record('config get', [['--url', url], operand('http.k')]);
    record('config', [['--get-urlmatch'], operand('http.k'), operand(url)]);
  }
  // Parse-options words from the pinned option tables: every long prefix, its negations and value
  // suffixes, single-dash spellings and short clusters, each followed by two help words so that
  // a successful parse ends at usage without touching the configuration.
  const upstream = JSON.parse(await readFile(new URL('spec/upstream/git-option-tables.json', root), 'utf8'));
  const tables = upstream.files.find((file) => file.file === 'builtin/config.c').tables;
  const FUNCTIONS = { '': 'cmd_config_actions', list: 'cmd_config_list', get: 'cmd_config_get', set: 'cmd_config_set', unset: 'cmd_config_unset', 'rename-section': 'cmd_config_rename_section', 'remove-section': 'cmd_config_remove_section', edit: 'cmd_config_edit' };
  for (const [sub, fn] of Object.entries(FUNCTIONS)) {
    const command = sub ? `config ${sub}` : 'config';
    const options = tables.find((table) => table.function === fn && table.name === 'opts').options;
    const words = new Set(['--n', '--no', '--no-', '--unknown']);
    for (const option of options) if (option.long) {
      for (const name of [option.long, `no-${option.long}`, `no-no-${option.long}`]) {
        for (let size = 1; size <= name.length; size++) words.add(`--${name.slice(0, size)}`);
      }
    }
    const sequences = [];
    for (const word of [...words].sort()) for (const suffix of ['', '=', '=1', '=bool']) sequences.push([operand(word + suffix), ['-h'], ['-h']]);
    for (const option of options) {
      if (option.short) for (const word of [`-${option.short}`, `-${option.short}h`, `-x${option.short}h`, `-${option.short}xh`]) sequences.push([operand(word), ['-h'], ['-h']]);
      if (option.long) sequences.push([operand(`-${option.long}`), ['-h'], ['-h']]);
    }
    sequences.push([operand('x'), ['-h']], [['-h'], operand('-unknown')], [['--'], ['-h']], [operand('--end-of-options'), ['-h']], ...(sub ? [[['--help'], operand('-unknown')]] : []));
    for (const word of ['--git-completion-helper', '--git-completion-helper-all']) sequences.push([[word]]);
    for (const tokens of sequences) record(command, tokens, true);
  }
  if (unexpected.length > 0) throw new Error(`Unexpected diagnostics:\n${unexpected.join('\n')}`);
  const fixture = `${JSON.stringify(
    {
      profile:
        `Git ${baseline}; fresh copy of a seed area: repo on main with a committed b.cfg and local a.k, multi-valued m.k, s.k, color.c and an http URL section, global and system files each setting a.k, a file f.cfg; single words and ordered pairs of distinct words per subcommand and for the legacy actions crossed with operand shapes, keys, key and value patterns, section names, typed values and defaults, colors and URLs; parse-options words from the pinned option tables before two help words, and completion helpers; GIT_EDITOR=true; empty file-backed stdin`,
      cases,
    },
    null,
    2,
  )}\n`;
  const typeRows = [];
  const taken = new Map();
  // Keys, URLs, section names and typed values are checked at run time only, like commit dates.
  const untyped = (row) =>
    row.tokens.some((token) => Array.isArray(token) && token[0] === '--bogus') ||
    ['key', 'url', 'section', 'value-type', 'value-color', 'default-color', 'comment-line'].includes(row.site) ||
    row.restricted === true ||
    // A raw operand that Git reads as an option is refused at run time (the literal operand
    // check); the config scopes have no literal first-pass parser at the type level.
    row.tokens.some((token) => !Array.isArray(token) && token.operand.length > 1 && token.operand.startsWith('-'));
  for (const row of cases.filter((candidate) => !candidate.delegated && !untyped(candidate))) {
    const family = `${row.command}:${row.parser ? 'parser:' : ''}${row.site ?? ''}:${row.diagnostic.replace(/'(?!--)[^']*'/g, "''")}:${row.tokens.length}`;
    if ((taken.get(family) ?? 0) < 2) {
      taken.set(family, (taken.get(family) ?? 0) + 1);
      typeRows.push(row);
    }
  }
  const types = `// Generated by node scripts/config-closure-corpus.mjs from independent Git outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument, GitCommandName } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\ntype Accepted<C extends GitCommandName, A extends readonly GitCommandArgument<C>[]> = [CheckedCommandArguments<C, A>] extends [never] ? false : true;\nexport type NativeConfigClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<${JSON.stringify(row.command)}, ${JSON.stringify(row.tokens)}> extends ${row.valid} ? true : false>,`).join('\n')}\n];\n`;
  const outputs = [
    [new URL('test/fixtures/config-closure-corpus.json', root), fixture],
    [new URL('test/types/config-closure-corpus.ts', root), types],
  ];
  for (const [url, text] of outputs) {
    if (check) {
      if ((await readFile(url, 'utf8')) !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent config closure outcomes.`);
} finally {
  await rm(base, { recursive: true, force: true });
}
