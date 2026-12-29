import { checkedConfigKey, checkedOptionValue } from '../core/operands.js';
import { validateOptions } from '../core/option-rules.js';
import type {
  ConfigEntry,
  ConfigGetOpts,
  ConfigKey,
  ConfigListOpts,
  ConfigLocation,
  ConfigReadLocationOpts,
  ConfigSchema,
} from '../core/repo.js';
import { type ExecOpts, type ExecutionContext, GitArgumentError, GitError } from '../core/types.js';
import { parseRecords } from '../parsers/index.js';
import {
  type CliRunner,
  type RunOptions,
  untranslatedTextDomainDir,
} from '../runner/cli-runner.js';
import { withoutCallEnv } from './repo-state.js';

const CONFIG_ENUMS = {
  'core.autocrlf': ['true', 'false', 'input'],
  'core.filemode': ['true', 'false'],
  'core.ignorecase': ['true', 'false'],
  'core.bare': ['true', 'false'],
  'core.logallrefupdates': ['true', 'false', 'always'],
  'core.quotepath': ['true', 'false'],
  'commit.gpgsign': ['true', 'false'],
  'tag.gpgsign': ['true', 'false'],
  'tag.forcesignannotated': ['true', 'false'],
  'push.default': ['nothing', 'current', 'upstream', 'tracking', 'simple', 'matching'],
  'push.followTags': ['true', 'false'],
  'push.autoSetupRemote': ['true', 'false'],
  'push.gpgSign': ['true', 'false', 'if-asked'],
  'pull.rebase': ['true', 'false', 'merges', 'interactive'],
  'pull.ff': ['true', 'false', 'only'],
  'fetch.prune': ['true', 'false'],
  'fetch.pruneTags': ['true', 'false'],
  'merge.ff': ['true', 'false', 'only'],
  'merge.conflictstyle': ['merge', 'diff3', 'zdiff3'],
  'rebase.autoStash': ['true', 'false'],
  'rebase.autoSquash': ['true', 'false'],
  'rebase.updateRefs': ['true', 'false'],
  'diff.algorithm': ['default', 'minimal', 'patience', 'histogram'],
  'diff.colorMoved': ['no', 'default', 'plain', 'blocks', 'zebra', 'dimmed-zebra'],
  'color.ui': ['auto', 'always', 'never', 'true', 'false'],
  'gpg.format': ['openpgp', 'x509', 'ssh'],
  'http.sslVerify': ['true', 'false'],
} satisfies {
  [K in ConfigKey as string extends ConfigSchema[K] ? never : K]: readonly ConfigSchema[K][];
};

export function configValue<K extends ConfigKey>(
  key: K,
  value: string,
  implicit = false,
): ConfigSchema[K] {
  const allowed = (CONFIG_ENUMS as Record<string, readonly string[]>)[key];
  if (!allowed) {
    return value as ConfigSchema[K];
  }
  let normalized = value.toLowerCase();
  if (allowed.includes('true') && allowed.includes('false')) {
    if (normalized === '') {
      normalized = implicit ? 'true' : 'false';
    }
    if (/^[+-]?\d+[kmg]?$/i.test(normalized)) {
      normalized = Number.parseInt(normalized, 10) === 0 ? 'false' : 'true';
    }
    if (['yes', 'on', '1'].includes(normalized)) {
      normalized = 'true';
    }
    if (['no', 'off', '0'].includes(normalized)) {
      normalized = 'false';
    }
  }
  if (!allowed.includes(normalized)) {
    throw new GitError('ParseError', `Invalid value for ${key}: expected ${allowed.join(' | ')}`);
  }
  return normalized as ConfigSchema[K];
}

const CONFIG_LOCATIONS: readonly ConfigLocation[] = ['local', 'worktree', 'global', 'system'];

/**
 * The `git config` words that select one configuration file, checked before Git runs. Git refuses
 * more than one ("only one config file at a time"), an empty `--file` or `--blob` (it cannot open
 * or resolve them) and any write to a blob ("writing config blobs is not supported").
 */
