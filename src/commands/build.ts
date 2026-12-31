import { nativeCLongBits, nativeSizeTBits } from '../constraints/c-abi.js';
import { isCompoundDecimal } from '../constraints/compound-decimal.js';
import {
  type GitBooleanCapabilities,
  type GitBooleanSource,
  isBooleanCallback,
} from '../constraints/git-boolean.js';
import type { GitDecimalCallback, GitDecimalCallbacks } from '../constraints/git-decimal.js';
import type { GitIntegerProfile } from '../constraints/git-integer.js';
import { asciiLower, parseGitScalar } from '../constraints/git-scalars.js';
import { matches, referencedKeys, violations } from '../constraints/model.js';
import {
  objectFilterUsesBinary,
  objectFilterUsesEmptyComponent,
  objectFilterUsesHighBytes,
  objectFilterUsesNegativeMagnitude,
} from '../constraints/object-filter.js';
import { cacheinfoThreeWords } from '../constraints/update-index.js';
import { GitArgumentError } from '../core/types.js';
import { archiveFirstPassProblem } from './archive-first-pass.js';
import { commandSpecs } from './catalogue.js';
import {
  grepOperandProblem,
  grepPatternExpressionProblem,
  grepPatternList,
  grepRevisionWords,
  grepSeparatorProblem,
} from './grep-pattern-expression.js';
import {
  type GuiGrammar,
  type GuiLaunch,
  guiArguments,
  strictArgumentMessage,
  validateGuiArguments,
} from './gui-syntax.js';
import { initialParserInputs } from './initial-parser-inputs.js';
import { initialParserPass, usesCherryPickEmptyProfile } from './initial-parser-pass.js';
import { partitionRemainingArguments, revisionParserPass } from './revision-parser-pass.js';
import {
  ARGV_STRING_CONSTRAINT,
  type CommandSpec,
  GLOBAL_HELP_DISPATCH_OPTIONS,
  type OptionSpec,
} from './spec.js';
import { svnDispatch, svnParserTokens, svnShapeOption } from './svn-dispatch.js';
import type { GitCommandName } from './types.js';

let documentationOptionTable: Readonly<Record<string, OptionSpec>> | undefined;

// git.c rewrites first-word --help before looking up any builtin or external command.
function documentationOptions(): Readonly<Record<string, OptionSpec>> {
  documentationOptionTable ??= {
    ...commandSpecs().help.options,
    ...GLOBAL_HELP_DISPATCH_OPTIONS,
  };
  return documentationOptionTable;
}

/** Whether a spec's rules or option checks read the operands before the last option word. */
const readsOperandsBeforeLastOption = new WeakMap<CommandSpec, boolean>();

/**
 * setup_revisions takes every word after the first non-revision word as a path, so an option
 * word there dies; rules read the operands that came before the last option word. After
 * --ignore-missing or --walk-reflogs (-g) a later word may be dropped or walked instead of
 * becoming a path, so only the words before those options are kept.
 */
function markOptionWord(
  spec: CommandSpec,
  state: Record<string, unknown>,
  operandsBeforeSeparator: readonly string[],
): void {
  let reads = readsOperandsBeforeLastOption.get(spec);
  if (reads === undefined) {
    reads = [
      ...spec.rules,
      ...Object.values(spec.options).flatMap((option) => option.checks ?? []),
      ...(spec.numericOption?.checks ?? []),
    ].some((rule) => referencedKeys(rule).includes('operandsBeforeLastOption'));
    readsOperandsBeforeLastOption.set(spec, reads);
  }
  if (reads && state['ignore-missing'] !== true && state['walk-reflogs'] !== true) {
    state.operandsBeforeLastOption = [...operandsBeforeSeparator];
  }
}

/** Native words a parent parser forwards to a child; they carry no operand-object provenance. */
const retainedWords = new WeakSet<object>();

/** Git dispatches a first --help before any primary command's local parser. */
export function isDocumentationDispatch(spec: CommandSpec, args: readonly unknown[]): boolean {
  return (
    spec.argv.length === 1 &&
    !spec.executable &&
    Array.isArray(args[0]) &&
    args[0].length === 1 &&
    args[0][0] === '--help'
  );
}

/** After documentation exits, retain recognized local shapes without interpreting callbacks. */
function ignoredDocumentationOption(
  specs: readonly CommandSpec[],
  flag: string,
  argument: readonly unknown[],
): OptionSpec | undefined {
  const documentation = documentationOptions();
  const alternatives = [
    Object.hasOwn(documentation, flag) ? documentation[flag] : undefined,
    ...specs.map((spec) => (Object.hasOwn(spec.options, flag) ? spec.options[flag] : undefined)),
  ].filter((option): option is OptionSpec => option !== undefined);
  const selected = svnShapeOption(alternatives, argument) ?? alternatives[0];
  if (selected) {
    // A local parent option must not move an ignored word before the help prefix.
    const { before: _before, ...shape } = selected;
    return shape;
  }
  // Native help ignores these words entirely. Unknown flags have no declared value
  // type, so their optional raw second word must be an explicit string.
  if (flag.startsWith('-') && (argument.length === 1 || argument.length === 2)) {
    return {
      key: 'ignored-documentation-word',
      value: argument.length === 1 ? 'flag' : 'string',
      separateValue: true,
    };
  }
  return undefined;
}

/** Retain local shapes and raw unknown words after a guaranteed native usage exit. */
function ignoredUsageOption(
  spec: CommandSpec,
  flag: string,
  argument: readonly unknown[],
): OptionSpec | undefined {
  if (Object.hasOwn(spec.options, flag)) {
    const { before: _before, ...shape } = spec.options[flag]!;
    return shape;
  }
  if (flag.startsWith('-') && (argument.length === 1 || argument.length === 2)) {
    return {
      key: 'ignored-usage-word',
      value: argument.length === 1 ? 'flag' : 'string',
      separateValue: true,
    };
  }
  return undefined;
}

/**
 * Git's parse_options exits at a reached -h or --help before it reads a later word
 * (parse-options.c:parse_options_step), so an unknown option there never reaches Git's option
 * check and is serialized as given. A known option keeps its public tuple shape.
 */
function helpTailOption(flag: string, argument: readonly unknown[]): OptionSpec | undefined {
  if (flag.startsWith('-') && (argument.length === 1 || argument.length === 2)) {
    return {
      key: 'ignored-usage-word',
      value: argument.length === 1 ? 'flag' : 'string',
      separateValue: true,
    };
  }
  return undefined;
}

/** Select a registered child grammar after the dispatcher's permitted global options. */
function dispatchArguments(
  spec: CommandSpec,
  args: readonly unknown[],
): { command: GitCommandName; args: readonly unknown[] } | undefined {
  if (!spec.dispatch) {
    return undefined;
  }
  let index = 0;
  while (index < args.length) {
    const token = args[index];
    if (!(Array.isArray(token) && spec.dispatchOptions?.includes(token[0]))) {
      break;
    }
    index++;
  }
  const word = args[index];
  if (
    word !== null &&
    typeof word === 'object' &&
    !Array.isArray(word) &&
    'operand' in word &&
    typeof word.operand === 'string' &&
    Object.hasOwn(spec.dispatch, word.operand)
  ) {
    return {
      command: spec.dispatch[word.operand] as GitCommandName,
      args: [...args.slice(0, index), ...args.slice(index + 1)],
    };
  }
  return undefined;
}

/** Validate supplied argv words before interpreting commands or selecting native parser traits. */
export function validateArgvStrings(args: readonly unknown[]): void {
  if (!Array.isArray(args)) {
    throw new GitArgumentError('Command arguments must be an array');
  }
  for (const token of args) {
    if (Array.isArray(token)) {
      for (const word of token) {
        if (typeof word === 'string' && word.includes(ARGV_STRING_CONSTRAINT.forbiddenCharacter)) {
          throw new GitArgumentError('NUL is not a valid CLI argument');
        }
      }
    } else if (
      token &&
      typeof token === 'object' &&
      'operand' in token &&
      typeof token.operand === 'string' &&
      token.operand.includes(ARGV_STRING_CONSTRAINT.forbiddenCharacter)
    ) {
      throw new GitArgumentError('Expected a string operand without NUL');
    }
  }
}

/** Observed native OPTION_FILENAME pointer-update families. */
export type FilenameProfile = 'legacy' | 'intermediate' | 'optional';
/** Carry filename observations through every existing parser and ABI pass. */
export type FilenameContext = {
  filenameProfile?: FilenameProfile;
  ignoreOptionalFilename?: (key: string, value: string) => boolean;
  stopBeforeFilename?: number;
  deferFinalRules?: boolean;
};

/**
 * Validate argv representation before parser selection, then emit ordered words without a shell.
 * NUL in a supplied word is rejected before GUI, dispatch or native-profile lookup; stdin is separate.
 * Selected ABI and parser traits affect semantic checks while original numeric spellings are retained.
 */
export function commandArguments(
  command: GitCommandName,
  args: readonly unknown[],
  inRepository?: boolean,
  abi?: {
    longBits: 32 | 64;
    sizeTBits: 32 | 64;
    binaryIntegers?: boolean;
    integerProfile?: GitIntegerProfile;
    negativeMagnitudes?: boolean;
    decimalCallbacks?: GitDecimalCallbacks;
    unsignedChar?: boolean;
    combineEmptyComponents?: boolean;
    conflictStyle?: 'immediate' | 'deferred';
    repackMaxPackSize?: 'immediate' | 'deferred';
    readTreeExclude?: 'legacy' | 'modern';
    lsTreeModes?: 'bits' | 'cmdmode';
    booleanSource?: GitBooleanSource;
    booleanBinaryIntegers?: boolean;
    booleanCapabilities?: GitBooleanCapabilities;
    compoundNegatedOverflow?: boolean;
    depthAtoiBits?: 32 | 64;
    submoduleInitAlias?: boolean;
    emptyPickaxeRejected?: boolean;
    whatchangedOptInRequired?: boolean;
    packRedundantOptInRequired?: boolean;
    firstPassEmpty?: boolean;
  } & FilenameContext,
  guiGrammar?: GuiGrammar,
  guiLaunch?: GuiLaunch,
  filenameProfile?: FilenameProfile,
  ignoreOptionalFilename?: (key: string, value: string) => boolean,
  deferFinalRules?: boolean,
): string[] {
  const selected =
    filenameProfile === undefined && !ignoreOptionalFilename && !deferFinalRules
      ? abi
      : {
          longBits: 64 as const,
          sizeTBits: 64 as const,
          ...abi,
          ...(filenameProfile === undefined ? {} : { filenameProfile }),
          ...(ignoreOptionalFilename ? { ignoreOptionalFilename } : {}),
          ...(deferFinalRules ? { deferFinalRules } : {}),
        };
  // `git archive --help` is rewritten to `git help archive` before archive's own first pass.
  if (command === 'archive' && !isDocumentationDispatch(commandSpecs().archive, args)) {
    const problem = archiveFirstPassProblem(args);
    if (problem) {
      throw new GitArgumentError(`archive: ${problem}`);
    }
  }
  const bareIndex = bareLastArgDefaultIndex(command, args);
  if (bareIndex !== undefined) {
    // Git reaches the bare option only after parsing the words before it, so a problem in those
    // words is reported first; the rules Git checks after parsing come after the option's own.
    buildArguments(
      command,
      args.slice(0, bareIndex),
      inRepository,
      {
        // The widths the main pass would use when none is selected.
        longBits: nativeCLongBits(process.platform, process.arch),
        sizeTBits: nativeSizeTBits(process.arch),
        ...selected,
        deferFinalRules: true,
      },
      guiGrammar,
      guiLaunch,
    );
    const flag = (args[bareIndex] as readonly string[])[0];
    throw new GitArgumentError(
      `${flag}: Git takes the next word as this option's value; spell the value, as in ["${flag}", "HEAD"]`,
    );
  }
  return buildArguments(command, args, inRepository, selected, guiGrammar, guiLaunch);
}

