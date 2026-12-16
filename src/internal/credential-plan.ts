/**
 * Credential configuration → Git credential helpers.
 *
 * Git asks its credential helpers one after another until one answers with a user name and a
 * password. A `CredentialConfig` becomes a list of helpers: a type-git helper (a "slot", answered
 * through the runtime's {@link CredentialBridgeAdapter}) for `provider` / `password` / `token`,
 * then the configured Git `helper`, then the same for `fallback`.
 */

import type { CredentialBridgeAdapter, CredentialBridgeRequest } from '../core/adapters.js';
import {
  type Credential,
  type CredentialConfig,
  type CredentialRequest,
  GitArgumentError,
  GitError,
} from '../core/types.js';

/** Nesting limit for `fallback`; a deeper chain is almost certainly a cycle. */
export const MAX_FALLBACK_DEPTH: number = 16;
/** NUL, CR and LF would break Git's `key=value` credential protocol. */
const PROTOCOL_BREAKING: RegExp = /[\0\n\r]/;

/** A resolved credential configuration for one runner. */
export type CredentialPlan = {
  /** `key=value` pairs passed with `-c`, in order */
  readonly parameters: readonly string[];
  /** Directories of `helperPath` values, prepended to `PATH` in order */
  readonly helperPaths: readonly string[];
  /** Configurations that type-git answers for, indexed by slot */
  readonly slots: readonly CredentialConfig[];
};

export const EMPTY_CREDENTIAL_PLAN: CredentialPlan = { parameters: [], helperPaths: [], slots: [] };

function answersItself(config: CredentialConfig): boolean {
  return (
    config.provider !== undefined || config.password !== undefined || config.token !== undefined
  );
}

/** NUL cannot be passed to a process at all. */
const NUL: RegExp = /\0/;

/** `protocol`: the value also travels in Git's line-based credential protocol. */
function checkText(name: string, value: unknown, protocol: boolean): void {
  if (value === undefined) {
    return;
  }
  if (typeof value !== 'string' || (protocol ? PROTOCOL_BREAKING : NUL).test(value)) {
    throw new GitArgumentError(
      `credential.${name} must be a string without NUL${protocol ? ' or line breaks' : ''}`,
    );
  }
}

function checkConfig(config: CredentialConfig, path: string): void {
  if (typeof config !== 'object' || config === null) {
    throw new GitArgumentError(`credential${path} must be an object`);
  }
  const prefix = path ? `${path.slice(1)}.` : '';
  for (const name of ['helper', 'helperPath'] as const) {
    checkText(`${prefix}${name}`, config[name], false);
  }
  for (const name of ['username', 'password', 'token'] as const) {
    checkText(`${prefix}${name}`, config[name], true);
  }
  for (const name of ['password', 'token'] as const) {
    // Usually an environment variable that is set but empty.
    if (config[name] === '') {
      throw new GitArgumentError(`credential.${prefix}${name} must not be empty`);
    }
  }
  checkText(`${prefix}url`, config.url, true);
  if (config.url !== undefined && (config.url === '' || config.url.includes('='))) {
    // `-c credential.<url>.helper=…` ends the key at the first `=`.
    throw new GitArgumentError(`credential.${prefix}url must be a non-empty URL without "="`);
  }
  for (const name of ['provider', 'onAuthFailure'] as const) {
    if (config[name] !== undefined && typeof config[name] !== 'function') {
      throw new GitArgumentError(`credential${path}.${name} must be a function`);
    }
  }
  if (
    config.configuredHelpers !== undefined &&
    config.configuredHelpers !== 'keep' &&
    config.configuredHelpers !== 'replace'
  ) {
    throw new GitArgumentError(`credential${path}.configuredHelpers must be 'keep' or 'replace'`);
  }
  if (path !== '' && config.configuredHelpers !== undefined) {
    throw new GitArgumentError('credential.configuredHelpers applies to the top level only');
  }
}

