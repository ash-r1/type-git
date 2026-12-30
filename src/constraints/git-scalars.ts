import { normalizablePath } from './apply-directory.js';
import { archiveOutputLeavesFormatOpen, validArchiveVirtualFile } from './archive.js';
import { asciiLower } from './ascii.js';
import { validBlameLineRange } from './blame-line-range.js';
import {
  type CompoundDecimalParser,
  isCompoundDecimal,
  validCompoundDecimal,
} from './compound-decimal.js';
import { type FastImportUnsignedParser, validFastImportUnsigned } from './fast-import-unsigned.js';
import {
  type GitBooleanCallback,
  type GitBooleanCapabilities,
  type GitBooleanSource,
  gitBoolean,
  isBooleanCallback,
  parseBooleanCallback,
} from './git-boolean.js';
import { validLogLineRange } from './log-line-range.js';
import { validExcludeParent, validRevisionBase, validRevisionDefault } from './revision-base.js';
import { sparseConeDirectoryWord } from './sparse-checkout.js';
import {
  isStringCallback,
  parseStringCallback,
  type StringCallbackParser,
} from './string-callback.js';
import {
  validRevParseVerifyWords,
  validShowRefVerifyName,
  validSymbolicRefUpdateName,
} from './symbolic-ref.js';

export { asciiLower } from './ascii.js';
export { gitBoolean } from './git-boolean.js';

import process from 'node:process';
import { nativeCLongBits, nativeSizeTBits } from './c-abi.js';
import {
  catFileFilterSupported,
  catFileIndexNameCanResolve,
  objectNameHasPath,
  validCatFileBatchFormat,
} from './cat-file.js';
import {
  validCommitAuthor,
  validCommitDate,
  validExpiryDate,
  validIdentLine,
} from './commit-ident.js';
import {
  type ConfigParameterParser,
  canonicalConfigKey,
  isConfigParameterParser,
  parseConfigParameters,
} from './config-parameters.js';
import { validConfigSectionName, validConfigSetValue, validConfigUrl } from './config-values.js';
import {
  diffTreeIgnoreMissingTrees,
  diffTreeMergeBaseCount,
  diffTreeMergeBaseNegative,
  diffTreeMergeBaseNegativeFirst,
  diffTreeMergeBaseSeparatedCount,
} from './diff-tree.js';
import {
  type GitDecimalCallbacks,
  type GitDecimalParser,
  parseGitDecimal,
  selectedGitDecimal,
} from './git-decimal.js';
import {
  type GitIntegerParser,
  type GitIntegerProfile,
  integerState,
  parseGitInteger,
  parseLegacyGitInteger,
} from './git-integer.js';
import { type GitTimestampParser, parseGitTimestamp } from './git-timestamp.js';
import { validNotesRef } from './notes.js';
import { validObjectFilter } from './object-filter.js';
import { isPushRefspecParser, type PushRefspecParser, parsePushRefspecs } from './push-refspecs.js';
import { refFormatWithoutBareRaw, validRefFormat, validRefSortKey } from './ref-format.js';
import { validReflogSelector, validReflogWriteOperands } from './reflog.js';
import {
  branchNameSyntax,
  validForkedPattern,
  validNewBranchName,
  validRefnameFormat,
  validTagName,
  validUpstreamName,
  validWorktreeDefaultBranch,
} from './refname.js';
import { validSharedPermission } from './shared-permission.js';
import {
  validSubmoduleAddDefaultPath,
  validSubmoduleAddGuessablePath,
  validSubmoduleAddGuessedName,
  validSubmoduleAddGuessedPath,
  validSubmoduleAddGuessedUnforcedName,
  validSubmoduleAddPath,
  validSubmoduleAddPathName,
  validSubmoduleAddRepository,
  validSubmoduleAddUnforcedPath,
  validSubmoduleAddUnforcedPathName,
  validSubmoduleName,
} from './submodule.js';
import { validUpdateIndexCacheinfo } from './update-index.js';

