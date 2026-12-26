// Independent native oracle for the sparse-checkout subcommand completion closures
// (docs/design/audit-completion.md). Each argv-decided refusal site of the sparse-checkout
// subcommands is exercised by every single option word and every ordered pair of distinct option
// words of a fixed vocabulary, with each operand shape. Every run starts from a fresh copy of a
// repository that is already a cone-mode sparse checkout of `dir`, with clean.requireForce
// disabled, so outcomes do not depend on earlier runs. Outcomes that Git decides from the
// repository, its configuration or the working directory are recorded as delegated. The corpus
// witnesses the closures' mappings; it is not a completeness argument.
//
//   node scripts/sparse-checkout-closure-corpus.mjs [--check]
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
const base = await mkdtemp(join(tmpdir(), 'type-git-sparse-checkout-closure-'));
const template = join(base, 'template');
const directory = join(base, 'repo');
const env = {
  ...nativeOracleBaseEnv(),
  HOME: base,
  XDG_CONFIG_HOME: base,
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: join(base, 'global-config'),
  LC_ALL: 'C',
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.test',
  GIT_AUTHOR_DATE: '2001-01-01T00:00:00Z',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.test',
  GIT_COMMITTER_DATE: '2001-01-01T00:00:00Z',
};
/** Execute native Git with empty file-backed stdin and report abnormal termination. */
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
const serialize = (subcommand, tokens) => [
  'sparse-checkout',
  subcommand,
  ...tokens.flatMap((token) =>
    !Array.isArray(token)
      ? [token.operand]
      : token.length === 1
        ? token
        : token[0].startsWith('--')
          ? [`${token[0]}=${token[1]}`]
          : [token[0], token[1]],
  ),
];
/** Refusals decided by argv in the baseline Git, labeled by refusal site. */
const RULES = [
  [/^fatal: specify directories rather than patterns\.  If your directory really has any of '\*\?\[\]\\' in it, pass --skip-checks$/, 'cone-glob'],
  [/^error: (option|switch|unknown option|unknown switch|did you mean) /, 'parse-options'],
  [/^usage: git sparse-checkout /, 'usage'],
];
/** Outcomes decided from the repository, its configuration or the working directory. */
const DELEGATED = [
  /^fatal: specify directories rather than patterns \(no leading slash\)$/,
  /^fatal: specify directories rather than patterns\.  If your directory starts with a '!', pass --skip-checks$/,
  /^fatal: could not normalize path /,
  /^fatal: '.*' is not a directory; to treat it as a directory anyway, rerun with --skip-checks$/,
];
const HELP = [['-h'], ['--help-all'], ['--git-completion-helper']];
const NONE = [[], [operand('x')], [operand('')], [['--'], operand('x')]];
const PATTERNS = [[], [operand('dir')], [operand('/dir')], [operand('!dir')], [operand('d*r')], [operand('d]')], [operand('..')], [operand('d*r/..')], [operand('file')], [operand('')], [['--'], operand('d?r')]];
const MODES = [['--cone'], ['--no-cone'], ['--sparse-index'], ['--no-sparse-index']];
const SUBCOMMANDS = {
  list: { words: HELP, operands: NONE },
  init: { words: [...HELP, ...MODES], operands: NONE },
  set: { words: [...HELP, ...MODES, ['--skip-checks'], ['--no-skip-checks'], ['--stdin'], ['--no-stdin']], operands: PATTERNS },
  add: { words: [...HELP, ['--skip-checks'], ['--no-skip-checks'], ['--stdin'], ['--no-stdin']], operands: PATTERNS },
  reapply: { words: [...HELP, ...MODES], operands: NONE },
  clean: { words: [...HELP, ['-n'], ['--dry-run'], ['--no-dry-run'], ['-f'], ['--force'], ['--no-force'], ['-v'], ['--no-verbose']], operands: NONE },
  disable: { words: HELP, operands: NONE },
  'check-rules': { words: [...HELP, ['-z'], ['--cone'], ['--no-cone'], ['--rules-file', 'rules'], ['--rules-file', ''], ['--no-rules-file']], operands: NONE },
};
/** The last --cone or --no-cone word, when the call names one. */
const explicitCone = (tokens) =>
  tokens.filter((token) => Array.isArray(token) && (token[0] === '--cone' || token[0] === '--no-cone')).at(-1)?.[0] === '--cone';