/**
 * A plain copy of one configuration level: its fields are read once (also from a prototype, as
 * for a class instance) and its callbacks stay bound to the original object.
 */
export function snapshotCredential(config: CredentialConfig): CredentialConfig {
  const bind = <F extends (...args: never[]) => unknown>(fn: F | undefined): F | undefined =>
    typeof fn === 'function' ? (fn.bind(config) as F) : fn;
  const copy: CredentialConfig = {};
  for (const name of [
    'helper',
    'helperPath',
    'username',
    'password',
    'token',
    'url',
    'configuredHelpers',
  ] as const) {
    const value = config[name];
    if (value !== undefined) {
      (copy as Record<string, unknown>)[name] = value;
    }
  }
  const provider = bind(config.provider);
  if (provider !== undefined) {
    copy.provider = provider;
  }
  const onAuthFailure = bind(config.onAuthFailure);
  if (onAuthFailure !== undefined) {
    copy.onAuthFailure = onAuthFailure;
  }
  const fallback = config.fallback;
  if (fallback !== undefined) {
    copy.fallback = fallback;
  }
  return copy;
}

/**
 * Resolve `config` into Git configuration. Throws `GitArgumentError` for invalid values and
 * `GitError` kind `CapabilityMissing` when a slot is needed but `bridge` is missing.
 */
export function planCredential(
  config: CredentialConfig | undefined,
  bridge: CredentialBridgeAdapter | undefined,
): CredentialPlan {
  if (config === undefined) {
    return EMPTY_CREDENTIAL_PLAN;
  }
  const slots: CredentialConfig[] = [];
  /** URL scopes whose configured helpers an empty `helper` clears */
  const resets: (string | undefined)[] = [];
  /** Helpers in order, each with the URL its configuration is limited to */
  const helpers: { helper: string | number; url: string | undefined }[] = [];
  const usernames: { username: string; url: string | undefined }[] = [];
  const helperPaths: string[] = [];
  let current: CredentialConfig | undefined = config;
  let configuredHelpers: CredentialConfig['configuredHelpers'];
  let path = '';
  for (let depth = 0; current !== undefined; depth++) {
    if (depth > MAX_FALLBACK_DEPTH) {
      throw new GitArgumentError(
        `credential.fallback is nested more than ${MAX_FALLBACK_DEPTH} levels deep`,
      );
    }
    if (typeof current !== 'object' || current === null) {
      throw new GitArgumentError(`credential${path} must be an object`);
    }
    // A copy, so that later changes to the caller's object cannot pair the URL scope planned
    // now with another secret.
    const level = snapshotCredential(current);
    checkConfig(level, path);
    const url = level.url;
    if (answersItself(level)) {
      helpers.push({ helper: slots.length, url });
      slots.push(level);
    }
    // An empty helper clears the helpers from the configuration files, not type-git's own:
    // `credential.helper=` empties the list collected so far, so it goes before every helper.
    if (level.helper === '') {
      resets.push(url);
    } else if (level.helper !== undefined) {
      helpers.push({ helper: level.helper, url });
    }
    if (level.username !== undefined && (depth === 0 || url !== undefined)) {
      usernames.push({ username: level.username, url });
    }
    if (level.helperPath !== undefined) {
      helperPaths.push(level.helperPath);
    }
    if (depth === 0) {
      configuredHelpers = level.configuredHelpers;
    }
    current = level.fallback;
    path += '.fallback';
  }
  if (slots.length > 0 && bridge === undefined) {
    throw new GitError(
      'CapabilityMissing',
      'credential.provider, password and token need an adapter that implements credential ' +
        '(the Node.js, Bun and Deno adapters do)',
    );
  }
  const replace = (configuredHelpers ?? (slots.length > 0 ? 'replace' : 'keep')) === 'replace';
  // `credential.<url>.*` applies only to URLs that match <url>, as in a Git configuration file.
  const key = (url: string | undefined, name: string): string =>
    url === undefined ? `credential.${name}` : `credential.${url}.${name}`;
  const parameters = [
    ...(replace ? ['credential.helper='] : []),
    ...resets
      .filter((url) => !(replace && url === undefined))
      .map((url) => `${key(url, 'helper')}=`),
    ...helpers.map(
      ({ helper, url }) =>
        `${key(url, 'helper')}=${typeof helper === 'number' ? bridge?.helperCommand(helper) : helper}`,
    ),
    ...usernames.map(({ username, url }) => `${key(url, 'username')}=${username}`),
  ];
  return { parameters, helperPaths, slots };
}

