// Independent native oracle for the refs list completion closure
// (docs/design/audit-completion.md). git refs list runs for_each_ref_core, the parser of
// for-each-ref, behind the refs subcommand dispatch. Every argv-decided refusal is
// exercised by each single word of a fixed vocabulary with each operand shape, and by every
// ordered pair of distinct words with no operand and with one pattern. Cases run in one
// repository with a commit on main and the lightweight tag v1. Outcomes decided by object
// lookup are recorded as delegated. The corpus witnesses the closure's mappings; it is not a
// completeness argument.
//
//   node scripts/refs-list-closure-corpus.mjs [--check]
import { spawnSync } from 'node:child_process';
import { closeSync, openSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nativeOracleBaseEnv } from './native-oracle-env.mjs';

// Pinned to the release this scope was audited against until its re-audit
// (docs/design/audit-completion.md, workflow step 4).
const baseline = '2.56.1';
const check = process.argv.includes('--check');
const root = new URL('../', import.meta.url);
// The real path keeps diagnostics free of a symbolic link in TMPDIR.
const base = await realpath(await mkdtemp(join(tmpdir(), 'type-git-refs-list-closure-')));
const directory = join(base, 'repo');
const env = {
  ...nativeOracleBaseEnv(),
  HOME: base,
  XDG_CONFIG_HOME: base,
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CEILING_DIRECTORIES: base,
  LC_ALL: 'C',
  GIT_PAGER: 'cat',
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.test',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.test',
  GIT_AUTHOR_DATE: '2026-01-01T00:00:00Z',
  GIT_COMMITTER_DATE: '2026-01-01T00:00:00Z',
};
/** Execute native Git with empty file-backed stdin and report abnormal termination. */
function git(args, cwd = directory) {
  const input = openSync(join(base, 'oracle-stdin'), 'r');
  try {
    const result = spawnSync('git', args, {
      cwd,
      env,
      stdio: [input, 'pipe', 'pipe'],
      encoding: 'utf8',
      timeout: 60000,
    });
    // --no-format leaves the format NULL and verify_ref_format dereferences it (SIGSEGV).
    if (result.error || (result.signal && result.signal !== 'SIGSEGV')) {
      throw result.error ?? new Error(`Git terminated: ${result.signal}: ${JSON.stringify(args)}`);
    }
    return result;
  } finally {
    closeSync(input);
  }
}
const operand = (value) => ({ operand: value });
/** Long option values attach with '='; a value-less word stays alone. */
const serialize = (tokens) =>
  tokens.flatMap((token) =>
    !Array.isArray(token) ? [token.operand] : token.length === 1 ? token : [`${token[0]}=${token[1]}`],
  );
