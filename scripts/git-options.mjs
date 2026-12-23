import { parseOptionLongForms } from './parse-option-long-forms.mjs';
// Pinned declarations: backfill_ctx.min_batch_size is size_t; the other seven
// bindings are unsigned long (builtin/{gc,multi-pack-index,pack-objects,repack}.c
// and repack.h). Preserve these data-model dimensions across executables.
const integerNativeWidths = new Map([
  ['builtin/backfill.c:min-batch-size', 'size_t'],
  ['builtin/gc.c:max-cruft-size', 'long'],
  ['builtin/multi-pack-index.c:batch-size', 'long'],
  ['builtin/pack-objects.c:max-pack-size', 'long'],
  ['builtin/pack-objects.c:window-memory', 'long'],
  ['builtin/repack.c:combine-cruft-below-size', 'long'],
  ['builtin/repack.c:max-cruft-size', 'long'],
  ['builtin/repack.c:max-pack-size', 'long'],
]);
/** Convert pinned Git parse-options tables. Custom parsers require separate scopes. */
export function gitOptions(upstream, scopes, rules, groups = {}, numericSnapshot, callbacks = { profiles: {} }, revisionSnapshot) {
  /** Resolve named source-audited callback profiles in inherited and explicit schemas. */
  const resolve = option => callbacks.profiles[option.parser] ? { ...option, parser: callbacks.profiles[option.parser].parser } : option;
  const numeric = new Map((numericSnapshot?.options ?? []).map(row => [JSON.stringify([row.file, row.function, row.table, row.flag, row.kind]), row]));
  const candidates = new Map();
  const usedNativeWidths = new Set();
  for (const file of upstream.files) for (const table of file.tables) {
    const id = `${file.file}:${table.function ?? 'global'}:${table.name}`;
    const options = table.options.map(option => {
      if (!['OPTION_INTEGER', 'OPTION_UNSIGNED'].includes(option.kind)) return { ...option, file: file.file };
      const metadata = numeric.get(JSON.stringify([file.file, table.function ?? null, table.name, option.long ?? option.short, option.kind]));
      if (!metadata) throw new Error(`Missing compiler-evaluated integer metadata: ${id} ${option.long ?? option.short}`);
      const widthKey = `${file.file}:${option.long ?? option.short}`;
      const nativeWidth = integerNativeWidths.get(widthKey);
      if (nativeWidth) usedNativeWidths.add(widthKey);
      else if (option.kind === 'OPTION_UNSIGNED' && metadata.bits === 64) {
        throw new Error(`Unsigned 64-bit option lacks a source-declared native width: ${id} ${option.long ?? option.short}`);
      }
      return { ...option, numeric: metadata, nativeWidth, file: file.file };
    });
    candidates.set(id, [...(candidates.get(id) ?? []), { ...table, options }]);
  }
  for (const widthKey of integerNativeWidths.keys()) {
    if (!usedNativeWidths.has(widthKey)) throw new Error(`Unused source-declared native width: ${widthKey}`);
  }
  const tables = new Map();
  for (const [id, entries] of candidates) {
    if (entries.length === 1) tables.set(id, entries[0]);
    entries.forEach((entry, index) => tables.set(`${id}#${index + 1}`, entry));
  }
  /** Resolve option arrays, requiring explicit indices for repeated declarations. */
  const definitionsFor = (ids, command) => ids.flatMap(id => {
    if (!tables.has(id)) throw new Error(`${command}: unknown or ambiguous option table ${id}; use #1/#2 for repeated declarations`);
    return tables.get(id).options;
  });
  const result = {};
  for (const [command, scope] of Object.entries(scopes)) {
    const definitions = definitionsFor(scope.tables, command);
    const options = tableOptions(definitions, command, scope.numericOption, callbacks);
    // `--help` is intercepted by Git itself; `-h` can have a command-specific meaning.
    if (scope.optionParsing !== 'none') {
      options['--help'] = { key: 'help', value: 'flag' };
      if (!options['-h']) options['-h'] = { key: 'help', value: 'flag' };
    }
    const inherited = (scope.optionGroups ?? []).map(name => {
      if (!groups[name]) throw new Error(`${command}: unknown option group ${name}`);
      return groups[name];
    });
    for (const group of inherited) Object.assign(options, Object.fromEntries(Object.entries(group.options).map(([flag, option]) => [flag, resolve(option)])));
    if (scope.inheritedOptionMarker) for (const [flag, option] of Object.entries(options)) {
      options[flag] = { ...option, effects: [...(option.effects ?? []), { key: scope.inheritedOptionMarker, set: true }] };
    }
    Object.assign(options, tableOptions(definitionsFor(scope.finalTables ?? [], command), command, scope.numericOption, callbacks));
    for (const [flag, override] of Object.entries(scope.options ?? {})) {
      if (scope.omitOptions?.includes(flag) || (scope.optionAllowlist && !scope.optionAllowlist.includes(flag))) continue;
      if (options[flag]?.parser?.kind === 'integer' && JSON.stringify(resolve(override).parser) !== JSON.stringify(options[flag].parser)) {
        throw new Error(`${command} ${flag}: scope override drops or changes compiler-recorded integer metadata`);
      }
    }
    Object.assign(options, Object.fromEntries(Object.entries(scope.options ?? {}).map(([flag, option]) => [flag, resolve(option)])));
    if (scope.optionAllowlist) for (const flag of Object.keys(options)) {
      if (!scope.optionAllowlist.includes(flag)) delete options[flag];
    }
    for (const flag of scope.omitOptions ?? []) delete options[flag];
    if (scope.detachedWordScan) applyDetachedWordScan(command, options, scope.detachedWordScan);
    // Effects evaluated first by every option word that setup_revisions reads.
    const revisionWordEffects = scope.setupRevisionsOptionEffects;
    if (revisionWordEffects && (!Array.isArray(revisionWordEffects) || !revisionWordEffects.length || revisionWordEffects.some(effect => !effect.key || !effect.when?.all))) throw new Error(`${command}: invalid setup_revisions option effects`);
    // Only the listed option words reach setup_revisions when the command parses the rest itself.
    const revisionWordFlags = scope.setupRevisionsOptionFlags;
    if (revisionWordFlags && (!revisionWordEffects || scope.parserExit?.firstPassTables || revisionWordFlags.some(flag => !options[flag]))) throw new Error(`${command}: setup_revisions option flags need effects and known single-pass options`);
    const withRevisionWordEffects = option => ({ ...option, effects: [...revisionWordEffects, ...(option.effects ?? [])] });
    if (revisionWordEffects && !scope.parserExit?.firstPassTables) for (const [flag, option] of Object.entries(options)) if ((option.key !== 'help' || scope.beforeHelpGroups?.includes('revision')) && (!revisionWordFlags || revisionWordFlags.includes(flag))) options[flag] = withRevisionWordEffects(option);
    let parserExit = scope.parserExit;
    if (parserExit?.wrappers && !parserExit.firstPassTables) throw new Error(`${command}: parser wrappers require firstPassTables`);
    if (parserExit?.firstPassTables) {
      for (const word of parserExit.singleWordExits ?? []) {
        if (!['--git-completion-helper', '--git-completion-helper-all'].includes(word)) throw new Error(`${command}: unaudited single-word parser exit ${word}`);
        if (options[word]) throw new Error(`${command}: single-word exit collides with an option ${word}`);
        options[word] = { key: 'help', value: 'flag' };
      }
      const { firstPassTables, remainingTables, remainingGroups, remainingOverrides, wrappers, longOptionResolution, ...exit } = parserExit;
      if (exit.remainingSeparator && (exit.remainingOperands !== 'all' || !exit.remainingSeparator.source || !exit.remainingSeparator.reason || exit.remainingSeparator.origin !== 'git' || (exit.remainingSeparator.maxIndex !== undefined && (!Number.isSafeInteger(exit.remainingSeparator.maxIndex) || exit.remainingSeparator.maxIndex < 0)))) throw new Error(`${command}: invalid native operand separator policy`);
      if (exit.remainingSingleWordExits && (!remainingGroups?.includes('diff') || JSON.stringify(exit.remainingSingleWordExits) !== JSON.stringify(['--git-completion-helper', '--git-completion-helper-all']))) throw new Error(`${command}: remaining completion exits require the audited ONE_SHOT diff parser`);
      const longForms = longOptionResolution ? withoutAbortingForms(parseOptionLongForms(definitionsFor(firstPassTables, command), longOptionResolution === 'abbreviated')) : undefined;
      if (longForms) for (const canonical of [...Object.values(longForms.plain), ...Object.values(longForms.attached)]) if (canonical !== null && !options[canonical]) throw new Error(`${command}: unresolved native long form ${canonical}`);
      if (scope.conditionalCommand && (definitionsFor(firstPassTables, command).length || wrappers?.length || remainingTables?.length || remainingGroups?.length)) throw new Error(`${command}: conditional invocation currently requires an empty first parser without intermediate phases`);
      if (exit.remainingPartition) {
        const { optionPrefix, operandKey } = exit.remainingPartition;
        const reserved = ['operands', 'operandsBeforeSeparator', 'operandsBeforeLastOption', 'pathsAfterSeparator', 'operand0', 'operand1', 'operandLast', 'argumentTokens', 'inRepository', 'hasSeparator', 'help', 'parserExited', 'ended', 'literalOperands'];
        if (typeof optionPrefix !== 'string' || !optionPrefix || typeof operandKey !== 'string' || !/^[a-z][a-z0-9-]*$/.test(operandKey) || reserved.includes(operandKey) || Object.hasOwn(scope.initial ?? {}, operandKey) || Object.values(options).some(option => option.key === operandKey || option.effects?.some(effect => effect.key === operandKey))) throw new Error(`${command}: invalid or colliding retained-word partition`);
        if (exit.remainingOperands || scope.conditionalCommand) throw new Error(`${command}: retained-word partition requires a revision pass`);
      }
      const prefix = wrappers?.map(({ tables: wrapperTables, ...wrapper }) => {
        const definitions = definitionsFor(wrapperTables, command);
        if (wrapper.kind !== 'empty-options' || definitions.some(option => option.kind !== 'OPTION_SUBCOMMAND')) throw new Error(`${command}: wrapper must have no option callbacks`);
        if (definitions.length && !wrapper.stopAtUnknown) throw new Error(`${command}: optional subcommands must stop at unknown words`);
        return { ...wrapper, firstPassLongNames: [...new Set(definitions.flatMap(option => option.long ? [option.long] : []))].sort() };
      });
      const firstPassOptions = [...new Set([...Object.keys(tableOptions(definitionsFor(firstPassTables, command), command, scope.numericOption, callbacks)), ...exit.flags])].sort();
      if (exit.mandatorySubcommand) {
        const definitions = definitionsFor(firstPassTables, command);
        const names = definitions.filter(option => option.kind === 'OPTION_SUBCOMMAND').map(option => option.long).sort();
        if (!names.length || definitions.some(option => option.kind !== 'OPTION_SUBCOMMAND') || JSON.stringify(names) !== JSON.stringify(Object.keys(scope.dispatch ?? {}).sort()) || exit.unknownOptions !== 'error' || exit.stopAtUnknown || exit.stopAtOperand || exit.keepDashDash || wrappers?.length || scope.conditionalCommand) throw new Error(`${command}: mandatory subcommand dispatch must match a callback-free native table and ordinary parser flags`);
      }
      const firstPassLongNames = [...new Set(definitionsFor(firstPassTables, command).flatMap(option => option.long ? [option.long] : []))].sort();
      const remainingOptions = tableOptions(definitionsFor(remainingTables ?? [], command), command, scope.numericOption, callbacks);
      const remainingShortOptions = Object.keys(remainingOptions).filter(flag => /^-[^-]$/.test(flag));
      const remainingLongNames = [...new Set(definitionsFor(remainingTables ?? [], command).flatMap(option => option.long ? [option.long] : []))].sort();
      for (const name of remainingGroups ?? []) Object.assign(remainingOptions, Object.fromEntries(Object.entries(groups[name].options).map(([flag, option]) => [flag, resolve(option)])));
      // Opt-in: only the listed scope overrides replace retained-pass definitions.
      for (const flag of remainingOverrides ?? []) {
        if (!scope.options?.[flag] || !remainingOptions[flag] || firstPassOptions.includes(flag)) throw new Error(`${command}: remaining override ${flag} must name a retained-pass option with a scope override`);
        remainingOptions[flag] = resolve(scope.options[flag]);
      }
      const remainingDetachedOptions = Object.entries(remainingOptions).filter(([flag, option]) => option.separateValue || (flag.startsWith('--') && !option.value.startsWith('optional-') && option.value !== 'flag' && (Object.hasOwn(revisionSnapshot?.options ?? {}, flag) ? revisionSnapshot.options[flag].detachedValue : true))).map(([flag]) => flag).sort();
      if (scope.inheritedOptionMarker) for (const [flag, option] of Object.entries(remainingOptions)) remainingOptions[flag] = { ...option, effects: [...(option.effects ?? []), { key: scope.inheritedOptionMarker, set: true }] };
      if (revisionWordEffects) for (const [flag, option] of Object.entries(remainingOptions)) if (option.key !== 'help') remainingOptions[flag] = withRevisionWordEffects(option);
      const remainingLongForms = remainingGroups?.includes('diff') ? withoutAbortingForms(parseOptionLongForms(definitionsFor(remainingTables ?? [], command), false)) : undefined;
      if (remainingLongForms) for (const canonical of [...Object.values(remainingLongForms.plain), ...Object.values(remainingLongForms.attached)]) if (canonical !== null && !remainingOptions[canonical]) throw new Error(`${command}: unresolved retained native long form ${canonical}`);
      // The first pass retains --end-of-options for setup_revisions. A scope that spells the marker
      // records it and gives it the effects of every other word setup_revisions reads.
      remainingOptions['--end-of-options'] = options['--end-of-options'] ? (revisionWordEffects ? withRevisionWordEffects(options['--end-of-options']) : options['--end-of-options']) : { key: 'revision-end-of-options', value: 'flag', consumesRest: true, ignore: true };
      parserExit = { ...exit, ...(longForms ? { longForms } : {}), ...(prefix ? { wrappers: prefix } : {}), firstPassOptions, firstPassLongNames, remainingOptions, remainingShortOptions, remainingLongNames, remainingDetachedOptions, ...(remainingLongForms ? { remainingLongForms } : {}) };
    }
    result[command] = { argv: command.split(' '), ...(scope.guiScript ? { guiScript: true } : {}), ...(scope.executable ? { executable: scope.executable } : {}), ...(scope.dispatch ? { dispatch: scope.dispatch } : {}), ...(scope.dispatchOptions ? { dispatchOptions: scope.dispatchOptions } : {}), ...(scope.initial ? { initial: scope.initial } : {}), options, ...(scope.numericOption ? { numericOption: revisionWordEffects && !revisionWordFlags ? withRevisionWordEffects(resolve(scope.numericOption)) : resolve(scope.numericOption) } : {}), rules: [...(scope.optionGroups ?? []).flatMap((name, index) => (inherited[index].rules ?? []).map(rule => scope.beforeHelpGroups?.includes(name) ? { ...rule, beforeHelp: true } : rule)), ...(rules[command] ?? [])], source: scope.source, separator: scope.separator ?? true, ...(scope.optionParsing ? { optionParsing: scope.optionParsing } : {}), ...(parserExit ? { parserExit } : {}), ...(scope.usageExit ? { usageExit: scope.usageExit } : {}), ...(scope.forwardedOperands ? { forwardedOperands: scope.forwardedOperands } : {}), ...(scope.leadingSeparatorOperand ? { leadingSeparatorOperand: scope.leadingSeparatorOperand } : {}), ...(scope.conditionalCommand ? { conditionalCommand: scope.conditionalCommand } : {}) };
  }
  for (const [command, scope] of Object.entries(scopes)) if (scope.inheritOptions) {
    const target = result[scope.inheritOptions];
    if (!target || scopes[scope.inheritOptions].inheritOptions || scope.conditionalCommand?.invoke.command !== scope.inheritOptions) throw new Error(`${command}: option inheritance requires a direct conditional target`);
    result[command].options = { ...target.options, ...result[command].options };
    // Inherited effects may read the target's constant inputs.
    if (target.initial) result[command].initial = { ...target.initial, ...result[command].initial };
    if (target.numericOption) result[command].numericOption = target.numericOption;
  }
  for (const command of Object.keys(rules)) if (!result[command]) throw new Error(`Rules for unknown Git scope: ${command}`);
  for (const [command, entry] of Object.entries(result)) if (entry.parserExit?.mandatorySubcommand) {
    const options = { ...entry.options };
    for (const target of Object.values(entry.dispatch)) {
      if (!result[target]?.parserExit?.firstPassOptions) throw new Error(`${command}: mandatory target ${target} requires a native first pass`);
      for (const [flag, option] of Object.entries(result[target].options)) {
        if (options[flag] && JSON.stringify(options[flag]) !== JSON.stringify(option)) throw new Error(`${command}: conflicting argument serialization for ${flag}`);
        options[flag] = option;
      }
    }
    entry.parserExit.argumentOptions = options;
  }
  return result;
}