/** Parse the `key=value` lines of a helper request. */
export function parseCredentialRequest(lines: readonly string[]): CredentialRequest & {
  password?: string;
} {
  const fields = new Map<string, string>();
  const wwwAuth: string[] = [];
  for (const line of lines) {
    const at = line.indexOf('=');
    if (at <= 0) {
      continue;
    }
    const key = line.slice(0, at);
    const value = line.slice(at + 1);
    if (key === 'wwwauth[]') {
      wwwAuth.push(value);
    } else if (!fields.has(key)) {
      fields.set(key, value);
    }
  }
  const optional = (key: string): string | undefined => fields.get(key);
  const path = optional('path');
  const username = optional('username');
  const password = optional('password');
  return {
    protocol: fields.get('protocol') ?? '',
    host: fields.get('host') ?? '',
    ...(path !== undefined ? { path } : {}),
    ...(username !== undefined ? { username } : {}),
    ...(wwwAuth.length > 0 ? { wwwAuth } : {}),
    ...(password !== undefined ? { password } : {}),
  };
}

/** State shared between the responder and the command that it serves. */
export type CredentialResponderState = {
  /** Whether a provider threw (or answered with an invalid credential) */
  failed: boolean;
  /** The first error a provider threw, which may itself be `undefined` */
  error?: unknown;
};

/** Record the first provider failure. */
function fail(state: CredentialResponderState, error: unknown): void {
  if (!state.failed) {
    state.failed = true;
    state.error = error;
  }
}

/** A provider's answer, read once: what the responder sends to Git. */
type ProviderAnswer = {
  username: string;
  password: string;
  /** `password_expiry_utc`: Unix seconds, at least 1 */
  expirySeconds?: number;
  oauthRefreshToken?: string;
};

/** Unix seconds of a `Date` (also one from another realm), or `undefined` for anything else. */
function dateSeconds(value: unknown): number | undefined {
  let time: number;
  try {
    time = Date.prototype.getTime.call(value);
  } catch {
    return undefined;
  }
  // Git reads 0 as "never expires" and parses the value as unsigned, so an expiry at or before
  // the epoch is sent as 1 (expired).
  return Number.isFinite(time) ? Math.max(1, Math.floor(time / 1000)) : undefined;
}

/**
 * Read a provider's answer once (a getter cannot pass validation and then return something
 * else), or `undefined` when it is not a valid credential.
 */
function snapshotAnswer(value: unknown): ProviderAnswer | undefined {
  if (typeof value !== 'object' || value === null) {
    return undefined;
  }
  try {
    const { username, password, passwordExpiry, oauthRefreshToken } = value as Credential;
    if (
      typeof username !== 'string' ||
      typeof password !== 'string' ||
      PROTOCOL_BREAKING.test(username) ||
      PROTOCOL_BREAKING.test(password) ||
      (oauthRefreshToken !== undefined &&
        (typeof oauthRefreshToken !== 'string' || PROTOCOL_BREAKING.test(oauthRefreshToken)))
    ) {
      return undefined;
    }
    const expirySeconds = passwordExpiry === undefined ? undefined : dateSeconds(passwordExpiry);
    if (passwordExpiry !== undefined && expirySeconds === undefined) {
      return undefined;
    }
    return {
      username,
      password,
      ...(expirySeconds !== undefined ? { expirySeconds } : {}),
      ...(oauthRefreshToken !== undefined ? { oauthRefreshToken } : {}),
    };
  } catch {
    // A getter that throws makes the answer invalid.
    return undefined;
  }
}