export function configLocationArgs(
  command: string,
  context: ExecutionContext,
  opts: object | undefined,
  write: boolean,
): string[] {
  const { location, file, blob } = (opts ?? {}) as {
    location?: unknown;
    file?: unknown;
    blob?: unknown;
  };
  const given = [location, file, blob].filter((value) => value !== undefined).length;
  if (given === 0) {
    return context.type === 'global' ? ['--global'] : [];
  }
  if (context.type === 'global') {
    throw new GitArgumentError(`${command}: location, file and blob select a repository's config`);
  }
  if (given > 1) {
    throw new GitArgumentError(`${command}: give only one of location, file and blob`);
  }
  if (location !== undefined) {
    if (!CONFIG_LOCATIONS.includes(location as ConfigLocation)) {
      throw new GitArgumentError(
        `${command}: location must be one of ${CONFIG_LOCATIONS.join(', ')}`,
      );
    }
    return [`--${location as ConfigLocation}`];
  }
  if (file !== undefined) {
    if (typeof file !== 'string' || file === '') {
      throw new GitArgumentError(`${command}: file must be a nonempty path`);
    }
    return [`--file=${file}`];
  }
  if (write) {
    throw new GitArgumentError(`${command}: Git cannot write a config blob`);
  }
  if (typeof blob !== 'string' || blob === '') {
    throw new GitArgumentError(`${command}: blob must be a nonempty object name`);
  }
  return [`--blob=${blob}`];
}

/**
 * Git's own diagnostics on stderr. Config reading reports through error(), warning() and die(),
 * whose untranslated prefixes (type-git leaves Git's messages untranslated by default) set them
 * apart from trace output a caller's `env` can add in any of its formats (GIT_TRACE*, and
 * GIT_TRACE2 normal, perf, brief and event).
 */
const DIAGNOSTIC_LINE = /^(?:error|warning|fatal): /;

/** Git's diagnostics on stderr, without trace output. */
function diagnostics(stderr: string): string[] {
  return stderr
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => DIAGNOSTIC_LINE.test(line));
}

function readsOneSource(opts?: object): boolean {
  const source = opts as { blob?: unknown; file?: unknown } | undefined;
  return source?.blob !== undefined || source?.file !== undefined;
}

/**
 * Run options for a read. A read from `blob` or `file` is told apart from an unreadable source by
 * Git's diagnostic prefixes, so that read leaves Git's messages untranslated even in a context
 * with `localizedMessages: true`.
 */
function readRunOpts(opts?: ExecOpts): RunOptions | undefined {
  if (!readsOneSource(opts)) {
    return withoutCallEnv(opts);
  }
  // Inherit from opts, as withoutCallEnv() does, so getters and prototype options still apply.
  return Object.create(opts ?? null, {
    env: { value: { GIT_TEXTDOMAINDIR: untranslatedTextDomainDir() }, enumerable: true },
  }) as RunOptions;
}

/**
 * Exit 1 means "no matching key". With `blob` or `file`, Git also exits 1 when it cannot read the
 * source ("unable to resolve config blob", "unable to access"), so there exit 1 counts as an unset
 * key only when stderr holds nothing but trace lines.
 */
function isMissingKey(
  result: { exitCode: number; aborted: boolean; stderr: string },
  opts?: object,
) {
  if (result.exitCode !== 1 || result.aborted) {
    return false;
  }
  return !readsOneSource(opts) || diagnostics(result.stderr).length === 0;
}

/**
 * With `blob` or `file`, Git can report a source it could not read and still exit 0: `--default`
 * after an unreadable file, or the values before a syntax error in a blob. Such output is refused.
 */