/** Refusals decided by argv in the baseline Git, labeled by obligation. */
const RULES = [
  [/^error: invalid --count argument: /, 'count'],
  [/^error: more than one quoting style\?$/, 'quote-style'],
  [/^error: malformed format string /, 'format'],
  [/^fatal: unknown field name: /, 'format'],
  [/^fatal: this command reject atom /, 'format'],
  [/^fatal: unrecognized /, 'format'],
  [/^fatal: --format=.* cannot be used with --python, --shell, --tcl$/, 'raw-quote'],
  [/^fatal: %\(.*\) does not take arguments$/, 'format'],
  [/^fatal: (expected format|positive value expected|unrecognized color|unknown %\()/, 'format'],
  [/^fatal: cannot use --start-after with custom sort options$/, 'start-after-sort'],
  [/^fatal: unknown arguments supplied with --stdin$/, 'stdin-patterns'],
  [/^fatal: cannot use --start-after with patterns$/, 'start-after-patterns'],
  [/^(fatal|error): malformed object name (''|)$/, 'empty-object'],
  [/^fatal: malformed field name: /, 'sort'],
  [/^error: (option|switch|unknown option|unknown switch|did you mean|invalid) /, 'parse-options'],
];
/** Refusals decided by the repository, recorded but not compared. */
const DELEGATED = [
  [/^fatal: malformed object name ./, 'object-values'],
  [/^error: malformed object name (?!''$)./, 'object-values'],
  [/^error: option `[a-z-]+' must point to a commit$/, 'object-values'],
  [/^error: no such commit /, 'object-values'],
];
const WORDS = [
  ['-h'],
  ['--help-all'],
  ['--git-completion-helper'],
  ['--git-completion-helper-all'],
  ['--'],
  ['-s'],
  ['--shell'],
  ['-p'],
  ['--perl'],
  ['--python'],
  ['--tcl'],
  ['--no-shell'],
  ['--omit-empty'],
  ['--count', '0'],
  ['--count', '-1'],
  ['--count', 'x'],
  ['--format', '%(refname)'],
  ['--format', ''],
  ['--format', '%(raw)'],
  ['--format', '%(raw:size)'],
  ['--format', '%(rest)'],
  ['--format', '%(bogus)'],
  ['--format', '%(refname'],
  ['--start-after', 'refs/heads/main'],
  ['--start-after', ''],
  ['--color'],
  ['--color', 'always'],
  ['--color', 'bogus'],
  ['--no-color'],
  ['--exclude', 'refs/tags'],
  ['--sort', 'refname'],
  ['--sort', '-objectname'],
  ['--sort', 'bogus'],
  ['--sort', ''],
  ['--no-sort'],
  ['--points-at', 'HEAD'],
  ['--points-at', ''],
  ['--points-at', 'nope'],
  ['--merged'],
  ['--merged', 'HEAD'],
  ['--merged', ''],
  ['--no-merged', 'HEAD'],
  ['--contains'],
  ['--contains', 'HEAD'],
  ['--contains', ''],
  ['--no-contains', 'HEAD'],
  ['--ignore-case'],
  ['--stdin'],
  ['--include-root-refs'],
  ['--no-format'],
  ['--no-merged'],
  ['-z'],
];
const OPERANDS = [
  [],
  [operand('refs/heads')],
  [operand('')],
  [operand('refs/heads'), operand('refs/tags')],
  [['--'], operand('-x')],
];

try {
  await writeFile(join(base, 'oracle-stdin'), '');
  if (git(['--version'], base).stdout.trim() !== `git version ${baseline}`) throw new Error(`The oracle requires Git ${baseline}`);
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, 'a'), 'x\n');
  for (const args of [
    ['init', '-q', '--template=', '-b', 'main'],
    ['add', '.'],
    ['commit', '-q', '-m', 'a'],
    ['tag', 'v1'],
  ]) {
    if (git(args).status !== 0) throw new Error(`Cannot seed the repository: ${args.join(' ')}`);
  }
  const cases = [];
  const unexpected = [];
  const record = (tokens) => {
    const argv = ['refs', 'list', ...serialize(tokens)];
    const result = git(argv);
    const crashed = result.signal === 'SIGSEGV';
    if (!crashed && ![0, 128, 129].includes(result.status)) {
      throw new Error(`Unclassified ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    const help = (result.status === 0 || result.status === 129) && /^usage: git refs list /.test(result.stdout);
    const refused = (crashed || result.status >= 128) && !help;
    const diagnostic = result.stderr.split('\n').find((line) => /^(fatal|error|usage):/.test(line)) ?? '';
    const delegated = refused ? DELEGATED.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    const site = crashed ? 'no-format' : refused && delegated === undefined ? RULES.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    if (refused && site === undefined && delegated === undefined) {
      unexpected.push(`${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    // A value that does not resolve hides the later argv checks; the same argv with HEAD in place
    // of each unresolvable word (an option word that --merged or --contains took included) shows
    // whether Git accepts the rest.
    let resolved;
    if (delegated) {
      let words = argv;
      let line = diagnostic;
      for (let round = 0; round < 4; round += 1) {
        const name = /malformed object name '?(.*?)'?$/.exec(line)?.[1] ?? /^error: option `[a-z-]+' must point to a commit$/.exec(line)?.[0];
        if (name === undefined || name === '') break;
        const index = words.findIndex((word, position) => position > 0 && (word === name || word.endsWith(`=${name}`)));
        if (index < 0) break;
        words = words.map((word, position) => (position === index ? (word === name ? 'HEAD' : `${word.slice(0, word.length - name.length)}HEAD`) : word));
        const again = git(words);
        if (again.signal && again.signal !== 'SIGSEGV') throw new Error(`Git terminated: ${again.signal}`);
        line = again.stderr.split('\n').find((text) => /^(fatal|error|usage):/.test(text)) ?? '';
        if (!DELEGATED.some(([pattern]) => pattern.test(line))) {
          resolved = !(again.signal === 'SIGSEGV' || (again.status >= 128 && !(again.status === 129 && /^usage: git refs list /.test(again.stdout))));
          break;
        }
      }
      if (resolved === undefined) throw new Error(`Cannot resolve ${JSON.stringify(argv)}: ${diagnostic}`);
    }
    cases.push({
      command: 'refs list',
      tokens,
      argv,
      valid: !refused,
      ...(help ? { exit: 'help' } : {}),
      status: crashed ? 'SIGSEGV' : result.status,
      diagnostic,
      ...(site ? { site } : {}),
      ...(delegated ? { delegated } : {}),
      ...(resolved !== undefined ? { resolved } : {}),
    });
  };
  for (const tail of OPERANDS) {
    record(tail);
    for (const first of WORDS) if (first[0] !== '--' || tail[0]?.[0] !== '--') record([first, ...tail]);
  }
  // Typed arguments cannot spell an unknown option, and a word after -- is an operand there, so
  // unknown words are not paired and -- only ends the options before an operand.
  const unknown = ['--no-merged', '-z', '--git-completion-helper-all'];
  const paired = WORDS.filter((word) => !unknown.includes(word[0]));
  for (const tail of OPERANDS.slice(0, 2)) {
    for (const first of paired) {
      if (first[0] === '--') continue;
      for (const second of paired) if (first !== second) record([first, second, ...tail]);
    }
  }
  // Options after operands, a reset quoting style and sort list, and sticky format words.
  for (const tokens of [
    [operand('refs/heads'), ['--count', '-1']],
    [operand('refs/heads'), ['--stdin']],
    [['--shell'], ['--no-shell'], ['--perl']],
    [['--python'], ['--no-python'], ['--format', '%(raw)']],
    [['--format', '%(raw)'], ['--format', '%(refname)'], ['--shell']],
    [['--format', '%(*raw)'], ['--tcl']],
    [['--format', '%(raw:size)'], ['--tcl']],
    [['--format', '%(raw:)'], ['--python']],
    [['--format', 'x%%(raw)'], ['--shell']],
    [['--format', '%(raw)'], ['--shell'], ['--no-shell']],
    [['--format', 'x'], ['--no-format'], ['--format', 'y']],
    [['--format', '%(raw)'], ['--perl']],
    [['--sort', 'refname'], ['--no-sort'], ['--start-after', 'refs/heads/main']],
    [['--no-sort'], ['--sort', 'refname'], ['--start-after', 'refs/heads/main']],
    [['--no-sort'], ['--sort', 'refname'], ['--sort', 'objectname'], ['--start-after', 'refs/heads/main']],
    [['--count', '-1'], ['--count', '1']],
    [['--start-after', 'refs/heads/main'], ['--stdin']],
    [['--merged'], operand('refs/heads')],
    [['--contains'], operand('refs/heads')],
    [['--points-at', 'HEAD'], ['--points-at', 'v1']],
  ]) {
    record(tokens);
  }
  if (unexpected.length > 0) throw new Error(`Unexpected diagnostics:\n${unexpected.join('\n')}`);
  const fixture = `${JSON.stringify(
    {
      profile:
        `Git ${baseline}; one repository with a commit on main and the lightweight tag v1; no global or system configuration; empty file-backed stdin`,
      cases,
    },
    null,
    2,
  )}\n`;
  // Literal checks keep two decisive rows per diagnostic family and length; the runtime test
  // replays every case. Delegated rows, unknown spellings and the ref-filter format and sort
  // grammars (checked by the runtime builder only) are not argument types.
  const runtimeOnly = new Set(['parse-options', 'format', 'raw-quote', 'sort']);
  const typeRows = [];
  const taken = new Map();
  for (const row of cases.filter((candidate) => !candidate.delegated && !runtimeOnly.has(candidate.site))) {
    const family = `${row.diagnostic.replace(/'(?!--)[^']*'/g, "''")}:${row.tokens.length}:${row.site ?? ''}:${row.valid}`;
    if ((taken.get(family) ?? 0) < 2) {
      taken.set(family, (taken.get(family) ?? 0) + 1);
      typeRows.push(row);
    }
  }
  const profile =
    "{ integerProfile: 'bounded'; firstPassEmpty: true; booleanSource: 'modern'; filenameProfile: 'optional'; decimalCallbacks: { 'unified-context': 'modern'; 'revision-count': 'modern'; 'strip-count': 'modern'; 'daemon-count': 'modern'; 'daemon-timeout': 'modern'; 'daemon-init-timeout': 'modern' } }";
  const types = `// Generated by node scripts/refs-list-closure-corpus.mjs from independent Git outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\ntype Accepted<A extends readonly GitCommandArgument<'refs list'>[]> = [CheckedCommandArguments<'refs list', A, ${profile}>] extends [never] ? false : true;\nexport type NativeRefsListClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<${JSON.stringify(row.tokens)}> extends ${row.valid} ? true : false>,`).join('\n')}\n];\n`;
  const outputs = [
    [new URL('test/fixtures/refs-list-closure-corpus.json', root), fixture],
    [new URL('test/types/refs-list-closure-corpus.ts', root), types],
  ];
  for (const [url, text] of outputs) {
    if (check) {
      if ((await readFile(url, 'utf8')).replace(/\r\n/g, '\n') !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent refs list closure outcomes (${typeRows.length} literal).`);
} finally {
  await rm(base, { recursive: true, force: true });
}