try {
  await mkdir(template);
  await writeFile(join(base, 'oracle-stdin'), '');
  if (git(['--version'], base).stdout.trim() !== `git version ${baseline}`) throw new Error(`The oracle requires Git ${baseline}`);
  await mkdir(join(template, 'dir'));
  await writeFile(join(template, 'dir', 'f'), 'one\n');
  await writeFile(join(template, 'file'), 'two\n');
  await writeFile(join(template, 'rules'), 'dir\n');
  for (const args of [['init', '-qb', 'main'], ['add', '--', 'dir', 'file'], ['commit', '-qm', 'one'], ['config', 'clean.requireForce', 'false'], ['sparse-checkout', 'set', 'dir']]) {
    if (git(args, template).status !== 0) throw new Error(`Cannot seed oracle: ${args.join(' ')}`);
  }
  const cases = [];
  const unexpected = [];
  const record = (subcommand, tokens) => {
    const command = `sparse-checkout ${subcommand}`;
    const argv = serialize(subcommand, tokens);
    rmSync(directory, { recursive: true, force: true });
    cpSync(template, directory, { recursive: true });
    const result = git(argv);
    if (![0, 1, 128, 129].includes(result.status)) {
      throw new Error(`Unclassified ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    // Internal help prints the usage to stdout and exits 129; the call itself is accepted.
    const help = (result.status === 0 || result.status === 129) && result.stdout.startsWith('usage: ');
    const failed = result.status !== 0 && !help;
    const completion =
      // Since Git 2.56 a help word before the helper also exits 0, after printing the usage.
      result.status === 0 && !result.stdout.startsWith('usage: ') && tokens.some((token) => Array.isArray(token) && token[0].startsWith('--git-completion-helper'));
    const lines = result.stderr.split('\n');
    const diagnostic = failed ? (lines.find((line) => /^(fatal|error|usage):/.test(line)) ?? lines.find((line) => line !== '') ?? '') : '';
    let site = failed ? RULES.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    // Without an explicit --cone, cone mode comes from the repository configuration.
    let delegated = failed && site === undefined && DELEGATED.some((pattern) => pattern.test(diagnostic));
    // A pattern word with a .. component is normalized from a subdirectory, which can remove the
    // component that holds the glob, so its outcome depends on the working directory.
    const parentWord = tokens.some((token) => !Array.isArray(token) && token.operand.split('/').includes('..'));
    if (site === 'cone-glob' && (subcommand !== 'set' || !explicitCone(tokens) || parentWord)) {
      site = undefined;
      delegated = true;
    }
    if (failed && !delegated && site === undefined) {
      unexpected.push(`${diagnostic} <- ${JSON.stringify(argv)}`);
    }
    cases.push({ command, tokens, argv, valid: !failed, delegated, status: result.status, diagnostic, ...(help ? { help } : {}), ...(completion ? { completion } : {}), ...(site ? { site } : {}) });
  };
  for (const [subcommand, { words, operands }] of Object.entries(SUBCOMMANDS)) {
    for (const tail of operands) {
      record(subcommand, tail);
      for (const first of words) {
        record(subcommand, [first, ...tail]);
        for (const second of words) if (first !== second) record(subcommand, [first, second, ...tail]);
      }
    }
  }
  if (unexpected.length > 0) {
    const first = new Map(unexpected.map((line) => [line.split(' <- ')[0], line]).reverse());
    throw new Error(`Unexpected diagnostics:\n${[...first.values()].slice(0, 60).join('\n')}`);
  }
  const fixture = `${JSON.stringify(
    {
      profile:
        `Git ${baseline}; fresh copy of a cone-mode sparse checkout of dir (one commit, clean.requireForce=false) for every run; empty file-backed stdin`,
      cases,
    },
    null,
    2,
  )}\n`;
  // Literal checks keep two decisive rows per subcommand, diagnostic family and length; the
  // runtime test replays every case.
  const typeRows = [];
  const taken = new Map();
  for (const row of cases.filter((candidate) => !candidate.delegated)) {
    const family = `${row.command}:${row.valid}:${row.diagnostic.replace(/'(?!--)[^']*'/g, "''")}:${row.tokens.length}:${row.site ?? ''}`;
    if ((taken.get(family) ?? 0) < 2) {
      taken.set(family, (taken.get(family) ?? 0) + 1);
      typeRows.push(row);
    }
  }
  const profile =
    "{ integerProfile: 'bounded'; firstPassEmpty: true; booleanSource: 'modern'; filenameProfile: 'optional'; decimalCallbacks: { 'unified-context': 'modern'; 'revision-count': 'modern'; 'strip-count': 'modern'; 'daemon-count': 'modern'; 'daemon-timeout': 'modern'; 'daemon-init-timeout': 'modern' } }";
  const types = `// Generated by node scripts/sparse-checkout-closure-corpus.mjs from independent Git outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument, GitCommandName } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\ntype Accepted<C extends GitCommandName, A extends readonly GitCommandArgument<C>[]> = [CheckedCommandArguments<C, A, ${profile}>] extends [never] ? false : true;\nexport type NativeSparseCheckoutClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<${JSON.stringify(row.command)}, ${JSON.stringify(row.tokens)}> extends ${row.valid} ? true : false>,`).join('\n')}\n];\n`;
  const outputs = [
    [new URL('test/fixtures/sparse-checkout-closure-corpus.json', root), fixture],
    [new URL('test/types/sparse-checkout-closure-corpus.ts', root), types],
  ];
  for (const [url, text] of outputs) {
    if (check) {
      if ((await readFile(url, 'utf8')) !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent sparse-checkout closure outcomes.`);
} finally {
  await rm(base, { recursive: true, force: true });
}
