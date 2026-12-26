// Independent native oracle for the clean, rm and mv completion closures
// (docs/design/audit-completion.md). Each argv-decided refusal site of cmd_clean, cmd_rm and
// cmd_mv is exercised by every single word and every ordered pair of distinct items of a fixed
// vocabulary (an item is never paired with itself), with each operand shape; clean pairs are
// replayed after -n as well, since clean.requireForce refuses first. Outcomes that Git
// decides from configuration, the index, the work tree or the file system are recorded as
// delegated. rm also runs every single word without operands from a subdirectory, where Git
// takes the current directory as the pathspec. The corpus witnesses the closures' mappings; it
// is not a completeness argument.
//
//   node scripts/path-commands-closure-corpus.mjs [--check]
import { spawnSync } from 'node:child_process';
import { closeSync, openSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nativeOracleBaseEnv } from './native-oracle-env.mjs';

// Pinned to the release this scope was audited against until its re-audit
// (docs/design/audit-completion.md, workflow step 4).
const baseline = '2.56.1';

const check = process.argv.includes('--check');
const root = new URL('../', import.meta.url);
const base = await mkdtemp(join(tmpdir(), 'type-git-path-commands-closure-'));
const directory = join(base, 'repo');
const env = {
  ...nativeOracleBaseEnv(),
  HOME: base,
  XDG_CONFIG_HOME: base,
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: '/dev/null',
  LC_ALL: 'C',
  GIT_PAGER: 'cat',
  GIT_EDITOR: 'true',
  // Fixed dates keep commit ids, and so the recorded diagnostics, reproducible.
  GIT_AUTHOR_DATE: '1700000000 +0000',
  GIT_COMMITTER_DATE: '1700000000 +0000',
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.test',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.test',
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
    !Array.isArray(token)
      ? [token.operand]
      : token.length === 1
        ? token
        : token[0].startsWith('--')
          ? [`${token[0]}=${token[1]}`]
          : token,
  );
