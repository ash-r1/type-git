// Independent native oracle for the submodule completion closures
// (docs/design/audit-completion.md). git-submodule.sh parses the frontend words of each
// subcommand by hand and forwards them to `git submodule--helper <subcommand>`, whose
// parse-options pass and checks run next. Every single word of a fixed vocabulary per
// subcommand runs with each operand shape, and ordered pairs of distinct words run with the
// first operand shapes. Each case runs in a fresh copy of a superproject with one submodule,
// so state-changing subcommands do not affect each other. Outcomes decided by the
// repository, the submodule state or the file system are recorded as delegated. The corpus
// witnesses the closures' mappings; it is not a completeness argument.
//
//   node scripts/submodule-closure-corpus.mjs [--check]
import { spawnSync } from 'node:child_process';
import { closeSync, openSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nativeOracleBaseEnv } from './native-oracle-env.mjs';

// Pinned to the release this scope was audited against until its re-audit
// (docs/design/audit-completion.md, workflow step 4).
const baseline = '2.56.1';

const check = process.argv.includes('--check');
const root = new URL('../', import.meta.url);
const base = await mkdtemp(join(tmpdir(), 'type-git-submodule-closure-'));
const seed = join(base, 'seed');
const env = {
  ...nativeOracleBaseEnv(),
  HOME: base,
  XDG_CONFIG_HOME: base,
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_COUNT: '1',
  GIT_CONFIG_KEY_0: 'protocol.file.allow',
  GIT_CONFIG_VALUE_0: 'always',
  GIT_ALLOW_PROTOCOL: 'file',
  LC_ALL: 'C',
  GIT_PAGER: 'cat',
  GIT_EDITOR: 'true',
  GIT_TERMINAL_PROMPT: '0',
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.test',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.test',
  GIT_AUTHOR_DATE: '2026-01-01T00:00:00Z',
  GIT_COMMITTER_DATE: '2026-01-01T00:00:00Z',
};
/** Execute native Git with empty file-backed stdin and report abnormal termination. */
function git(args, cwd) {
  const input = openSync(join(base, 'oracle-stdin'), 'r');
  try {
    const result = spawnSync('git', args, {
      cwd,
      env,
      stdio: [input, 'pipe', 'pipe'],
      encoding: 'utf8',
      timeout: 60000,
    });
    if (result.error || result.signal) throw result.error ?? new Error(`Git terminated: ${result.signal}`);
    return result;
  } finally {
    closeSync(input);
  }
}
const operand = (value) => ({ operand: value });
/** The typed API spells -q/--quiet of these subcommands before the subcommand word. */
const BEFORE = new Set(['summary', 'absorbgitdirs']);
/** Long options join their value with "="; short options take it as the next word. */
function serialize(scope, tokens) {
  const sub = scope.split(' ')[1];
  const before = [];
  const words = [];
  for (const token of tokens) {
    if (!Array.isArray(token)) words.push(token.operand);
    else if (sub && BEFORE.has(sub) && ['-q', '--quiet'].includes(token[0])) before.push(token[0]);
    else if (token.length === 1) words.push(token[0]);
    else if (token[0].startsWith('--')) words.push(`${token[0]}=${token[1]}`);
    else words.push(token[0], String(token[1]));
  }
  return ['submodule', ...before, ...(sub ? [sub] : []), ...words];
}
/** Refusals decided by argv in the baseline Git, labeled by obligation. */
const RULES = [
  [/^usage: git submodule \[--quiet\] \[--cached\]$/, 'frontend-usage'],
  [/^usage: git submodule(?:--helper)? /, 'helper-usage'],
  [/^error: unknown (?:option|switch) /, 'helper-options'],
  [/^error: (?:option|switch) `[^']+' (?:expects|requires|takes no value)/, 'option-values'],
  [/^error: (?:option|switch) `[^']+' isn't numeric|^error: option `[^']+' expects a numerical value/, 'option-values'],
  [/^fatal: options '[^']+' and '[^']+' cannot be used together$/, 'exclusive'],
  [/^fatal: --branch or --default required$/, 'set-branch-selection'],
  [/^error: pathspec and --all are incompatible$/, 'deinit-paths'],
  [/^fatal: Use '--all' if you really want to deinitialize all submodules$/, 'deinit-paths'],
  [/^fatal: empty string is not a valid pathspec/, 'empty-pathspec'],
  [/^fatal: unknown ref storage format '.*'$/, 'option-values'],
  [/^fatal: invalid filter-spec '.*'$/, 'option-values'],
  [/^fatal: data too large to fit into virtual memory space$/, 'update-jobs'],
  [/^BUG: run-command\.c:\d+: you must provide a non-zero number of processes!$/, 'update-jobs'],
  [/^fatal: '.*' is not a valid submodule name$/, 'add-name'],
  [/^fatal: .*: '.*' is outside repository at '.*'$/, 'add-path'],
  [/^fatal: repo URL: '.*' must be absolute or begin with \.\/\|\.\.\/$/, 'add-repository'],
  [/^fatal: No directory name could be guessed\.$/, 'add-path'],
];
/** Refusals decided by the repository, the submodule state or the file system. */
const DELEGATED = [
  [/^error: pathspec '.*' did not match any file\(s\) known to git$/, 'pathspec'],
  [/^fatal: run_command returned non-zero status/, 'foreach-command'],
  // An empty path is mapped when .gitmodules says so (submodule.<name>.path = "").
  [/^fatal: no submodule mapping found in \.gitmodules for path '.*'$/, 'gitmodules'],
  [/^exit 1$/, 'gitmodules'],
  [/^fatal: '.+' already exists in the index$/, 'index'],
  [/^fatal: repository '.+' does not exist$/, 'repository'],
  // An empty --reference or --branch fails only when add clones (an existing repository at
  // the path is added as it is).
  [/^fatal: path '' does not exist$/, 'repository'],
  [/^fatal: 'origin\/' is not a commit and a branch '' cannot be created from it$/, 'repository'],
];

/** Option values that type-git refuses wherever they occur. */
const INVALID_VALUES = new Set(['-b:', '-n:', '-j:', '--filter:', '--filter:bogus', '--depth:x', '--jobs:x', '--summary-limit:x']);
/**
 * Refusals that only the runtime builder decides: the add path after normalization, the
 * guessed path and --name (their scalar types are broad strings). A literal empty path is
 * refused by the compiler too.
 */
function runtimeOnly(row) {
  if (row.command !== 'submodule add' || row.valid) return false;
  if (['add-path', 'add-name'].includes(row.site)) return true;
  const path = row.tokens.filter((token) => !Array.isArray(token))[1]?.operand;
  return ['helper-options', 'empty-pathspec'].includes(row.site) && path !== '';
}

/**
 * type-git restrictions: words it cannot spell (an unknown option, or "--" for foreach, still
 * refused after a help request), and an invalid option value that Git never checks because a
 * help request exits first or a later occurrence replaces it (the shell forwards only the
 * last value; type-git checks every occurrence).
 */
function restricted(scope, tokens, valid) {
  if (!valid) return undefined;
  const forced = tokens.some((token) => Array.isArray(token) && ['-f', '--force'].includes(token[0]));
  const path = tokens.filter((token) => !Array.isArray(token))[1]?.operand;
  // git add takes some dash words (-v) as its own options; type-git refuses them all.
  const help = tokens.some((token) => Array.isArray(token) && token[0] === '-h');
  if (scope === 'submodule add' && !forced && !help && /^(?:\.\/)*-[^/]*$/.test(path ?? '')) {
    return 'unforced-dash-path';
  }
  if (tokens.some((token) => Array.isArray(token) && token[0] === '--bogus')) return 'unknown-word';
  if (scope === 'submodule foreach' && tokens.some((token) => Array.isArray(token) && token[0] === '--')) {
    return 'unknown-word';
  }
  if (tokens.some((token) => Array.isArray(token) && token.length === 2 && INVALID_VALUES.has(`${token[0]}:${token[1]}`))) {
    return 'invalid-value';
  }
  return undefined;
}

function classify(scope, tokens, result) {
  const output = result.stderr + result.stdout;
  // The shell answers -h with its usage (exit 0 as the first word, exit 1 elsewhere); the
  // helper answers with its own usage (exit 129). Either is a help exit.
  const help =
    [0, 1, 129].includes(result.status) &&
    tokens.some((token) => Array.isArray(token) && token[0] === '-h') &&
    /^usage: git submodule/m.test(output) &&
    !/^(?:error|fatal):/m.test(result.stderr);
  const refused = result.status !== 0 && !help;
  const diagnostic =
    result.stderr.split('\n').find((line) => /^(?:fatal|error|usage|BUG):/.test(line)) ??
    result.stdout.split('\n').find((line) => /^usage:/.test(line)) ??
    (refused ? `exit ${result.status}` : '');
  const site = refused ? RULES.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
  const delegated = refused && site === undefined ? DELEGATED.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
  return { help, refused, diagnostic, site, delegated };
}

const URL_OPERAND = operand('../up');
/** Vocabulary and operand shapes per scope; pairs use the words marked for pairing. */
const SCOPES = {
  submodule: {
    words: [['-q'], ['--quiet'], ['--cached'], ['-h'], ['--bogus']],
    operands: [[]],
  },
  'submodule status': {
    words: [['-q'], ['--quiet'], ['--cached'], ['--recursive'], ['-h'], ['--bogus']],
    operands: [[], [operand('sub')], [operand('nope')], [operand('')], [['--'], operand('sub')], [['--'], operand('-x')]],
  },
  'submodule init': {
    words: [['-q'], ['--quiet'], ['-h'], ['--bogus']],
    operands: [[], [operand('sub')], [operand('nope')], [operand('')], [['--'], operand('-x')]],
  },
  'submodule sync': {
    words: [['-q'], ['--quiet'], ['--recursive'], ['-h'], ['--bogus']],
    operands: [[], [operand('sub')], [operand('nope')], [operand('')], [['--'], operand('-x')]],
  },
  'submodule absorbgitdirs': {
    words: [['-q'], ['--quiet'], ['--super-prefix', 'x/'], ['--no-super-prefix'], ['-h'], ['--bogus']],
    operands: [[], [operand('sub')], [operand('nope')], [operand('')], [['--'], operand('-x')]],
  },
  'submodule foreach': {
    words: [['-q'], ['--quiet'], ['--recursive'], ['-h'], ['--bogus']],
    operands: [[], [operand('true')], [operand('true'), operand('x')], [operand('false')], [operand('')], [['--'], operand('true')]],
  },
  'submodule deinit': {
    words: [['-q'], ['--quiet'], ['-f'], ['--force'], ['--all'], ['-h'], ['--bogus']],
    operands: [[], [operand('sub')], [operand('nope')], [operand('')], [['--'], operand('sub')], [['--'], operand('-x')]],
  },
  'submodule set-url': {
    words: [['-q'], ['--quiet'], ['-h'], ['--bogus']],
    operands: [[], [operand('sub')], [operand('sub'), URL_OPERAND], [operand('sub'), URL_OPERAND, operand('x')], [operand('nope'), URL_OPERAND], [operand(''), URL_OPERAND], [operand('sub'), operand('')], [['--'], operand('sub'), URL_OPERAND]],
  },
  'submodule set-branch': {
    words: [['-q'], ['--quiet'], ['-d'], ['--default'], ['-b', 'topic'], ['-b', ''], ['--branch', 'topic'], ['--branch', ''], ['-h'], ['--bogus']],
    operands: [[], [operand('sub')], [operand('sub'), operand('x')], [operand('nope')], [operand('')], [['--'], operand('sub')]],
  },
  'submodule summary': {
    words: [['-q'], ['--quiet'], ['--cached'], ['--files'], ['--for-status'], ['-n', '1'], ['-n', '0'], ['-n', ''], ['--summary-limit', '0'], ['--summary-limit', '-1'], ['--summary-limit', 'x'], ['-h'], ['--bogus']],
    operands: [[], [operand('HEAD')], [operand('HEAD'), operand('sub')], [operand('sub')], [operand('nope')], [operand('')], [['--'], operand('sub')]],
  },
  'submodule add': {
    words: [['-q'], ['--quiet'], ['-f'], ['--force'], ['--progress'], ['-b', 'main'], ['-b', ''], ['--branch', 'main'], ['--branch', ''], ['--reference', '../up'], ['--reference', ''], ['--ref-format', 'files'], ['--ref-format', 'bogus'], ['--dissociate'], ['--name', 'n'], ['--name', ''], ['--name', 'a/..'], ['--depth', '1'], ['--depth', 'x'], ['-h'], ['--bogus']],
    operands: [[], [URL_OPERAND], [URL_OPERAND, operand('new')], [URL_OPERAND, operand('new'), operand('x')], [operand('')], [URL_OPERAND, operand('')], [URL_OPERAND, operand('sub')], [['--'], URL_OPERAND, operand('-x')], [operand('nope')], [operand('../-x')], [operand('./-x')], [operand('./a\\..\\.')], [operand('./a\\..\\-x')], [URL_OPERAND, operand('./a\\..\\-x')], [['--name', 'n'], operand('./a\\..\\.')], [operand('/')], [operand('./up.git')], [URL_OPERAND, operand('../x')], [URL_OPERAND, operand('a/..')], [URL_OPERAND, operand('./a/../../x')], [URL_OPERAND, operand('./-x')], [URL_OPERAND, operand('-x/../new')], [['--'], URL_OPERAND, operand('-v')], [URL_OPERAND, operand('new/')]],
  },
  'submodule update': {
    words: [['-q'], ['--quiet'], ['-v'], ['--verbose'], ['--progress'], ['-i'], ['--init'], ['--require-init'], ['--remote'], ['-N'], ['--no-fetch'], ['-f'], ['--force'], ['-r'], ['--rebase'], ['-m'], ['--merge'], ['--checkout'], ['--recursive'], ['--reference', '../up'], ['--reference', ''], ['--ref-format', 'files'], ['--ref-format', ''], ['--ref-format', 'bogus'], ['--dissociate'], ['--recommend-shallow'], ['--no-recommend-shallow'], ['--depth', '1'], ['--depth', 'x'], ['-j', '2'], ['-j', ''], ['--jobs', '-1'], ['--jobs', '0'], ['--jobs', 'x'], ['--single-branch'], ['--no-single-branch'], ['--filter', 'blob:none'], ['--filter', ''], ['--filter', 'bogus'], ['-h'], ['--bogus']],
    operands: [[], [operand('sub')], [operand('nope')], [operand('')], [['--'], operand('-x')]],
  },
};

try {
  await writeFile(join(base, 'oracle-stdin'), '');
  if (git(['--version'], base).stdout.trim() !== `git version ${baseline}`) throw new Error(`The oracle requires Git ${baseline}`);
  const up = join(seed, 'up');
  const superproject = join(seed, 'super');
  await mkdir(up, { recursive: true });
  await mkdir(superproject, { recursive: true });
  for (const [args, cwd] of [
    [['init', '-q', '-b', 'main'], up],
    [['commit', '-q', '--allow-empty', '-m', 'one'], up],
    [['commit', '-q', '--allow-empty', '-m', 'two'], up],
    [['init', '-q', '-b', 'main'], superproject],
    [['commit', '-q', '--allow-empty', '-m', 'root'], superproject],
    [['submodule', '-q', 'add', '../up', 'sub'], superproject],
    [['commit', '-q', '-m', 'add sub'], superproject],
  ]) {
    const result = git(args, cwd);
    if (result.status !== 0) throw new Error(`Cannot seed: ${args.join(' ')}: ${result.stderr}`);
  }
  const cases = [];
  const unexpected = [];
  const seen = new Set();
  let counter = 0;
  const record = async (scope, tokens) => {
    const key = `${scope}\0${JSON.stringify(tokens)}`;
    if (seen.has(key)) return;
    seen.add(key);
    const argv = serialize(scope, tokens);
    const dir = join(base, `case-${counter++}`);
    await cp(seed, dir, { recursive: true });
    const result = git(argv, join(dir, 'super'));
    await rm(dir, { recursive: true, force: true });
    if (![0, 1, 128, 129, 134].includes(result.status)) {
      throw new Error(`Unclassified ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    const classified = classify(scope, tokens, result);
    const { help, refused, diagnostic, site } = classified;
    // A backslash separates directories only on Windows. A name that Linux Git refuses for a
    // backslash ".." component can be read there as its last component (`a\..\-x` as
    // `-x`), and with --force no other check refuses that reading, so the outcome depends on
    // the platform.
    const forced = tokens.some((token) => Array.isArray(token) && ['-f', '--force'].includes(token[0]));
    const delegated =
      classified.delegated ??
      (site === 'add-name' &&
      forced &&
      !['.', '..'].includes(/\\([^'\\]*)' is not a valid submodule name$/.exec(diagnostic)?.[1] ?? '.')
        ? 'windows-separator'
        : undefined);
    if (refused && site === undefined && delegated === undefined) {
      unexpected.push(`${JSON.stringify(argv)}: ${result.status}: ${result.stderr.trim().split('\n')[0]}`);
    }
    cases.push({
      command: scope,
      tokens,
      argv,
      valid: !refused,
      ...(help ? { exit: 'help' } : {}),
      status: result.status,
      // The temporary directory differs on every run.
      diagnostic: diagnostic.replaceAll(base, '<tmp>'),
      ...(site ? { site } : {}),
      ...(delegated ? { delegated } : {}),
      ...(restricted(scope, tokens, !refused) ? { restricted: restricted(scope, tokens, !refused) } : {}),
    });
  };
  const only = process.argv.find((arg) => arg.startsWith('--scope='))?.slice('--scope='.length);
  for (const [scope, { words, operands }] of Object.entries(SCOPES)) {
    if (only && scope !== only) continue;
    for (const tail of operands) {
      await record(scope, tail);
      for (const word of words) await record(scope, [word, ...tail]);
    }
    for (const tail of operands.slice(0, 2)) {
      for (const first of words) {
        for (const second of words) if (first !== second) await record(scope, [first, second, ...tail]);
      }
    }
  }
  if (unexpected.length > 0) {
    console.error(`Unexpected diagnostics:\n${[...new Set(unexpected)].join('\n')}`);
    if (!only) process.exitCode = 1;
  }
  if (!only) {
    const fixture = `${JSON.stringify(
      {
        profile:
          `Git ${baseline}; a superproject with one commit and a submodule "sub" added from a sibling repository "up" (two commits on main), each case in a fresh copy; protocol.file.allow=always; no global or system configuration; empty file-backed stdin`,
        cases,
      },
      null,
      2,
    )}\n`;
    // Literal checks keep two decisive rows per scope, site, diagnostic family and length; the
    // runtime test replays every case. Restrictions and the runtime-only value checks stay with
    // the runtime test.
    const typeRows = [];
    const taken = new Map();
    const untyped = (row) =>
      row.delegated !== undefined ||
      row.restricted !== undefined ||
      runtimeOnly(row) ||
      // foreach has no "--"; the typed API cannot spell it.
      (row.command === 'submodule foreach' && row.tokens.some((token) => Array.isArray(token) && token[0] === '--')) ||
      row.tokens.some((token) => Array.isArray(token) && token[0] === '--bogus');
    for (const row of cases.filter((candidate) => !untyped(candidate))) {
      const family = `${row.command}:${row.site ?? ''}:${row.diagnostic.replace(/'(?!--)[^']*'/g, "''")}:${row.tokens.length}`;
      if ((taken.get(family) ?? 0) < 2) {
        taken.set(family, (taken.get(family) ?? 0) + 1);
        typeRows.push(row);
      }
    }
    const types = `// Generated by node scripts/submodule-closure-corpus.mjs from independent Git outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument, GitCommandName } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\n// Git 2.55.0 forwards a short -i to a helper that refuses it; older helpers took it as --init.
type Accepted<C extends GitCommandName, A extends readonly GitCommandArgument<C>[]> = [CheckedCommandArguments<C, A, { submoduleInitAlias: true }>] extends [never] ? false : true;\nexport type NativeSubmoduleClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<${JSON.stringify(row.command)}, ${JSON.stringify(row.tokens)}> extends ${row.valid} ? true : false>,`).join('\n')}\n];\n`;
    for (const [path, text] of [
      ['test/fixtures/submodule-closure-corpus.json', fixture],
      ['test/types/submodule-closure-corpus.ts', types],
    ]) {
      const url = new URL(path, root);
      if (check) {
        if ((await readFile(url, 'utf8')) !== text) throw new Error(`${url.pathname} is stale`);
      } else {
        await writeFile(url, text);
      }
    }
  }
  console.log(`Generated/checked ${cases.length} independent submodule closure outcomes.`);
} finally {
  await rm(base, { recursive: true, force: true });
}
