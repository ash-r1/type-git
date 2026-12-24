/**
 * Environment variable inheritance control (environment variable traversal prevention)
 *
 * By default, type-git does NOT pass the entire parent process environment to the
 * spawned Git subprocess. Leaking the full environment into Git (and from there into
 * credential helpers, hooks, and LFS transfer agents) is an environment variable
 * traversal risk: secrets such as cloud credentials or API tokens that live in the
 * parent process can be exfiltrated by untrusted Git configuration or remote-controlled
 * helpers.
 *
 * Instead, only a curated allowlist of variables that Git genuinely needs to operate is
 * inherited. Callers can widen or replace this behavior via the `inheritEnv` option.
 */

import { GitArgumentError } from './types.js';

/**
 * Fine-grained adjustment of the default allowlist.
 *
 * Starts from {@link DEFAULT_ENV_ALLOWLIST}, adds the names in `add`, then removes the
 * names in `remove`. `remove` takes precedence, so `{ add: ['X'], remove: ['X'] }`
 * excludes `X`. This is the way to drop a single default entry (for example
 * `{ remove: ['SSH_AUTH_SOCK', 'SSH_AGENT_PID'] }` for an HTTPS-only application) while
 * keeping the rest of the curated defaults.
 */
export type EnvAllowlistAdjustment = {
  /** Variable names to add to the default allowlist. */
  add?: string[];
  /** Variable names to remove from the (default + add) allowlist. */
  remove?: string[];
};

/**
 * Predicate deciding, per variable, whether it is inherited from the parent environment.
 * Receives each parent environment variable name and returns `true` to inherit it. This
 * gives full control and bypasses the default allowlist entirely — reference
 * {@link DEFAULT_ENV_ALLOWLIST} explicitly if you want to build on top of it.
 *
 * Note: on Windows the name is passed through as-is, so handle case-insensitivity yourself
 * (e.g. compare against `name.toUpperCase()`).
 */
export type EnvInheritancePredicate = (name: string) => boolean;

/**
 * Controls how the parent process environment is inherited by spawned Git commands.
 *
 * - `undefined` (default): inherit only {@link DEFAULT_ENV_ALLOWLIST} — the variables
 *   Git needs to function. Sensitive variables are not passed through.
 * - `true`: inherit the entire parent environment (legacy behavior, opt-in).
 * - `false`: inherit nothing. The child only receives explicitly provided variables and
 *   values computed by the library (e.g. `HOME`, `PATH` prefixes). Note that this may
 *   break Git if `PATH` is not otherwise supplied.
 * - `string[]`: inherit {@link DEFAULT_ENV_ALLOWLIST} plus the named variables. Use this
 *   to explicitly opt specific variables (e.g. an SSH command or a token) back in.
 * - `{ add?, remove? }`: inherit {@link DEFAULT_ENV_ALLOWLIST}, plus `add`, minus `remove`.
 *   Use this to drop a single default entry without rebuilding the whole allowlist.
 * - `(name) => boolean`: a predicate that decides each variable individually, bypassing the
 *   default allowlist entirely.
 */
export type EnvInheritance = boolean | string[] | EnvAllowlistAdjustment | EnvInheritancePredicate;

/**
 * Curated allowlist of environment variables inherited by default.
 *
 * These are variables Git (and the tools it shells out to, such as ssh and credential
 * helpers) commonly needs to operate. The list intentionally excludes arbitrary
 * application secrets so they are not silently forwarded to Git subprocesses.
 *
 * Security notes:
 * - The SSH agent vars (`SSH_AUTH_SOCK`, `SSH_AGENT_PID`) and TLS/transport settings that hold
 *   data (`GIT_SSL_CAINFO`, `GIT_SSH_VARIANT`, …) are inherited by default so Git-over-SSH and
 *   fetch/push keep working out of the box. For an HTTPS-only application that does not
 *   want to expose the SSH agent, drop it with
 *   `inheritEnv: { remove: ['SSH_AUTH_SOCK', 'SSH_AGENT_PID'] }`.
 * - No variable that names a program Git runs is inherited by default: `GIT_SSH`,
 *   `GIT_SSH_COMMAND`, `GIT_ASKPASS`, `SSH_ASKPASS`, `GIT_PROXY_COMMAND`, `GIT_EDITOR`,
 *   `GIT_PAGER`, `GIT_EXTERNAL_DIFF` and the like stay out. Opt one back in explicitly
 *   (`inheritEnv: ['GIT_SSH_COMMAND']`) only when you trust the value, or pass it through the
 *   `env` option.
 *
 * Variable names are matched case-insensitively on Windows.
 */
