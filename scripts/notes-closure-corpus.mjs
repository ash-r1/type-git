// Independent native oracle for the notes subcommand completion closures
// (docs/design/audit-completion.md). Each argv-decided refusal site of the notes subcommands is
// exercised by every single option word and every ordered pair of distinct option words of a
// fixed vocabulary, with each operand shape. Refs, reflogs and merge state are restored before
// every run, so outcomes do not depend on earlier runs. Outcomes that Git decides from refs,
// objects, notes or files are recorded as delegated. The corpus witnesses the closures' mappings;
// it is not a completeness argument.
//
//   node scripts/notes-closure-corpus.mjs [--check]
import { spawnSync } from 'node:child_process';
import { closeSync, cpSync, openSync, readdirSync, rmSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nativeOracleBaseEnv } from './native-oracle-env.mjs';

// Pinned to the release this scope was audited against until its re-audit
// (docs/design/audit-completion.md, workflow step 4).
const baseline = '2.56.1';
const check = process.argv.includes('--check');
const root = new URL('../', import.meta.url);
const base = await mkdtemp(join(tmpdir(), 'type-git-notes-closure-'));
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
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.test',
  GIT_AUTHOR_DATE: '2001-01-01T00:00:00Z',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.test',
  GIT_COMMITTER_DATE: '2001-01-01T00:00:00Z',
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
 * Spell tokens without importing production serialization: long values attach with '=', short
 * values follow as separate words, and --ref precedes the subcommand as cmd_notes requires.
 */
const serialize = (subcommand, tokens) => {
  const word = (token) =>
    !Array.isArray(token)
      ? [token.operand]
      : token.length === 1
        ? token
        : token[0].startsWith('--')
          ? [`${token[0]}=${token[1]}`]
          : [token[0], token[1]];
  const parent = tokens.filter((token) => Array.isArray(token) && ['--ref', '--no-ref'].includes(token[0]));
  const local = tokens.filter((token) => !parent.includes(token));
  return ['notes', ...parent.flatMap(word), subcommand, ...local.flatMap(word)];
};
/** Refusals decided by argv in the baseline Git, labeled by refusal site. */
const RULES = [
  [/^error: too many arguments$/, 'too-many-arguments'],
  [/^error: too few arguments$/, 'too-few-arguments'],
  [/^error: cannot mix --commit, --abort or -s\/--strategy$/, 'merge-mode'],
  [/^error: must specify a notes ref to merge$/, 'merge-arity'],
  [/^error: unknown -s\/--strategy: /, 'merge-strategy'],
  [/^(fatal|error): [Ff]ailed to resolve '' as a valid ref\.$/, 'empty-object'],
  [/^fatal: could not open or read '': /, 'empty-file'],
  [/^fatal: Failed to resolve remote notes ref 'refs\/notes\/'$/, 'merge-empty-ref'],
  [/^error: (option|switch|unknown option|unknown switch|did you mean) /, 'parse-options'],
];
/** Outcomes decided from refs, objects, notes, merge state or files. */
const DELEGATED = [
  /^(fatal|error): [Ff]ailed to resolve '.+' as a valid ref\.$/,
  /^error: no note found for object /,
  /^Object .* has no note$/,
  /^Automatic notes merge failed\. /,
  /^fatal: Cannot use notes ref /,
  /^error: Cannot (add|copy) notes\. Found existing notes for object /,
  /^error: missing notes on source object /,
  /^fatal: could not open or read '.+': /,
  /^fatal: cannot read note data from non-blob object '/,
  /^fatal: failed to read object '/,
  /^fatal: failed to read ref NOTES_MERGE_PARTIAL$/,
  /^error: failed to remove 'git notes merge' worktree$/,
  /^fatal: Failed to resolve (local|remote) notes ref '.+'$/,
  /^fatal: update_ref failed for ref '.*': refusing to update ref with bad name /,
  /^fatal: Cannot commit uninitialized\/unreferenced notes tree$/,
];
const HELP = [['-h'], ['--help-all'], ['--git-completion-helper']];
const REF = [['--ref', 'other'], ['--ref', 'other@{0}'], ['--ref', ''], ['--ref', 'a..b'], ['--ref', 'notes/x'], ['--no-ref']];
const MESSAGE = [
  ['-m', 'x'],
  ['-m', ''],
  ['-F', '-'],
  ['-F', ''],
  ['-F', 'file'],
  ['-F', 'missing'],
  ['-C', 'blob-tag'],
  ['-C', ''],
  ['-C', 'HEAD'],
  ['-c', 'blob-tag'],
  ['-c', ''],
  ['-e'],
  ['--allow-empty'],
  ['--separator'],
  ['--separator', '-'],
  ['--no-separator'],
  ['--stripspace'],
  ['--no-stripspace'],
];
const OBJECT = [[], [operand('HEAD')], [operand('HEAD~1')], [operand('')], [operand('HEAD'), operand('HEAD')], [['--'], operand('-x')]];
const SUBCOMMANDS = {
  list: { words: [...HELP, ...REF], operands: OBJECT },
  show: { words: [...HELP, ...REF], operands: OBJECT },
  'get-ref': { words: [...HELP, ...REF], operands: [[], [operand('x')]] },
  add: { words: [...HELP, ...REF, ...MESSAGE, ['-f']], operands: OBJECT },
  append: { words: [...HELP, ...REF, ...MESSAGE], operands: OBJECT },
  edit: { words: [...HELP, ...REF, ...MESSAGE], operands: OBJECT },
  copy: {
    words: [...HELP, ...REF, ['-f'], ['--stdin'], ['--for-rewrite', 'amend'], ['--for-rewrite', '']],
    operands: [[], [operand('HEAD')], [operand('HEAD'), operand('HEAD~1')], [operand('HEAD~1'), operand('HEAD')], [operand('')], [operand('HEAD'), operand('')], [operand('HEAD'), operand('HEAD'), operand('HEAD')]],
  },
  remove: {
    words: [...HELP, ...REF, ['--ignore-missing'], ['--stdin']],
    operands: [[], [operand('HEAD')], [operand('HEAD~1')], [operand('')], [operand('HEAD'), operand('HEAD~1')]],
  },
  prune: { words: [...HELP, ...REF, ['-n'], ['--dry-run'], ['-v'], ['--verbose']], operands: [[], [operand('x')]] },
  merge: {
    words: [...HELP, ...REF, ['-s', 'ours'], ['-s', 'manual'], ['-s', 'bogus'], ['-s', ''], ['--commit'], ['--abort'], ['-v'], ['-q']],
    operands: [[], [operand('other')], [operand('')], [operand('other'), operand('x')], [operand('HEAD')]],
  },
};

