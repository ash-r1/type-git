/**
 * Guards for caller-supplied positional operands in the convenience APIs.
 *
 * Git parses any argv word that starts with `-` as an option until it reaches
 * `--`. A remote, URL, ref, or path taken from user input such as
 * `--upload-pack=<cmd>` or `--output=<file>` would therefore run a command or
 * write a file instead of naming an operand. The convenience APIs reject such
 * values before spawning Git; callers that really mean an option use the typed
 * option fields or `raw()`.
 */

import { validExpiryDate } from '../constraints/commit-ident.js';
import { canonicalConfigKey } from '../constraints/config-parameters.js';
import { validConfigSectionName } from '../constraints/config-values.js';
import { validRefSortKey } from '../constraints/ref-format.js';
import {
  branchNameSyntax,
  validRefnameFormat,
  validTagName,
  validWorktreeDefaultBranch,
  worktreeDefaultBranchName,
} from '../constraints/refname.js';
import { redactArgvWord } from './redact.js';
import { GitArgumentError } from './types.js';

/** Describe a value's runtime type for an error message. */
function describeType(value: unknown): string {
  if (value === null) {
    return 'null';
  }
  return Array.isArray(value) ? 'array' : typeof value;
}

/**
 * Throw unless `value` is undefined or one of the values its option type allows (`allowed` says
 * so). The builders pick an argv word per known value, so a value outside the type, as an untyped
 * caller can pass it, would otherwise be dropped without a word and leave Git's default.
 */
export function checkedOptionChoice(
  command: string,
  name: string,
  value: unknown,
  allowed: boolean,
  expected: string,
): void {
  if (value !== undefined && !allowed) {
    const got =
      typeof value === 'string'
        ? JSON.stringify(value)
        : typeof value === 'number' || typeof value === 'boolean'
          ? String(value)
          : typeof value === 'bigint'
            ? `${value}n`
            : describeType(value);
    throw new GitArgumentError(`${command}: ${name} must be ${expected} (got ${got}).`);
  }
}

/**
 * Throw unless `value` is a primitive string.
 *
 * The checks below read a string, and the process spawn converts any other argv word to one. An
 * array or an object with its own toString would pass a check on its own shape and reach Git as
 * different text, so a value of another type is refused before it is checked.
 */
function requireString(command: string, name: string, value: unknown): asserts value is string {
  if (typeof value !== 'string') {
    throw new GitArgumentError(
      `${command}: ${name} must be a string (got ${describeType(value)}).`,
    );
  }
}

/**
 * Return a copy of `values`, or throw unless it is an array of primitive strings.
 *
 * The caller checks and returns the copy, so that every check reads the same strings that reach
 * Git.
 */
function stringsCopy(command: string, name: string, values: unknown): string[] {
  if (!Array.isArray(values)) {
    throw new GitArgumentError(
      `${command}: ${name} must be an array of strings (got ${describeType(values)}).`,
    );
  }
  const copy: unknown[] = [...values];
  for (const value of copy) {
    requireString(command, name, value);
  }
  return copy as string[];
}

/**
 * Return `value` unchanged, or throw when it is not a string. For option values Git cannot read as
 * an option whatever they hold: joined to their option (`--refs=<pattern>`), or the word after an
 * option that takes the next word as its value (`--reason <text>`).
 */
export function checkedString(command: string, name: string, value: unknown): string {
  requireString(command, name, value);
  return value;
}

/** Whether Git would read this argv word as an option. A lone `-` is an operand. */
function isOptionLike(value: string): boolean {
  return value.length > 1 && value.startsWith('-');
}

/** Return `value` unchanged, or throw when it is not a string or Git would parse it as an option. */
export function checkedOperand(command: string, name: string, value: string): string {
  requireString(command, name, value);
  if (isOptionLike(value)) {
    throw new GitArgumentError(
      `${command}: ${name} must not start with '-' (got ${JSON.stringify(redactArgvWord(value))}); ` +
        'Git would parse it as an option.',
    );
  }
  return value;
}