/** Native spellings that resolve to a negation whose callback aborts with BUG(). */
const ABORTING_NEGATIONS = new Set(['--no-ignore-matching-lines']);
/** Native resolution still reaches an aborting callback; record it as a rejected spelling. */
function withoutAbortingForms(forms) {
  const reject = table => Object.fromEntries(Object.entries(table).map(([word, canonical]) => [word, ABORTING_NEGATIONS.has(canonical) ? null : canonical]));
  return { plain: reject(forms.plain), attached: reject(forms.attached) };
}

/**
 * A command entrypoint that scans raw argv before its option parser (builtin/diff.c's explicit
 * --no-index loop, setup_revisions' first "--" search) sees detached option values as words.
 * Track whether a non-dash detached value already ended the prefix scan, and check each detached
 * string value against the audited raw-word hazards. Every detached spelling is covered.
 */
function applyDetachedWordScan(command, options, scan) {
  const { stopKey, wordKey, checks, origin, source, reason } = scan;
  const keyPattern = /^[a-z][a-z0-9-]*$/;
  // A scan without a prefix stop (cmd_rev_list's whole-argv loop) only checks detached values.
  const tracked = stopKey !== undefined || wordKey !== undefined;
  if (origin !== 'git' || !source || !reason || (tracked && (!keyPattern.test(stopKey ?? '') || !keyPattern.test(wordKey ?? '') || stopKey === wordKey)) || !Array.isArray(checks) || !checks.length) throw new Error(`${command}: invalid detached word scan`);
  if (Object.values(options).some(option => [option.key, ...(option.effects ?? []).map(effect => effect.key)].some(key => key === stopKey || key === wordKey))) throw new Error(`${command}: detached word scan keys collide with option state`);
  for (const check of checks) if (!['git', 'type-git'].includes(check.origin) || !check.source || !check.reason || !check.id || !check.when?.some(predicate => predicate.key === '$value')) throw new Error(`${command}: detached word checks must test the incoming value with evidence`);
  for (const [flag, option] of Object.entries(options)) {
    if (option.value === 'flag' || option.value === 'boolean' || option.value.startsWith('optional-')) continue;
    if (!(option.separateValue || (!flag.startsWith('--') && !option.attachedValue))) continue;
    if (option.repeat || !['string', 'integer'].includes(option.value)) throw new Error(`${command}: unaudited detached word shape ${flag}`);
    // Integers are emitted in decimal: only a negative value keeps the leading dash.
    const effects = !tracked
      ? []
      : option.value === 'integer'
      ? [
          { key: stopKey, set: true, when: { all: [{ key: option.key, test: 'positive' }] } },
          { key: stopKey, set: true, when: { all: [{ key: option.key, test: 'equals', value: 0 }] } },
        ]
      : [
          { key: wordKey, set: true },
          { key: wordKey, set: false, when: { all: [{ key: option.key, test: 'startsWith', value: '-' }] } },
          { key: stopKey, set: true, when: { all: [{ key: wordKey, test: 'equals', value: true }] } },
        ];
    options[flag] = { ...option, ...(effects.length || option.effects ? { effects: [...(option.effects ?? []), ...effects] } : {}), ...(option.value === 'string' ? { checks: [...(option.checks ?? []), ...checks] } : {}) };
  }
}

