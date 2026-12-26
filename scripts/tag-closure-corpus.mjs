// Independent native oracle for the tag completion closure (docs/design/audit-completion.md).
// Each argv-decided refusal site of cmd_tag is exercised by every single word and every ordered
// pair of distinct items of a fixed vocabulary (an item is never paired with itself), with each
// operand shape. Outcomes that Git decides from repository state, signing, the editor or file
// content are recorded as delegated. The corpus witnesses the closure's mappings; it is not a
// completeness argument.
//
//   node scripts/tag-closure-corpus.mjs [--check]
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
const base = await mkdtemp(join(tmpdir(), 'type-git-tag-closure-'));
const directory = join(base, 'repo');
const env = {
  ...nativeOracleBaseEnv(),
  HOME: base,
  XDG_CONFIG_HOME: base,
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: '/dev/null',
  // Signing always fails, so a signed tag is refused from the environment, never created.
  GIT_CONFIG_COUNT: '1',
  GIT_CONFIG_KEY_0: 'gpg.program',
  GIT_CONFIG_VALUE_0: 'false',
  LC_ALL: 'C',
  GIT_PAGER: 'cat',
  GIT_EDITOR: 'true',
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.test',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.test',
};
/** Execute native Git with empty file-backed stdin and report abnormal termination. */
function git(args) {
  const input = openSync(join(base, 'oracle-stdin'), 'r');
  try {
    const result = spawnSync('git', args, {
      cwd: directory,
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
/**
 * Spell tokens without importing production serialization: long values attach with '=', the
 * optional -n value attaches, and other short option values follow as their own word.
 */
const serialize = (tokens) =>
  tokens.flatMap((token) =>
    !Array.isArray(token)
      ? [token.operand]
      : token.length === 1
        ? token
        : token[0].startsWith('--')
          ? [`${token[0]}=${token[1]}`]
          : token[0] === '-n'
            ? [`-n${token[1]}`]
            : token,
  );
/** Refusals decided by argv in the baseline Git, labeled by refusal site. */
const RULES = [
  [/^usage: git tag /, 'mode-options'],
  [/^fatal: options '--column' and '-n' cannot be used together$/, 'column-lines'],
  [/^fatal: the '.*' option is only allowed in list mode$/, 'list-only'],
  [/^fatal: options '-F' and '-m' cannot be used together$/, 'message-sources'],
  [/^fatal: too many arguments$/, 'arity'],
  [/^fatal: '.*' is not a valid tag name\.$/, 'tag-name'],
  [/^fatal: Invalid cleanup mode /, 'cleanup'],
  [/^error: (option|switch) /, 'parse-options'],
  [/^fatal: unable to parse format string$/, 'format'],
  [/^error: malformed format string /, 'format'],
  [/^fatal: this command reject atom %\(rest\)$/, 'format'],
  [/^error: could not delete references: multiple updates for ref 'refs\/tags\/.*' not allowed$/, 'delete-repeated'],
  [/^(fatal|error): unknown field name: /, 'ref-filter'],
  [/^fatal: Failed to resolve '' as a valid ref\.$/, 'empty-object'],
  [/^(error|fatal): malformed object name $/, 'empty-object'],
  [/^error: options '.*' and '.*' cannot be used together$/, 'cmdmode'],
  [/^error: tag '.*' not found\.$/, 'tag-refname'],
];
/** Outcomes decided from repository state, signing, the editor or file content. */
const DELEGATED = [
  /^fatal: Failed to resolve '.+' as a valid ref\.$/,
  /^fatal: tag '.*' already exists$/,
  /^error: tag '.+' not found\.$/,
  /^error: gpg failed to sign the data/,
  /^fatal: no tag message\?$/,
  /^error: .*: cannot verify a non-tag object of type commit\.$/,
  /^(error|fatal): malformed object name .+$/,
  /^error: no such commit /,
];
const WORDS = [
  ['-l'],
  ['-d'],
  ['-v'],
  ['-a'],
  ['--no-annotate'],
  ['-s'],
  ['--no-sign'],
  ['-m', 'msg'],
  ['-m', ''],
  ['-F', '../oracle-msg'],
  ['-e'],
  ['-f'],
  ['-n'],
  ['-n', '3'],
  ['-n', '-1'],
  ['--contains', 'HEAD'],
  ['--no-contains', 'HEAD'],
  ['--merged'],
  ['--no-merged', 'HEAD'],
  ['--points-at', 'HEAD'],
  ['--column'],
  ['--no-column'],
  ['--sort', 'refname'],
  ['--format', '%(refname)'],
  ['--format', '%(bogus)'],
  ['--format', '%('],
  ['--format', '%(rest)'],
  ['--format', ''],
  ['--sort', 'bogus'],
  ['--cleanup', 'verbatim'],
  ['--cleanup', 'bogus'],
  ['--trailer', 'k: v'],
  ['--create-reflog'],
  ['-i'],
];
const OPERANDS = [
  [],
  [operand('neu')],
  [operand('neu'), operand('HEAD')],
  [operand('neu'), operand('HEAD'), operand('x')],
  [operand('v1')],
  [operand('')],
  [operand('neu'), operand('')],
  [operand('a..b')],
  [operand('v1'), operand('v1')],
  [operand('neu'), operand('neu')],
];
/** Tag names for creation, deletion and verification. */
const NAMES = ['', 'ok/name', 'a..b', 'HEAD', '-x', 'a.lock', 'a b', 'x~1', 'a/.b', '.a', 'a/', 'a//b', 'a@{b', '@', 'v1'];

try {
  await mkdir(directory);
  await writeFile(join(base, 'oracle-stdin'), '');
  await writeFile(join(base, 'oracle-msg'), 'msg\n');
  if (git(['--version']).stdout.trim() !== `git version ${baseline}`) throw new Error(`The oracle requires Git ${baseline}`);
  if (git(['init', '-qb', 'main']).status !== 0) throw new Error('Cannot initialize oracle');
  await writeFile(join(directory, 'file'), 'one\n');
  for (const args of [['add', '--', 'file'], ['commit', '-qm', 'seed'], ['tag', 'v1']]) {
    if (git(args).status !== 0) throw new Error(`Cannot seed oracle: ${args.join(' ')}`);
  }
  /** Keep only the lightweight tag v1 before every case. */
  const reset = () => {
    const refs = git(['for-each-ref', '--format=%(refname:short)', 'refs/tags']);
    if (refs.status !== 0) throw new Error(`Cannot list oracle tags: ${refs.stderr}`);
    for (const name of refs.stdout.split('\n')) {
      if (!name || name === 'v1') continue;
      if (git(['update-ref', '-d', `refs/tags/${name}`]).status !== 0) throw new Error(`Cannot delete oracle tag ${name}`);
    }
    if (git(['tag', '-f', 'v1', 'HEAD']).status !== 0) throw new Error('Cannot restore v1');
  };
  const cases = [];
  const unexpected = [];
  const record = (tokens) => {
    reset();
    const argv = ['tag', ...serialize(tokens)];
    const result = git(argv);
    if (![0, 1, 128, 129].includes(result.status)) {
      throw new Error(`Unclassified ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    const diagnostic = result.stderr.split('\n').find((line) => /^(fatal|error|usage):/.test(line)) ?? '';
    // A name whose refs/tags/<name> fails check-ref-format can never exist, so deleting or
    // verifying it is refused in every repository.
    const missing = /^error: tag '(.*)' not found\.$/.exec(diagnostic)?.[1];
    const malformed =
      missing !== undefined && git(['check-ref-format', `refs/tags/${missing}`]).status !== 0;
    const delegated =
      result.status !== 0 && !malformed && DELEGATED.some((pattern) => pattern.test(diagnostic));
    const site = result.status !== 0 && !delegated ? RULES.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    if (result.status !== 0 && !delegated && site === undefined) {
      unexpected.push(`${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    cases.push({ command: 'tag', tokens, argv, valid: result.status === 0, delegated, status: result.status, diagnostic, ...(site ? { site } : {}) });
  };
  for (const tail of OPERANDS) {
    for (const first of WORDS) {
      record([first, ...tail]);
      for (const second of WORDS) if (first !== second) record([first, second, ...tail]);
    }
  }
  for (const name of NAMES) {
    for (const extra of [[], [['-a'], ['-m', 'msg']], [['-f']], [['-d']], [['-v']]]) {
      record([...extra, ...(name.startsWith('-') ? [['--']] : []), operand(name)]);
    }
  }
  if (unexpected.length > 0) throw new Error(`Unexpected diagnostics:\n${unexpected.join('\n')}`);
  const fixture = `${JSON.stringify(
    {
      profile:
        `Git ${baseline}; isolated repository with one commit and the lightweight tag v1; every other tag removed and v1 restored before every case; gpg.program=false; GIT_EDITOR=true; empty file-backed stdin; a message file outside the work tree`,
      cases,
    },
    null,
    2,
  )}\n`;
  // Literal checks keep two decisive rows per diagnostic family and length; the runtime test
  // replays every case.
  const typeRows = [];
  const taken = new Map();
  // Ref-filter format and sort grammars are checked by the runtime builder only; the compiler
  // accepts them as broad strings.
  const runtimeOnly = new Set(['format', 'ref-filter']);
  for (const row of cases.filter((candidate) => !candidate.delegated && !runtimeOnly.has(candidate.site))) {
    const family = `${row.diagnostic.replace(/'(?!--)[^']*'/g, "''")}:${row.tokens.length}`;
    if ((taken.get(family) ?? 0) < 2) {
      taken.set(family, (taken.get(family) ?? 0) + 1);
      typeRows.push(row);
    }
  }
  const profile =
    "{ integerProfile: 'bounded'; firstPassEmpty: true; booleanSource: 'modern'; filenameProfile: 'optional'; decimalCallbacks: { 'unified-context': 'modern'; 'revision-count': 'modern'; 'strip-count': 'modern'; 'daemon-count': 'modern'; 'daemon-timeout': 'modern'; 'daemon-init-timeout': 'modern' } }";
  const types = `// Generated by node scripts/tag-closure-corpus.mjs from independent Git outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\ntype Accepted<A extends readonly GitCommandArgument<'tag'>[]> = [CheckedCommandArguments<'tag', A, ${profile}>] extends [never] ? false : true;\nexport type NativeTagClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<${JSON.stringify(row.tokens)}> extends ${row.valid} ? true : false>,`).join('\n')}\n];\n`;
  const outputs = [
    [new URL('test/fixtures/tag-closure-corpus.json', root), fixture],
    [new URL('test/types/tag-closure-corpus.ts', root), types],
  ];
  for (const [url, text] of outputs) {
    if (check) {
      if ((await readFile(url, 'utf8')) !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent tag closure outcomes.`);
} finally {
  await rm(base, { recursive: true, force: true });
}