/** Return a copy of `values`, or throw unless it is an array of strings (operands after `--`). */
export function checkedStrings(command: string, name: string, values: readonly string[]): string[] {
  return stringsCopy(command, name, values);
}

/** Return `values` unchanged, or throw when any of them would parse as an option. */
export function checkedOperands(
  command: string,
  name: string,
  values: readonly string[],
): string[] {
  const copy = stringsCopy(command, name, values);
  for (const value of copy) {
    checkedOperand(command, name, value);
  }
  return copy;
}

/** A Git LFS object ID: the SHA-256 of the content, as a pointer file spells it. */
const LFS_OBJECT_ID = /^[0-9a-f]{64}$/;

/**
 * Return Git LFS object IDs unchanged, or throw when one is not 64 lowercase hexadecimal
 * digits. `git lfs push --object-id` joins each ID into a path below `.git/lfs/objects`
 * without checking its form, so an ID such as `../../../file` names a file outside the
 * object store, which it then uploads.
 */
export function checkedLfsObjectIds(
  command: string,
  name: string,
  values: readonly string[],
): string[] {
  const copy = stringsCopy(command, name, values);
  for (const value of copy) {
    if (!LFS_OBJECT_ID.test(value)) {
      throw new GitArgumentError(
        `${command}: ${name} must be a SHA-256 object ID of 64 lowercase hexadecimal digits ` +
          `(got ${JSON.stringify(value)}).`,
      );
    }
  }
  return copy;
}

/** Return a new branch name unchanged, or throw when Git refuses it in every repository. */
export function checkedNewBranchName(command: string, name: string, value: string): string {
  requireString(command, name, value);
  if (branchNameSyntax(value) === false) {
    throw new GitArgumentError(
      `${command}: ${name} is not a valid branch name (got ${JSON.stringify(value)}); ` +
        'see git check-ref-format --branch.',
    );
  }
  return value;
}

/**
 * Return a `git worktree add` path unchanged, or throw when the branch name Git derives from it
 * (without -b, -B, --detach or a commit-ish) is refused in every repository.
 */
export function checkedWorktreeDefaultBranch(command: string, value: string): string {
  requireString(command, 'path', value);
  if (!validWorktreeDefaultBranch(value)) {
    throw new GitArgumentError(
      `${command}: without branch, detach or commitish Git names the branch after the path, ` +
        `and ${JSON.stringify(worktreeDefaultBranchName(value))} (from ${JSON.stringify(value)}) ` +
        'is not a valid branch name; pass branch, commitish or detach.',
    );
  }
  return value;
}

/** Return an --expire value unchanged, or throw when parse_expiry_date refuses it. */
export function checkedExpiryDate(command: string, name: string, value: string): string {
  requireString(command, name, value);
  if (!validExpiryDate(value)) {
    throw new GitArgumentError(
      `${command}: ${name} is not a Git expiry date (got ${JSON.stringify(value)}); use never, ` +
        'all, now, or approxidate text such as 2.weeks.ago or 2026-01-01.',
    );
  }
  return value;
}

/** Return a new tag name unchanged, or throw when check_tag_ref refuses it. */
export function checkedNewTagName(command: string, name: string, value: string): string {
  requireString(command, name, value);
  if (!validTagName(value)) {
    throw new GitArgumentError(
      `${command}: ${name} is not a valid tag name (got ${JSON.stringify(value)}); ` +
        "it must not start with '-', must not be HEAD, and refs/tags/<name> must pass " +
        'git check-ref-format.',
    );
  }
  return value;
}

/**
 * Return an existing tag name unchanged, or throw when refs/tags/<name> fails
 * check_refname_format, so that no tag of that name can exist.
 */
export function checkedTagName(command: string, name: string, value: string): string {
  requireString(command, name, value);
  if (!validRefnameFormat(`refs/tags/${value}`)) {
    throw new GitArgumentError(
      `${command}: ${name} cannot name a tag (got ${JSON.stringify(value)}); ` +
        'refs/tags/<name> must pass git check-ref-format.',
    );
  }
  return value;
}