/** `promise`, or `undefined` as soon as `signal` aborts. */
function untilAborted<T>(promise: Promise<T>, signal: AbortSignal): Promise<T | undefined> {
  if (signal.aborted) {
    promise.catch(() => undefined);
    return Promise.resolve(undefined);
  }
  return new Promise((resolve, reject) => {
    const onAbort = (): void => resolve(undefined);
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener('abort', onAbort);
        if (signal.aborted) {
          resolve(undefined);
        } else {
          reject(error);
        }
      },
    );
  });
}

/** Ask `config` for a credential: its provider, then its static password or token. */
async function credentialFor(
  config: CredentialConfig,
  request: CredentialRequest,
  signal: AbortSignal,
  state: CredentialResponderState,
): Promise<ProviderAnswer | { password: string } | undefined> {
  if (config.provider !== undefined) {
    let credential: Credential | undefined;
    try {
      // Stop waiting once the command is aborted: the helper process (which holds Git's stderr)
      // only exits after it gets an answer.
      credential = await untilAborted(
        Promise.resolve(config.provider({ ...request }, { signal })),
        signal,
      );
    } catch (error) {
      fail(state, error);
      return undefined;
    }
    if (credential !== undefined) {
      const answer = snapshotAnswer(credential);
      if (answer === undefined) {
        fail(
          state,
          new GitArgumentError(
            'credential.provider must return { username, password } strings without NUL or ' +
              'line breaks (with an optional valid passwordExpiry Date and oauthRefreshToken ' +
              'string), or undefined',
          ),
        );
        return undefined;
      }
      return answer;
    }
  }
  if (config.password !== undefined) {
    const username = config.username ?? request.username;
    return username === undefined
      ? { password: config.password }
      : { username, password: config.password };
  }
  if (config.token !== undefined) {
    return { username: config.username ?? request.username ?? 'token', password: config.token };
  }
  return undefined;
}

/**
 * Answer helper requests for one Git command. `signal` is passed to providers and aborted when
 * the command ends.
 */
export function createCredentialResponder(
  slots: readonly CredentialConfig[],
  signal: AbortSignal,
  state: CredentialResponderState,
): (request: CredentialBridgeRequest) => Promise<string[]> {
  /** Credentials this responder gave, by slot, to tell `erase` of our own answers apart. */
  const answered = new Map<number, ProviderAnswer[]>();
  const rejected = (
    slot: number,
    config: CredentialConfig,
    request: CredentialRequest,
    password: string | undefined,
  ): void => {
    const ours = answered
      .get(slot)
      ?.some(
        (credential) =>
          credential.username === request.username && credential.password === password,
      );
    if (!ours || config.onAuthFailure === undefined) {
      return;
    }
    try {
      config.onAuthFailure(
        new Error(`Git rejected the credential for ${request.protocol}://${request.host}`),
        request,
      );
    } catch {
      // A throwing callback must not break Git's credential protocol.
    }
  };
  return async ({ slot, action, lines }): Promise<string[]> => {
    const config = slots[slot];
    if (config === undefined || signal.aborted) {
      return [];
    }
    const { password, ...request } = parseCredentialRequest(lines);
    if (action === 'erase') {
      rejected(slot, config, request, password);
      return [];
    }
    if (action !== 'get') {
      return [];
    }
    const credential = await credentialFor(config, request, signal, state);
    if (credential === undefined) {
      return [];
    }
    if (!('username' in credential)) {
      return [`password=${credential.password}`];
    }
    answered.set(slot, [...(answered.get(slot) ?? []), credential]);
    return [
      `username=${credential.username}`,
      `password=${credential.password}`,
      ...(credential.expirySeconds !== undefined
        ? [`password_expiry_utc=${credential.expirySeconds}`]
        : []),
      ...(credential.oauthRefreshToken !== undefined
        ? [`oauth_refresh_token=${credential.oauthRefreshToken}`]
        : []),
    ];
  };
}