/**
 * The commands whose LASTARG_DEFAULT options are checked. for-each-ref and refs list read theirs
 * the same way; they are deferred with the other lower-frequency commands.
 */
const LAST_WORD_DEFAULT_COMMANDS: ReadonlySet<GitCommandName> = new Set(['branch', 'tag']);

/**
 * How to write an option word that Git accepts on the command line but the tuple form does not:
 * a value attached to the option (`-n5`, `--format=x`), several short options in one word (`-sb`),
 * `-` meant as an operand, or the mode word of a scope registered under its own name.
 */
function unknownOptionHint(
  command: string,
  flag: string,
  options: Readonly<Record<string, OptionSpec>>,
): string {
  const known = (name: string): boolean => Object.hasOwn(options, name);
  if (Object.hasOwn(commandSpecs(), `${command} ${flag}`)) {
    return ` (run it as the command ${JSON.stringify(`${command} ${flag}`)})`;
  }
  if (flag === '-') {
    return ' (pass "-" as an operand: { operand: "-" })';
  }
  if (flag.startsWith('--')) {
    const equal = flag.indexOf('=');
    const name = flag.slice(0, equal);
    if (equal <= 2 || !known(name) || options[name]!.value === 'flag') {
      return '';
    }
    const attached = flag.slice(equal + 1);
    if (options[name]!.value === 'boolean') {
      // The tuple takes a boolean, so only true and false have a spelling.
      return attached === 'true' || attached === 'false'
        ? ` (give the value in its own element: ["${name}", ${attached}])`
        : '';
    }
    return ` (give the value in its own element: ["${name}", ${JSON.stringify(attached)}])`;
  }
  if (!/^-[^-\d]./.test(flag)) {
    return '';
  }
  // Git reads the letters as short options until one takes a value, which is the rest of the word
  // (or the next word, written here as <value>).
  const tuples: string[] = [];
  for (let index = 1; index < flag.length; index++) {
    const name = `-${flag[index]}`;
    if (!known(name)) {
      return '';
    }
    // A boolean option written alone in a word is on, and takes no value from the rest of it.
    if (options[name]!.value === 'flag' || options[name]!.value === 'boolean') {
      tuples.push(`["${name}"]`);
      continue;
    }
    const rest = flag.slice(index + 1);
    if (rest !== '') {
      tuples.push(`["${name}", ${JSON.stringify(rest)}]`);
    } else {
      // A trailing letter with an optional value takes none; one with a required value takes the
      // next word.
      tuples.push(
        options[name]!.value.startsWith('optional-') ? `["${name}"]` : `["${name}", "<value>"]`,
      );
    }
    break;
  }
  return ` (write it as ${tuples.join(', ')})`;
}

/**
 * A PARSE_OPT_LASTARG_DEFAULT option (branch or tag --contains, --merged, ...) takes the next word as
 * its value whenever one follows, even an option word or "--"; only as the last word does it
 * use its default. A bare tuple followed by another token would therefore not mean what the
 * tokens say, so it is refused; spell the value, as in ['--contains', 'HEAD']. Help reached
 * before it exits first. Returns the index of the first such tuple, or undefined.
 */
function bareLastArgDefaultIndex(
  command: GitCommandName,
  args: readonly unknown[],
): number | undefined {
  if (!LAST_WORD_DEFAULT_COMMANDS.has(command)) {
    return undefined;
  }
  const spec: CommandSpec = commandSpecs()[command];
  for (const [index, arg] of args.entries()) {
    if (!Array.isArray(arg) || typeof arg[0] !== 'string') {
      continue;
    }
    const flag = arg[0];
    // After --end-of-options the option is an operand, refused by the main pass.
    if (flag === '--' || flag === '--end-of-options' || spec.parserExit?.flags.includes(flag)) {
      return undefined;
    }
    if (
      // [flag, undefined] is emitted as the bare flag too.
      (arg.length === 1 || arg[1] === undefined) &&
      index < args.length - 1 &&
      Object.hasOwn(spec.options, flag) &&
      spec.options[flag]?.lastArgDefault === true &&
      spec.options[flag]?.value.startsWith('optional-') === true
    ) {
      return index;
    }
  }
  return undefined;
}

