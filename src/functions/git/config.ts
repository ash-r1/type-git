import type { GlobalConfigListOpts } from '../../core/git.js';
import { checkedConfigKey } from '../../core/operands.js';
import type {
  ConfigEntry,
  ConfigGetOpts,
  ConfigKey,
  ConfigSchema,
  ConfigSetOpts,
} from '../../core/repo.js';
import type { ExecOpts } from '../../core/types.js';
import { listConfig, readConfig, readTypedConfig } from '../../internal/config.js';
import { type GitHandle, gitStateOf } from '../../internal/repo-state.js';

/**
 * Get a typed global config value
 */
export async function configGet<K extends ConfigKey>(
  git: GitHandle,
  key: K,
  opts?: ExecOpts,
): Promise<ConfigSchema[K] | undefined> {
  const { runner } = gitStateOf(git);
  const values = await readTypedConfig(runner, { type: 'global' }, key, opts);
  return values.at(-1);
}

/**
 * Get all values for a typed multi-valued global config key
 */
export async function configGetAll<K extends ConfigKey>(
  git: GitHandle,
  key: K,
  opts?: ExecOpts,
): Promise<ConfigSchema[K][]> {
  const { runner } = gitStateOf(git);
  return readTypedConfig(runner, { type: 'global' }, key, opts, true);
}

/**
 * Set a typed global config value
 */
export async function configSet<K extends ConfigKey>(
  git: GitHandle,
  key: K,
  value: ConfigSchema[K],
  opts?: ExecOpts,
): Promise<void> {
  const { runner } = gitStateOf(git);
  await runner.runOrThrow(
    { type: 'global' },
    ['config', '--global', '--', checkedConfigKey('config.set', 'key', key), String(value)],
    {
      signal: opts?.signal,
    },
  );
}

/**
 * Add a value to a typed multi-valued global config key
 */
export async function configAdd<K extends ConfigKey>(
  git: GitHandle,
  key: K,
  value: ConfigSchema[K],
  opts?: ExecOpts,
): Promise<void> {
  const { runner } = gitStateOf(git);
  await runner.runOrThrow(
    { type: 'global' },
    [
      'config',
      '--global',
      '--add',
      '--',
      checkedConfigKey('config.add', 'key', key),
      String(value),
    ],
    { signal: opts?.signal },
  );
}

/**
 * Unset a typed global config value
 */
export async function configUnset<K extends ConfigKey>(
  git: GitHandle,
  key: K,
  opts?: ExecOpts,
): Promise<void> {
  const { runner } = gitStateOf(git);
  await runner.runOrThrow(
    { type: 'global' },
    ['config', '--global', '--unset', checkedConfigKey('config.unset', 'key', key)],
    {
      signal: opts?.signal,
    },
  );
}

/**
 * Get a raw global config value (for arbitrary keys)
 */
export function configGetRaw(
  git: GitHandle,
  key: string,
  opts: ConfigGetOpts & { all: true } & ExecOpts,
): Promise<string[]>;

export function configGetRaw(
  git: GitHandle,
  key: string,
  opts?: ConfigGetOpts & { all?: false } & ExecOpts,
): Promise<string | undefined>;

export function configGetRaw(
  git: GitHandle,
  key: string,
  opts?: ConfigGetOpts & ExecOpts,
): Promise<string | string[] | undefined>;

export async function configGetRaw(
  git: GitHandle,
  key: string,
  opts?: ConfigGetOpts & ExecOpts,
): Promise<string | string[] | undefined> {
  const { runner } = gitStateOf(git);
  return readConfig(runner, { type: 'global' }, key, opts);
}

/**
 * Set a raw global config value (for arbitrary keys)
 */
export async function configSetRaw(
  git: GitHandle,
  key: string,
  value: string,
  opts?: ConfigSetOpts & ExecOpts,
): Promise<void> {
  const { runner } = gitStateOf(git);
  const args = ['config', '--global'];

  if (opts?.add) {
    args.push('--add');
  }

  args.push('--', checkedConfigKey('config.setRaw', 'key', key), value);

  await runner.runOrThrow({ type: 'global' }, args, {
    signal: opts?.signal,
  });
}

/**
 * Unset a raw global config value (for arbitrary keys)
 */
export async function configUnsetRaw(git: GitHandle, key: string, opts?: ExecOpts): Promise<void> {
  const { runner } = gitStateOf(git);
  await runner.runOrThrow(
    { type: 'global' },
    ['config', '--global', '--unset', checkedConfigKey('config.unsetRaw', 'key', key)],
    {
      signal: opts?.signal,
    },
  );
}

/**
 * List all global config values
 */
export async function configList(
  git: GitHandle,
  opts?: GlobalConfigListOpts & ExecOpts,
): Promise<ConfigEntry[]> {
  const { runner } = gitStateOf(git);
  return listConfig(runner, { type: 'global' }, opts);
}