try {
  await mkdir(directory);
  await writeFile(join(base, 'oracle-stdin'), '');
  if (git(['--version']).stdout.trim() !== `git version ${baseline}`) throw new Error(`The oracle requires Git ${baseline}`);
  if (git(['init', '-qb', 'main']).status !== 0) throw new Error('Cannot initialize oracle');
  await writeFile(join(directory, 'file'), 'note from a file\n');
  for (const args of [
    ['add', '--', 'file'],
    ['commit', '-qm', 'one'],
    ['commit', '-q', '--allow-empty', '-m', 'two'],
    ['notes', 'add', '-m', 'commits note', 'HEAD'],
    ['notes', '--ref', 'other', 'add', '-m', 'other note', 'HEAD'],
  ]) {
    if (git(args).status !== 0) throw new Error(`Cannot seed oracle: ${args.join(' ')}`);
  }
  const blob = spawnSync('git', ['hash-object', '-w', '--stdin'], { cwd: directory, env, input: 'blob note\n', encoding: 'utf8' });
  if (blob.status !== 0 || git(['tag', 'blob-tag', blob.stdout.trim()]).status !== 0) throw new Error('Cannot seed the note blob');
  const gitDir = join(directory, '.git');
  const saved = join(base, 'saved');
  for (const name of ['logs', 'refs']) cpSync(join(gitDir, name), join(saved, name), { recursive: true });
  /** Restore refs, reflogs and notes merge state so that every run starts from the same repository. */
  const restore = () => {
    for (const name of readdirSync(gitDir)) {
      if (name.startsWith('NOTES_MERGE_')) rmSync(join(gitDir, name), { recursive: true, force: true });
    }
    for (const name of ['logs', 'refs']) {
      rmSync(join(gitDir, name), { recursive: true, force: true });
      cpSync(join(saved, name), join(gitDir, name), { recursive: true });
    }
  };
  const cases = [];
  const unexpected = [];
  const record = (subcommand, tokens) => {
    const command = `notes ${subcommand}`;
    const argv = serialize(subcommand, tokens);
    restore();
    const result = git(argv);
    if (![0, 1, 128, 129].includes(result.status)) {
      throw new Error(`Unclassified ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    // Internal help prints the usage to stdout and exits 129; the call itself is accepted.
    const help = (result.status === 0 || result.status === 129) && result.stdout.startsWith('usage: ');
    const failed = result.status !== 0 && !help;
    // A completion helper that Git honored prints the option list and exits 0.
    const completion =
      // Since Git 2.56 a help word before the helper also exits 0, after printing the usage.
      result.status === 0 && !result.stdout.startsWith('usage: ') && tokens.some((token) => Array.isArray(token) && token[0].startsWith('--git-completion-helper'));
    const diagnostic = failed
      ? (result.stderr.split('\n').find((line) => /^(fatal|error|usage):/.test(line)) ??
        result.stderr.split('\n').find((line) => line !== '') ??
        '')
      : '';
    const lines = result.stderr.split('\n');
    const site = failed ? RULES.find(([pattern]) => pattern.test(diagnostic))?.[1] : undefined;
    const delegated =
      failed && site === undefined && DELEGATED.some((pattern) => lines.some((line) => pattern.test(line)));
    if (failed && !delegated && site === undefined) {
      unexpected.push(`${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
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
  restore();
  if (unexpected.length > 0) throw new Error(`Unexpected diagnostics:\n${[...new Set(unexpected.map((line) => line.replace(/^.*?: \d+: /, '')))].slice(0, 60).join('\n')}`);
  const fixture = `${JSON.stringify(
    {
      profile:
        `Git ${baseline}; isolated SHA-1 repository with two commits on main, notes on HEAD in refs/notes/commits and refs/notes/other, a blob tagged blob-tag and a readable file; refs, reflogs and notes merge state restored before every run; editor true; empty file-backed stdin`,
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
    const family = `${row.command}:${row.valid}:${row.diagnostic.replace(/'(?!--)[^']*'/g, "''").replace(/: .*$/, '')}:${row.tokens.length}:${invalidNotesRef(row)}`;
    if ((taken.get(family) ?? 0) < 2) {
      taken.set(family, (taken.get(family) ?? 0) + 1);
      typeRows.push(row);
    }
  }
  const profile =
    "{ integerProfile: 'bounded'; firstPassEmpty: true; booleanSource: 'modern'; filenameProfile: 'optional'; decimalCallbacks: { 'unified-context': 'modern'; 'revision-count': 'modern'; 'strip-count': 'modern'; 'daemon-count': 'modern'; 'daemon-timeout': 'modern'; 'daemon-init-timeout': 'modern' } }";
  // Git outcomes of an invalid --ref are failures or no-ops that type-git refuses.
  const expected = (row) =>
    row.help ? true : row.completion ? row.tokens.length === 1 : row.valid && !invalidNotesRef(row);
  const types = `// Generated by node scripts/notes-closure-corpus.mjs from independent Git outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument, GitCommandName } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\ntype Accepted<C extends GitCommandName, A extends readonly GitCommandArgument<C>[]> = [CheckedCommandArguments<C, A, ${profile}>] extends [never] ? false : true;\nexport type NativeNotesClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<${JSON.stringify(row.command)}, ${JSON.stringify(row.tokens)}> extends ${expected(row)} ? true : false>,`).join('\n')}\n];\n`;
  const outputs = [
    [new URL('test/fixtures/notes-closure-corpus.json', root), fixture],
    [new URL('test/types/notes-closure-corpus.ts', root), types],
  ];
  for (const [url, text] of outputs) {
    if (check) {
      if ((await readFile(url, 'utf8')) !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent notes closure outcomes.`);
} finally {
  await rm(base, { recursive: true, force: true });
}

/**
 * Whether the --ref in effect expands (notes.c:expand_notes_ref) to an invalid ref name, in a
 * subcommand that writes the notes ref (not get-ref, list or show, which only print or read it). The ref-name check here is a deliberately small independent subset that covers the
 * corpus vocabulary: an empty last component, '..' and '@{'.
 */
export function invalidNotesRef(row) {
  if (['notes get-ref', 'notes list', 'notes show'].includes(row.command)) return false;
  let ref;
  for (const token of row.tokens) {
    if (Array.isArray(token) && token[0] === '--ref') ref = token[1];
    if (Array.isArray(token) && token[0] === '--no-ref') ref = undefined;
  }
  if (ref === undefined) return false;
  const expanded = ref.startsWith('refs/notes/') ? ref : ref.startsWith('notes/') ? `refs/${ref}` : `refs/notes/${ref}`;
  return expanded.endsWith('/') || expanded.includes('..') || expanded.includes('@{');
}