/** Serialize shape or validate only the callbacks reached by one parser pass. */
function buildArguments(
  command: GitCommandName,
  args: readonly unknown[],
  inRepository?: boolean,
  abi?: {
    longBits: 32 | 64;
    sizeTBits: 32 | 64;
    binaryIntegers?: boolean;
    integerProfile?: GitIntegerProfile;
    negativeMagnitudes?: boolean;
    decimalCallbacks?: GitDecimalCallbacks;
    unsignedChar?: boolean;
    combineEmptyComponents?: boolean;
    conflictStyle?: 'immediate' | 'deferred';
    repackMaxPackSize?: 'immediate' | 'deferred';
    readTreeExclude?: 'legacy' | 'modern';
    lsTreeModes?: 'bits' | 'cmdmode';
    booleanSource?: GitBooleanSource;
    booleanBinaryIntegers?: boolean;
    booleanCapabilities?: GitBooleanCapabilities;
    compoundNegatedOverflow?: boolean;
    depthAtoiBits?: 32 | 64;
    submoduleInitAlias?: boolean;
    emptyPickaxeRejected?: boolean;
    whatchangedOptInRequired?: boolean;
    packRedundantOptInRequired?: boolean;
    firstPassEmpty?: boolean;
  } & FilenameContext,
  guiGrammar?: GuiGrammar,
  guiLaunch?: GuiLaunch,
  evaluationMode: 'full' | 'shape' | 'first-pass' | 'pipeline' = 'full',
  replay?: {
    firstCount: number;
    options: Readonly<Record<string, OptionSpec>>;
    original: readonly unknown[];
    operandsOnly?: boolean;
    operandBoundary?: boolean;
    parserExited?: true;
    partitionState?: Readonly<Record<string, readonly string[]>>;
  },
  specOverride?: CommandSpec,
  shapeOptions?: Readonly<Record<string, readonly OptionSpec[]>>,
  operandIndexes?: number[],
  guard = false,
): string[] {
  let spec: CommandSpec | undefined =
    specOverride ?? (Object.hasOwn(commandSpecs(), command) ? commandSpecs()[command] : undefined);
  if (!spec) {
    throw new GitArgumentError(`Unknown Git command: ${command}`);
  }
  validateArgvStrings(args);
  refuseCobraSubcommandWords(command, args);
  const documentationDispatch = isDocumentationDispatch(spec, args);
  const documentationLocals: readonly CommandSpec[] = documentationDispatch
    ? [
        spec,
        ...Object.values(spec.dispatch ?? {}).map((name) => commandSpecs()[name as GitCommandName]),
      ]
    : [];
  if (documentationDispatch) {
    // Switch grammars before local dispatch, GUI parsing, or callback/profile selection.
    // Native help modes and installation availability stay with the selected Git.
    spec = {
      argv: spec.argv,
      options: documentationOptions(),
      rules: [],
      separator: true,
      source: 'git.c:handle_builtin; builtin/help.c',
      parserExit: {
        flags: ['--help'],
        origin: 'git',
        source: 'git.c:handle_builtin',
        reason: 'First-word --help delegates the full tail to the native documentation parser.',
      },
    };
  }
  if (spec.guiScript) {
    const rootOptions = Object.assign(
      {},
      ...Object.values(commandSpecs())
        .filter((s) => 'guiScript' in s)
        .map((s) => s.options),
    );
    const argv = guiArguments(spec, args, rootOptions);
    validateGuiArguments(argv, guiGrammar, guiLaunch);
    return argv;
  }
  if (
    !(documentationDispatch || specOverride) &&
    (command === 'svn' || command.startsWith('svn '))
  ) {
    const root: CommandSpec = commandSpecs().svn;
    const options: Record<string, OptionSpec> = {};
    const alternatives: Record<string, OptionSpec[]> = {};
    for (const [name, child] of Object.entries(commandSpecs())) {
      if (name === 'svn' || name.startsWith('svn ')) {
        for (const [flag, option] of Object.entries(child.options)) {
          const { before: _before, ...local } = option;
          options[flag] = local;
          alternatives[flag] ??= [];
          alternatives[flag].push(local);
        }
      }
    }
    // The source global declarations override local aliases (notably -i).
    for (const [flag, option] of Object.entries(root.options)) {
      const { before: _before, ...local } = option;
      options[flag] = local;
      alternatives[flag] = [local];
    }
    const original = buildArguments(
      command,
      args,
      inRepository,
      abi,
      guiGrammar,
      guiLaunch,
      'shape',
      undefined,
      {
        ...spec,
        dispatch: undefined,
        options,
      },
      alternatives,
      undefined,
      guard,
    );
    if (evaluationMode === 'shape') {
      return original;
    }
    const selected = svnDispatch(original.slice(1), root.dispatch!);
    if (selected.kind === 'help') {
      return original;
    }
    if (selected.kind === 'command') {
      const child = commandSpecs()[selected.command as GitCommandName];
      const tokens = svnParserTokens(selected.remaining, child.options);
      if (tokens !== undefined) {
        buildArguments(
          selected.command as GitCommandName,
          tokens,
          inRepository,
          abi,
          guiGrammar,
          guiLaunch,
          evaluationMode,
          undefined,
          child,
        );
        return original;
      }
    }
  }
  // Words that reach the pipeline pass came after the native first pass, which selects a
  // subcommand only from its first word: one after a consumed -- is never dispatched.
  const dispatched =
    spec.parserExit?.mandatorySubcommand || evaluationMode === 'pipeline'
      ? undefined
      : dispatchArguments(spec, args);
  if (dispatched) {
    return buildArguments(
      dispatched.command,
      dispatched.args,
      inRepository,
      abi,
      guiGrammar,
      guiLaunch,
      evaluationMode,
      replay,
      undefined,
      undefined,
      undefined,
      guard,
    );
  }
  // A guarded shape serialization repeats only the provenance decisions of a full evaluation.
  if ((evaluationMode === 'full' || guard) && spec.parserExit?.firstPassOptions) {
    const serializedOperands: number[] = [];
    const serialized = buildArguments(
      command,
      args,
      inRepository,
      abi,
      guiGrammar,
      guiLaunch,
      'shape',
      undefined,
      undefined,
      undefined,
      serializedOperands,
    );
    // The native passes below see flattened words; keep each operand object's provenance so
    // an executing command never receives one as an option or boundary marker.
    // Parent options placed before a subcommand word (remote -v show) belong to the parent
    // parser, so the subcommand's pass starts after the last command word.
    const last =
      spec.argv.length > 1 ? serialized.indexOf(spec.argv.at(-1)!, spec.argv.length - 1) : -1;
    const start = last < 0 ? spec.argv.length : last + 1;
    const literal = serialized.slice(start).map(() => false);
    for (const index of serializedOperands) {
      const word = serialized[index]!;
      if (index >= start && word.startsWith('-') && word !== '-') {
        literal[index - start] = true;
      }
    }
    const rejectLiteralOption = (): never => {
      throw new GitArgumentError(
        'Use an explicit ["--"] separator before an operand starting with a dash',
      );
    };
    const firstPass = () =>
      initialParserPass(
        spec,
        serialized.slice(start),
        abi?.firstPassEmpty ?? true,
        spec.parserExit,
        abi?.stopBeforeFilename === undefined
          ? undefined
          : (() => {
              let reached = 0;
              return (token: readonly string[]) => {
                const option = spec.options[token[0]!];
                return (
                  option?.emptyIsUnset === true &&
                  typeof token[1] === 'string' &&
                  token[1].startsWith(':(optional)') &&
                  reached++ === abi.stopBeforeFilename
                );
              };
            })(),
        literal,
      );
    let pass: ReturnType<typeof initialParserPass>;
    try {
      pass = firstPass();
    } catch (error) {
      // A first-pass usage error is a native exit before any later word is parsed.
      if (guard && error instanceof GitArgumentError) {
        return serialized;
      }
      throw error;
    }
    const initialTokens = initialParserInputs(spec, args, pass.tokens);
    if (pass.exited && guard) {
      return serialized;
    }
    if (pass.exited) {
      buildArguments(
        command,
        initialTokens,
        inRepository,
        abi,
        guiGrammar,
        guiLaunch,
        'first-pass',
      );
      return serialized;
    }
    const remainingLiteral = pass.remainingLiteral ?? [];
    if (pass.subcommand !== undefined) {
      if (pass.literalOption || pass.literalUnknown) {
        rejectLiteralOption();
      }
      if (!guard) {
        buildArguments(
          command,
          initialTokens,
          inRepository,
          abi,
          guiGrammar,
          guiLaunch,
          'first-pass',
        );
      }
      buildArguments(
        spec.dispatch![pass.subcommand] as GitCommandName,
        pass.remaining.map((operand, index) => {
          const word = { operand };
          if (remainingLiteral[index] !== true) {
            retainedWords.add(word);
          }
          return word;
        }),
        inRepository,
        abi,
        guiGrammar,
        guiLaunch,
        guard ? 'shape' : 'full',
        undefined,
        undefined,
        undefined,
        undefined,
        guard,
      );
      return serialized;
    }
    if (pass.delegated && spec.parserExit.mandatorySubcommand) {
      return serialized;
    }
    if (!pass.delegated) {
      if (spec.conditionalCommand) {
        // The child command parses every retained word again, after the dropped marker. A typed
        // --end-of-options is retained for the child, whose revision parser consumes it and
        // reads every later word but "--" as a revision. A word that is the separate value of an
        // option before it (--default --end-of-options) is that value, not the marker.
        let marker = -1;
        for (let index = 0; index < pass.remaining.length; index++) {
          const word = pass.remaining[index]!;
          if (remainingLiteral[index] === true) {
            continue;
          }
          if (word === '--end-of-options') {
            marker = index;
            break;
          }
          const option = Object.hasOwn(spec.options, word) ? spec.options[word] : undefined;
          if (option && option.value !== 'flag' && !option.value.startsWith('optional-')) {
            index++;
          }
        }
        if (
          pass.literalOption ||
          remainingLiteral.some(
            (isLiteral, index) =>
              isLiteral && (marker < 0 || index < marker || pass.remaining[index] === '--'),
          )
        ) {
          rejectLiteralOption();
        }
        // A missing ref returns success before the child parses any values.
        // Ref existence is unknown here; native Git evaluates its own gate
        // without an additional, potentially stale preflight in this builder.
        return serialized;
      }
      const partition = partitionRemainingArguments(spec, pass.remaining);
      const prefix = spec.parserExit.remainingPartition?.optionPrefix;
      const partitionLiteral =
        prefix === undefined
          ? remainingLiteral
          : remainingLiteral.filter((_, index) => pass.remaining[index]!.startsWith(prefix));
      const operandsOnly = spec.parserExit.remainingOperands !== undefined;
      const operandBoundary =
        spec.parserExit.remainingOperands === 'drop-leading-dashdash' &&
        partition.words[0] === '--';
      const words = operandBoundary ? partition.words.slice(1) : partition.words;
      const wordsLiteral = operandBoundary ? partitionLiteral.slice(1) : partitionLiteral;
      const separatorIndex = spec.parserExit.remainingSeparator ? words.indexOf('--') : -1;
      const recognizedSeparator =
        separatorIndex >= 0 &&
        (spec.parserExit.remainingSeparator?.maxIndex === undefined ||
          separatorIndex <= spec.parserExit.remainingSeparator.maxIndex);
      // A typed marker that the pass did not stop at was read as something else: the value of a
      // LASTARG_DEFAULT option (branch --contains takes the next word) or a word after "--".
      if (
        spec.parserExit.keepEndOfOptions === false &&
        Object.hasOwn(spec.options, '--end-of-options') &&
        !pass.consumedEndOfOptions &&
        args.some((arg) => Array.isArray(arg) && arg.length === 1 && arg[0] === '--end-of-options')
      ) {
        throw new GitArgumentError(
          `${command}: Git does not read this --end-of-options as the marker; it is the value of the option before it or follows "--"`,
        );
      }
      if (
        operandsOnly &&
        (pass.literalOption ||
          pass.literalUnknown ||
          (operandBoundary && partitionLiteral[0] === true) ||
          (recognizedSeparator && wordsLiteral[separatorIndex] === true))
      ) {
        rejectLiteralOption();
      }
      // After a consumed --end-of-options the operand phase reads "--" as its boundary only
      // where it looks for one (checkout: the first; reset: index 0 or 1; stash push: the first
      // word). A typed ["--"] anywhere else is an operand word to Git and separates nothing.
      if (operandsOnly && pass.consumedEndOfOptions) {
        for (const [index, word] of words.entries()) {
          if (
            word === '--' &&
            wordsLiteral[index] !== true &&
            !(recognizedSeparator && index === separatorIndex)
          ) {
            throw new GitArgumentError(
              spec.forwardedOperands
                ? `${command}: ${spec.forwardedOperands.reason} [a -- after --end-of-options]`
                : `${command}: Git reads this -- as an operand word, not as a separator; spell a literal word as { operand: '--' }`,
            );
          }
        }
      }
      const revision = operandsOnly ? undefined : revisionParserPass(spec, words, wordsLiteral);
      // A native exit in the retained stream still happens before execution.
      if (revision && !revision.exited && (pass.literalOption || revision.literalOption)) {
        rejectLiteralOption();
      }
      if (guard) {
        return serialized;
      }
      if (revision?.exited && spec.parserExit.remainingPartition && !abi?.deferFinalRules) {
        // The partitioned operands are resolved before the revision parser runs, so a
        // completion exit there does not skip the rules that read only those operands.
        rejectPartitionRules(command, spec, partition.state);
      }
      const remaining = operandsOnly
        ? words.map((operand, index) =>
            recognizedSeparator && index === separatorIndex ? ['--'] : { operand },
          )
        : revision!.tokens;
      buildArguments(
        command,
        [...initialTokens, ...remaining],
        inRepository,
        abi,
        guiGrammar,
        guiLaunch,
        'pipeline',
        {
          firstCount: pass.tokens.length,
          options: spec.parserExit.remainingOptions!,
          original: args,
          operandsOnly,
          operandBoundary,
          parserExited: revision?.exited,
          partitionState: partition.state,
        },
      );
      return serialized;
    }
  }
  const argv = [...spec.argv];
  const operands: string[] = [];
  const operandsBeforeSeparator: string[] = [];
  const pathsAfterSeparator: string[] = [];
  const state: Record<string, unknown> = {
    ...spec.initial,
    ...replay?.partitionState,
    argumentTokens: replay?.original ?? args,
    operands,
    inRepository,
    operandsBeforeSeparator,
    pathsAfterSeparator,
  };
  let readTreeExcludeSeen = false;
  let documentationTailExited = false;
  let usageExited = false;
  let ended = false;
  let literalOperands = false;
  // Words that a callback reads raw from argv (the three-word --cacheinfo form), as operands.
  let rawOperands = 0;
  let typedEndOfOptions = false;
  // The revision parser's own marker after the first operand (bundle create)
  let operandEndOfOptions = false;
  const soleFlag =
    args.length === 1 && Array.isArray(args[0]) && args[0].length === 1 ? args[0][0] : undefined;
  const first = args[0];
  const firstWord = Array.isArray(first)
    ? first.length === 1
      ? first[0]
      : undefined
    : first !== null && typeof first === 'object' && 'operand' in first
      ? first.operand
      : undefined;
  const firstWordExited =
    typeof firstWord === 'string' && spec.parserExit?.firstWordExits?.includes(firstWord) === true;
  let parserExited =
    evaluationMode === 'shape' ||
    firstWordExited ||
    (evaluationMode === 'full' &&
      !spec.parserExit?.firstPassOptions &&
      typeof soleFlag === 'string' &&
      spec.parserExit?.singleWordExits?.includes(soleFlag) === true);
  // A guarded shape pass tracks the exits, boundaries and literal tails of a full evaluation
  // while still serializing without semantic checks.
  let guardExited =
    firstWordExited ||
    (!spec.parserExit?.firstPassOptions &&
      typeof soleFlag === 'string' &&
      spec.parserExit?.singleWordExits?.includes(soleFlag) === true);
  let guardEnded = false;
  let guardLiteral = false;
  // Any pass: a help exit before a forwarded operand keeps the child parser unreachable.
  let helpExited = false;
  const prefixCounts = new Map<number, number>();
  const modes = new Map<string, unknown>();
  for (const [index, arg] of args.entries()) {
    if (documentationDispatch && index > 0) {
      const word =
        Array.isArray(arg) && arg.length === 1
          ? arg[0]
          : arg !== null && typeof arg === 'object' && 'operand' in arg
            ? arg.operand
            : undefined;
      if (word === '-h' || word === '--help' || word === '--help-all' || word === '--') {
        documentationTailExited = true;
      }
    }
    if (replay?.operandsOnly && index >= replay.firstCount) {
      literalOperands = true;
      if (replay.operandBoundary) {
        ended = true;
        state.hasSeparator = true;
      }
    }
    if (!Array.isArray(arg)) {
      const operand =
        arg !== null && typeof arg === 'object' && 'operand' in arg ? arg.operand : undefined;
      if (
        typeof operand !== 'string' ||
        operand.includes(ARGV_STRING_CONSTRAINT.forbiddenCharacter)
      ) {
        throw new GitArgumentError(strictArgumentMessage(arg));
      }
      if (
        rawOperands === 0 &&
        (guard
          ? !(guardExited || guardEnded || guardLiteral)
          : !(parserExited || ended || literalOperands)) &&
        spec.optionParsing !== 'none' &&
        !(spec.optionParsing === 'stop-at-operand' && operands.length > 0) &&
        operand.startsWith('-') &&
        operand !== '-'
      ) {
        throw new GitArgumentError(
          'Use an explicit ["--"] separator before an operand starting with a dash',
        );
      }
      // Shape passes skip semantic checks but must still refuse a forwarded option word: only a
      // help exit that precedes the operand makes the forwarded child parser unreachable.
      if (
        spec.forwardedOperands &&
        operands.length >= (spec.forwardedOperands.firstForwarded ?? 0) &&
        !(helpExited || (evaluationMode === 'shape' ? guard && guardExited : parserExited)) &&
        state.help !== true &&
        operand.startsWith('-') &&
        operand !== '-'
      ) {
        throw new GitArgumentError(
          `${command}: ${spec.forwardedOperands.reason} [forwarded operand ${JSON.stringify(operand)}]`,
        );
      }
      // Git drops a leading -- and parses the next words as options up to the first operand.
      if (
        spec.leadingSeparatorOperand &&
        ended &&
        operands.length === 0 &&
        Array.isArray(args[0]) &&
        args[0].length === 1 &&
        args[0][0] === '--' &&
        !(helpExited || (evaluationMode === 'shape' ? guard && guardExited : parserExited)) &&
        state.help !== true &&
        operand.startsWith('-') &&
        operand !== '-'
      ) {
        throw new GitArgumentError(
          `${command}: ${spec.leadingSeparatorOperand.reason} [operand ${JSON.stringify(operand)} after a leading --]`,
        );
      }
      if (
        operand === '--' &&
        typedEndOfOptions &&
        !ended &&
        !parserExited &&
        !helpExited &&
        spec.options['--end-of-options']?.laterDashDash === 'separator' &&
        // bundle create reads its file before the revision parser, so a first -- is the file.
        !(spec.options['--end-of-options'].afterOperand === true && operands.length === 0)
      ) {
        throw new GitArgumentError(
          `${command}: Git reads a -- word after --end-of-options as its separator; spell it ["--"]`,
        );
      }
      if (!retainedWords.has(arg as object)) {
        operandIndexes?.push(argv.length);
      }
      if (!ended && operand === '-') {
        // setup_revisions reads a lone "-" as an option word, so it ends the words before it too.
        markOptionWord(spec, state, operandsBeforeSeparator);
      }
      argv.push(operand);
      operands.push(operand);
      (ended ? pathsAfterSeparator : operandsBeforeSeparator).push(operand);
      rawOperands = Math.max(0, rawOperands - 1);
      continue;
    }
    // The raw words of a three-word --cacheinfo are operands only; an option word ends them.
    rawOperands = 0;
    if (
      arg[0] === '--' &&
      arg.length === 1 &&
      typedEndOfOptions &&
      !parserExited &&
      !helpExited &&
      spec.options['--end-of-options']?.laterDashDash === 'operand'
    ) {
      throw new GitArgumentError(
        `${command}: Git reads this -- after --end-of-options as an operand word, not as a separator; spell a literal word as { operand: '--' }`,
      );
    }
    if (
      arg[0] === '--end-of-options' &&
      arg.length === 1 &&
      spec.options['--end-of-options']?.afterOperand === true &&
      operands.length > 0 &&
      !ended &&
      !operandEndOfOptions &&
      !(helpExited || (evaluationMode === 'shape' ? guard && guardExited : parserExited))
    ) {
      // bundle create hands the words after its file to setup_revisions, which stops at one more
      // marker of its own; the later words are revisions, and the first ["--"] still separates.
      operandEndOfOptions = true;
      typedEndOfOptions = true;
      literalOperands = true;
      if (guard && !guardExited) {
        guardLiteral = true;
      }
      argv.push('--end-of-options');
      continue;
    }
    if (
      !(
        parserExited ||
        (replay && index >= replay.firstCount && arg[0] === '--' && arg.length === 1) ||
        // setup_revisions still takes the first "--" after --end-of-options as the separator.
        (arg[0] === '--' &&
          arg.length === 1 &&
          !ended &&
          Object.hasOwn(spec.options, '--end-of-options') &&
          spec.options['--end-of-options']!.laterDashDash !== 'operand')
      ) &&
      (literalOperands || (spec.optionParsing === 'stop-at-operand' && operands.length > 0))
    ) {
      throw new GitArgumentError(
        `${command}: options must precede the first operand; use an operand object for literal words`,
      );
    }
    if (arg[0] === '--' && arg.length === 1) {
      if (!parserExited && (!spec.separator || ended)) {
        throw new GitArgumentError(`${command}: unexpected end-of-options marker`);
      }
      if (spec.separator) {
        guardEnded = true;
      }
      ended = true;
      state.hasSeparator = true;
      argv.push('--');
      continue;
    }
    if (!parserExited && ended) {
      throw new GitArgumentError(`${command}: options cannot follow the end-of-options marker`);
    }
    const flag = arg[0];
    if (typeof flag !== 'string') {
      throw new GitArgumentError(`${command}: option names must be strings`);
    }
    // Every parser stops reading options at --end-of-options, so a later option token would reach
    // Git as an operand word (a revision for setup_revisions) instead of the option it names.
    if (!(replay && index >= replay.firstCount)) {
      if (typedEndOfOptions && !helpExited) {
        throw new GitArgumentError(
          `${command}: options cannot follow --end-of-options; Git reads ${flag} as an operand word there`,
        );
      }
      if (flag === '--end-of-options') {
        typedEndOfOptions = true;
      }
    }
    if (!ended) {
      markOptionWord(spec, state, operandsBeforeSeparator);
    }
    const activeOptions =
      evaluationMode === 'shape' && spec.parserExit?.argumentOptions
        ? spec.parserExit.argumentOptions
        : replay && index >= replay.firstCount
          ? replay.options
          : spec.options;
    const numeric =
      !Object.hasOwn(activeOptions, flag) &&
      spec.numericOption &&
      /^-\d+$/.exec(flag)?.[0] === flag;
    let option: OptionSpec | undefined = usageExited
      ? ignoredUsageOption(spec, flag, arg)
      : documentationDispatch && documentationTailExited
        ? ignoredDocumentationOption(documentationLocals, flag, arg)
        : Object.hasOwn(activeOptions, flag)
          ? ((evaluationMode === 'shape' && shapeOptions && Object.hasOwn(shapeOptions, flag)
              ? svnShapeOption(shapeOptions[flag]!, arg)
              : undefined) ?? activeOptions[flag])
          : numeric
            ? {
                ...spec.numericOption!,
                value: 'flag',
                set:
                  typeof spec.numericOption!.parser === 'object'
                    ? flag.slice(1)
                    : Number(flag.slice(1)),
              }
            : undefined;
    if (!option && helpExited && !documentationDispatch) {
      option = helpTailOption(flag, arg);
    }
    if (!option) {
      throw new GitArgumentError(
        `${command}: unknown option ${flag === '' ? '"" (an empty word)' : flag}${unknownOptionHint(command, flag, activeOptions)}`,
      );
    }
    if (
      evaluationMode !== 'shape' &&
      !parserExited &&
      option.nativeCapability === 'submodule-init-alias' &&
      abi?.submoduleInitAlias !== true
    ) {
      throw new GitArgumentError(`${command}: ${flag} is unavailable in the selected helper`);
    }
    if (
      !parserExited &&
      option.nativeReadTreeExclude &&
      abi?.readTreeExclude === 'legacy' &&
      commandUsesReadTreeExclude(command, args)
    ) {
      if (readTreeExcludeSeen) {
        throw new GitArgumentError('--exclude-per-directory: repeated legacy callback');
      }
      readTreeExcludeSeen = true;
      option = { ...option, checks: undefined, allowed: undefined };
    }
    if (!parserExited && abi?.lsTreeModes === 'bits' && commandUsesLsTreeModes(command, args)) {
      if (option.nativeLsTreeModern) {
        throw new GitArgumentError(`${flag}: unavailable in the selected legacy ls-tree parser`);
      }
      if (option.nativeLsTreeMode) {
        option = { ...option, modeGroup: undefined };
      }
    }
    // git.c transfers a first-word --help to git-help before the local parser.
    // Later help spellings belong to that dispatcher, whose usage exit varies
    // with the selected Git; preserve its result instead of imposing local position rules.
    const documentationHelp =
      option.key === 'help' &&
      spec.argv.length === 1 &&
      Array.isArray(args[0]) &&
      args[0].length === 1 &&
      args[0][0] === '--help';
    if (option.firstOnly && index !== 0 && !documentationHelp && !firstWordExited) {
      throw new GitArgumentError(`${command}: ${flag} must be the first argument`);
    }
    if (arg.length > 2) {
      throw new GitArgumentError(`${command}: ${flag} accepts at most one value`);
    }
    const supplied = arg.length === 2 && arg[1] !== undefined;
    const rawValue = option.clear ? undefined : supplied ? arg[1] : (option.set ?? true);
    if (
      typeof rawValue === 'string' &&
      rawValue.includes(ARGV_STRING_CONSTRAINT.forbiddenCharacter)
    ) {
      throw new GitArgumentError(`${flag}: NUL is not a valid CLI argument`);
    }
    if (
      !parserExited &&
      option.nativeEnumCallback === 'conflict-style' &&
      Array.isArray(args[0]) &&
      args[0].length === 1 &&
      spec.parserExit?.exceptFirst?.includes(args[0][0])
    ) {
      throw new GitArgumentError(`${flag}: not an option of Git's help dispatcher`);
    }
    const deferredInteger =
      option.nativeIntegerTiming === 'repack-max-pack-size' &&
      abi?.repackMaxPackSize === 'deferred' &&
      commandUsesRepackMaxPackSize(command, args);
    const integerParser = typeof option.parser === 'object';
    if (integerParser && supplied && !['string', 'number', 'bigint'].includes(typeof rawValue)) {
      throw new GitArgumentError(`${flag}: expected a number, bigint or numeric string`);
    }
    const integer =
      integerParser && !parserExited && !deferredInteger
        ? parseGitScalar(
            option.parser!,
            rawValue,
            state[option.key],
            abi?.longBits,
            abi?.sizeTBits,
            abi?.binaryIntegers,
            abi?.integerProfile,
            abi?.negativeMagnitudes,
            abi?.decimalCallbacks,
            abi?.unsignedChar,
            abi?.booleanSource,
            abi?.booleanBinaryIntegers,
            abi?.booleanCapabilities,
            abi?.compoundNegatedOverflow,
            abi?.depthAtoiBits,
            abi?.combineEmptyComponents,
          )
        : undefined;
    if (integer && !integer.valid) {
      throw new GitArgumentError(`${flag}: invalid integer value ${String(rawValue)}`);
    }
    const value = integer ? integer.value : rawValue;
    if (!parserExited && option.checks) {
      const inputState = { ...state };
      inputState.$value = value;
      inputState.$remaining = args.slice(index + 1);
      // The value followed by the later words, for callbacks that read argv past their value.
      inputState.$tail = [value, ...args.slice(index + 1)];
      const errors = violations(option.checks, inputState, abi);
      if (errors.length > 0) {
        throw new GitArgumentError(
          `${flag}: ${errors.map((rule) => `[${rule.id}] ${rule.reason}`).join('; ')}`,
        );
      }
    }
    if (
      !parserExited &&
      (supplied || numeric) &&
      !(option.nativeEnumCallback === 'conflict-style' && abi?.conflictStyle === 'deferred') &&
      option.allowed &&
      !option.allowed.includes(
        (option.caseInsensitive && typeof value === 'string' ? asciiLower(value) : value) as
          | string
          | number
          | boolean,
      )
    ) {
      throw new GitArgumentError(`${flag}: unsupported option value ${String(value)}`);
    }
    if (!parserExited && option.modeGroup) {
      const mode =
        value === false || value === undefined
          ? false
          : option.modeFromValue
            ? value
            : (option.modeValue ?? option.key);
      if (modes.has(option.modeGroup) && modes.get(option.modeGroup) !== mode) {
        throw new GitArgumentError(`${flag}: incompatible command mode`);
      }
      if (mode !== false) {
        modes.set(option.modeGroup, mode);
      }
    }
    const start = argv.length;
    if (option.value === 'flag') {
      if (supplied) {
        throw new GitArgumentError(`${flag}: this flag takes no value`);
      }
      argv.push(flag);
    } else if (option.value === 'boolean') {
      if (typeof value !== 'boolean') {
        throw new GitArgumentError(`${flag}: expected a boolean`);
      }
      argv.push(supplied ? `${flag}=${value}` : flag);
    } else {
      const optional = option.value.startsWith('optional-');
      if (!(supplied || optional)) {
        throw new GitArgumentError(
          `${flag}: missing option value; give it in the same tuple, as in ["${flag}", "<value>"]`,
        );
      }
      if (supplied) {
        const interpretedInteger = [
          'python-int',
          'perl-int',
          'perl-int-gnu',
          'fast-import-active-branches',
          'fast-import-depth',
          'fast-import-cat-blob-fd',
        ].includes(typeof option.parser === 'string' ? option.parser : '');
        if (
          option.value.endsWith('integer') &&
          !integerParser &&
          (interpretedInteger
            ? !['number', 'string', 'bigint'].includes(typeof value)
            : parserExited
              ? typeof value !== 'number'
              : !Number.isSafeInteger(value))
        ) {
          throw new GitArgumentError(
            `${flag}: expected ${interpretedInteger ? 'integer text, number or bigint' : parserExited ? 'a number' : 'a safe integer'}`,
          );
        }
        if (option.value.endsWith('string') && typeof value !== 'string') {
          throw new GitArgumentError(`${flag}: expected a string`);
        }
        if (String(value).includes(ARGV_STRING_CONSTRAINT.forbiddenCharacter)) {
          throw new GitArgumentError(`${flag}: NUL is not a valid CLI argument`);
        }
        // Long equals forms preserve empty values; short values are separate tokens.
        if (optional && !flag.startsWith('--') && rawValue === '' && option.emptyValueFlag) {
          argv.push(`${option.emptyValueFlag}=`);
        } else if (option.separateValue) {
          argv.push(flag, String(rawValue));
        } else if (flag.startsWith('--')) {
          argv.push(`${flag}=${rawValue}`);
        } else if (option.attachedValue && !optional && value === '') {
          argv.push(flag, '');
        } else if (optional || option.attachedValue) {
          argv.push(`${flag}${rawValue}`);
        } else {
          argv.push(flag, String(rawValue));
        }
      } else {
        argv.push(flag);
      }
    }
    if (option.before !== undefined) {
      const emitted = argv.splice(start);
      const position = option.before + (prefixCounts.get(option.before) ?? 0);
      argv.splice(position, 0, ...emitted);
      if (operandIndexes) {
        for (const [slot, operandIndex] of operandIndexes.entries()) {
          if (operandIndex >= position) {
            operandIndexes[slot] = operandIndex + emitted.length;
          }
        }
      }
      prefixCounts.set(option.before, (prefixCounts.get(option.before) ?? 0) + emitted.length);
    }
    if (
      !ended &&
      spec.usageExit?.flags.includes(flag) &&
      !(index === 0 && spec.usageExit.exceptFirst?.includes(flag))
    ) {
      usageExited = true;
      parserExited = true;
      guardExited = true;
      helpExited = true;
      continue;
    }
    if (
      !ended &&
      spec.parserExit?.flags.includes(flag) &&
      !(index === 0 && spec.parserExit.exceptFirst?.includes(flag))
    ) {
      helpExited = true;
    }
    if (guard && !guardExited) {
      if (option.consumesRest) {
        guardLiteral = true;
      }
      if (
        spec.parserExit?.flags.includes(flag) &&
        !(index === 0 && spec.parserExit.exceptFirst?.includes(flag))
      ) {
        guardExited = true;
      }
    }
    // The three-word --cacheinfo form reads the next two words raw, so they may start with a dash.
    // Set before the exit check: a shape pass starts exited and reads only the guard state.
    if (
      option.nativeCacheinfo &&
      typeof value === 'string' &&
      !(guard ? guardExited || guardEnded || guardLiteral : parserExited) &&
      // The guard pass runs without the profile, so it needs the three-word form at either width.
      (guard
        ? cacheinfoThreeWords(value, 32) && cacheinfoThreeWords(value, 64)
        : cacheinfoThreeWords(
            value,
            abi?.longBits ?? nativeCLongBits(process.platform, process.arch),
          ))
    ) {
      const rawWords = [args[index + 1], args[index + 2]];
      if (
        rawWords.every((word) => word !== null && typeof word === 'object' && 'operand' in word)
      ) {
        rawOperands = 2;
      } else if (guard) {
        // Git reads the next two words raw (even "-h"); the form check refuses option words there.
        throw new GitArgumentError(`${flag}: the three-word form takes two operands`);
      }
    }
    if (parserExited) {
      continue;
    }
    if (option.rejectedWhenReached) {
      throw new GitArgumentError(`${flag}: ${option.rejectedWhenReached.reason}`);
    }
    if (
      evaluationMode !== 'pipeline' &&
      spec.parserExit?.flags.includes(flag) &&
      !(index === 0 && spec.parserExit.exceptFirst?.includes(flag))
    ) {
      parserExited = true;
      continue;
    }
    const parsed =
      (deferredInteger ? { valid: true, value } : undefined) ??
      integer ??
      (option.parser
        ? parseGitScalar(
            option.parser,
            value,
            state[option.key],
            abi?.longBits,
            abi?.sizeTBits,
            abi?.binaryIntegers,
            abi?.integerProfile,
            abi?.negativeMagnitudes,
            abi?.decimalCallbacks,
            abi?.unsignedChar,
            abi?.booleanSource,
            abi?.booleanBinaryIntegers,
            abi?.booleanCapabilities,
            abi?.compoundNegatedOverflow,
            abi?.depthAtoiBits,
            abi?.combineEmptyComponents,
          )
        : { valid: true, value });
    if (!parsed.valid) {
      if (option.parserErrorKey) {
        state[option.parserErrorKey] = true;
      } else {
        throw new GitArgumentError(`${flag}: invalid ${option.parser} value ${String(value)}`);
      }
    }
    if (option.consumesRest) {
      literalOperands = true;
    }
    if (option.ignore) {
      if (option.emptyIsUnset && abi?.filenameProfile && abi.filenameProfile !== 'optional') {
        state[option.key] = undefined;
      }
      continue;
    }
    if (option.emptyIsUnset && typeof value === 'string') {
      if (value.startsWith(':(optional)') && abi?.stopBeforeFilename !== undefined) {
        // The runner supplies one counter across parser replay passes.
        if (abi.stopBeforeFilename === 0) {
          return argv;
        }
        abi.stopBeforeFilename--;
      }
    }
    if (!parsed.valid && option.parserErrorKey) {
      // Getopt leaves the destination unchanged on an invalid value; its rc remains false.
    } else if (option.toggle) {
      state[option.key] = state[option.key] !== true;
    } else if (option.repeat) {
      const previous = state[option.key];
      state[option.key] =
        value === false || option.clear
          ? []
          : [
              ...(Array.isArray(previous) ? previous : []),
              ...(option.skipEmpty && value === ''
                ? []
                : [option.parser === 'python-int' ? parsed.value : value]),
            ];
    } else if (
      option.emptyIsUnset &&
      abi?.filenameProfile === 'optional' &&
      typeof value === 'string' &&
      value.startsWith(':(optional)') &&
      abi.ignoreOptionalFilename?.(option.key, value)
    ) {
      // A missing optional file retains the prior pointer, including an earlier assignment.
    } else {
      state[option.key] =
        option.emptyIsUnset && value === '' && abi?.filenameProfile !== 'legacy'
          ? undefined
          : option.caseInsensitive && !option.preserveCase && typeof parsed.value === 'string'
            ? asciiLower(parsed.value)
            : parsed.value;
    }
    for (const effect of option.nativeEnumCallback === 'conflict-style' &&
    abi?.conflictStyle === 'deferred'
      ? []
      : (option.effects ?? [])) {
      const previous = state[effect.key];
      if (
        !effect.when ||
        ('all' in effect.when
          ? effect.when.all.every((predicate) => matches(predicate, state))
          : 'equals' in effect.when
            ? previous === effect.when.equals
            : previous !== effect.when.notEquals)
      ) {
        state[effect.key] = effect.set;
      }
    }
  }
  if (replay?.operandBoundary) {
    state.hasSeparator = true;
  }
  state.operand0 = operands[0];
  state.operand1 = operands[1];
  state.operandLast = operands[operands.length - 1];
  const firstPassRules = spec.parserExit?.firstPassRules;
  if (replay?.parserExited && firstPassRules && !abi?.deferFinalRules && state.help !== true) {
    // Checks that Git runs between the option pass and the revision parser still refuse when
    // the retained words end in a completion exit of that parser.
    const errors = violations(
      spec.rules.filter((rule) => firstPassRules.includes(rule.id)),
      state,
      abi,
    );
    if (errors.length > 0) {
      throw new GitArgumentError(
        `${command}: ${errors.map((rule) => `[${rule.id}] ${rule.reason}`).join('; ')}`,
      );
    }
  }
  if (!(abi?.deferFinalRules || parserExited || replay?.parserExited) && state.help !== true) {
    if (abi?.conflictStyle === 'deferred') {
      if (state.conflict !== undefined) {
        state.merge = true;
      }
      for (const option of Object.values(spec.options)) {
        if (
          option.nativeEnumCallback === 'conflict-style' &&
          state[option.key] !== undefined &&
          !option.allowed?.includes(state[option.key] as string)
        ) {
          throw new GitArgumentError(
            `--conflict: unsupported final option value ${String(state[option.key])}`,
          );
        }
      }
    }
    if (abi?.submoduleInitAlias && spec.argv.join(' ') === 'submodule update') {
      state['short-init'] = false;
    }
    const errors = violations(spec.rules, state, abi);
    if (errors.length > 0) {
      throw new GitArgumentError(
        `${command}: ${errors.map((rule) => `[${rule.id}] ${rule.reason}`).join('; ')}`,
      );
    }
    const hiddenProblem = spec.options['--exclude-hidden']
      ? excludeHiddenOrderProblem(state.argumentTokens as readonly unknown[])
      : undefined;
    if (hiddenProblem) {
      throw new GitArgumentError(`${command}: [revision.exclude-hidden-order] ${hiddenProblem}`);
    }
    // git grep compiles its pattern expression after option parsing, unless a zero max count
    // returns first; the runtime checks the expression grammar, the compiler accepts it.
    // With -f the pattern list also holds the file's lines (an empty file adds none), so the
    // expression is left to Git. With -f alone the operands are refused only when both readings
    // of the first operand refuse them; another list item (-e, parentheses, --and, --not) already
    // makes the list nonempty, so the operand is never the pattern. Git sees a separator token
    // as a `--` word among the operands.
    const grepList = command === 'grep' ? grepPatternList(spec, args, operands[0]) : undefined;
    if (command === 'grep') {
      const gitWords =
        state.hasSeparator === true
          ? [...operandsBeforeSeparator, '--', ...pathsAfterSeparator]
          : operands;
      const withoutRevisions =
        matches({ key: 'no-index', test: 'active' }, state) ||
        matches({ key: 'untracked', test: 'active' }, state);
      const typedSeparator =
        state.hasSeparator === true ? operandsBeforeSeparator.length : undefined;
      const problems = (grepList ? [grepList.positional] : [false, true]).map(
        (positional) =>
          grepOperandProblem(grepRevisionWords(gitWords, positional), withoutRevisions) ??
          (typedEndOfOptions && !parserExited && !helpExited
            ? grepSeparatorProblem(gitWords, positional, typedSeparator)
            : undefined),
      );
      const operandProblem = problems.every((found) => found !== undefined)
        ? problems[0]
        : undefined;
      if (operandProblem) {
        throw new GitArgumentError(`grep: [cli.grep.operands] ${operandProblem}`);
      }
      const problem =
        grepList?.expression && state['max-count'] !== 0
          ? grepPatternExpressionProblem(grepList.items)
          : undefined;
      if (problem) {
        throw new GitArgumentError(`grep: [cli.grep.pattern-expression] ${problem}`);
      }
    }
    if (readTreeExcludeSeen && state.u !== true) {
      throw new GitArgumentError('--exclude-per-directory: legacy callback requires -u');
    }
  } else if (!(abi?.deferFinalRules || parserExited || replay?.parserExited)) {
    // Git checks these before it reaches the help word, so a help request does not skip them.
    const early = spec.rules.filter((rule) => rule.beforeHelp === true);
    const errors = early.length > 0 ? violations(early, state, abi) : [];
    if (errors.length > 0) {
      throw new GitArgumentError(
        `${command}: ${errors.map((rule) => `[${rule.id}] ${rule.reason}`).join('; ')}`,
      );
    }
  }
  return argv;
}

