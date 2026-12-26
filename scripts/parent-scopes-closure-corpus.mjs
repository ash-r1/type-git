// Independent native oracle for the parent scopes of notes, maintenance, sparse-checkout and
// bisect (docs/design/audit-completion.md). Each parent runs each word and ordered pair of
// distinct words of its root vocabulary crossed with operand shapes, parse-options words from the
// pinned option tables before two help words, and completion helpers, in a fresh copy of a seed
// repository. Subcommands are reached only with a help word (or, for read-only subcommands, with
// no word), so no case starts a scheduler or rewrites the work tree; their own grammar belongs to
// the subcommand scopes. Outcomes that Git decides from repository state are recorded as
// delegated. The corpus witnesses the closures' mappings; it is not a completeness argument.
//
//   node scripts/parent-scopes-closure-corpus.mjs [--check]
import { spawnSync } from 'node:child_process';
import { closeSync, cpSync, openSync, rmSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nativeOracleBaseEnv } from './native-oracle-env.mjs';

const check = process.argv.includes('--check');
const root = new URL('../', import.meta.url);
// Pinned to the release this scope was audited against until its re-audit
// (docs/design/audit-completion.md, workflow step 4).
const baseline = '2.56.1';
const base = await mkdtemp(join(tmpdir(), 'type-git-parent-scopes-closure-'));
const seeds = join(base, 'seeds');
const directory = join(base, 'repo');
const env = {
  ...nativeOracleBaseEnv(),
  HOME: base,
  XDG_CONFIG_HOME: base,
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_COUNT: '0',
  LC_ALL: 'C',
  GIT_PAGER: 'cat',
  GIT_EDITOR: 'false',
  GIT_TERMINAL_PROMPT: '0',
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.test',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.test',
  GIT_AUTHOR_DATE: '2001-01-01T00:00:00Z',
  GIT_COMMITTER_DATE: '2001-01-01T00:00:00Z',
};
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
/** Refusals decided by argv in the pinned Git baseline, labeled by refusal site. */
const RULES = [
  [/^error: need a subcommand$/, 'subcommand'],
  [/^error: unknown subcommand: /, 'unknown-subcommand'],
  [/^(?:error|fatal): need a command$/, 'bisect-command'],
  [/^error: did you mean `--[^`]*` \(with two dashes\)\?$/, 'parse-options'],
  [/^error: (?:unknown (?:option|switch)|(?:option|switch) `[^']*' (?:takes no value|requires a value)|ambiguous option: )/, 'parse-options'],
  [/^usage: git /, 'usage'],
];
/** Outcomes decided from the repository: notes refs and objects, bisection state and terms. */
const DELEGATED = [
  // A word that is not a bisect subcommand is a term of the running bisection, if any.
  /^(?:error|fatal): unknown command: '.*'$/,
  /^error: no terms defined$/,
  /^You need to start by "git bisect start"$/,
  /^error: Invalid command: you're currently in a .* bisect$/,
  /^fatal: Bad rev input: /,
  /^error: Bad rev input: /,
  /^error: We are not bisecting\.$/,
  // sparse-checkout subcommands check the sparse state before they parse their options.
  /^fatal: (?:this worktree is not sparse|no sparse-checkout to add to|must be in a (?:cone-mode )?sparse-checkout to (?:reapply sparsity patterns|clean directories))$/,
  // A --ref value names the notes ref to read; an invalid ref name fails when it is read.
  /^fatal: refusing to (?:read|write|edit|add|append|copy|remove|prune|merge|show) notes in /,
  /^fatal: failed to resolve '.*' as a valid ref\.$/,
  /^fatal: (?:Failed to resolve|bad notes ref|ref ')/,
];
const parent = (command) => PARENTS[command];
/** Builtin bisect command names that check_term_format refuses as terms. */
const BUILTIN_TERMS = ['help', 'start', 'skip', 'next', 'reset', 'visualize', 'view', 'replay', 'log', 'run', 'terms'];
/** Whether bisect start could have recorded this word as a term (an independent restatement). */
const termCandidate = (word) =>
  !BUILTIN_TERMS.includes(word) && git(['check-ref-format', `refs/bisect/${word}`], base).status === 0;
/**
 * Each parent: its table function, the subcommands, the root vocabulary, the operand shapes and the
 * subcommands that are safe to run without arguments (read-only listings).
 */
const PARENTS = {
  notes: {
    file: 'builtin/notes.c',
    fn: 'cmd_notes',
    subcommands: ['list', 'add', 'copy', 'append', 'edit', 'show', 'merge', 'remove', 'prune', 'get-ref'],
    words: [['--ref', 'x'], ['--ref', 'refs/notes/y'], ['--ref', ''], ['--no-ref'], ['--bogus']],
    operands: [[], [operand('bogus')], [operand('-')], [operand('list')], [operand('get-ref')], [operand('show'), operand('nope')], [operand('lis')]],
    safe: ['list', 'get-ref'],
  },
  maintenance: {
    file: 'builtin/gc.c',
    fn: 'cmd_maintenance',
    subcommands: ['run', 'start', 'stop', 'register', 'unregister', 'is-needed'],
    words: [['--bogus']],
    operands: [[], [operand('bogus')], [operand('-')], [operand('ru')], [operand('help')]],
    safe: [],
  },
  'sparse-checkout': {
    file: 'builtin/sparse-checkout.c',
    fn: 'cmd_sparse_checkout',
    subcommands: ['list', 'init', 'set', 'add', 'reapply', 'clean', 'disable', 'check-rules'],
    words: [['--bogus']],
    operands: [[], [operand('bogus')], [operand('-')], [operand('lis')], [operand('help')]],
    safe: [],
  },
  bisect: {
    file: 'builtin/bisect.c',
    fn: 'cmd_bisect',
    subcommands: ['reset', 'terms', 'start', 'next', 'log', 'replay', 'skip', 'visualize', 'view', 'run'],
    words: [['--bogus']],
    operands: [[], [operand('help')], [operand('bogus')], [operand('-')], [operand('good')], [operand('bad')], [operand('old')], [operand('new')], [operand('fixed')], [operand('broken')], [operand('star')], [operand('log')], [operand('terms')], [operand('a..b')], [operand('x.lock')], [operand('')], [operand('-x')]],
    safe: ['log', 'terms'],
    // bisect subcommands read their words by hand, so a help word is an operand there.
    handParsed: true,
  },
};
/** States of the seed repository, each a fresh copy per case. */
const STATES = {
  idle: [],
  bisecting: [['bisect', 'start', 'main', 'main~3']],
  'custom-terms': [['bisect', 'start', '--term-good=fixed', '--term-bad=broken', 'main', 'main~3']],
  'sparse-notes': [['sparse-checkout', 'set', '--no-cone', '/file'], ['notes', 'add', '-m', 'n', 'HEAD']],
};

try {
  await mkdir(seeds);
  await writeFile(join(base, 'oracle-stdin'), '');
  if (git(['--version'], base).stdout.trim() !== `git version ${baseline}`) throw new Error(`The oracle requires Git ${baseline}`);
  const template = join(base, 'template');
  await mkdir(template);
  for (const args of [['init', '-qb', 'main']]) git(args, template);
  for (const content of ['one', 'two', 'three', 'four']) {
    await writeFile(join(template, 'file'), `${content}\n`);
    for (const args of [['add', '--', 'file'], ['commit', '-qm', content]]) {
      if (git(args, template).status !== 0) throw new Error(`Cannot seed oracle: ${args.join(' ')}`);
    }
  }
  for (const [state, commands] of Object.entries(STATES)) {
    const seed = join(seeds, state);
    cpSync(template, seed, { recursive: true });
    for (const args of commands) {
      const result = git(args, seed);
      if (result.status !== 0) throw new Error(`Cannot seed ${state}: ${args.join(' ')}: ${result.stderr}`);
    }
  }
  const cases = [];
  const unexpected = [];
  const seen = new Set();
  const record = (state, command, tokens, parser = false) => {
    const key = JSON.stringify([state, command, tokens, parser]);
    if (seen.has(key)) return;
    seen.add(key);
    rmSync(directory, { recursive: true, force: true });
    cpSync(join(seeds, state), directory, { recursive: true });
    const argv = [command, ...serialize(tokens)];
    const result = git(argv);
    if (![0, 1, 128, 129, 255].includes(result.status)) {
      throw new Error(`Unclassified ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    const lines = result.stderr.split('\n').filter((line) => line && !/^(?:hint|warning): /.test(line));
    const diagnostic = lines.find((line) => /^(?:usage|fatal|error):/.test(line)) ?? lines[0] ?? '';
    // A help exit prints usage on stdout without an error and ends a successful parse.
    const help = result.stdout.startsWith('usage:') && !result.stderr && [0, 129].includes(result.status);
    const valid = result.status === 0 || help;
    let site;
    let delegated = false;
    if (!valid) {
      // The first bisect word that is not dispatched is a term; one that bisect start could never
      // have recorded fails whatever the bisection, even where the state check reports first.
      const first = tokens.find((token) => !Array.isArray(token))?.operand;
      const term = command === 'bisect' && first !== undefined && (tokens[0]?.[0] === '--' || !parent(command).subcommands.includes(first)) ? first : undefined;
      // An earlier parse-options error or usage exit ends the call before any term is read.
      const parseSite = RULES.find(([pattern]) => pattern.test(diagnostic))?.[1];
      if (parseSite === 'parse-options' || parseSite === 'usage') {
        site = parseSite;
      } else if (term !== undefined && !termCandidate(term) && term !== 'help' && !term.startsWith('-')) {
        // check_term_format refuses this word as a term at bisect start, so no bisection has it.
        site = 'term-format';
      } else {
        delegated = DELEGATED.some((pattern) => pattern.test(diagnostic));
        site = delegated ? undefined : RULES.find(([pattern]) => pattern.test(diagnostic))?.[1];
      }
      if (!delegated && site === undefined) unexpected.push(`${state} ${JSON.stringify(argv)}: ${result.status}: ${result.stderr}`);
    }
    cases.push({ state, command, tokens, argv, valid, delegated, ...(parser ? { parser: true } : {}), status: result.status, diagnostic, ...(site ? { site } : {}) });
  };
  const upstream = JSON.parse(await readFile(new URL('spec/upstream/git-option-tables.json', root), 'utf8'));
  for (const [command, parent] of Object.entries(PARENTS)) {
    for (const state of Object.keys(STATES)) {
      for (const tail of parent.operands) {
        record(state, command, tail);
        for (const first of parent.words) {
          record(state, command, [first, ...tail]);
          for (const second of parent.words) if (first !== second) record(state, command, [first, second, ...tail]);
        }
      }
      // Every subcommand is selected by its exact name only; the help word after it ends the
      // subcommand's own parse without running it.
      for (const sub of parent.handParsed ? [] : parent.subcommands) {
        record(state, command, [operand(sub), ['-h']]);
        for (const first of parent.words) record(state, command, [first, operand(sub), ['-h']]);
      }
      for (const sub of parent.safe) record(state, command, [operand(sub)]);
      // After -- nothing is dispatched; a word is a term for bisect and an unknown subcommand otherwise.
      for (const sub of parent.subcommands) record(state, command, [['--'], operand(sub)]);
    }
    // Parse-options words from the pinned option table: every long prefix, its negations and value
    // suffixes, single-dash spellings and short clusters, each followed by two help words.
    const table = upstream.files.find((file) => file.file === parent.file).tables.find((candidate) => candidate.function === parent.fn);
    const options = table.options.filter((option) => option.kind !== 'OPTION_SUBCOMMAND' && option.kind !== 'OPTION_END');
    const words = new Set(['--n', '--no', '--no-', '--unknown']);
    for (const name of [...options.map((option) => option.long).filter(Boolean), ...parent.subcommands]) {
      for (const spelled of [name, `no-${name}`, `no-no-${name}`]) {
        for (let size = 1; size <= spelled.length; size++) words.add(`--${spelled.slice(0, size)}`);
      }
    }
    const sequences = [];
    for (const word of [...words].sort()) for (const suffix of ['', '=', '=x']) sequences.push([operand(word + suffix), ['-h'], ['-h']]);
    for (const option of options) {
      if (option.short) for (const word of [`-${option.short}`, `-${option.short}h`, `-x${option.short}h`]) sequences.push([operand(word), ['-h'], ['-h']]);
      if (option.long) sequences.push([operand(`-${option.long}`), ['-h'], ['-h']]);
    }
    // A first-word --help of the root command belongs to git.c documentation dispatch.
    // A -- or --end-of-options is consumed before any subcommand or term is selected.
    for (const word of [parent.subcommands[0], 'good', 'a..b', 'bogus']) sequences.push([['--'], operand(word)]);
    sequences.push([['--']]);
    sequences.push([['-h']], [operand('x'), ['-h']], [['-h'], operand('-unknown')], [['--'], ['-h']], [operand('--end-of-options'), ['-h']], [operand('-'), ['-h']]);
    for (const word of ['--git-completion-helper', '--git-completion-helper-all']) sequences.push([[word]], [[word], operand(parent.subcommands[0])]);
    for (const tokens of sequences) record('idle', command, tokens, true);
  }
  if (unexpected.length > 0) {
    const first = new Map(unexpected.map((line) => [line.split(': ')[0].replace(/"[^"]*"\]$/, ''), line]));
    throw new Error(`Unexpected diagnostics:\n${[...first.values()].slice(0, 60).join('\n')}`);
  }
  // One case per line keeps the fixture short enough for line-based review tools.
  const profile = `Git ${baseline}; LC_ALL=C; fresh copy of a four-commit repository on main, idle, bisecting (bad main, good main~3), bisecting with terms fixed/broken, or with a non-cone sparse checkout and a note on HEAD; single words and ordered pairs of distinct root words crossed with operand shapes, every subcommand before a help word, read-only subcommands alone, parse-options words from the pinned option tables before two help words, and completion helpers; empty file-backed stdin`;
  const fixture = `{\n "profile": ${JSON.stringify(profile)},\n "cases": [\n${cases.map((row) => `  ${JSON.stringify(row)}`).join(',\n')}\n ]\n}\n`;
  // Literal checks keep two decisive rows per command, diagnostic family and length; the runtime
  // test replays every case.
  const typeRows = [];
  const taken = new Map();
  for (const row of cases.filter((candidate) => !candidate.delegated && !candidate.tokens.some((token) => Array.isArray(token) && token[0] === '--bogus'))) {
    const family = `${row.command}:${row.valid}:${row.site ?? ''}:${row.diagnostic.replace(/[`'][^`']*'/g, "''")}:${row.tokens.length}`;
    if ((taken.get(family) ?? 0) < 2) {
      taken.set(family, (taken.get(family) ?? 0) + 1);
      typeRows.push(row);
    }
  }
  const types = `// Generated by node scripts/parent-scopes-closure-corpus.mjs from independent Git outcomes.\nimport type { CheckedCommandArguments, GitCommandArgument, GitCommandName } from '../../src/commands/types.js';\ntype Check<T extends true> = T;\ntype Accepted<C extends GitCommandName, A extends readonly GitCommandArgument<C>[]> = [CheckedCommandArguments<C, A>] extends [never] ? false : true;\nexport type NativeParentScopesClosureCases = readonly [\n${typeRows.map((row) => `  Check<Accepted<${JSON.stringify(row.command)}, ${JSON.stringify(row.tokens)}> extends ${row.valid} ? true : false>,`).join('\n')}\n];\n`;
  const outputs = [
    [new URL('test/fixtures/parent-scopes-closure-corpus.json', root), fixture],
    [new URL('test/types/parent-scopes-closure-corpus.ts', root), types],
  ];
  for (const [url, text] of outputs) {
    if (check) {
      if ((await readFile(url, 'utf8')) !== text) throw new Error(`${url.pathname} is stale`);
    } else {
      await writeFile(url, text);
    }
  }
  console.log(`Generated/checked ${cases.length} independent parent scope closure outcomes.`);
} finally {
  await rm(base, { recursive: true, force: true });
}