/** Refusals decided by argv in the baseline Git, labeled by refusal site. */
const RULES = [
  [/^usage: git (clean|rm|mv) /, 'usage'],
  [/^error: (unknown|ambiguous) option /, 'usage'],
  [/^fatal: empty string is not a valid pathspec\. /, 'empty-pathspec'],
  [/^fatal: options '-x' and '-X' cannot be used together$/, 'ignored'],
  [/^fatal: the option '--pathspec-file-nul' requires '--pathspec-from-file'$/, 'pathspec-file-nul'],
  [/^fatal: '--pathspec-from-file' and pathspec arguments cannot be used together$/, 'pathspec-file-operands'],
];
/** Outcomes decided from configuration, the index, the work tree or the file system. */
const DELEGATED = [
  // clean.requireForce defaults to true; configuration can turn it off.
  /^fatal: clean\.requireForce is true and -f not given: refusing to clean$/,
  // A pathspec read with --pathspec-file-nul keeps its newline, so the diagnostic spans lines.
  /^fatal: pathspec '(.+' did not match any files$|[^']*$)/,
  /^fatal: not removing '.+' recursively without -r$/,
  /^fatal: .+, source=.*, destination=.*$/,
  /^fatal: destination '.+' is not a directory$/,
  // Without operands rm takes the current directory below the top level as the pathspec.
  /^fatal: No pathspec was given\. Which files should I remove\?$/,
  // Magic can be disabled by GIT_LITERAL_PATHSPECS; the location depends on the directory.
  /^fatal: Invalid pathspec magic /,
  /^fatal: .*is outside repository at '.+'$/,
];
const WORDS = {
  clean: [
    ['-n'],
    ['--dry-run'],
    ['--no-dry-run'],
    ['-f'],
    ['--force'],
    ['-i'],
    ['--interactive'],
    ['-d'],
    ['-q'],
    ['--quiet'],
    ['-x'],
    ['-X'],
    ['-e', 'u'],
    ['-e', ''],
    ['--exclude', 'x'],
    ['--no-exclude'],
    ['--bogus'],
  ],
  rm: [
    ['-n'],
    ['--dry-run'],
    ['--cached'],
    ['-f'],
    ['--force'],
    ['-r'],
    ['-q'],
    ['--quiet'],
    ['--ignore-unmatch'],
    ['--sparse'],
    ['--pathspec-from-file', '.git/paths'],
    ['--pathspec-from-file', ''],
    ['--pathspec-from-file', '-'],
    ['--no-pathspec-from-file'],
    ['--pathspec-file-nul'],
    ['--bogus'],
  ],
  mv: [
    ['-n'],
    ['--dry-run'],
    ['-f'],
    ['--force'],
    ['-k'],
    ['-v'],
    ['--verbose'],
    ['--sparse'],
    ['--no-sparse'],
    ['--bogus'],
  ],
};
const OPERANDS = {
  clean: [
    [],
    [operand('u')],
    [operand('')],
    [operand('u'), operand('')],
    [operand('dir')],
    [operand(':(top)u')],
    [operand(':!u')],
    [operand(':(bogus)u')],
    [operand('../x')],
    [['--'], operand('u')],
    [['--'], operand('')],
  ],
  rm: [
    [],
    [operand('a')],
    [operand('')],
    [operand('a'), operand('')],
    [operand('dir')],
    [operand('nope')],
    [operand('u')],
    [operand(':(top)a')],
    [operand(':(bogus)a')],
    [operand('../x')],
    [['--'], operand('a')],
    [['--'], operand('')],
  ],
  mv: [
    [],
    [operand('a')],
    [operand('a'), operand('c')],
    [operand('a'), operand('dir')],
    [operand(''), operand('c')],
    [operand('a'), operand('')],
    [operand('nope'), operand('c')],
    [operand('a'), operand('a')],
    [operand('dir'), operand('dir/sub')],
    [operand('a'), operand('dir/b')],
    [operand('a'), operand('u'), operand('c')],
    [operand('a'), operand('../c')],
    // From Git 2.56 a destination whose parent is missing or not a directory is refused up front.
    [operand('a'), operand('nodir/c')],
    [operand('dir/b'), operand('a/c')],
    [['--'], operand('a'), operand('c')],
  ],
};

try {
  await mkdir(directory);
  await writeFile(join(base, 'oracle-stdin'), '');
  if (git(['--version']).stdout.trim() !== `git version ${baseline}`) throw new Error(`The oracle requires Git ${baseline}`);
  const seed = async (args, file, text) => {
    if (file) await writeFile(join(directory, file), text);
    if (git(args).status !== 0) throw new Error(`Cannot seed oracle: ${args.join(' ')}`);
  };
  await seed(['init', '-qb', 'main']);
  await mkdir(join(directory, 'dir'));
  await writeFile(join(directory, 'a'), 'a\n');
  await writeFile(join(directory, 'dir', 'b'), 'b\n');
  await seed(['add', '--', '.gitignore', 'a', 'dir/b'], '.gitignore', 'ign\n');
  await seed(['commit', '-qm', 'c1']);
  const tip = git(['rev-parse', 'HEAD']).stdout.trim();
  /** Restore the commit, an untracked u, an ignored ign and the pathspec files before every case. */
  const reset = async () => {
    for (const args of [['reset', '-q', '--hard', tip], ['clean', '-qfdx']]) {
      const result = git(args);
      if (result.status !== 0) throw new Error(`Cannot reset oracle: ${args.join(' ')}: ${result.stderr}`);
    }
    await writeFile(join(directory, 'u'), 'u\n');
    await writeFile(join(directory, 'ign'), 'i\n');
    await writeFile(join(directory, '.git', 'paths'), 'a\n');
  };
  const cases = [];
  const unexpected = [];
  const record = async (command, tokens, cwd, config) => {
    await reset();
    const argv = [command, ...serialize(tokens)];
    const result = git([...(config ? ['-c', config] : []), ...argv], cwd ? join(directory, cwd) : directory);
    if (![0, 1, 128, 129].includes(result.status)) {
      throw new Error(`Unclassified ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    // The temporary repository path is replaced so that the fixture is reproducible.
    const diagnostic = (result.stderr.split('\n').find((line) => /^(fatal|error|usage):/.test(line)) ?? '')
      .split(directory)
      .join('<repo>');
    // Below the top level the current directory is a pathspec, so a set --pathspec-from-file
    // without operands is refused as combined with pathspec arguments there only.
    const delegated =
      result.status !== 0 &&
      (DELEGATED.some((pattern) => pattern.test(diagnostic)) ||
        (cwd !== undefined && /^fatal: '--pathspec-from-file' and pathspec arguments /.test(diagnostic)));
    const site = result.status !== 0 && !delegated ? RULES.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    if (result.status !== 0 && !delegated && site === undefined) {
      unexpected.push(`${JSON.stringify(argv)}: ${result.status}: ${result.stderr.split('\n')[0]}`);
    }
    cases.push({ command, ...(cwd ? { cwd } : {}), ...(config ? { config } : {}), tokens, argv, valid: result.status === 0, delegated, status: result.status, diagnostic, ...(site ? { site } : {}) });
  };
  for (const command of ['clean', 'rm', 'mv']) {
    for (const tail of OPERANDS[command]) {
      await record(command, tail);
      for (const first of WORDS[command]) {
        await record(command, [first, ...tail]);
        for (const second of WORDS[command]) {
          if (first !== second) await record(command, [first, second, ...tail]);
        }
      }
    }
  }
  // From a subdirectory rm without operands removes the current directory.
  await record('rm', [], 'dir');
  for (const word of WORDS.rm) await record('rm', [word], 'dir');
  // clean refuses without -f, -n or -i before any later check, so pairs are replayed after -n
  // with clean.requireForce=false: a later --no-dry-run cancels -n, and the delegated
  // configuration refusal would otherwise hide the checks that follow it.
  for (const tail of OPERANDS.clean) {
    const words = WORDS.clean.filter((word) => word[0] !== '-n');
    for (const first of words) {
      for (const second of words) {
        if (first !== second) await record('clean', [['-n'], first, second, ...tail], undefined, 'clean.requireForce=false');
      }
    }
  }
  if (unexpected.length > 0) throw new Error(`Unexpected diagnostics:\n${unexpected.join('\n')}`);
  const fixture = `${JSON.stringify(
    {
      profile:
        `Git ${baseline}; isolated repository: one commit with .gitignore (ign), a and dir/b; the commit, an untracked u, an ignored ign and .git/paths (a) restored before every case; run from the top level unless cwd names a subdirectory; default configuration, except clean.requireForce=false on rows whose config says so; GIT_EDITOR=true; empty file-backed stdin`,
      cases,
    },
    null,
    2,
  )}\n`;
  // Literal checks keep two decisive rows per command, diagnostic family and length; the
  // runtime test replays every case.
  const typeRows = [];
  const taken = new Map();
  // An unknown option and the list reset --no-exclude have no literal argument type; the
  // runtime test checks them.
  const untyped = (row) => row.tokens.some((token) => Array.isArray(token) && ['--bogus', '--no-exclude'].includes(token[0]));
  for (const row of cases.filter((candidate) => !candidate.delegated && !untyped(candidate))) {
    const family = `${row.command}:${row.diagnostic.replace(/'(?!--)[^']*'/g, "''")}:${row.tokens.length}`;
    if ((taken.get(family) ?? 0) < 2) {
      taken.set(family, (taken.get(family) ?? 0) + 1);
      typeRows.push(row);
    }
  }
  const profile =
    "{ integerProfile: 'bounded'; firstPassEmpty: true; booleanSource: 'modern'; filenameProfile: 'optional'; decimalCallbacks: { 'unified-context': 'modern'; 'revision-count': 'modern'; 'strip-count': 'modern'; 'daemon-count': 'modern'; 'daemon-timeout': 'modern'; 'daemon-init-timeout': 'modern' } }";
  const types = `// Generated by node scripts/path-commands-closure-corpus.mjs from independent Git outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\ntype Accepted<C extends 'clean' | 'rm' | 'mv', A extends readonly GitCommandArgument<C>[]> = [CheckedCommandArguments<C, A, ${profile}>] extends [never] ? false : true;\nexport type NativePathCommandsClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<'${row.command}', ${JSON.stringify(row.tokens)}> extends ${row.valid} ? true : false>,`).join('\n')}\n];\n`;
  const outputs = [
    [new URL('test/fixtures/path-commands-closure-corpus.json', root), fixture],
    [new URL('test/types/path-commands-closure-corpus.ts', root), types],
  ];
  for (const [url, text] of outputs) {
    if (check) {
      if ((await readFile(url, 'utf8')) !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent clean, rm and mv closure outcomes.`);
} finally {
  await rm(base, { recursive: true, force: true });
}