/**
 * revision.c:handle_revision_pseudo_opt reads the pseudo-options in order: --exclude-hidden
 * holds until --all, --glob, --branches, --tags or --remotes consumes it, a second one before
 * that dies, and --branches, --tags or --remotes (with or without a pattern) refuse a pending
 * one. Git marks it pending only when the config callback sees an entry; git init and git clone
 * always write some, so a repository with no config entries anywhere is not covered. --stdin can
 * supply --all or --glob lines (Git 2.42 and later), so the scan leaves everything after it to
 * Git. Checked at run time only; the option types do not track the order.
 */
function excludeHiddenOrderProblem(tokens: readonly unknown[]): string | undefined {
  let pending = false;
  for (const token of tokens) {
    if (!Array.isArray(token)) {
      continue;
    }
    const flag = token[0];
    if (flag === '--' || flag === '--end-of-options' || flag === '--stdin') {
      return undefined;
    }
    if (flag === '--exclude-hidden') {
      if (pending) {
        return '--exclude-hidden must not be passed again before --all, --glob, --branches, --tags or --remotes consumes the first one.';
      }
      pending = true;
    } else if (flag === '--branches' || flag === '--tags' || flag === '--remotes') {
      if (pending) {
        return `--exclude-hidden cannot be used with a following ${flag}; Git applies it only to --all and --glob.`;
      }
    } else if (flag === '--all' || flag === '--glob') {
      pending = false;
    }
  }
  return undefined;
}