/** Unicode integer tables belong to the selected Python interpreter. */
export const PYTHON_INTEGER_DEFERRED = Symbol('python-integer-deferred');

/** Python optparse._parse_num selects its radix before int trims whitespace/signs. */
export function pythonInteger(value: unknown): bigint | typeof PYTHON_INTEGER_DEFERRED | undefined {
  if (!['string', 'number', 'bigint'].includes(typeof value)) {
    return undefined;
  }
  const original = String(value);
  if (original.includes('\0')) {
    return undefined;
  }
  if ([...original].some((character) => character.charCodeAt(0) > 127)) {
    return PYTHON_INTEGER_DEFERRED;
  }
  let radix = 10;
  let text = original;
  if (/^0x/i.test(text)) {
    radix = 16;
  } else if (/^0b/i.test(text)) {
    radix = 2;
    // optparse removes this prefix and maps a bare 0b to 0 before calling int.
    text = text.slice(2) || '0';
  } else if (text.startsWith('0')) {
    radix = 8;
  }
  text = text.replace(/^[ \t\r\n\v\f]+|[ \t\r\n\v\f]+$/g, '');
  const negative = text.startsWith('-');
  if (/^[+-]/.test(text)) {
    text = text.slice(1);
  }
  const prefix = radix === 16 ? /^0x/i : radix === 8 ? /^0o/i : /^0b/i;
  if (radix !== 10 && prefix.test(text)) {
    text = text.slice(2).replace(/^_/, '');
  }
  const digit =
    radix === 16 ? '[0-9a-fA-F]' : radix === 8 ? '[0-7]' : radix === 2 ? '[01]' : '[0-9]';
  if (!new RegExp(`^${digit}(?:_?${digit})*$`).test(text)) {
    return undefined;
  }
  const digits = text.replaceAll('_', '');
  const parsed = BigInt(
    (radix === 16 ? '0x' : radix === 8 ? '0o' : radix === 2 ? '0b' : '') + digits,
  );
  return negative ? -parsed : parsed;
}
/** Signed configuration integers use the same parser with an int storage width. */
export function gitInteger(value: string): bigint | undefined {
  return parseGitInteger(value, { kind: 'integer', signed: true, bits: 32 });
}

export type GitScalarParser =
  | FastImportUnsignedParser
  | GitBooleanCallback
  | GitDecimalParser
  | GitTimestampParser
  | GitIntegerParser
  | 'blame-line-range'
  | 'log-line-range'
  | 'revision-base'
  | 'revision-base-separated'
  | 'revision-default'
  | 'revision-exclude-parent'
  | 'revision-exclude-parent-separated'
  | 'track-start-point'
  | 'python-int'
  | 'perl-int'
  | 'perl-int-gnu'
  | 'depth-initial'
  | 'object-filter'
  | 'object-filter-auto'
  | StringCallbackParser
  | 'shortlog-group'
  | 'shortlog-stdin-groups'
  | CompoundDecimalParser
  | 'rev-list-missing'
  | 'abbrev'
  | 'mainline'
  | 'revision-count'
  | 'unsigned-int'
  | 'unsigned-size'
  | 'git-bool'
  | 'fetch-recurse'
  | 'push-recurse'
  | 'push-signed'
  | 'config-type'
  | 'branch-name'
  | 'worktree-default-branch'
  | 'tag-name'
  | 'tag-refname'
  | 'bisect-term'
  | 'initial-branch'
  | 'shared-permission'
  | 'refname-onelevel'
  | 'forked-pattern'
  | 'upstream-name'
  | 'submodule-add-repository'
  | 'submodule-add-default-path'
  | 'submodule-add-guessable-path'
  | 'submodule-add-guessed-path'
  | 'submodule-add-guessed-name'
  | 'submodule-add-path'
  | 'submodule-add-path-name'
  | 'submodule-add-unforced-path'
  | 'submodule-add-unforced-path-name'
  | 'submodule-add-guessed-unforced-name'
  | 'submodule-name'
  | 'refs-prefix'
  | 'symbolic-ref-update-name'
  | 'rev-parse-verify-one'
  | 'rev-parse-verify-default'
  | 'rev-parse-verify-at-most-one'
  | 'show-ref-verify-name'
  | 'commit-author'
  | 'ident-line'
  | 'commit-date'
  | 'expiry-date'
  | 'gc-prune'
  | 'archive-virtual-file'
  | 'apply-directory'
  | 'archive-output-format'
  | 'sparse-cone-directory'
  | 'notes-ref'
  | 'reflog-selector'
  | 'reflog-write-operands'
  | 'update-index-cacheinfo'
  | 'config-key'
  | 'config-url'
  | 'config-section-name'
  | 'config-comment'
  | 'config-value-int'
  | 'config-value-bool'
  | 'config-value-color'
  | 'ref-format'
  | 'ref-sort-key'
  | 'ref-format-without-bare-raw'
  | 'cat-file-batch-format'
  | 'cat-file-object-filter'
  | 'object-name-with-path'
  | 'cat-file-index-name'
  | 'diff-tree-merge-base-count'
  | 'diff-tree-merge-base-separated-count'
  | 'diff-tree-merge-base-negative'
  | 'diff-tree-merge-base-negative-first'
  | 'diff-tree-ignore-missing-trees'
  | PushRefspecParser
  | ConfigParameterParser;
