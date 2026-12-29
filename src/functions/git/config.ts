import type { GitContext } from '../../core/context.js';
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
import { contextRunner } from '../../internal/repo-state.js';

/**
 * Get a typed global config value
 *
 * Wraps: `git config --global --get <key>`
 *
 * @returns Config value or undefined if not set
 */
export async function globalConfigGet<K extends ConfigKey>(
  ctx: GitContext,
  key: K,
  opts?: ExecOpts,
): Promise<ConfigSchema[K] | undefined> {
  const runner = contextRunner(ctx).forCall(opts?.env);
  const values = await readTypedConfig(runner, { type: 'global' }, key, opts);
  return values.at(-1);
}

/**
 * Get all values for a typed multi-valued global config key
 *
 * Wraps: `git config --global --get-all <key>`
 */
export async function globalConfigGetAll<K extends ConfigKey>(
  ctx: GitContext,
  key: K,
  opts?: ExecOpts,
): Promise<ConfigSchema[K][]> {
  const runner = contextRunner(ctx).forCall(opts?.env);
  return readTypedConfig(runner, { type: 'global' }, key, opts, true);
}

/**
 * Set a typed global config value
 *
 * Wraps: `git config --global <key> <value>`
 */
export async function globalConfigSet<K extends ConfigKey>(
  ctx: GitContext,
  key: K,
  value: ConfigSchema[K],
  opts?: ExecOpts,
): Promise<void> {
  const runner = contextRunner(ctx).forCall(opts?.env);
  await runner.runOrThrow(
    { type: 'global' },
    ['config', '--global', '--', checkedConfigKey('globalConfigSet', 'key', key), String(value)],
    {
      signal: opts?.signal,
    },
  );
}

/**
 * Add a value to a typed multi-valued global config key
 *
 * Wraps: `git config --global --add <key> <value>`
 */
export async function globalConfigAdd<K extends ConfigKey>(
  ctx: GitContext,
  key: K,
  value: ConfigSchema[K],
  opts?: ExecOpts,
): Promise<void> {
  const runner = contextRunner(ctx).forCall(opts?.env);
  await runner.runOrThrow(
    { type: 'global' },
    [
      'config',
      '--global',
      '--add',
      '--',
      checkedConfigKey('globalConfigAdd', 'key', key),
      String(value),
    ],
    { signal: opts?.signal },
  );
}

/**
 * Unset a typed global config value
 *
 * Wraps: `git config --global --unset <key>`
 */
export async function globalConfigUnset<K extends ConfigKey>(
  ctx: GitContext,
  key: K,
  opts?: ExecOpts,
): Promise<void> {
  const runner = contextRunner(ctx).forCall(opts?.env);
  await runner.runOrThrow(
    { type: 'global' },
    ['config', '--global', '--unset', checkedConfigKey('globalConfigUnset', 'key', key)],
    {
      signal: opts?.signal,
    },
  );
}

/**
 * Get a raw global config value (for arbitrary keys)
 *
 * Wraps: `git config --global --get <key>`
 *
 * @returns Config value or undefined if not set
 */
export function globalConfigGetRaw(
  ctx: GitContext,
  key: string,
  opts: ConfigGetOpts & { all: true } & ExecOpts,
): Promise<string[]>;

export function globalConfigGetRaw(
  ctx: GitContext,
  key: string,
  opts?: ConfigGetOpts & { all?: false | undefined } & ExecOpts,
): Promise<string | undefined>;

export function globalConfigGetRaw(
  ctx: GitContext,
  key: string,
  opts?: ConfigGetOpts & ExecOpts,
): Promise<string | string[] | undefined>;

export async function globalConfigGetRaw(
  ctx: GitContext,
  key: string,
  opts?: ConfigGetOpts & ExecOpts,
): Promise<string | string[] | undefined> {
  const runner = contextRunner(ctx).forCall(opts?.env);
  return readConfig(runner, { type: 'global' }, key, opts);
}

/**
 * Set a raw global config value (for arbitrary keys)
 *
 * Wraps: `git config --global <key> <value>`
 */
export async function globalConfigSetRaw(
  ctx: GitContext,
  key: string,
  value: string,
  opts?: ConfigSetOpts & ExecOpts,
): Promise<void> {
  const runner = contextRunner(ctx).forCall(opts?.env);
  const args = ['config', '--global'];

  if (opts?.add) {
    args.push('--add');
  }

  args.push('--', checkedConfigKey('globalConfigSetRaw', 'key', key), value);

  await runner.runOrThrow({ type: 'global' }, args, {
    signal: opts?.signal,
  });
}

/**
 * Unset a raw global config value (for arbitrary keys)
 *
 * Wraps: `git config --global --unset <key>`
 */
export async function globalConfigUnsetRaw(
  ctx: GitContext,
  key: string,
  opts?: ExecOpts,
): Promise<void> {
  const runner = contextRunner(ctx).forCall(opts?.env);
  await runner.runOrThrow(
    { type: 'global' },
    ['config', '--global', '--unset', checkedConfigKey('globalConfigUnsetRaw', 'key', key)],
    {
      signal: opts?.signal,
    },
  );
}

/**
 * List all global config values
 *
 * Wraps: `git config --global --list`
 */
export async function globalConfigList(
  ctx: GitContext,
  opts?: GlobalConfigListOpts & ExecOpts,
): Promise<ConfigEntry[]> {
  const runner = contextRunner(ctx).forCall(opts?.env);
  return listConfig(runner, { type: 'global' }, opts);
}