/** Rules that read only the partitioned operand key, such as stash show's stash_args checks. */
function partitionRules(spec: CommandSpec): CommandSpec['rules'] {
  const key = spec.parserExit?.remainingPartition?.operandKey;
  return spec.rules.filter((rule) => {
    const keys = [
      ...('key' in rule && rule.key !== undefined ? [rule.key] : []),
      ...('keys' in rule && rule.keys !== undefined ? rule.keys : []),
      ...('others' in rule && rule.others !== undefined ? rule.others : []),
      ...(rule.guard ?? []).map((predicate) => predicate.key),
      ...('when' in rule && Array.isArray(rule.when)
        ? rule.when.map((predicate: { key: string }) => predicate.key)
        : []),
    ];
    return keys.length > 0 && keys.every((name) => name === key);
  });
}

function rejectPartitionRules(
  command: GitCommandName,
  spec: CommandSpec,
  partitionState: Readonly<Record<string, readonly string[]>>,
): void {
  const errors = violations(partitionRules(spec), { ...spec.initial, ...partitionState });
  if (errors.length > 0) {
    throw new GitArgumentError(
      `${command}: ${errors.map((rule) => `[${rule.id}] ${rule.reason}`).join('; ')}`,
    );
  }
}

/** Serialize only the representation guards; unknown native parser responses retain this original argv. */
export function commandShapeArguments(
  command: GitCommandName,
  args: readonly unknown[],
  inRepository?: boolean,
): string[] {
  return buildArguments(command, args, inRepository, undefined, undefined, undefined, 'shape');
}

