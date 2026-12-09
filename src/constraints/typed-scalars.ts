import process from 'node:process';
import { nativeCLongBits } from './c-abi.js';
import { validCommitAuthor, validCommitDate } from './commit-ident.js';
import { type GitDecimalParser, parseGitDecimal, selectedGitDecimal } from './git-decimal.js';
import { type GitScalarParser, validInitialDepth, validTrackStartPoint } from './git-scalars.js';
import type { ScalarContext } from './model.js';
import { validObjectFilter } from './object-filter.js';
import { isPushRefspecParser, parsePushRefspecs } from './push-refspecs.js';
import { validRefnameFormat } from './refname.js';
import { validSharedPermission } from './shared-permission.js';
import { isStringCallback, parseStringCallback } from './string-callback.js';

/**
 * Scalar checker for the typed option constraints of the main entry points
 * (`COMMAND_CONSTRAINTS` and `INPUT_CONSTRAINTS`).
 *
 * It covers only the parsers those constraints use, so the parsers that only the strict
 * command catalogue needs stay out of the lightweight bundles. Each branch matches the same
 * branch of `parseGitScalar()`; `typed-scalars.test.ts` checks that the two agree for every
 * parser these constraints reference. A parser outside this set throws rather than passing.
 */
export function checkTypedScalar(
  parser: GitScalarParser,
  value: unknown,
  scalarContext?: ScalarContext,
): boolean {
  const cLongBits = scalarContext?.longBits ?? nativeCLongBits(process.platform, process.arch);
  if (typeof parser === 'object' && parser.kind === 'decimal') {
    return parseGitDecimal(
      value,
      selectedGitDecimal(parser as GitDecimalParser, scalarContext?.decimalCallbacks),
      undefined,
      cLongBits,
      scalarContext?.compoundNegatedOverflow ?? false,
    ).valid;
  }
  if (isPushRefspecParser(parser)) {
    return parsePushRefspecs(parser, value);
  }
  if (parser === 'depth-initial') {
    return validInitialDepth(value, scalarContext?.depthAtoiBits ?? 64);
  }
  if (parser === 'object-filter' || parser === 'object-filter-auto') {
    return (
      value === undefined ||
      (typeof value === 'string' &&
        validObjectFilter(
          value,
          parser === 'object-filter-auto',
          cLongBits,
          scalarContext?.binaryIntegers ?? true,
          scalarContext?.negativeMagnitudes ?? false,
          scalarContext?.unsignedChar ?? true,
          scalarContext?.combineEmptyComponents ?? true,
        ))
    );
  }
  if (parser === 'commit-author') {
    return value === undefined || validCommitAuthor(value);
  }
  if (parser === 'commit-date') {
    // repo.commit converts a valid Date to ISO 8601 text, which parse_date accepts.
    return (
      value === undefined ||
      (value instanceof Date ? !Number.isNaN(value.getTime()) : validCommitDate(value))
    );
  }
  if (parser === 'track-start-point') {
    return validTrackStartPoint(value);
  }
  if (parser === 'initial-branch') {
    return (
      value === undefined ||
      (typeof value === 'string' && validRefnameFormat(`refs/heads/${value}`))
    );
  }
  if (parser === 'shared-permission') {
    return validSharedPermission(
      value,
      cLongBits,
      scalarContext?.booleanSource,
      scalarContext?.booleanBinaryIntegers,
    );
  }
  if (typeof parser === 'string' && isStringCallback(parser)) {
    return parseStringCallback(parser, value).valid;
  }
  throw new Error(`checkTypedScalar: unsupported parser ${JSON.stringify(parser)}`);
}