/** Translate one evaluated C option array, retaining aliases, defaults and storage traits. */
function tableOptions(definitions, command, numericOption, callbacks) {
    const options = {};
    const aliases = [];
    const negations = {};
    for (const definition of definitions) {
      const { kind, long, short, fields } = definition;
      const flags = fields.flags ?? '';
      if (kind === 'OPTION_SUBCOMMAND') continue;
      if (kind === 'OPTION_ALIAS') { aliases.push(definition); continue; }
      if (kind === 'OPTION_NUMBER') {
        if (!numericOption) throw new Error(`${command}: numeric shorthand needs an explicit grammar`);
        continue;
      }
      const key = long ?? short;
      if (!key) throw new Error(`${command}: unnamed ${kind}`);
      const noarg = flags.includes('PARSE_OPT_NOARG');
      const optional = flags.includes('PARSE_OPT_OPTARG') || flags.includes('PARSE_OPT_LASTARG_DEFAULT');
      const numeric = ['OPTION_INTEGER', 'OPTION_UNSIGNED'].includes(kind);
      let value = noarg ? 'flag' : `${optional ? 'optional-' : ''}${numeric ? 'integer' : 'string'}`;
      const defaultString = optional && fields.defval?.match(/"(?:\\.|[^"\\])*"/);
      const callback = (fields.callback ?? '').replace(/[&()]/g, '');
      let parser = numeric ? { kind: 'integer', signed: kind === 'OPTION_INTEGER', bits: definition.numeric.bits, ...(definition.nativeWidth ? { nativeWidth: definition.nativeWidth } : {}), ...(definition.nativeWidth === 'size_t' ? { negativeMagnitudes: false } : {}) } : { diff_opt_dirstat: 'diff-dirstat', diff_opt_ws_error_highlight: 'diff-ws-error-highlight', diff_opt_color_moved: 'diff-color-moved', diff_opt_color_moved_ws: 'diff-color-moved-ws', diff_opt_diff_filter: 'diff-filter-letters', diff_opt_find_renames: 'diff-rename-score', diff_opt_find_copies: 'diff-rename-score', diff_opt_break_rewrites: 'diff-break-score', parseopt_column_callback: 'column-mode', opt_parse_list_objects_filter: 'object-filter', option_fetch_parse_recurse_submodules: 'fetch-recurse', option_parse_push_signed: 'push-signed', option_parse_recurse_submodules: 'push-recurse', shared_callback: 'shared-permission' }[callback];
      const numericCallback = Object.values(callbacks.profiles).find(profile => profile.callbacks.some(entry => entry.name === callback && (!entry.file || entry.file === definition.file)));
      if (numericCallback) {
        parser = numericCallback.parser;
        value = `${optional ? 'optional-' : ''}integer`;
      }
      const base = { ...(flags.includes('PARSE_OPT_LASTARG_DEFAULT') ? { lastArgDefault: true } : {}), ...(parser ? { parser } : {}), key, value, ...(numeric && optional ? { set: definition.numeric.default } : {}), ...(defaultString ? { set: JSON.parse(defaultString[0]) } : {}), ...(kind === 'OPTION_FILENAME' ? { emptyIsUnset: true } : {}), ...(kind === 'OPTION_COUNTUP' || fields.callback?.includes('parse_opt_string_list') || ['recurse_submodules_cb', 'parse_opt_strvec'].includes(callback) ? { repeat: true } : {}) };
      if (callback === 'parseopt_column_callback') base.set = '';
      if (callback === 'parse_opt_color_flag_cb') Object.assign(base, { allowed: ['always', 'auto', 'never'], caseInsensitive: true });
      if (['parse_opt_commits', 'parse_opt_commit', 'parse_opt_object_name', 'parse_opt_merge_filter'].includes(callback)) base.checks = [{ id: 'native.object-name-nonempty', kind: 'required', required: [{ key: '$value', test: 'nonempty' }], origin: 'git', source: 'Git 2.55.0 parse-options-cb.c/ref-filter.c object-name callbacks; object-name.c:get_oid_1', reason: 'An explicitly supplied empty object name cannot resolve; nonempty object resolution remains native.' }];
      // Git 2.56.1 ref-filter.c:ref_filter_forked_add resolves a non-glob value to a branch or
      // remote-tracking ref while options are parsed; an empty value has no glob specials and never
      // resolves. Each --forked appends to the filter.
      if (callback === 'parse_opt_forked') base.repeat = true;
      if (callback === 'parse_opt_forked') base.checks = [{ id: 'native.forked-pattern', kind: 'scalar', key: '$value', parser: 'forked-pattern', origin: 'git', source: 'Git 2.56.1 builtin/branch.c:parse_opt_forked; ref-filter.c:ref_filter_forked_add', reason: 'Without a glob special a --forked value must dwim to a branch or remote-tracking ref, which an empty value or one whose every dwim expansion fails check_refname_format can never do; other values are resolved by Git against the repository.' }];
      if (flags.includes('PARSE_OPT_CMDMODE')) {
        base.modeGroup = fields.value.replace(/[()\s]/g, '');
        if (kind === 'OPTION_SET_INT' && fields.defval) base.modeValue = fields.defval.replace(/[()\s]/g, '');
      }
      if (long) options[`--${long}`] ??= base;
      if (short) options[`${flags.includes('PARSE_OPT_NODASH') ? '' : '-'}${short}`] ??= optional && long ? { ...base, emptyValueFlag: `--${long}` } : base;
      // Git 2.55.0 diff.c:diff_opt_ignore_regex lacks PARSE_OPT_NONEG but calls
      // BUG_ON_OPT_NEG: --no-ignore-matching-lines aborts the process instead of parsing.
      const negationAborts = definition.file === 'diff.c' && callback === 'diff_opt_ignore_regex' && ABORTING_NEGATIONS.has(`--no-${long}`);
      if (long && !flags.includes('PARSE_OPT_NONEG') && !negationAborts) {
        const negated = { ...base, value: 'flag', ...(numeric || numericCallback ? { set: 0, ...(parser.positive ? { parser: undefined } : {}) } : kind === 'OPTION_FILENAME' ? { ignore: true } : noarg || (parser && parser !== 'object-filter') ? { set: false } : { clear: true }) };
        if (callback === 'parseopt_column_callback') Object.assign(negated, { parser: undefined, set: 'never' });
        if (callback === 'parse_opt_color_flag_cb') Object.assign(negated, { allowed: undefined, caseInsensitive: undefined, clear: undefined, set: 'never' });
        if (definition.file === 'builtin/commit-graph.c' && callback === 'write_option_max_new_filters') Object.assign(negated, { parser: undefined, set: -1 });
        if (definition.file === 'builtin/range-diff.c' && callback === 'parse_max_memory') Object.assign(negated, { parser: undefined, set: undefined, ignore: true });
        if (callback === 'diff_opt_color_moved_ws') negated.parser = undefined;
        if (base.checks) negated.checks = undefined;
        negations[long.startsWith('no-') ? `--${long.slice(3)}` : `--no-${long}`] ??= negated;
        if (long.startsWith('no-')) negations[`--no-${long}`] ??= negated;
      }
    }
    for (const [flag, option] of Object.entries(negations)) options[flag] ??= option;
    for (const alias of aliases) {
      const match = alias.fields.value?.match(/"([^"]+)"/);
      const target = match && options[`--${match[1]}`];
      if (!target) throw new Error(`${command}: unresolved alias ${alias.long}`);
      options[`--${alias.long}`] ??= target;
      if (alias.short) options[`-${alias.short}`] ??= target;
      if (options[`--no-${match[1]}`]) options[`--no-${alias.long}`] ??= options[`--no-${match[1]}`];
    }
    return options;
}