/**
 * Serialize shape for execution by a native parser whose profile is unknown. Semantic checks
 * stay with the selected Git, but an operand object that a full evaluation would refuse as a
 * live option or boundary is refused here too; both first-pass `--empty` arities are checked.
 */
export function commandExecutableShapeArguments(
  command: GitCommandName,
  args: readonly unknown[],
  inRepository?: boolean,
): string[] {
  for (const firstPassEmpty of [true, false]) {
    buildArguments(
      command,
      args,
      inRepository,
      { longBits: 64, sizeTBits: 64, firstPassEmpty },
      undefined,
      undefined,
      'shape',
      undefined,
      undefined,
      undefined,
      undefined,
      true,
    );
  }
  return commandShapeArguments(command, args, inRepository);
}

/** Observe the legacy stash parent's help exit without executing any child semantics. */
export function commandHasLegacyStashHelp(
  command: GitCommandName,
  args: readonly unknown[],
  inRepository?: boolean,
): boolean {
  if (command !== 'stash' && !command.startsWith('stash ')) {
    return false;
  }
  const spec: CommandSpec = commandSpecs()[command];
  const words = commandShapeArguments(command, args, inRepository).slice(1);
  try {
    return initialParserPass(spec, words, true, {
      origin: 'git',
      reason: 'Legacy stash parses help in an empty parent pass before child dispatch.',
      source: 'Git 2.25.1 builtin/stash.c:cmd_stash',
      flags: ['-h', '--help'],
      firstPassOptions: [],
      firstPassLongNames: [],
      keepDashDash: true,
    }).exited;
  } catch (error) {
    // The legacy parent's typo check ("-no-x") is an error exit, not a help exit, and a
    // modern child may accept the same word (stash create keeps it as message text).
    // Leave the decision to the selected child grammar instead of refusing here.
    if (error instanceof GitArgumentError) {
      return false;
    }
    throw error;
  }
}

/** Detect an actually reached modern --empty callback, including a split value that becomes an option. */
export function commandUsesFirstPassEmpty(
  command: GitCommandName,
  args: readonly unknown[],
): boolean {
  const spec: CommandSpec = commandSpecs()[command];
  const dispatched = dispatchArguments(spec, args);
  if (dispatched) {
    return commandUsesFirstPassEmpty(dispatched.command, dispatched.args);
  }
  if (
    !usesCherryPickEmptyProfile(spec) ||
    !spec.parserExit?.firstPassOptions?.includes('--empty')
  ) {
    return false;
  }
  const words = commandShapeArguments(command, args, true).slice(spec.argv.length);
  const modern = initialParserPass(spec, words, true);
  const legacy = initialParserPass(spec, words, false);
  return (modern.exited || legacy.exited) && modern.tokens.some((token) => token[0] === '--empty');
}

/** Stop trait discovery where an audited parser exits; later words are only serialized. */
function interpretedArguments(
  spec: CommandSpec,
  args: readonly unknown[],
  emptyRegistered = true,
): readonly unknown[] {
  if (!spec.parserExit) {
    return args;
  }
  if (spec.parserExit.firstPassOptions) {
    const command = spec.argv.join(' ') as GitCommandName;
    const words = commandShapeArguments(command, args, true);
    const pass = initialParserPass(spec, words.slice(spec.argv.length), emptyRegistered);
    if (spec.conditionalCommand) {
      return pass.tokens;
    }
    if (pass.exited) {
      return pass.tokens;
    }
    if (!pass.delegated) {
      // Terminal operands are never candidates for child option capability probes.
      if (spec.parserExit.remainingOperands !== undefined) {
        return pass.tokens;
      }
      const partition = partitionRemainingArguments(spec, pass.remaining);
      return [...pass.tokens, ...revisionParserPass(spec, partition.words).tokens];
    }
  }
  for (const [index, token] of args.entries()) {
    if (token && typeof token === 'object' && !Array.isArray(token) && 'operand' in token) {
      if (spec.optionParsing === 'stop-at-operand' || spec.optionParsing === 'none') {
        return args;
      }
      continue;
    }
    if (!Array.isArray(token) || typeof token[0] !== 'string') {
      continue;
    }
    const flag = token[0];
    if ((flag === '--' && token.length === 1) || spec.options[flag]?.consumesRest) {
      return args;
    }
    if (
      token.length === 1 &&
      spec.parserExit.flags.includes(flag) &&
      !(index === 0 && spec.parserExit.exceptFirst?.includes(flag))
    ) {
      return args.slice(0, index);
    }
  }
  return args;
}

/** Detect the alias actually forwarded before a boundary or helper help exit. */
export function commandUsesSubmoduleInitAlias(
  command: GitCommandName,
  args: readonly unknown[],
): boolean {
  const spec: CommandSpec = commandSpecs()[command];
  const dispatched = dispatchArguments(spec, args);
  if (dispatched) {
    return commandUsesSubmoduleInitAlias(dispatched.command, dispatched.args);
  }
  if (command !== 'submodule update' && command !== 'submodule--helper update') {
    return false;
  }
  let short = false;
  for (const token of args) {
    if (!Array.isArray(token) || token[0] === '--') {
      break;
    }
    if (token[0] === '-h' || token[0] === '--help') {
      return command === 'submodule update' ? false : short;
    }
    if (token[0] === '-i') {
      short = true;
    }
    if (command === 'submodule update' && token[0] === '--init') {
      short = false;
    }
  }
  return short;
}

