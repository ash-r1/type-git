import type { GitBooleanCapabilities, GitBooleanSource } from './git-boolean.js';
import type { GitDecimalCallbacks } from './git-decimal.js';
import type { GitIntegerProfile } from './git-integer.js';
import {
  type GitScalarParser,
  gitBoolean,
  PYTHON_INTEGER_DEFERRED,
  parseGitScalar,
} from './git-scalars.js';
import { TIMESTAMP_DEFAULT } from './git-timestamp.js';
import { validExcludeParent, validRevisionBase } from './revision-base.js';
import { goTrimSpace, lfsBytes } from './scalars.js';

/** A Git LFS object ID: the SHA-256 of the content, as git-lfs writes it in a pointer. */
const SHA256_OBJECT_ID = /^[0-9a-f]{64}$/;
/** Declarative constraints: no Git processes, TypeScript compiler, or repository state. */
export type Evidence = {
  /** Git restrictions and wrapper exceptions must remain distinguishable. */
  origin: 'git' | 'type-git';
  reason: string;
  /**
   * Version-pinned upstream source, or a documented wrapper contract. Every constraint states it;
   * the runtime copy of the strict command catalogue leaves it out (see commandSpecs()).
   */
  source?: string;
};
export type Predicate =
  | {
      key: string;
      test:
        | 'gitEnabled'
        | 'gitDisabled'
        | 'active'
        | 'inactive'
        | 'present'
        | 'nonzero'
        | 'nonblank'
        | 'nonempty'
        /**
         * A value the convenience API puts on the command line: any string (an empty one too), a
         * nonempty array or a Date.
         */
        | 'sent'
        | 'positive'
        | 'bytesPositive'
        | 'timestampNotDefault'
        /** An array names some value more than once. */
        | 'repeated'
        /** An array holds a word that starts with '-', other than a lone '-'. */
        | 'includesOptionWord'
        /** An argument list (such as $remaining) holds a ["--"] separator token. */
        | 'includesSeparator'
        /**
         * An array holds, after its first element, a value that is not a SHA-256 object ID
         * (64 lowercase hexadecimal digits).
         */
        | 'tailIncludesNonObjectId'
        /**
         * An array holds a word that starts with '-' (other than a lone '-') and can never name a
         * revision: it has no ':', '{', '^', '~' or '..' (whose syntax Git reads first), and its
         * name breaks check_refname_format with a control character, a space, '\\', '*', '?' or
         * '[', with '//', a
         * component that starts with '.', or an end in '/' or '.lock' (also inside a path). A final '.' is not refused: the
         * word may sit inside a longer name (refs/remotes/<word>/HEAD).
         */
        | 'includesUnresolvableDashWord';
    }
  | { key: string; test: 'equals' | 'notEquals'; value: string | number | boolean }
  | { key: string; test: 'startsWith'; value: string }
  /** A string holds the value anywhere (a line feed inside a reference, for example). */
  | { key: string; test: 'contains'; value: string }
  | { key: string; test: 'optionValuesNonempty'; value: string }
  | { key: string; test: 'includes' | 'equalsKey'; valueKey: string }
  | { key: string; test: 'lengthEquals'; value: number }
  /**
   * An array holds at least `atLeast` words that do not end with `suffix`; a word that is the
   * suffix alone still counts.
   */
  | { key: string; test: 'countWithoutSuffix'; suffix: string; atLeast: number }
  /**
   * Argument tokens put no operand after an odd number of `flag` words (options or operands),
   * such as the revisions that `--not` turns uninteresting.
   */
  | { key: string; test: 'noOperandAfterOddFlag'; flag: string }
  /** An array holds only strings, none starting with a prefix or holding an infix. */
  | {
      key: string;
      test: 'noneMarked';
      prefixes: readonly string[];
      infixes: readonly string[];
    }
  /** A list holds a revision word that the parser refuses, one Git rejects as "bad revision". */
  | { key: string; test: 'someFails'; parser: RevisionBaseParser }
  /**
   * A list holds a revision word that the parser refuses and, after it, a word that starts with
   * '-' (not a lone '-'): setup_revisions reads the rest as paths and refuses that word. A bare
   * '..' counts as such a word too, because without "--" Git reads it as the parent directory.
   * Use it only where no "--" follows.
   */
  | { key: string; test: 'failsBeforeOptionWord'; parser: RevisionBaseParser };