function checkSourceRead(
  command: string,
  args: string[],
  result: { exitCode: number; stdout: string; stderr: string },
  opts?: object,
): void {
  if (result.exitCode !== 0 || !readsOneSource(opts)) {
    return;
  }
  const [first] = diagnostics(result.stderr);
  if (first !== undefined) {
    throw new GitError('ParseError', `${command}: Git could not read the config source: ${first}`, {
      argv: ['git', ...args],
      exitCode: result.exitCode,
      stdout: result.stdout,
      stderr: result.stderr,
    });
  }
}

/** Read one config value (or all values with `all`), returning undefined or [] when unset. */
export async function readConfig(
  runner: CliRunner,
  context: ExecutionContext,
  key: string,
  opts?: ConfigGetOpts & ConfigReadLocationOpts & ExecOpts,
): Promise<string | string[] | undefined> {
  validateOptions('configGet', opts);
  const args = ['config', ...configLocationArgs('configGet', context, opts, false), '--null'];
  if (opts?.type !== undefined) {
    args.push(`--type=${checkedOptionValue('configGet', 'type', opts.type)}`);
  }
  if (opts?.default !== undefined) {
    args.push('--default', opts.default);
  }
  args.push(opts?.all ? '--get-all' : '--get', checkedConfigKey('configGet', 'key', key));
  const result = await runner.run(context, args, readRunOpts(opts));
  // Exit 1 means no matching key. Cancellation and all other failures must propagate.
  if (isMissingKey(result, opts)) {
    return opts?.all ? [] : undefined;
  }
  runner.checkResult(context, args, result);
  checkSourceRead('configGet', args, result, opts);
  const values = parseRecords(result.stdout);
  return opts?.all ? values : values[0];
}

export async function listConfig(
  runner: CliRunner,
  context: ExecutionContext,
  opts?: ConfigListOpts & ConfigReadLocationOpts & ExecOpts,
): Promise<ConfigEntry[]> {
  validateOptions('configList', opts);
  const args = [
    'config',
    ...configLocationArgs('configList', context, opts, false),
    '--null',
    '--list',
  ];
  if (opts?.showOrigin) {
    args.push('--show-origin');
  }
  if (opts?.showScope) {
    args.push('--show-scope');
  }
  if (opts?.includes !== undefined) {
    args.push(opts.includes ? '--includes' : '--no-includes');
  }
  const result = await runner.runOrThrow(context, args, withoutCallEnv(opts));
  const records = parseRecords(result.stdout);
  const entries: ConfigEntry[] = [];
  for (let i = 0; i < records.length; ) {
    const scope = opts?.showScope ? records[i++] : undefined;
    const origin = opts?.showOrigin ? records[i++] : undefined;
    const entry = records[i++];
    if (entry === undefined) {
      throw new GitError('ParseError', 'Incomplete config record');
    }
    const separator = entry.indexOf('\n');
    entries.push({
      key: separator < 0 ? entry : entry.slice(0, separator),
      value: separator < 0 ? '' : entry.slice(separator + 1),
      ...(scope !== undefined ? { scope } : {}),
      ...(origin !== undefined ? { origin } : {}),
    });
  }
  return entries;
}

/** --get-regexp preserves the distinction between implicit booleans and empty values. */
export async function readTypedConfig<K extends ConfigKey>(
  runner: CliRunner,
  context: ExecutionContext,
  key: K,
  opts?: ConfigReadLocationOpts & ExecOpts,
  all = false,
): Promise<ConfigSchema[K][]> {
  const pattern = `^${key.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`;
  const args = [
    'config',
    ...configLocationArgs('configGet', context, opts, false),
    '--null',
    '--get-regexp',
    pattern,
  ];
  const result = await runner.run(context, args, readRunOpts(opts));
  if (isMissingKey(result, opts)) {
    return [];
  }
  runner.checkResult(context, args, result);
  checkSourceRead('configGet', args, result, opts);
  const records = parseRecords(result.stdout);
  return (all ? records : records.slice(-1)).map((record) => {
    const separator = record.indexOf('\n');
    return configValue(key, separator < 0 ? '' : record.slice(separator + 1), separator < 0);
  });
}
