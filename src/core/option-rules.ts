/** Public option types and runtime validation are derived from the constraint model. */
import { COMMAND_CONSTRAINTS, type CommandName } from '../constraints/commands.js';
import { INPUT_CONSTRAINTS } from '../constraints/inputs.js';
import {
  type Constraint,
  matches,
  type ScalarContext,
  violationsWith,
} from '../constraints/model.js';
import { checkTypedScalar } from '../constraints/typed-scalars.js';
import type { Constrained } from '../constraints/types.js';
import { GitArgumentError } from './types.js';

/**
 * Each optional key also accepts `undefined`, which the functions treat as the key left out, so
 * that an option object built with `exactOptionalPropertyTypes` (`{ author: maybeAuthor }`) is
 * accepted. Without that setting nothing changes. A key typed `never` becomes `undefined`: it keeps
 * refusing every value, and an explicit `undefined` is an option not given, as it is at run time.
 */
export type OptionalUndefined<T> = T extends unknown
  ? {
      [K in keyof T]: Partial<Pick<T, K>> extends Pick<T, K> ? T[K] | undefined : T[K];
    }
  : never;

export type CheckedOptions<T, N extends CommandName> = Constrained<
  OptionalUndefined<T>,
  (typeof COMMAND_CONSTRAINTS)[N]
>;

/** Validate a convenience option object using the caller’s resolved scalar dimensions. */
export function validateOptions(
  name: CommandName,
  options: object | undefined,
  scalarContext?: ScalarContext,
): void {
  const errors = violationsWith(
    checkTypedScalar,
    COMMAND_CONSTRAINTS[name],
    (options ?? {}) as Record<string, unknown>,
    scalarContext,
  );
  if (errors.length > 0) {
    const given = (options ?? {}) as Record<string, unknown>;
    throw new GitArgumentError(
      `${name}: ${errors.map((r) => `[${r.id}] ${r.reason}${givenKeys(r, given)}`).join('; ')}`,
    );
  }
}

/** The keys an exclusive rule found together, so that its message names what was passed. */
function givenKeys(rule: Constraint, options: Readonly<Record<string, unknown>>): string {
  const keys =
    rule.kind === 'exclusive'
      ? rule.keys.filter((key) => matches({ key, test: 'active' }, options))
      : rule.kind === 'exclusiveGroups'
        ? rule.groups.flatMap((group) => group.filter((p) => matches(p, options)).map((p) => p.key))
        : [];
  return keys.length > 1 ? ` (given: ${[...new Set(keys)].join(', ')})` : '';
}

export const REV_PARSE_QUERY_KEYS = [
  'gitDir',
  'absoluteGitDir',
  'gitCommonDir',
  'showToplevel',
  'showCdup',
  'showPrefix',
  'showSuperprojectWorkingTree',
  'sharedIndexPath',
  'gitPath',
  'resolveGitDir',
  'isInsideGitDir',
  'isInsideWorkTree',
  'isBareRepository',
  'isShallowRepository',
  'all',
  'branches',
  'tags',
  'remotes',
  'glob',
  'disambiguate',
  'showObjectFormat',
  'showRefFormat',
  'localEnvVars',
] as const;
export type ExclusiveQuery<T> = T extends unknown
  ? T & { [K in Exclude<(typeof REV_PARSE_QUERY_KEYS)[number], keyof T>]?: undefined }
  : never;
export function validateRevParseQuery(query: object): void {
  const values = query as Record<string, unknown>;
  const selected = REV_PARSE_QUERY_KEYS.filter((key) => values[key] !== undefined);
  if (
    selected.length !== 1 ||
    (values[selected[0]!] !== true && typeof values[selected[0]!] !== 'string')
  ) {
    throw new GitArgumentError('revParse: specify exactly one query');
  }
}

/** Git only honors `rev-parse --quiet` in `--verify` mode. */
export function validateRevParseRefOpts(opts: { verify?: boolean; quiet?: boolean } = {}): void {
  if (opts.quiet && !opts.verify) {
    throw new GitArgumentError('revParse: quiet requires verify');
  }
}

export function validatePathInput(
  name: string,
  paths: string | string[],
  opts?: { pathspecFromFile?: string },
): void {
  // Normalize so a single path and a list are checked alike; every listed path reaches Git.
  validateInput(
    'pathspec',
    {
      paths: Array.isArray(paths) ? paths : [paths],
      pathspecFromFile: opts?.pathspecFromFile,
      emptyPathspec: '',
    },
    name,
  );
}

export function validateInput(
  name: keyof typeof INPUT_CONSTRAINTS,
  input: Record<string, unknown>,
  command: string = name,
): void {
  const errors = violationsWith(checkTypedScalar, INPUT_CONSTRAINTS[name], input);
  if (errors.length > 0) {
    throw new GitArgumentError(
      `${command}: ${errors.map((r) => `[${r.id}] ${r.reason}`).join('; ')}`,
    );
  }
}