/** Scalar parsers a list predicate can apply; each reads a word without platform context. */
export type RevisionBaseParser =
  | 'revision-base'
  | 'revision-base-separated'
  | 'revision-exclude-parent'
  | 'revision-exclude-parent-separated';

/**
 * A dash word that no ref or object can name (see the includesUnresolvableDashWord test). Words
 * with revision syntax (':', '{', '^', '~', '..') are left to the revision rules and to Git.
 */
function unresolvableDashWord(item: unknown): boolean {
  if (typeof item !== 'string' || !item.startsWith('-') || item === '-') {
    return false;
  }
  if (/[:{^~]/.test(item) || item.includes('..')) {
    return false;
  }
  return (
    // biome-ignore lint/suspicious/noControlCharactersInRegex: check_refname_format refuses them.
    /[\x00-\x1f\x7f \\*?[]/.test(item) ||
    item.includes('//') ||
    item.includes('/.') ||
    item.includes('.lock/') ||
    /(?:\/|\.lock)$/.test(item)
  );
}

function revisionWordValid(item: unknown, parser: RevisionBaseParser): boolean {
  return parser === 'revision-exclude-parent' || parser === 'revision-exclude-parent-separated'
    ? validExcludeParent(item, parser === 'revision-exclude-parent-separated')
    : validRevisionBase(item, parser === 'revision-base-separated');
}
export type Constraint = Evidence & {
  id: string;
  guard?: readonly Predicate[];
  /** Applies only when the selected diff callback rejects every empty occurrence. */
  nativeEmptyPickaxe?: boolean;
  /** The selected executable owns this version-dependent deprecation prerequisite. */
  nativeWhatchangedOptIn?: boolean;
  /** Git checks this before it reaches a help word, so a help request does not skip it. */
  beforeHelp?: boolean;
  /** The selected executable owns pack-redundant deprecation policy. */
  nativePackRedundantOptIn?: boolean;
  /**
   * The option type writes this rule out itself, as a union of the states the rules allow, so the
   * type-level expansion leaves it out. It is still checked when the function runs.
   */
  typedByOptionType?: true;
} & (
    | {
        kind: 'arity';
        key: string;
        min: number;
        max?: number;
        when?: Predicate | readonly Predicate[];
      }
    | { kind: 'required'; required: readonly Predicate[] }
    | { kind: 'exclusive'; keys: readonly string[] }
    | { kind: 'exclusiveGroups'; groups: readonly (readonly Predicate[])[] }
    | { kind: 'requiresAny'; when: Predicate; choices: readonly Predicate[] }
    | { kind: 'requires'; when: Predicate; required: readonly Predicate[] }
    | { kind: 'conflicts'; when: Predicate; others: readonly Predicate[] }
    | { kind: 'forbid'; when: readonly Predicate[] }
    | {
        kind: 'unsupported';
        keys: readonly string[];
        /** The keys are left out of the option type; they are still refused at run time. */
        removed?: true;
      }
    | { kind: 'value'; key: string; allowed: readonly (string | number | boolean)[] }
    | {
        kind: 'elements';
        key: string;
        allowed: readonly (string | number | boolean)[];
        /** How many items may lie outside `allowed` (default 0). */
        maxOutside?: number;
        /** An option check also counts this incoming value (`$value`) after the stored items. */
        withKey?: string;
      }
    | { kind: 'scalar'; key: string; parser: GitScalarParser }
    | {
        kind: 'eachScalar';
        key: string;
        parser: GitScalarParser;
        /** A light option that also takes one item outside a list checks it as that item. */
        single?: true;
      }
    | { kind: 'range'; key: string; min: number; max?: number; when?: Predicate }
    | { kind: 'eachInteger'; key: string; min: number }
    | {
        kind: 'integer';
        key: string;
        min: number;
        /** The light options set the range of a C `int`, which every Git build reads alike. */
        max?: number;
        allowBoolean?: boolean;
      }
  );

/** Evaluate one normalized-state predicate without invoking Git. */
export function matches(predicate: Predicate, options: Readonly<Record<string, unknown>>): boolean {
  const value = options[predicate.key];
  switch (predicate.test) {
    case 'optionValuesNonempty':
      return (
        Array.isArray(value) &&
        value.every(
          (token) =>
            !Array.isArray(token) ||
            token[0] !== predicate.value ||
            (typeof token[1] === 'string' && token[1].length > 0),
        )
      );
    case 'lengthEquals':
      return Array.isArray(value) && value.length === predicate.value;
    case 'countWithoutSuffix':
      return (
        Array.isArray(value) &&
        value.filter(
          (item) =>
            typeof item !== 'string' ||
            item === predicate.suffix ||
            !item.endsWith(predicate.suffix),
        ).length >= predicate.atLeast
      );
    case 'noOperandAfterOddFlag': {
      if (!Array.isArray(value)) {
        return false;
      }
      // A first parse-options pass can drop "--" and leave a later flag word to the revision
      // parser, so "--" does not end the scan and a word equal to the flag also flips.
      let odd = false;
      for (const token of value) {
        if (Array.isArray(token)) {
          if (token[0] === predicate.flag) {
            odd = !odd;
          }
        } else if (token !== null && typeof token === 'object' && 'operand' in token) {
          if (token.operand === predicate.flag) {
            odd = !odd;
          } else if (odd) {
            return false;
          }
        } else {
          return false;
        }
      }
      return true;
    }
    case 'noneMarked':
      return (
        Array.isArray(value) &&
        value.every(
          (item) =>
            typeof item === 'string' &&
            !predicate.prefixes.some((prefix) => item.startsWith(prefix)) &&
            !predicate.infixes.some((infix) => item.includes(infix)),
        )
      );
    case 'equalsKey':
      return value === options[predicate.valueKey];
    case 'includes':
      return Array.isArray(value) && value.includes(options[predicate.valueKey]);
    case 'gitDisabled':
      return gitBoolean(value) === false;
    case 'gitEnabled':
      return gitBoolean(value) === true || value === 'on-demand';
    case 'inactive':
      return value === undefined || value === false;
    case 'active':
      return value !== undefined && value !== false;
    case 'nonzero':
      return value !== undefined && value !== false && value !== 0 && value !== 0n;
    case 'nonblank':
      // git-lfs tools.CleanPaths drops a pattern list that Go's strings.TrimSpace empties.
      return (
        goTrimSpace(typeof value === 'string' ? value : Array.isArray(value) ? value.join(',') : '')
          .length > 0
      );
    case 'nonempty':
      // A Date (such as shallowSince) is always sent, so it counts as a nonempty value.
      return (
        ((typeof value === 'string' || Array.isArray(value)) && value.length > 0) ||
        value instanceof Date
      );
    case 'sent':
      return (
        typeof value === 'string' ||
        (Array.isArray(value) && value.length > 0) ||
        value instanceof Date
      );
    case 'bytesPositive':
      return (lfsBytes(value) ?? 0) > 0;
    case 'timestampNotDefault':
      return (
        (typeof value === 'number' || typeof value === 'bigint') && value !== TIMESTAMP_DEFAULT
      );
    case 'positive':
      return (typeof value === 'number' || typeof value === 'bigint') && value > 0;
    case 'present':
      return value !== undefined;
    case 'repeated':
      return Array.isArray(value) && new Set(value).size !== value.length;
    case 'includesOptionWord':
      return (
        Array.isArray(value) &&
        value.some((item) => typeof item === 'string' && item.startsWith('-') && item !== '-')
      );
    case 'includesSeparator':
      return (
        Array.isArray(value) &&
        value.some((item) => Array.isArray(item) && item.length === 1 && item[0] === '--')
      );
    case 'failsBeforeOptionWord': {
      if (!Array.isArray(value)) {
        return false;
      }
      const failed = value.findIndex(
        (item) => item === '..' || !revisionWordValid(item, predicate.parser),
      );
      return (
        failed >= 0 &&
        value
          .slice(failed + 1)
          .some((item) => typeof item === 'string' && item.startsWith('-') && item !== '-')
      );
    }
    case 'someFails':
      return (
        Array.isArray(value) && value.some((item) => !revisionWordValid(item, predicate.parser))
      );
    case 'tailIncludesNonObjectId':
      return (
        Array.isArray(value) &&
        value.slice(1).some((item) => typeof item !== 'string' || !SHA256_OBJECT_ID.test(item))
      );
    case 'includesUnresolvableDashWord':
      return Array.isArray(value) && value.some(unresolvableDashWord);
    case 'equals':
      return value === predicate.value;
    case 'notEquals':
      return value !== predicate.value;
    case 'startsWith':
      return typeof value === 'string' && value.startsWith(predicate.value);
    case 'contains':
      return typeof value === 'string' && value.includes(predicate.value);
  }
}

/** Selected scalar parser dimensions; absent dimensions use the recorded defaults. */
export type ScalarContext = {
  longBits?: 32 | 64;
  sizeTBits?: 32 | 64;
  binaryIntegers?: boolean;
  integerProfile?: GitIntegerProfile;
  negativeMagnitudes?: boolean;
  decimalCallbacks?: GitDecimalCallbacks;
  unsignedChar?: boolean;
  combineEmptyComponents?: boolean;
  booleanSource?: GitBooleanSource;
  booleanBinaryIntegers?: boolean;
  booleanCapabilities?: GitBooleanCapabilities;
  compoundNegatedOverflow?: boolean;
  depthAtoiBits?: 32 | 64;
  emptyPickaxeRejected?: boolean;
  whatchangedOptInRequired?: boolean;
  packRedundantOptInRequired?: boolean;
};
/**
 * Decide whether one scalar value is valid for a schema-selected parser. `violations()` uses
 * the full Git parser set; the lightweight entry points pass a checker that only covers the
 * parsers their typed options reach, so the other parsers stay out of their bundles.
 */
export type ScalarCheck = (
  parser: GitScalarParser,
  value: unknown,
  scalarContext?: ScalarContext,
) => boolean;

/** The complete scalar checker, covering every parser in the command catalogue. */
export function checkGitScalar(
  parser: GitScalarParser,
  value: unknown,
  scalarContext?: ScalarContext,
): boolean {
  return parseGitScalar(
    parser,
    value,
    undefined,
    scalarContext?.longBits,
    scalarContext?.sizeTBits,
    scalarContext?.binaryIntegers,
    scalarContext?.integerProfile,
    scalarContext?.negativeMagnitudes,
    scalarContext?.decimalCallbacks,
    scalarContext?.unsignedChar,
    scalarContext?.booleanSource,
    scalarContext?.booleanBinaryIntegers,
    scalarContext?.booleanCapabilities,
    scalarContext?.compoundNegatedOverflow,
    scalarContext?.depthAtoiBits,
    scalarContext?.combineEmptyComponents,
  ).valid;
}

/** All violations, in declaration order, retain their evidence and stable identifiers. */
export function violations(
  rules: readonly Constraint[],
  options: Readonly<Record<string, unknown>>,
  scalarContext?: ScalarContext,
): Constraint[] {
  return violationsWith(checkGitScalar, rules, options, scalarContext);
}

/** `violations()` with a caller-selected scalar checker. */
export function violationsWith(
  check: ScalarCheck,
  rules: readonly Constraint[],
  options: Readonly<Record<string, unknown>>,
  scalarContext?: ScalarContext,
): Constraint[] {
  return rules.filter((rule) => violates(check, rule, options, scalarContext));
}

/** Check a guarded rule body and preserve its declared evaluation order. */
function violates(
  check: ScalarCheck,
  rule: Constraint,
  options: Readonly<Record<string, unknown>>,
  scalarContext?: ScalarContext,
): boolean {
  if (rule.nativeEmptyPickaxe && scalarContext?.emptyPickaxeRejected === false) {
    return false;
  }
  if (rule.nativeWhatchangedOptIn && scalarContext?.whatchangedOptInRequired === false) {
    return false;
  }
  if (rule.nativePackRedundantOptIn && scalarContext?.packRedundantOptInRequired === false) {
    return false;
  }
  if (rule.guard && !rule.guard.every((p) => matches(p, options))) {
    return false;
  }
  switch (rule.kind) {
    case 'arity': {
      if (rule.when && !conditions(rule.when).every((p) => matches(p, options))) {
        return false;
      }
      const value = options[rule.key];
      const count = value === undefined ? 0 : Array.isArray(value) ? value.length : 1;
      return count < rule.min || (rule.max !== undefined && count > rule.max);
    }
    case 'required':
      return !rule.required.every((p) => matches(p, options));
    case 'exclusive':
      return rule.keys.filter((key) => matches({ key, test: 'active' }, options)).length > 1;
    case 'exclusiveGroups':
      return rule.groups.filter((group) => group.some((p) => matches(p, options))).length > 1;
    case 'requiresAny':
      return matches(rule.when, options) && !rule.choices.some((p) => matches(p, options));
    case 'requires':
      return matches(rule.when, options) && !rule.required.every((p) => matches(p, options));
    case 'conflicts':
      return matches(rule.when, options) && rule.others.some((p) => matches(p, options));
    case 'forbid':
      return rule.when.every((p) => matches(p, options));
    case 'unsupported':
      return rule.keys.some((key) => options[key] !== undefined);
    case 'eachInteger': {
      const items = options[rule.key];
      return (
        items !== undefined &&
        (!Array.isArray(items) ||
          items.some(
            (item) =>
              item !== PYTHON_INTEGER_DEFERRED &&
              (typeof item === 'bigint'
                ? item < BigInt(rule.min)
                : !Number.isInteger(item) || item < rule.min),
          ))
      );
    }
    case 'elements': {
      const stored = options[rule.key];
      if (stored === undefined && rule.withKey === undefined) {
        return false;
      }
      if (stored !== undefined && !Array.isArray(stored)) {
        return true;
      }
      const items = [
        ...((stored as readonly unknown[] | undefined) ?? []),
        ...(rule.withKey === undefined ? [] : [options[rule.withKey]]),
      ];
      return (
        items.filter((item) => !rule.allowed.includes(item as string | number | boolean)).length >
        (rule.maxOutside ?? 0)
      );
    }
    case 'eachScalar': {
      const stored = options[rule.key];
      const items = rule.single === true && typeof stored === 'string' ? [stored] : stored;
      return (
        items !== undefined &&
        (!Array.isArray(items) ||
          items.some(
            (item) =>
              item === undefined ||
              // The guard has already been evaluated against the complete list.
              violates(
                check,
                { ...rule, kind: 'scalar', guard: [] },
                { [rule.key]: item },
                scalarContext,
              ),
          ))
      );
    }
    case 'scalar':
      return (
        options[rule.key] !== undefined && !check(rule.parser, options[rule.key], scalarContext)
      );
    case 'value':
      return options[rule.key] !== undefined && !rule.allowed.some((v) => v === options[rule.key]);
    case 'range':
      return (
        (!rule.when || matches(rule.when, options)) &&
        typeof options[rule.key] === 'number' &&
        ((options[rule.key] as number) < rule.min ||
          (rule.max !== undefined && (options[rule.key] as number) > rule.max))
      );
    case 'integer': {
      const value = options[rule.key];
      return (
        value !== undefined &&
        !(rule.allowBoolean && typeof value === 'boolean') &&
        (!Number.isSafeInteger(value) ||
          (value as number) < rule.min ||
          (rule.max !== undefined && (value as number) > rule.max))
      );
    }
  }
}

/** State fields read by one predicate, including relational operands. */
export function predicateKeys(predicate: Predicate): string[] {
  return predicate.test === 'includes' || predicate.test === 'equalsKey'
    ? [predicate.key, predicate.valueKey]
    : [predicate.key];
}

/** Collect all state fields used by a rule guard and body. */
export function referencedKeys(rule: Constraint): string[] {
  return [...(rule.guard ?? []).flatMap(predicateKeys), ...bodyKeys(rule)];
}

/** Collect fields referenced by each concrete rule kind. */
function bodyKeys(rule: Constraint): string[] {
  switch (rule.kind) {
    case 'arity':
      return [rule.key, ...conditions(rule.when).flatMap(predicateKeys)];
    case 'required':
      return rule.required.flatMap(predicateKeys);
    case 'exclusiveGroups':
      return rule.groups.flatMap((group) => group.flatMap(predicateKeys));
    case 'exclusive':
    case 'unsupported':
      return [...rule.keys];
    case 'requiresAny':
      return [...predicateKeys(rule.when), ...rule.choices.flatMap(predicateKeys)];
    case 'requires':
      return [...predicateKeys(rule.when), ...rule.required.flatMap(predicateKeys)];
    case 'conflicts':
      return [...predicateKeys(rule.when), ...rule.others.flatMap(predicateKeys)];
    case 'forbid':
      return rule.when.flatMap(predicateKeys);
    case 'range':
      return rule.when ? [rule.key, ...predicateKeys(rule.when)] : [rule.key];
    case 'elements':
      return rule.withKey === undefined ? [rule.key] : [rule.key, rule.withKey];
    case 'eachScalar':
    case 'scalar':
    case 'value':
    case 'eachInteger':
    case 'integer':
      return [rule.key];
  }
}

/** Normalize an optional single condition to the shared condition-list form. */
export function conditions(
  when: Predicate | readonly Predicate[] | undefined,
): readonly Predicate[] {
  return when === undefined ? [] : Array.isArray(when) ? when : [when as Predicate];
}