/** Detect a final depth conversion without a help exit or a subsequent reset. */
export function commandUsesDepthAtoi(command: GitCommandName, args: readonly unknown[]): boolean {
  const spec: CommandSpec = commandSpecs()[command];
  const dispatched = dispatchArguments(spec, args);
  if (dispatched) {
    return commandUsesDepthAtoi(dispatched.command, dispatched.args);
  }
  if (!spec.rules.some((rule) => rule.kind === 'scalar' && rule.parser === 'depth-initial')) {
    return false;
  }
  let depth = false;
  for (const [index, token] of args.entries()) {
    if (!Array.isArray(token)) {
      continue;
    }
    if (token.length === 1 && token[0] === '--') {
      break;
    }
    if (
      token.length === 1 &&
      spec.parserExit?.flags.includes(token[0]) &&
      !(index === 0 && spec.parserExit.exceptFirst?.includes(token[0]))
    ) {
      return false;
    }
    const option = spec.options[token[0]];
    if (option?.key === 'depth') {
      depth = token[0] !== '--no-depth';
    }
  }
  return depth;
}

/** Whether emitted options need the selected executable's native integer widths. */
export function commandUsesNativeABI(
  command: GitCommandName,
  args: readonly unknown[],
  emptyRegistered = true,
): boolean {
  if (!(Array.isArray(args) && Object.hasOwn(commandSpecs(), command))) {
    return false;
  }
  const spec: CommandSpec = commandSpecs()[command];
  const dispatched = dispatchArguments(spec, args);
  if (dispatched) {
    return commandUsesNativeABI(dispatched.command, dispatched.args, emptyRegistered);
  }
  return interpretedArguments(spec, args, emptyRegistered).some((arg) => {
    if (!Array.isArray(arg) || typeof arg[0] !== 'string') {
      return false;
    }
    const option = Object.hasOwn(spec.options, arg[0])
      ? spec.options[arg[0]]
      : spec.numericOption && /^-\d+$/.exec(arg[0])?.[0] === arg[0]
        ? spec.numericOption
        : undefined;
    const remaining = spec.parserExit?.remainingOptions;
    const parser =
      option?.parser ??
      (remaining && Object.hasOwn(remaining, arg[0]) ? remaining[arg[0]]?.parser : undefined);
    return (
      (typeof parser === 'string' && usesBooleanGrammar(parser)) ||
      option?.nativeEnumCallback === 'conflict-style' ||
      typeof parser === 'object' ||
      parser === 'abbrev' ||
      parser === 'mainline' ||
      parser === 'object-filter' ||
      parser === 'object-filter-auto' ||
      parser === 'unsigned-size' ||
      isCompoundDecimal(parser)
    );
  });
}

/** Whether a filter uses a binary integer whose libc support must be observed. */
export function commandUsesObjectFilterBinary(
  command: GitCommandName,
  args: readonly unknown[],
  emptyRegistered = true,
): boolean {
  const spec: CommandSpec | undefined = Object.hasOwn(commandSpecs(), command)
    ? commandSpecs()[command]
    : undefined;
  if (!(spec && Array.isArray(args))) {
    return false;
  }
  const dispatched = dispatchArguments(spec, args);
  if (dispatched) {
    return commandUsesObjectFilterBinary(dispatched.command, dispatched.args, emptyRegistered);
  }
  return interpretedArguments(spec, args, emptyRegistered).some((arg) => {
    if (!Array.isArray(arg) || typeof arg[0] !== 'string' || typeof arg[1] !== 'string') {
      return false;
    }
    const option = Object.hasOwn(spec.options, arg[0])
      ? spec.options[arg[0]]
      : spec.numericOption && /^-\d+$/.exec(arg[0])?.[0] === arg[0]
        ? spec.numericOption
        : undefined;
    return (
      (typeof option?.parser === 'object' &&
        option.parser.kind === 'integer' &&
        /^[ \t\r\n\v\f]*[+-]?0[bB]/.test(arg[1])) ||
      ((option?.parser === 'object-filter' || option?.parser === 'object-filter-auto') &&
        objectFilterUsesBinary(arg[1])) ||
      ((option?.parser === 'pack-objects-index-version' ||
        option?.parser === 'index-pack-index-version') &&
        /,[ \t\r\n\v\f]*[+-]?0[bB]/.test(arg[1]))
    );
  });
}

/** Whether a schema integer used decimal int assignment in the older parser family. */
export function commandUsesIntegerProfile(
  command: GitCommandName,
  args: readonly unknown[],
  emptyRegistered = true,
): boolean {
  if (!(Array.isArray(args) && Object.hasOwn(commandSpecs(), command))) {
    return false;
  }
  const spec: CommandSpec = commandSpecs()[command];
  const dispatched = dispatchArguments(spec, args);
  if (dispatched) {
    return commandUsesIntegerProfile(dispatched.command, dispatched.args, emptyRegistered);
  }
  return interpretedArguments(spec, args, emptyRegistered).some((arg) => {
    if (!Array.isArray(arg) || typeof arg[0] !== 'string') {
      return false;
    }
    const option = Object.hasOwn(spec.options, arg[0]) ? spec.options[arg[0]] : undefined;
    const parser = option
      ? option.parser
      : spec.numericOption && /^-\d+$/.exec(arg[0])?.[0] === arg[0]
        ? spec.numericOption.parser
        : undefined;
    const profiled = (candidate: unknown) =>
      typeof candidate === 'object' &&
      candidate !== null &&
      (candidate as { kind?: unknown }).kind === 'integer' &&
      (candidate as { bits?: unknown }).bits === 32 &&
      !(candidate as { nativeWidth?: unknown }).nativeWidth;
    // A final scalar rule can parse a forwarded string value with the same native integer parser.
    return (
      profiled(parser) ||
      (option !== undefined &&
        spec.rules.some(
          (rule) => rule.kind === 'scalar' && rule.key === option.key && profiled(rule.parser),
        ))
    );
  });
}

/** Whether unsigned numeric input can depend on the selected strtoumax sign policy. */
export function commandUsesNegativeMagnitude(
  command: GitCommandName,
  args: readonly unknown[],
  emptyRegistered = true,
): boolean {
  if (!(Array.isArray(args) && Object.hasOwn(commandSpecs(), command))) {
    return false;
  }
  const spec: CommandSpec = commandSpecs()[command];
  const dispatched = dispatchArguments(spec, args);
  if (dispatched) {
    return commandUsesNegativeMagnitude(dispatched.command, dispatched.args, emptyRegistered);
  }
  return interpretedArguments(spec, args, emptyRegistered).some((arg) => {
    if (!Array.isArray(arg) || typeof arg[0] !== 'string') {
      return false;
    }
    const parser = Object.hasOwn(spec.options, arg[0])
      ? spec.options[arg[0]]?.parser
      : spec.numericOption && /^-\d+$/.exec(arg[0])?.[0] === arg[0]
        ? spec.numericOption.parser
        : undefined;
    return (
      (typeof parser === 'object' &&
        parser.kind === 'integer' &&
        !parser.signed &&
        /^(?:[ \t\r\n\v\f]*-|[kKmMgG]$)/.test(String(arg[1]))) ||
      ((parser === 'object-filter' || parser === 'object-filter-auto') &&
        typeof arg[1] === 'string' &&
        objectFilterUsesNegativeMagnitude(arg[1]))
    );
  });
}

/** Numeric callback traits used by this emitted tuple, following child dispatch. */
export function commandDecimalCallbacks(
  command: GitCommandName,
  args: readonly unknown[],
  emptyRegistered = true,
): GitDecimalCallback[] {
  const spec: CommandSpec = commandSpecs()[command];
  const dispatched = dispatchArguments(spec, args);
  if (dispatched) {
    return commandDecimalCallbacks(dispatched.command, dispatched.args, emptyRegistered);
  }
  const callbacks = new Set<GitDecimalCallback>();
  for (const arg of interpretedArguments(spec, args, emptyRegistered)) {
    if (!Array.isArray(arg) || typeof arg[0] !== 'string') {
      continue;
    }
    const option = Object.hasOwn(spec.options, arg[0])
      ? spec.options[arg[0]]
      : spec.numericOption && /^-\d+$/.exec(arg[0])?.[0] === arg[0]
        ? spec.numericOption
        : undefined;
    if (
      typeof option?.parser === 'object' &&
      (option.parser.kind === 'decimal' || option.parser.kind === 'timestamp') &&
      option.parser.nativeCallback
    ) {
      callbacks.add(option.parser.nativeCallback);
    }
  }
  return [...callbacks];
}

/** Decimal callback width can be delegated to native validation if build metadata is unavailable. */
export function commandUsesDecimalCallback(
  command: GitCommandName,
  args: readonly unknown[],
  emptyRegistered = true,
): boolean {
  const spec: CommandSpec = commandSpecs()[command];
  const dispatched = dispatchArguments(spec, args);
  if (dispatched) {
    return commandUsesDecimalCallback(dispatched.command, dispatched.args, emptyRegistered);
  }
  return interpretedArguments(spec, args, emptyRegistered).some((arg) => {
    if (!Array.isArray(arg) || typeof arg[0] !== 'string') {
      return false;
    }
    const option = Object.hasOwn(spec.options, arg[0]) ? spec.options[arg[0]] : spec.numericOption;
    return (
      typeof option?.parser === 'object' &&
      (option.parser.kind === 'decimal' || option.parser.kind === 'timestamp')
    );
  });
}

/** Detect C char dependent combined-filter words after dispatcher selection. */
export function commandUsesObjectFilterCharProfile(
  command: GitCommandName,
  args: readonly unknown[],
  emptyRegistered = true,
): boolean {
  const spec: CommandSpec = commandSpecs()[command];
  const dispatched = dispatchArguments(spec, args);
  if (dispatched) {
    return commandUsesObjectFilterCharProfile(dispatched.command, dispatched.args, emptyRegistered);
  }
  return interpretedArguments(spec, args, emptyRegistered).some((arg) => {
    if (!Array.isArray(arg) || typeof arg[0] !== 'string' || typeof arg[1] !== 'string') {
      return false;
    }
    const option = Object.hasOwn(spec.options, arg[0]) ? spec.options[arg[0]] : undefined;
    return (
      (option?.parser === 'object-filter' || option?.parser === 'object-filter-auto') &&
      objectFilterUsesHighBytes(arg[1])
    );
  });
}

/** Detect empty combined-filter components, whose acceptance depends on the selected Git. */
export function commandUsesObjectFilterEmptyComponent(
  command: GitCommandName,
  args: readonly unknown[],
  emptyRegistered = true,
): boolean {
  const spec: CommandSpec = commandSpecs()[command];
  const dispatched = dispatchArguments(spec, args);
  if (dispatched) {
    return commandUsesObjectFilterEmptyComponent(
      dispatched.command,
      dispatched.args,
      emptyRegistered,
    );
  }
  return interpretedArguments(spec, args, emptyRegistered).some((arg) => {
    if (!Array.isArray(arg) || typeof arg[0] !== 'string' || typeof arg[1] !== 'string') {
      return false;
    }
    const option = Object.hasOwn(spec.options, arg[0]) ? spec.options[arg[0]] : undefined;
    return (
      (option?.parser === 'object-filter' || option?.parser === 'object-filter-auto') &&
      objectFilterUsesEmptyComponent(arg[1])
    );
  });
}