export const DEFAULT_ENV_ALLOWLIST: readonly string[] = [
  // Executable resolution
  'PATH',
  'PATHEXT',
  // User home / identity
  'HOME',
  'USER',
  'LOGNAME',
  // Locale and time
  'LANG',
  'LANGUAGE',
  'LC_ALL',
  'LC_CTYPE',
  'LC_MESSAGES',
  'LC_NUMERIC',
  'LC_TIME',
  'LC_COLLATE',
  'LC_MONETARY',
  'TZ',
  // Temporary directories
  'TMPDIR',
  'TMP',
  'TEMP',
  // Terminal
  'TERM',
  'COLORTERM',
  // SSH agent (required for Git-over-SSH authentication)
  'SSH_AUTH_SOCK',
  'SSH_AGENT_PID',
  // Git transport and TLS configuration that holds data, commonly required for fetch/push to
  // keep working under the default allowlist. Variables that name a program Git runs
  // (GIT_SSH, GIT_SSH_COMMAND, GIT_ASKPASS, SSH_ASKPASS, GIT_PROXY_COMMAND, …) are
  // intentionally NOT inherited by default: whoever controls the parent environment would
  // otherwise choose a command for every fetch or push. Opt into those explicitly via
  // `inheritEnv` or pass them through `env` when needed.
  'GIT_SSH_VARIANT',
  'GIT_SSL_CAINFO',
  'GIT_SSL_CAPATH',
  'GIT_TERMINAL_PROMPT',
  'GIT_CONFIG_NOSYSTEM',
  // HTTP(S) proxy configuration (required for Git network operations behind a proxy)
  'HTTP_PROXY',
  'HTTPS_PROXY',
  'http_proxy',
  'https_proxy',
  'ALL_PROXY',
  'all_proxy',
  'NO_PROXY',
  'no_proxy',
  // Windows essentials
  'USERPROFILE',
  'HOMEDRIVE',
  'HOMEPATH',
  'APPDATA',
  'LOCALAPPDATA',
  'PROGRAMDATA',
  'ALLUSERSPROFILE',
  'PROGRAMFILES',
  'PROGRAMFILES(X86)',
  'PROGRAMW6432',
  'PUBLIC',
  'SYSTEMROOT',
  'SYSTEMDRIVE',
  'WINDIR',
  'COMSPEC',
  'COMPUTERNAME',
  'USERDOMAIN',
  'NUMBER_OF_PROCESSORS',
  'PROCESSOR_ARCHITECTURE',
];

/** Copy parent variables into a fresh record, dropping `undefined` values. */
function pickEnv(
  parentEnv: Record<string, string | undefined>,
  predicate: (name: string) => boolean,
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(parentEnv)) {
    if (value !== undefined && predicate(key)) {
      result[key] = value;
    }
  }
  return result;
}

/**
 * Build the allow/remove name sets for the allowlist-based inheritance forms
 * (`false`, `string[]`, and `{ add?, remove? }`).
 */