/** Return a ref-filter sort key unchanged, or throw when ref_sorting_options would die on it. */
export function checkedRefSortKey(command: string, value: string): string {
  requireString(command, 'sort', value);
  if (!validRefSortKey(value)) {
    throw new GitArgumentError(
      `${command}: sort is not a ref-filter sort key (got ${JSON.stringify(value)}); ` +
        "use an optional '-', an optional version: or v:, and a field name such as refname.",
    );
  }
  return value;
}

/**
 * Return a revision operand unchanged, or throw when it is empty or option-like.
 *
 * Git never resolves an empty word as a revision, so `git reset ''` or `git diff ''` fail in every
 * repository. Omitting the word instead would run a different command (`git reset` resets the
 * index), so an empty string is refused rather than dropped.
 */
export function checkedRevision(command: string, name: string, value: string): string {
  requireString(command, name, value);
  if (value === '') {
    throw new GitArgumentError(
      `${command}: ${name} must not be empty; Git rejects an empty revision.`,
    );
  }
  return checkedOperand(command, name, value);
}

/**
 * Return a branch-name operand unchanged, or throw when it is empty or option-like.
 *
 * For the existing branch that `branch -d`, `branch -m` and `branch -c` name: Git finds no branch
 * named '' in any repository. (`--set-upstream-to <upstream> ''` reads '' as the current branch.)
 */
export function checkedBranchOperand(command: string, name: string, value: string): string {
  requireString(command, name, value);
  if (value === '') {
    throw new GitArgumentError(
      `${command}: ${name} must not be empty; Git finds no branch with an empty name.`,
    );
  }
  return checkedOperand(command, name, value);
}

/**
 * Return an option value unchanged, or throw when it is empty.
 *
 * Used for values Git resolves as a commit, tree or file (`--source`, `--onto`, `--fixup`, `--file`),
 * where an empty string fails in every repository and omitting the option would run a different
 * command.
 */
export function checkedOptionValue(command: string, name: string, value: string): string {
  requireString(command, name, value);
  if (value === '') {
    throw new GitArgumentError(
      `${command}: ${name} must not be empty; Git rejects an empty value here.`,
    );
  }
  return value;
}

/**
 * Throw unless `value` is undefined, a boolean or `'no'`: the forms of an option whose `'no'`
 * passes its `--no-` form. Another string (such as `'false'`) would otherwise turn the option on.
 */
export function checkedBooleanOrNo(command: string, name: string, value: unknown): void {
  checkedOptionChoice(
    command,
    name,
    value,
    typeof value === 'boolean' || value === 'no',
    "a boolean or 'no'",
  );
}

/**
 * Return a git-lfs remote option unchanged, or throw when it is empty. git-lfs reads an empty
 * remote as no remote and uses the default one, so the call would not reach the remote it names.
 */
export function checkedLfsRemote(command: string, value: string): string {
  requireString(command, 'remote', value);
  if (value === '') {
    throw new GitArgumentError(
      `${command}: remote must not be empty; leave it out to use the default remote.`,
    );
  }
  return value;
}

/**
 * Return a config key unchanged, or throw when it is option-like or config.c git_config_parse_key
 * refuses it (Git reports that with exit 1, the same status as a missing key).
 */
export function checkedConfigKey(command: string, name: string, value: string): string {
  checkedOperand(command, name, value);
  if (canonicalConfigKey(value) === undefined) {
    throw new GitArgumentError(
      `${command}: ${name} is not a valid config key (got ${JSON.stringify(redactArgvWord(value))}); ` +
        'use <section>[.<subsection>].<name> with alphanumerics and - in the section and name, ' +
        'and a name that starts with a letter.',
    );
  }
  return value;
}

/** Return a new config section name unchanged, or throw when section_name_is_ok refuses it. */
export function checkedConfigSectionName(command: string, name: string, value: string): string {
  checkedOperand(command, name, value);
  if (!validConfigSectionName(value)) {
    throw new GitArgumentError(
      `${command}: ${name} is not a valid section name (got ${JSON.stringify(value)}); ` +
        "it must be nonempty with only alphanumerics and '-' before the first dot.",
    );
  }
  return value;
}
