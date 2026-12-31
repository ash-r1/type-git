import { checkedConfigKey, checkedConfigSectionName, checkedOperand } from '../core/operands.js';
import type {
  ConfigEntry,
  ConfigGetOpts,
  ConfigKey,
  ConfigListOpts,
  ConfigReadLocationOpts,
  ConfigSchema,
  ConfigSetOpts,
  ConfigWriteLocationOpts,
  Repo,
} from '../core/repo.js';
import type { ExecOpts } from '../core/types.js';
import { configLocationArgs, listConfig, readConfig, readTypedConfig } from '../internal/config.js';
import { repoStateOf } from '../internal/repo-state.js';

/**
 * Get a typed config value
 *
 * Wraps: `git config --get <key>`
 *
 * Takes the keys of `ConfigSchema`. Read a key with a variable subsection,
 * such as `` `remote.${name}.url` ``, with `configGetRaw()`: the subsection is case-sensitive,
 * and `configGet()` matches the key in lower case.
 *
 * @returns Config value or undefined if not set
 */
export async function configGet<K extends ConfigKey>(
  repo: Repo,
  key: K,
  opts?: ConfigReadLocationOpts & ExecOpts,
): Promise<ConfigSchema[K] | undefined> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  const values = await readTypedConfig(runner, context, key, opts);
  return values.at(-1);
}

/**
 * Get all values for a multi-valued config key
 *
 * Wraps: `git config --get-all <key>`
 */
export async function configGetAll<K extends ConfigKey>(
  repo: Repo,
  key: K,
  opts?: ConfigReadLocationOpts & ExecOpts,
): Promise<ConfigSchema[K][]> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  return readTypedConfig(runner, context, key, opts, true);
}

/**
 * Set a typed config value
 *
 * Wraps: `git config <key> <value>`
 */
export async function configSet<K extends ConfigKey>(
  repo: Repo,
  key: K,
  value: ConfigSchema[K],
  opts?: ConfigWriteLocationOpts & ExecOpts,
): Promise<void> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  await runner.runOrThrow(
    context,
    [
      'config',
      ...configLocationArgs('configSet', context, opts, true),
      '--',
      checkedConfigKey('configSet', 'key', key),
      String(value),
    ],
    {
      signal: opts?.signal,
    },
  );
}

/**
 * Add a value to a multi-valued config key
 *
 * Wraps: `git config --add <key> <value>`
 */
export async function configAdd<K extends ConfigKey>(
  repo: Repo,
  key: K,
  value: ConfigSchema[K],
  opts?: ConfigWriteLocationOpts & ExecOpts,
): Promise<void> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  await runner.runOrThrow(
    context,
    [
      'config',
      ...configLocationArgs('configAdd', context, opts, true),
      '--add',
      '--',
      checkedConfigKey('configAdd', 'key', key),
      String(value),
    ],
    {
      signal: opts?.signal,
    },
  );
}

/**
 * Unset a typed config value
 *
 * Wraps: `git config --unset <key>`
 *
 * Git exits with code 5 and prints nothing when the key is not set, so the call throws a
 * `GitError` whose `context.exitCode` is 5 (message "Git exited with code 5"); it also exits with 5,
 * with a warning, when the key has several values.
 */
export async function configUnset<K extends ConfigKey>(
  repo: Repo,
  key: K,
  opts?: ConfigWriteLocationOpts & ExecOpts,
): Promise<void> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  await runner.runOrThrow(
    context,
    [
      'config',
      ...configLocationArgs('configUnset', context, opts, true),
      '--unset',
      checkedConfigKey('configUnset', 'key', key),
    ],
    {
      signal: opts?.signal,
    },
  );
}

/**
 * Get a raw config value (for arbitrary keys)
 *
 * Wraps: `git config --get <key>`
 *
 * @returns Config value or undefined if not set
 */
export function configGetRaw(
  repo: Repo,
  key: string,
  opts: ConfigGetOpts & ConfigReadLocationOpts & { all: true } & ExecOpts,
): Promise<string[]>;

export function configGetRaw(
  repo: Repo,
  key: string,
  opts?: ConfigGetOpts & ConfigReadLocationOpts & { all?: false | undefined } & ExecOpts,
): Promise<string | undefined>;

export function configGetRaw(
  repo: Repo,
  key: string,
  opts?: ConfigGetOpts & ConfigReadLocationOpts & ExecOpts,
): Promise<string | string[] | undefined>;

export async function configGetRaw(
  repo: Repo,
  key: string,
  opts?: ConfigGetOpts & ConfigReadLocationOpts & ExecOpts,
): Promise<string | string[] | undefined> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  return readConfig(runner, context, key, opts);
}

/**
 * Set a raw config value (for arbitrary keys)
 *
 * Wraps: `git config <key> <value>`
 */
export async function configSetRaw(
  repo: Repo,
  key: string,
  value: string,
  opts?: ConfigSetOpts & ConfigWriteLocationOpts & ExecOpts,
): Promise<void> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  const args = ['config', ...configLocationArgs('configSetRaw', context, opts, true)];

  if (opts?.add) {
    args.push('--add');
  }

  args.push('--', checkedConfigKey('configSetRaw', 'key', key), value);

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });
}

/**
 * Unset a raw config value (for arbitrary keys)
 *
 * Wraps: `git config --unset <key>`
 *
 * Git exits with code 5 and prints nothing when the key is not set, so the call throws a
 * `GitError` whose `context.exitCode` is 5 (message "Git exited with code 5"); it also exits with 5,
 * with a warning, when the key has several values.
 */
export async function configUnsetRaw(
  repo: Repo,
  key: string,
  opts?: ConfigWriteLocationOpts & ExecOpts,
): Promise<void> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  await runner.runOrThrow(
    context,
    [
      'config',
      ...configLocationArgs('configUnsetRaw', context, opts, true),
      '--unset',
      checkedConfigKey('configUnsetRaw', 'key', key),
    ],
    {
      signal: opts?.signal,
    },
  );
}

/**
 * List all config values
 *
 * Wraps: `git config --list`
 */
export async function configList(
  repo: Repo,
  opts?: ConfigListOpts & ConfigReadLocationOpts & ExecOpts,
): Promise<ConfigEntry[]> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  return listConfig(runner, context, opts);
}

/**
 * Rename a config section
 *
 * Wraps: `git config --rename-section <old> <new>`
 */
export async function configRenameSection(
  repo: Repo,
  oldName: string,
  newName: string,
  opts?: ConfigWriteLocationOpts & ExecOpts,
): Promise<void> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  await runner.runOrThrow(
    context,
    [
      'config',
      ...configLocationArgs('configRenameSection', context, opts, true),
      '--rename-section',
      checkedOperand('configRenameSection', 'oldName', oldName),
      checkedConfigSectionName('configRenameSection', 'newName', newName),
    ],
    {
      signal: opts?.signal,
    },
  );
}

/**
 * Remove a config section
 *
 * Wraps: `git config --remove-section <name>`
 */
export async function configRemoveSection(
  repo: Repo,
  name: string,
  opts?: ConfigWriteLocationOpts & ExecOpts,
): Promise<void> {
  const { runner: repoRunner, context } = repoStateOf(repo);
  const runner = repoRunner.forCall(opts?.env);
  await runner.runOrThrow(
    context,
    [
      'config',
      ...configLocationArgs('configRemoveSection', context, opts, true),
      '--remove-section',
      checkedOperand('configRemoveSection', 'name', name),
    ],
    {
      signal: opts?.signal,
    },
  );
}