/** Compound callbacks use selected C long widths; unknown metadata retains native execution. */
export function commandUsesCompoundDecimal(
  command: GitCommandName,
  args: readonly unknown[],
  emptyRegistered = true,
): boolean {
  const spec: CommandSpec = commandSpecs()[command];
  const dispatched = dispatchArguments(spec, args);
  if (dispatched) {
    return commandUsesCompoundDecimal(dispatched.command, dispatched.args, emptyRegistered);
  }
  return interpretedArguments(spec, args, emptyRegistered).some((arg) => {
    if (!Array.isArray(arg) || typeof arg[0] !== 'string') {
      return false;
    }
    const option = Object.hasOwn(spec.options, arg[0]) ? spec.options[arg[0]] : undefined;
    const remaining = spec.parserExit?.remainingOptions;
    const parser =
      option?.parser ??
      (remaining && Object.hasOwn(remaining, arg[0]) ? remaining[arg[0]]?.parser : undefined);
    return (
      isCompoundDecimal(parser) ||
      (typeof parser === 'object' &&
        parser !== null &&
        parser.kind === 'decimal' &&
        parser.unsignedLong === true)
    );
  });
}

/** Observe reached legacy bit options before help or an end-of-options marker. */
export function commandUsesLsTreeModes(command: GitCommandName, args: readonly unknown[]): boolean {
  if (
    command !== 'ls-tree' ||
    !Array.isArray(args) ||
    isDocumentationDispatch(commandSpecs()[command], args)
  ) {
    return false;
  }
  let reached = false;
  for (const arg of args) {
    if (arg === '--' || (Array.isArray(arg) && arg.length === 1 && arg[0] === '--')) {
      return reached;
    }
    if (!Array.isArray(arg)) {
      continue;
    }
    if (arg.length === 1 && ['-h', '--help', '--help-all'].includes(arg[0])) {
      return reached;
    }
    if (arg.length === 1 && ['-l', '--long', '--name-only', '--name-status'].includes(arg[0])) {
      reached = true;
    }
  }
  return reached;
}

/** Profile an exclude callback reached before help or an end-of-options marker. */
export function commandUsesReadTreeExclude(
  command: GitCommandName,
  args: readonly unknown[],
): boolean {
  if (
    command !== 'read-tree' ||
    !Array.isArray(args) ||
    isDocumentationDispatch(commandSpecs()[command], args)
  ) {
    return false;
  }
  let reached = false;
  for (const arg of args) {
    if (arg === '--' || (Array.isArray(arg) && arg.length === 1 && arg[0] === '--')) {
      return reached;
    }
    if (!Array.isArray(arg)) {
      continue;
    }
    if (arg.length === 1 && ['-h', '--help', '--help-all'].includes(arg[0])) {
      return reached;
    }
    if (arg[0] === '--exclude-per-directory' && arg.length === 2) {
      reached = true;
    }
  }
  return reached;
}

/** Only an actual internal help exit can bypass the older deferred repack value. */
export function commandUsesRepackMaxPackSize(
  command: GitCommandName,
  args: readonly unknown[],
): boolean {
  if (
    command !== 'repack' ||
    !Array.isArray(args) ||
    isDocumentationDispatch(commandSpecs()[command], args)
  ) {
    return false;
  }
  let reached = false;
  for (const arg of args) {
    if (arg === '--' || (Array.isArray(arg) && arg.length === 1 && arg[0] === '--')) {
      return false;
    }
    if (!Array.isArray(arg)) {
      continue;
    }
    if (arg.length === 1 && ['-h', '--help', '--help-all'].includes(arg[0])) {
      return reached;
    }
    if (arg[0] === '--max-pack-size' && arg.length === 2) {
      reached = true;
    }
  }
  return false;
}

/** Whether a conflict-style callback before help needs a selected-executable timing profile. */
export function commandUsesConflictStyle(
  command: GitCommandName,
  args: readonly unknown[],
  emptyRegistered = true,
): boolean {
  const spec: CommandSpec = commandSpecs()[command];
  const dispatched = dispatchArguments(spec, args);
  if (dispatched) {
    return commandUsesConflictStyle(dispatched.command, dispatched.args, emptyRegistered);
  }
  return interpretedArguments(spec, args, emptyRegistered).some(
    (arg) =>
      Array.isArray(arg) &&
      typeof arg[0] === 'string' &&
      Object.hasOwn(spec.options, arg[0]) &&
      spec.options[arg[0]]?.nativeEnumCallback === 'conflict-style',
  );
}

/**
 * cobra (git-lfs) looks for a subcommand among the words of the command line before it parses
 * any flag or prints help. It skips empty words and a lone dash, and it takes the word after a
 * flag it does not know to be boolean, such as -h or --help, as that flag's value even when the
 * word is --. So type-git refuses a subcommand name as any operand, before or after --, and as
 * any option value, for a git-lfs command that has subcommands.
 */
function refuseCobraSubcommandWords(command: GitCommandName, args: readonly unknown[]): void {
  if (!command.startsWith('lfs ')) {
    return;
  }
  const specs = commandSpecs();
  const named = (word: unknown): word is string =>
    typeof word === 'string' && word !== '' && Object.hasOwn(specs, `${command} ${word}`);
  for (const arg of args) {
    const words = Array.isArray(arg)
      ? arg.slice(1)
      : arg !== null && typeof arg === 'object' && 'operand' in arg
        ? [(arg as { operand: unknown }).operand]
        : [];
    const word = words.find(named);
    if (word !== undefined) {
      throw new GitArgumentError(
        `${command}: cobra may run the ${command} ${word} subcommand for the word ${JSON.stringify(word)}; call that command instead`,
      );
    }
  }
}

/** Parsers that read Git's configuration boolean grammar (init --shared falls back to it). */
function usesBooleanGrammar(parser: string): boolean {
  return isBooleanCallback(parser) || parser === 'shared-permission';
}

/** Boolean source traits used before an audited parser exit. */
export function commandUsesBooleanSource(
  command: GitCommandName,
  args: readonly unknown[],
  emptyRegistered = true,
): boolean {
  const spec: CommandSpec = commandSpecs()[command];
  const dispatched = dispatchArguments(spec, args);
  if (dispatched) {
    return commandUsesBooleanSource(dispatched.command, dispatched.args, emptyRegistered);
  }
  return interpretedArguments(spec, args, emptyRegistered).some(
    (arg) =>
      Array.isArray(arg) &&
      typeof arg[0] === 'string' &&
      Object.hasOwn(spec.options, arg[0]) &&
      typeof spec.options[arg[0]]?.parser === 'string' &&
      usesBooleanGrammar(spec.options[arg[0]]!.parser as string),
  );
}
/** Binary-prefix configuration integers depend on the selected libc, separately from filter parsing. */
export function commandUsesBooleanBinary(
  command: GitCommandName,
  args: readonly unknown[],
  emptyRegistered = true,
): boolean {
  const spec: CommandSpec = commandSpecs()[command];
  const dispatched = dispatchArguments(spec, args);
  if (dispatched) {
    return commandUsesBooleanBinary(dispatched.command, dispatched.args, emptyRegistered);
  }
  return interpretedArguments(spec, args, emptyRegistered).some(
    (arg) =>
      Array.isArray(arg) &&
      typeof arg[0] === 'string' &&
      Object.hasOwn(spec.options, arg[0]) &&
      typeof spec.options[arg[0]]?.parser === 'string' &&
      usesBooleanGrammar(spec.options[arg[0]]!.parser as string) &&
      typeof arg[1] === 'string' &&
      /^[ \t\r\n\v\f]*[+-]?0[bB]/.test(arg[1]),
  );
}

/** Only named callback features before an audited exit require availability observation. */
export function commandBooleanFeatures(
  command: GitCommandName,
  args: readonly unknown[],
  emptyRegistered = true,
): (keyof GitBooleanCapabilities)[] {
  const spec: CommandSpec = commandSpecs()[command];
  const dispatched = dispatchArguments(spec, args);
  if (dispatched) {
    return commandBooleanFeatures(dispatched.command, dispatched.args, emptyRegistered);
  }
  const features = new Set<keyof GitBooleanCapabilities>();
  for (const arg of interpretedArguments(spec, args, emptyRegistered)) {
    if (!Array.isArray(arg) || typeof arg[0] !== 'string' || !Object.hasOwn(spec.options, arg[0])) {
      continue;
    }
    const parser = spec.options[arg[0]]?.parser;
    if (parser === 'pull-rebase' && (arg[1] === 'preserve' || arg[1] === 'p')) {
      features.add('preserve');
    }
    if (parser === 'push-recurse' && arg[1] === 'only-is-on-demand') {
      features.add('onlyIsOnDemand');
    }
  }
  return [...features];
}

/** Collect only filename updates reached by the selected native parser passes. */
export function commandFilenameTokens(
  command: GitCommandName,
  args: readonly unknown[],
  firstPassEmpty = true,
): { key: string; value: unknown; ignore: boolean }[] {
  const spec: CommandSpec = commandSpecs()[command];
  const dispatched = dispatchArguments(spec, args);
  if (dispatched) {
    return commandFilenameTokens(dispatched.command, dispatched.args, firstPassEmpty);
  }
  const updates: { key: string; value: unknown; ignore: boolean }[] = [];
  /** Observe each filename token before a later native parse error can preempt it. */
  const collect = (token: readonly unknown[]): false => {
    const flag = token[0];
    const option =
      typeof flag === 'string' && Object.hasOwn(spec.options, flag)
        ? spec.options[flag]
        : undefined;
    if (option?.emptyIsUnset) {
      updates.push({ key: option.key, value: token[1], ignore: option.ignore === true });
    }
    return false;
  };
  if (spec.parserExit?.firstPassOptions) {
    try {
      const words = commandShapeArguments(command, args, true).slice(spec.argv.length);
      initialParserPass(spec, words, firstPassEmpty, spec.parserExit, collect);
    } catch (error) {
      // A reached optional stat may terminate before the later syntax error.
      if (
        !(
          error instanceof GitArgumentError &&
          updates.some(
            (update) => typeof update.value === 'string' && update.value.startsWith(':(optional)'),
          )
        )
      ) {
        throw error;
      }
    }
    return updates;
  }
  for (const token of interpretedArguments(spec, args, firstPassEmpty)) {
    if (Array.isArray(token)) {
      collect(token);
    }
  }
  return updates;
}

/** Observe only empty pickaxe callbacks reached before a native parser exit. */
export function commandUsesEmptyPickaxe(
  command: GitCommandName,
  args: readonly unknown[],
): boolean {
  const spec: CommandSpec = commandSpecs()[command];
  const dispatched = dispatchArguments(spec, args);
  if (dispatched) {
    return commandUsesEmptyPickaxe(dispatched.command, dispatched.args);
  }
  if (command === 'difftool') {
    let toolHelp = false;
    for (const token of args) {
      if (!Array.isArray(token)) {
        continue;
      }
      if (token[0] === '--tool-help') {
        toolHelp = true;
      }
      if (token[0] === '--no-tool-help') {
        toolHelp = false;
      }
    }
    if (toolHelp) {
      return false;
    }
  }
  for (const arg of interpretedArguments(spec, args)) {
    if (!Array.isArray(arg)) {
      continue;
    }
    if (
      arg[1] === '' &&
      (spec.options[arg[0]]?.nativeEmptyPickaxe ||
        spec.rules.some(
          (rule) =>
            rule.nativeEmptyPickaxe &&
            rule.kind === 'required' &&
            rule.required.some(
              (predicate) =>
                predicate.test === 'optionValuesNonempty' && predicate.value === arg[0],
            ),
        ))
    ) {
      return true;
    }
  }
  return false;
}
