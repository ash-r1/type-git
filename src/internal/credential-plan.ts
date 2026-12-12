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
const MAX_FALLBACK_DEPTH: number = 16;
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
  /** Helpers in order, each with the URL its configuration is limited to */
  const helpers: { helper: string | number; url: string | undefined }[] = [];
  const usernames: { username: string; url: string | undefined }[] = [];
  const helperPaths: string[] = [];
  let current: CredentialConfig | undefined = config;
  let path = '';
  for (let depth = 0; current !== undefined; depth++) {
    if (depth > MAX_FALLBACK_DEPTH) {
      throw new GitArgumentError(
        `credential.fallback is nested more than ${MAX_FALLBACK_DEPTH} levels deep`,
      );
    }
    checkConfig(current, path);
    const url = current.url;
    if (answersItself(current)) {
      helpers.push({ helper: slots.length, url });
      slots.push(current);
    }
    if (current.helper !== undefined) {
      helpers.push({ helper: current.helper, url });
    }
    if (current.username !== undefined && (depth === 0 || url !== undefined)) {
      usernames.push({ username: current.username, url });
    }
    if (current.helperPath !== undefined) {
      helperPaths.push(current.helperPath);
    }
    current = current.fallback;
    path += '.fallback';
  }
  if (slots.length > 0 && bridge === undefined) {
    throw new GitError(
      'CapabilityMissing',
      'credential.provider, password and token need an adapter that implements credential ' +
        '(the Node.js, Bun and Deno adapters do)',
    );
  }
  const replace =
    (config.configuredHelpers ?? (slots.length > 0 ? 'replace' : 'keep')) === 'replace';
  // `credential.<url>.*` applies only to URLs that match <url>, as in a Git configuration file.
  const key = (url: string | undefined, name: string): string =>
    url === undefined ? `credential.${name}` : `credential.${url}.${name}`;
  const parameters = [
    ...(replace ? ['credential.helper='] : []),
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
  /** The first error a provider threw (or an invalid credential it returned) */
  error?: unknown;
};

function validCredential(value: unknown): value is Credential {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const { username, password } = value as Partial<Credential>;
  return (
    typeof username === 'string' &&
    typeof password === 'string' &&
    !PROTOCOL_BREAKING.test(username) &&
    !PROTOCOL_BREAKING.test(password)
  );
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
): Promise<Credential | { password: string } | undefined> {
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
      state.error ??= error;
      return undefined;
    }
    if (credential !== undefined) {
      if (!validCredential(credential)) {
        state.error ??= new GitArgumentError(
          'credential.provider must return { username, password } strings without NUL or ' +
            'line breaks, or undefined',
        );
        return undefined;
      }
      return { username: credential.username, password: credential.password };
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
  const answered = new Map<number, Credential[]>();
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
    return [`username=${credential.username}`, `password=${credential.password}`];
  };
}
