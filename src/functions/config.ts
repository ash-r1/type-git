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
} from '../core/repo.js';
import type { ExecOpts } from '../core/types.js';
import { configLocationArgs, listConfig, readConfig, readTypedConfig } from '../internal/config.js';
import { type RepoHandle, repoStateOf } from '../internal/repo-state.js';

/**
 * Get a typed config value
 */
export async function configGet<K extends ConfigKey>(
  repo: RepoHandle,
  key: K,
  opts?: ConfigReadLocationOpts & ExecOpts,
): Promise<ConfigSchema[K] | undefined> {
  const { runner, context } = repoStateOf(repo);
  const values = await readTypedConfig(runner, context, key, opts);
  return values.at(-1);
}

/**
 * Get all values for a typed multi-valued config key
 */
export async function configGetAll<K extends ConfigKey>(
  repo: RepoHandle,
  key: K,
  opts?: ConfigReadLocationOpts & ExecOpts,
): Promise<ConfigSchema[K][]> {
  const { runner, context } = repoStateOf(repo);
  return readTypedConfig(runner, context, key, opts, true);
}

/**
 * Set a typed config value
 */
export async function configSet<K extends ConfigKey>(
  repo: RepoHandle,
  key: K,
  value: ConfigSchema[K],
  opts?: ConfigWriteLocationOpts & ExecOpts,
): Promise<void> {
  const { runner, context } = repoStateOf(repo);
  await runner.runOrThrow(
    context,
    [
      'config',
      ...configLocationArgs('config.set', context, opts, true),
      '--',
      checkedConfigKey('config.set', 'key', key),
      String(value),
    ],
    {
      signal: opts?.signal,
    },
  );
}

/**
 * Add a value to a typed multi-valued config key
 */
export async function configAdd<K extends ConfigKey>(
  repo: RepoHandle,
  key: K,
  value: ConfigSchema[K],
  opts?: ConfigWriteLocationOpts & ExecOpts,
): Promise<void> {
  const { runner, context } = repoStateOf(repo);
  await runner.runOrThrow(
    context,
    [
      'config',
      ...configLocationArgs('config.add', context, opts, true),
      '--add',
      '--',
      checkedConfigKey('config.add', 'key', key),
      String(value),
    ],
    {
      signal: opts?.signal,
    },
  );
}

/**
 * Unset a typed config value
 */
export async function configUnset<K extends ConfigKey>(
  repo: RepoHandle,
  key: K,
  opts?: ConfigWriteLocationOpts & ExecOpts,
): Promise<void> {
  const { runner, context } = repoStateOf(repo);
  await runner.runOrThrow(
    context,
    [
      'config',
      ...configLocationArgs('config.unset', context, opts, true),
      '--unset',
      checkedConfigKey('config.unset', 'key', key),
    ],
    {
      signal: opts?.signal,
    },
  );
}

/**
 * Get a raw config value (for arbitrary keys)
 */
export function configGetRaw(
  repo: RepoHandle,
  key: string,
  opts: ConfigGetOpts & ConfigReadLocationOpts & { all: true } & ExecOpts,
): Promise<string[]>;

export function configGetRaw(
  repo: RepoHandle,
  key: string,
  opts?: ConfigGetOpts & ConfigReadLocationOpts & { all?: false } & ExecOpts,
): Promise<string | undefined>;

export function configGetRaw(
  repo: RepoHandle,
  key: string,
  opts?: ConfigGetOpts & ConfigReadLocationOpts & ExecOpts,
): Promise<string | string[] | undefined>;

export async function configGetRaw(
  repo: RepoHandle,
  key: string,
  opts?: ConfigGetOpts & ConfigReadLocationOpts & ExecOpts,
): Promise<string | string[] | undefined> {
  const { runner, context } = repoStateOf(repo);
  return readConfig(runner, context, key, opts);
}

/**
 * Set a raw config value (for arbitrary keys)
 */
export async function configSetRaw(
  repo: RepoHandle,
  key: string,
  value: string,
  opts?: ConfigSetOpts & ConfigWriteLocationOpts & ExecOpts,
): Promise<void> {
  const { runner, context } = repoStateOf(repo);
  const args = ['config', ...configLocationArgs('config.setRaw', context, opts, true)];

  if (opts?.add) {
    args.push('--add');
  }

  args.push('--', checkedConfigKey('config.setRaw', 'key', key), value);

  await runner.runOrThrow(context, args, {
    signal: opts?.signal,
  });
}

/**
 * Unset a raw config value (for arbitrary keys)
 */
export async function configUnsetRaw(
  repo: RepoHandle,
  key: string,
  opts?: ConfigWriteLocationOpts & ExecOpts,
): Promise<void> {
  const { runner, context } = repoStateOf(repo);
  await runner.runOrThrow(
    context,
    [
      'config',
      ...configLocationArgs('config.unsetRaw', context, opts, true),
      '--unset',
      checkedConfigKey('config.unsetRaw', 'key', key),
    ],
    {
      signal: opts?.signal,
    },
  );
}

/**
 * List all config values
 */
export async function configList(
  repo: RepoHandle,
  opts?: ConfigListOpts & ConfigReadLocationOpts & ExecOpts,
): Promise<ConfigEntry[]> {
  const { runner, context } = repoStateOf(repo);
  return listConfig(runner, context, opts);
}

export async function configRenameSection(
  repo: RepoHandle,
  oldName: string,
  newName: string,
  opts?: ConfigWriteLocationOpts & ExecOpts,
): Promise<void> {
  const { runner, context } = repoStateOf(repo);
  await runner.runOrThrow(
    context,
    [
      'config',
      ...configLocationArgs('config.renameSection', context, opts, true),
      '--rename-section',
      checkedOperand('config.renameSection', 'oldName', oldName),
      checkedConfigSectionName('config.renameSection', 'newName', newName),
    ],
    {
      signal: opts?.signal,
    },
  );
}

export async function configRemoveSection(
  repo: RepoHandle,
  name: string,
  opts?: ConfigWriteLocationOpts & ExecOpts,
): Promise<void> {
  const { runner, context } = repoStateOf(repo);
  await runner.runOrThrow(
    context,
    [
      'config',
      ...configLocationArgs('config.removeSection', context, opts, true),
      '--remove-section',
      checkedOperand('config.removeSection', 'name', name),
    ],
    {
      signal: opts?.signal,
    },
  );
}