function buildAllowlist(inheritEnv: false | string[] | EnvAllowlistAdjustment): {
  allow: Set<string>;
  remove: Set<string> | undefined;
} {
  const allow = new Set<string>(inheritEnv === false ? [] : DEFAULT_ENV_ALLOWLIST);
  if (Array.isArray(inheritEnv)) {
    for (const name of inheritEnv) {
      allow.add(name);
    }
    return { allow, remove: undefined };
  }
  if (inheritEnv === false) {
    return { allow, remove: undefined };
  }
  for (const name of inheritEnv.add ?? []) {
    allow.add(name);
  }
  const hasRemove = inheritEnv.remove !== undefined && inheritEnv.remove.length > 0;
  const remove = hasRemove ? new Set(inheritEnv.remove) : undefined;
  return { allow, remove };
}

/** Build a membership test over a set of names, case-insensitive on Windows. */
function makeNameMatcher(names: Set<string>, isWindows: boolean): (name: string) => boolean {
  if (!isWindows) {
    return (name: string): boolean => names.has(name);
  }
  const lower = new Set([...names].map((name) => name.toLowerCase()));
  return (name: string): boolean => lower.has(name.toLowerCase());
}

/** The names in `value`, which must be an array of strings, as a new array. */
export function checkedNames(value: unknown, what: string): string[] {
  if (!(Array.isArray(value) && value.every((name) => typeof name === 'string'))) {
    throw new GitArgumentError(`${what} must be an array of strings`);
  }
  return [...value];
}

/**
 * Check an `inheritEnv` value and return a copy of it, so that a later change to the caller's
 * array or object has no effect. A value of another shape is refused with `GitArgumentError`
 * rather than read as the default allowlist.
 */
export function checkedEnvInheritance(value: unknown): EnvInheritance | undefined {
  if (value === undefined || typeof value === 'boolean' || typeof value === 'function') {
    return value as EnvInheritance | undefined;
  }
  if (Array.isArray(value)) {
    return checkedNames(value, 'inheritEnv');
  }
  // Any other object is read for add and remove, including a class instance or a plain object
  // made in another realm (a vm context), whose prototype is not this realm's Object.prototype.
  if (typeof value !== 'object' || value === null) {
    throw new GitArgumentError(
      'inheritEnv must be a boolean, an array of names, { add, remove } or a function',
    );
  }
  const unknown = Object.keys(value as object).find((name) => name !== 'add' && name !== 'remove');
  if (unknown !== undefined) {
    throw new GitArgumentError(`inheritEnv has an unknown key: ${unknown} (use add or remove)`);
  }
  const { add, remove } = value as Record<string, unknown>;
  return {
    ...(add === undefined ? {} : { add: checkedNames(add, 'inheritEnv.add') }),
    ...(remove === undefined ? {} : { remove: checkedNames(remove, 'inheritEnv.remove') }),
  };
}

/**
 * Resolve the set of environment variables to inherit from the parent process.
 *
 * @param parentEnv - The parent process environment (e.g. `process.env`).
 * @param inheritEnv - Inheritance policy. See {@link EnvInheritance}.
 * @param platform - The runtime platform (e.g. `process.platform`). When `'win32'`,
 *   variable names are matched case-insensitively.
 * @returns A record containing only the inherited variables (undefined values removed).
 */
export function resolveInheritedEnv(
  parentEnv: Record<string, string | undefined>,
  inheritEnv?: EnvInheritance,
  platform: string = '',
): Record<string, string> {
  // Legacy behavior: inherit the entire parent environment.
  if (inheritEnv === true) {
    return pickEnv(parentEnv, () => true);
  }

  // Predicate form: the caller decides each variable individually.
  if (typeof inheritEnv === 'function') {
    return pickEnv(parentEnv, inheritEnv);
  }

  // Allowlist forms (`false`, `string[]`, `{ add?, remove? }`).
  const { allow, remove } = buildAllowlist(inheritEnv ?? []);
  const isWindows = platform === 'win32';
  const isAllowed = makeNameMatcher(allow, isWindows);
  const isRemoved = remove ? makeNameMatcher(remove, isWindows) : (): boolean => false;

  // `remove` takes precedence over the allowlist (including added names).
  return pickEnv(parentEnv, (name: string): boolean => isAllowed(name) && !isRemoved(name));
}