/** Decimal-prefix atoi saturation precedes signed-int storage and the final positivity check. */
export function validInitialDepth(value: unknown, conversionBits: 32 | 64 = 64): boolean {
  const match = /^[ \t\r\n\v\f]*([+-]?\d+)/.exec(String(value));
  if (!match) {
    return false;
  }
  const parsed = BigInt(match[1]!);
  const minimum = -(1n << BigInt(conversionBits - 1));
  const maximum = (1n << BigInt(conversionBits - 1)) - 1n;
  const clamped = parsed < minimum ? minimum : parsed > maximum ? maximum : parsed;
  return BigInt.asIntN(32, clamped) > 0n;
}

/** Validate a schema-selected scalar using native widths; leave foreign integer text uncoerced. */
export function parseGitScalar(
  parser: GitScalarParser,
  value: unknown,
  previous?: unknown,
  cLongBits: 32 | 64 = nativeCLongBits(process.platform, process.arch),
  sizeTBits: 32 | 64 = nativeSizeTBits(process.arch),
  binaryIntegers = true,
  integerProfile?: GitIntegerProfile,
  negativeMagnitudes = false,
  decimalCallbacks?: GitDecimalCallbacks,
  unsignedChar = true,
  booleanSource: GitBooleanSource = 'modern',
  booleanBinaryIntegers = true,
  booleanCapabilities?: GitBooleanCapabilities,
  compoundNegatedOverflow = false,
  depthAtoiBits: 32 | 64 = 64,
  combineEmptyComponents = true,
): { valid: boolean; value?: unknown } {
  if (typeof parser === 'object' && parser.kind === 'timestamp') {
    return parseGitTimestamp(value, {
      ...parser,
      longBits: cLongBits,
      conversion:
        parser.nativeCallback === 'revision-age' && decimalCallbacks?.['revision-age'] === 'legacy'
          ? 'atoi'
          : parser.conversion,
    });
  }
  if (typeof parser === 'object' && parser.kind === 'decimal') {
    return parseGitDecimal(
      value,
      selectedGitDecimal(parser, decimalCallbacks),
      previous,
      cLongBits,
      compoundNegatedOverflow,
    );
  }
  if (typeof parser === 'object') {
    const bits =
      parser.nativeWidth === 'long'
        ? cLongBits
        : parser.nativeWidth === 'size_t'
          ? sizeTBits
          : parser.bits;
    const parsed =
      (integerProfile ?? parser.integerProfile) === 'decimal-cast' &&
      parser.bits === 32 &&
      !parser.nativeWidth
        ? parseLegacyGitInteger(value, parser, cLongBits)
        : parseGitInteger(
            value,
            { ...parser, bits },
            binaryIntegers,
            parser.negativeMagnitudes === false
              ? false
              : negativeMagnitudes || parser.negativeMagnitudes === true,
          );
    return parsed === undefined ? { valid: false } : { valid: true, value: integerState(parsed) };
  }
  if (isBooleanCallback(parser)) {
    return parseBooleanCallback(
      parser,
      value,
      previous,
      booleanSource,
      booleanBinaryIntegers,
      booleanCapabilities,
    );
  }
  if (
    parser === 'fast-import-active-branches' ||
    parser === 'fast-import-depth' ||
    parser === 'fast-import-cat-blob-fd'
  ) {
    return { valid: validFastImportUnsigned(parser, value), value };
  }
  if (parser === 'perl-int' || parser === 'perl-int-gnu') {
    if (value === true || (parser === 'perl-int-gnu' && value === '')) {
      return { valid: true, value: 0 };
    }
    // Getopt::Long PAT_INT; Perl's dollar anchor accepts one final LF.
    return {
      valid:
        ['number', 'string', 'bigint'].includes(typeof value) &&
        /^[-+]?_*[0-9][0-9_]*\n?(?![\s\S])/.test(String(value)),
      value,
    };
  }
  if (parser === 'python-int') {
    const parsed = pythonInteger(value);
    return { valid: parsed !== undefined, value: parsed };
  }
  if (isPushRefspecParser(parser)) {
    return { valid: parsePushRefspecs(parser, value), value };
  }
  if (isConfigParameterParser(parser)) {
    return { valid: parseConfigParameters(parser, value), value };
  }
  if (parser === 'depth-initial') {
    return { valid: validInitialDepth(value, depthAtoiBits), value };
  }
  if (parser === 'object-filter' || parser === 'object-filter-auto') {
    return {
      valid:
        value === undefined ||
        (typeof value === 'string' &&
          validObjectFilter(
            value,
            parser === 'object-filter-auto',
            cLongBits,
            binaryIntegers,
            negativeMagnitudes,
            unsignedChar,
            combineEmptyComponents,
          )),
      value,
    };
  }
  if (parser === 'branch-name') {
    // Absent operands (listing) are not names; see refname.ts for repository-dependent names.
    return { valid: value === undefined || validNewBranchName(value), value };
  }
  if (parser === 'tag-refname') {
    return {
      valid:
        value === undefined ||
        (typeof value === 'string' && validRefnameFormat(`refs/tags/${value}`)),
      value,
    };
  }
  if (parser === 'initial-branch') {
    // create_reference_database checks refs/heads/<name> with no flags and no interpretation.
    return {
      valid:
        value === undefined ||
        (typeof value === 'string' && validRefnameFormat(`refs/heads/${value}`)),
      value,
    };
  }
  if (parser === 'shared-permission') {
    return {
      valid: validSharedPermission(value, cLongBits, booleanSource, booleanBinaryIntegers),
      value,
    };
  }
  if (parser === 'worktree-default-branch') {
    return { valid: value === undefined || validWorktreeDefaultBranch(value), value };
  }
  if (parser === 'bisect-term') {
    return {
      valid:
        value === undefined ||
        (typeof value === 'string' && validRefnameFormat(`refs/bisect/${value}`)),
      value,
    };
  }
  if (parser === 'tag-name') {
    // Absent operands (listing) are not names.
    return { valid: value === undefined || validTagName(value), value };
  }
  if (parser === 'ref-format') {
    return { valid: value === undefined || validRefFormat(value), value };
  }
  if (parser === 'ref-sort-key') {
    return { valid: validRefSortKey(value), value };
  }
  if (parser === 'ref-format-without-bare-raw') {
    return { valid: refFormatWithoutBareRaw(value), value };
  }
  if (parser === 'cat-file-batch-format') {
    return { valid: validCatFileBatchFormat(value), value };
  }
  if (parser === 'cat-file-object-filter') {
    return { valid: catFileFilterSupported(value), value };
  }
  if (parser === 'diff-tree-merge-base-count') {
    return { valid: diffTreeMergeBaseCount(value), value };
  }
  if (parser === 'diff-tree-merge-base-separated-count') {
    return { valid: diffTreeMergeBaseSeparatedCount(value), value };
  }
  if (parser === 'diff-tree-merge-base-negative') {
    return { valid: diffTreeMergeBaseNegative(value), value };
  }
  if (parser === 'diff-tree-merge-base-negative-first') {
    return { valid: diffTreeMergeBaseNegativeFirst(value), value };
  }
  if (parser === 'diff-tree-ignore-missing-trees') {
    return { valid: diffTreeIgnoreMissingTrees(value), value };
  }
  if (parser === 'cat-file-index-name') {
    return { valid: catFileIndexNameCanResolve(value), value };
  }
  if (parser === 'object-name-with-path') {
    return { valid: objectNameHasPath(value), value };
  }
  if (
    parser === 'submodule-add-repository' ||
    parser === 'submodule-add-default-path' ||
    parser === 'submodule-add-guessable-path' ||
    parser === 'submodule-add-guessed-path' ||
    parser === 'submodule-add-guessed-name' ||
    parser === 'submodule-add-path' ||
    parser === 'submodule-add-path-name' ||
    parser === 'submodule-add-unforced-path' ||
    parser === 'submodule-add-unforced-path-name' ||
    parser === 'submodule-add-guessed-unforced-name' ||
    parser === 'submodule-name'
  ) {
    const check = {
      'submodule-add-repository': validSubmoduleAddRepository,
      'submodule-add-default-path': validSubmoduleAddDefaultPath,
      'submodule-add-guessable-path': validSubmoduleAddGuessablePath,
      'submodule-add-guessed-path': validSubmoduleAddGuessedPath,
      'submodule-add-guessed-name': validSubmoduleAddGuessedName,
      'submodule-add-path': validSubmoduleAddPath,
      'submodule-add-path-name': validSubmoduleAddPathName,
      'submodule-add-unforced-path': validSubmoduleAddUnforcedPath,
      'submodule-add-unforced-path-name': validSubmoduleAddUnforcedPathName,
      'submodule-add-guessed-unforced-name': validSubmoduleAddGuessedUnforcedName,
      'submodule-name': validSubmoduleName,
    }[parser];
    return { valid: value === undefined || (typeof value === 'string' && check(value)), value };
  }
  if (parser === 'upstream-name') {
    return {
      valid: value === undefined || (typeof value === 'string' && validUpstreamName(value)),
      value,
    };
  }
  if (parser === 'forked-pattern') {
    return {
      valid: value === undefined || (typeof value === 'string' && validForkedPattern(value)),
      value,
    };
  }
  if (parser === 'refname-onelevel') {
    return {
      valid: value === undefined || (typeof value === 'string' && validRefnameFormat(value, true)),
      value,
    };
  }
  if (parser === 'refs-prefix') {
    return {
      valid: value === undefined || (typeof value === 'string' && value.startsWith('refs/')),
      value,
    };
  }
  if (parser === 'show-ref-verify-name') {
    return {
      valid: value === undefined || (typeof value === 'string' && validShowRefVerifyName(value)),
      value,
    };
  }
  if (
    parser === 'rev-parse-verify-one' ||
    parser === 'rev-parse-verify-default' ||
    parser === 'rev-parse-verify-at-most-one'
  ) {
    return {
      valid:
        Array.isArray(value) &&
        value.every((word) => typeof word === 'string') &&
        validRevParseVerifyWords(
          value as string[],
          parser === 'rev-parse-verify-one'
            ? 'one'
            : parser === 'rev-parse-verify-default'
              ? 'default'
              : 'at-most-one',
        ),
      value,
    };
  }
  if (parser === 'symbolic-ref-update-name') {
    return {
      valid:
        value === undefined || (typeof value === 'string' && validSymbolicRefUpdateName(value)),
      value,
    };
  }
  if (parser === 'ident-line') {
    return { valid: validIdentLine(value), value };
  }
  if (parser === 'commit-author') {
    return { valid: value === undefined || validCommitAuthor(value), value };
  }
  if (parser === 'expiry-date') {
    return { valid: value === undefined || validExpiryDate(value), value };
  }
  if (parser === 'config-key') {
    return {
      valid:
        value === undefined ||
        (typeof value === 'string' && canonicalConfigKey(value) !== undefined),
      value,
    };
  }
  if (parser === 'config-url') {
    return { valid: value === undefined || validConfigUrl(value), value };
  }
  if (parser === 'config-section-name') {
    return { valid: value === undefined || validConfigSectionName(value), value };
  }
  if (parser === 'config-comment') {
    // config.c git_config_prepare_comment_string: a comment is a single line.
    return {
      valid: value === undefined || (typeof value === 'string' && !value.includes('\n')),
      value,
    };
  }
  if (
    parser === 'config-value-int' ||
    parser === 'config-value-bool' ||
    parser === 'config-value-color'
  ) {
    const type =
      parser === 'config-value-int' ? 'int' : parser === 'config-value-bool' ? 'bool' : 'color';
    return { valid: value === undefined || validConfigSetValue(type, value), value };
  }
  if (parser === 'commit-date') {
    // repo.commit converts a valid Date to ISO 8601 text, which parse_date accepts.
    const valid =
      value === undefined ||
      (value instanceof Date ? !Number.isNaN(value.getTime()) : validCommitDate(value));
    return { valid, value };
  }
  if (parser === 'gc-prune') {
    // A bare --prune (true) restores the configured default; --no-prune clears it.
    return { valid: typeof value !== 'string' || validExpiryDate(value), value };
  }
  if (parser === 'notes-ref') {
    return { valid: validNotesRef(value), value };
  }
  if (parser === 'apply-directory') {
    return { valid: normalizablePath(value), value };
  }
  if (parser === 'archive-virtual-file') {
    return { valid: validArchiveVirtualFile(value), value };
  }
  if (parser === 'archive-output-format') {
    return { valid: archiveOutputLeavesFormatOpen(value), value };
  }
  if (parser === 'sparse-cone-directory') {
    return { valid: sparseConeDirectoryWord(value), value };
  }
  if (parser === 'reflog-selector') {
    return { valid: value === undefined || validReflogSelector(value), value };
  }
  if (parser === 'reflog-write-operands') {
    return { valid: validReflogWriteOperands(value), value };
  }
  if (parser === 'update-index-cacheinfo') {
    return { valid: validUpdateIndexCacheinfo(value, cLongBits), value };
  }
  if (parser === 'blame-line-range') {
    return { valid: validBlameLineRange(value), value };
  }
  if (parser === 'log-line-range') {
    return { valid: validLogLineRange(value), value };
  }
  if (parser === 'revision-base' || parser === 'revision-base-separated') {
    return { valid: validRevisionBase(value, parser === 'revision-base-separated'), value };
  }
  if (parser === 'revision-default') {
    return { valid: validRevisionDefault(value), value };
  }
  if (parser === 'revision-exclude-parent' || parser === 'revision-exclude-parent-separated') {
    return {
      valid: validExcludeParent(value, parser === 'revision-exclude-parent-separated'),
      value,
    };
  }
  if (parser === 'track-start-point') {
    return { valid: validTrackStartPoint(value), value };
  }
  if (isStringCallback(parser)) {
    return parseStringCallback(parser, value);
  }
  if (parser === 'shortlog-stdin-groups') {
    return { valid: validShortlogStdinGroups(value), value };
  }
  if (parser === 'shortlog-group') {
    return {
      valid:
        typeof value === 'string' &&
        (['author', 'committer'].includes(asciiLower(value)) ||
          value.startsWith('trailer:') ||
          value.startsWith('format:') ||
          value.includes('%')),
      value,
    };
  }
  if (isCompoundDecimal(parser)) {
    return {
      valid: validCompoundDecimal(
        parser,
        value,
        cLongBits,
        compoundNegatedOverflow,
        binaryIntegers,
      ),
      value,
    };
  }
  if (parser === 'rev-list-missing') {
    return {
      valid: typeof value === 'string',
      value: ['error', 'allow-any', 'print', 'print-info', 'allow-promisor'].includes(String(value))
        ? value
        : previous,
    };
  }
  if (parser === 'abbrev') {
    if (value === true) {
      return { valid: true, value };
    }
    if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
      return { valid: false };
    }
    const converted =
      (cLongBits === 32 ? Math.min(2147483647, Math.max(-2147483648, value)) : value) | 0;
    return { valid: true, value: converted !== 0 && converted < 4 ? 4 : converted };
  }
  if (parser === 'mainline') {
    // builtin/revert.c narrows strtol's long result to int before checking
    // positivity. LLP64 Git saturates at LONG_MAX/MIN before that narrowing.
    const converted =
      typeof value === 'number' && Number.isSafeInteger(value)
        ? cLongBits === 32
          ? Math.min(2147483647, Math.max(-2147483648, value))
          : value
        : 0;
    const mainline = converted | 0;
    return { valid: mainline > 0, value: mainline };
  }
  if (parser === 'unsigned-size') {
    return {
      valid:
        typeof value === 'number' &&
        Number.isSafeInteger(value) &&
        value >= 0 &&
        (sizeTBits === 64 || value <= 4294967295),
      value,
    };
  }
  if (parser === 'revision-count' || parser === 'unsigned-int') {
    return {
      valid:
        typeof value === 'number' &&
        Number.isInteger(value) &&
        value >= (parser === 'unsigned-int' ? 0 : -2147483648) &&
        value <= (parser === 'unsigned-int' ? 4294967295 : 2147483647),
      value,
    };
  }
  if (parser === 'config-type') {
    if (value === undefined) {
      return { valid: true, value };
    }
    return {
      valid:
        ['bool', 'int', 'bool-or-int', 'bool-or-str', 'path', 'expiry-date', 'color'].includes(
          String(value),
        ) &&
        (previous === undefined || previous === value),
      value,
    };
  }
  const boolean = gitBoolean(value);
  return boolean === undefined ? { valid: false } : { valid: true, value: boolean };
}

/**
 * checkout_main derives the new branch for --track/--no-track without -c/-C/--orphan from the
 * start point: after skipping "refs/" and then "remotes/", the text after the first '/' must be
 * nonempty (builtin/checkout.c, "missing branch name; try -%c").
 */
export function validTrackStartPoint(value: unknown): boolean {
  if (typeof value !== 'string') {
    return false;
  }
  let rest = value.startsWith('refs/') ? value.slice(5) : value;
  if (rest.startsWith('remotes/')) {
    rest = rest.slice(8);
  }
  const slash = rest.indexOf('/');
  return slash >= 0 && slash + 1 < rest.length && branchNameSyntax(rest.slice(slash + 1)) !== false;
}

/**
 * read_from_stdin (Git 2.55.0 builtin/shortlog.c) dies for a trailer or format group and for
 * more than one group. The group bits are replayed from the argument tokens, so a committer
 * group that --no-committer or --no-group later clears is not counted.
 */
function validShortlogStdinGroups(tokens: unknown): boolean {
  if (!Array.isArray(tokens)) {
    return true;
  }
  // Replays Git's group bits in argument order: --group and -c/--committer set a bit,
  // --no-committer clears the committer bit and --no-group clears every group.
  const groups = new Set<string>();
  for (const token of tokens) {
    if (!Array.isArray(token)) {
      continue;
    }
    const [flag, value] = token;
    if (flag === '--group') {
      const lower = typeof value === 'string' ? asciiLower(value) : '';
      // A trailer or format group is refused unless a later --no-group clears it.
      groups.add(lower === 'author' || lower === 'committer' ? lower : 'other');
    } else if (flag === '-c' || flag === '--committer') {
      groups.add('committer');
    } else if (flag === '--no-committer') {
      groups.delete('committer');
    } else if (flag === '--no-group') {
      groups.clear();
    }
  }
  return groups.size === 0 || (groups.size === 1 && !groups.has('other'));
}
